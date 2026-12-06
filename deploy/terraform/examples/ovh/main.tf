# Trellis on OVHcloud Managed Kubernetes (standard plan): nodes without public addresses on a vRack private
# network with a gateway for egress, an API restricted to operator networks, the chart behind Traefik on an
# Octavia load balancer with Let's Encrypt certificates, and backups to Object Storage (versioning, Object Lock in
# compliance mode, server-side encryption, lifecycle) through a user that may only write to the backup bucket.
# Public Cloud instances instead of Kubernetes: use examples/openstack against the project's OpenStack endpoint
# (README, "Instances").

locals {
  zones          = length(var.availability_zones) > 0 ? var.availability_zones : [lower("${var.region}-a")]
  storage_region = can(regex("-", var.region)) ? var.region : regex("^[A-Z]+", var.region)
  s3_endpoint    = "https://s3.${lower(local.storage_region)}.io.cloud.ovh.net"
  bucket         = "${var.name}-backups-${substr(var.service_name, 0, 8)}"
}

# ---------------------------------------------------------------- network: vRack private network + gateway
resource "ovh_cloud_network_private_vrack" "this" {
  service_name = var.service_name
  region       = var.region
  name         = var.name
  vlan_id      = var.vlan_id
}

resource "ovh_cloud_network_private_vrack_subnet" "this" {
  service_name = var.service_name
  region       = var.region
  network_id   = ovh_cloud_network_private_vrack.this.id
  name         = var.name
  cidr         = var.subnet_cidr
  dhcp_enabled = true
  gateway_ip   = cidrhost(var.subnet_cidr, 1)
}

# managed router: outbound traffic of the private nodes (image pulls, ACME); nothing inbound
resource "ovh_cloud_gateway" "this" {
  service_name     = var.service_name
  region           = var.region
  name             = var.name
  subnet_ids       = [ovh_cloud_network_private_vrack_subnet.this.id]
  external_gateway = { enabled = true, model = "s" }
}

# ---------------------------------------------------------------- Managed Kubernetes
resource "ovh_cloud_project_kube" "this" {
  service_name              = var.service_name
  name                      = var.name
  region                    = var.region
  version                   = var.kube_version
  plan                      = "standard"
  update_policy             = "MINIMAL_DOWNTIME"
  private_network_id        = ovh_cloud_network_private_vrack.this.id
  nodes_subnet_id           = ovh_cloud_network_private_vrack_subnet.this.id
  load_balancers_subnet_id  = ovh_cloud_network_private_vrack_subnet.this.id
  disable_public_networking = true

  private_network_configuration {
    default_vrack_gateway              = ""
    private_network_routing_as_default = true
  }

  depends_on = [ovh_cloud_gateway.this]
}

resource "ovh_cloud_project_kube_iprestrictions" "this" {
  service_name = var.service_name
  kube_id      = ovh_cloud_project_kube.this.id
  ips          = var.api_allowed_cidrs
}

resource "ovh_cloud_project_kube_nodepool" "this" {
  for_each           = toset(local.zones)
  service_name       = var.service_name
  kube_id            = ovh_cloud_project_kube.this.id
  name               = "${var.name}-${each.key}"
  flavor_name        = var.flavor
  availability_zones = [each.key]
  autoscale          = true
  min_nodes          = max(1, floor(var.nodes.min / length(local.zones)))
  desired_nodes      = max(1, floor(var.nodes.min / length(local.zones)))
  max_nodes          = max(1, ceil(var.nodes.max / length(local.zones)))
  anti_affinity      = true
  monthly_billed     = false
}

# ---------------------------------------------------------------- backups: Object Storage
resource "ovh_cloud_storage_object_bucket" "backups" {
  service_name = var.service_name
  region       = local.storage_region
  name         = local.bucket
  versioning   = { status = "ENABLED" }
  encryption   = { algorithm = "AES256" }
  # compliance mode: nobody (not even the project admin) can delete a backup version before the period ends
  object_lock = { status = "ENABLED", mode = "COMPLIANCE", retention_days = var.backup_retention_days }
  tags        = { app = "trellis" }
}

resource "ovh_cloud_storage_object_bucket_lifecycle" "backups" {
  service_name = var.service_name
  bucket_id    = ovh_cloud_storage_object_bucket.backups.id
  rules = [{
    id                                = "expire-old-backups"
    status                            = "ENABLED"
    filter                            = { prefix = "trellis/" }
    expiration                        = { days = var.backup_retention_days + 60 }
    noncurrent_version_expiration     = { noncurrent_days = var.backup_retention_days + 1 }
    abort_incomplete_multipart_upload = { days_after_initiation = 2 }
  }]
}

# least privilege: an Object Storage user whose policy only reaches the backup bucket (no delete)
resource "ovh_cloud_project_user" "backup" {
  service_name = var.service_name
  description  = "${var.name} backups"
  role_name    = "objectstore_operator"
}

resource "ovh_cloud_project_user_s3_policy" "backup" {
  service_name = var.service_name
  user_id      = ovh_cloud_project_user.backup.id
  policy = jsonencode({
    Statement = [{
      Sid      = "TrellisBackupWrite"
      Effect   = "Allow"
      Action   = ["s3:PutObject", "s3:GetObject", "s3:ListBucket", "s3:GetBucketLocation", "s3:ListMultipartUploadParts", "s3:AbortMultipartUpload", "s3:ListBucketMultipartUploads"]
      Resource = ["arn:aws:s3:::${local.bucket}", "arn:aws:s3:::${local.bucket}/*"]
    }]
  })
}

# The secret key of this credential lands in state (README, "State"); it is passed on write-only to the cluster.
resource "ovh_cloud_project_user_s3_credential" "backup" {
  service_name = var.service_name
  user_id      = ovh_cloud_project_user.backup.id
}

# ---------------------------------------------------------------- the chart
module "trellis" {
  source = "../../modules/trellis-k8s"

  mode          = var.mode
  public_host   = var.domain
  image_digest  = var.image_digest
  storage_class = var.storage_class
  cluster_nodes = var.cluster_nodes

  library_tokens  = var.library_tokens
  metrics_token   = var.metrics_token
  replica_token   = var.replica_token
  node_token      = var.node_token
  secret_revision = var.secret_revision

  ingress = {
    class_name  = "traefik"
    annotations = { "cert-manager.io/cluster-issuer" = "trellis-issuer" }
  }
  ingress_controller = {
    install             = true
    service_annotations = { "loadbalancer.ovhcloud.com/flavor" = "small" }
  }
  cert_manager   = { install = true }
  cluster_issuer = { create = true, type = "acme", acme_email = var.acme_email }

  backup = {
    enabled     = true
    remote_type = "s3"
    bucket      = ovh_cloud_storage_object_bucket.backups.name
    options     = { provider = "Other", endpoint = local.s3_endpoint, region = lower(local.storage_region), no_check_bucket = "true" }
  }
  use_backup_credentials = true
  backup_credentials = {
    RCLONE_CONFIG_BACKUP_ACCESS_KEY_ID     = ovh_cloud_project_user_s3_credential.backup.access_key_id
    RCLONE_CONFIG_BACKUP_SECRET_ACCESS_KEY = ovh_cloud_project_user_s3_credential.backup.secret_access_key
  }

  depends_on = [ovh_cloud_project_kube_nodepool.this, ovh_cloud_project_user_s3_policy.backup]
}
