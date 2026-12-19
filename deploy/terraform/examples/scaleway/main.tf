# Trellis on Scaleway: a private network with a public gateway for egress, then either Kapsule (pools without
# public IPs, API behind an ACL, the chart behind Traefik on a Scaleway load balancer, Let's Encrypt via
# cert-manager) or instances running the hardened Compose setup (single, or an HA pair with a flexible IP moved on
# promote). Backups go to Object Storage with versioning, Object Lock (COMPLIANCE), a lifecycle and SSE-KMS with a
# Key Manager key, through an IAM application that only has object read / write permissions.

locals {
  kapsule  = var.layout == "kapsule"
  vm_roles = var.layout == "single" ? ["single"] : var.layout == "ha" ? ["primary", "standby"] : []
  bucket   = "${var.name}-backups-${var.region}"
  endpoint = "https://s3.${var.region}.scw.cloud"
  image    = "ghcr.io/walshd1/trellis-sync-server@${var.image_digest}"
  tags     = ["trellis", "terraform"]
}

# ---------------------------------------------------------------- network
resource "scaleway_vpc_private_network" "this" {
  name = var.name
  tags = local.tags
  ipv4_subnet {
    subnet = var.subnet_cidr
  }
}

# outbound NAT for nodes and instances without public addresses; the SSH bastion is off unless asked for
resource "scaleway_vpc_public_gateway" "this" {
  name              = var.name
  type              = "VPC-GW-S"
  bastion_enabled   = var.ssh_bastion
  allowed_ip_ranges = var.ssh_bastion ? var.operator_cidrs : null
  tags              = local.tags
}

resource "scaleway_vpc_gateway_network" "this" {
  gateway_id         = scaleway_vpc_public_gateway.this.id
  private_network_id = scaleway_vpc_private_network.this.id
  enable_masquerade  = true
  ipam_config {
    push_default_route = true
  }
}

# ---------------------------------------------------------------- keys and backups
resource "scaleway_key_manager_key" "this" {
  name        = var.name
  usage       = "symmetric_encryption"
  algorithm   = "aes_256_gcm"
  unprotected = false
  tags        = local.tags
  rotation_policy {
    rotation_period = "8760h"
  }
}

resource "scaleway_object_bucket" "backups" {
  name                = local.bucket
  object_lock_enabled = true
  tags                = { app = "trellis" }

  versioning {
    enabled = true
  }
  lifecycle_rule {
    id                                     = "expire-old-backups"
    enabled                                = true
    prefix                                 = "trellis/"
    abort_incomplete_multipart_upload_days = 2
    expiration {
      days = var.backup_retention_days + 60
    }
    noncurrent_version_expiration {
      noncurrent_days = var.backup_retention_days + 1
    }
  }
}

resource "scaleway_object_bucket_lock_configuration" "backups" {
  bucket = scaleway_object_bucket.backups.name
  rule {
    default_retention {
      mode = "COMPLIANCE"
      days = var.backup_retention_days
    }
  }
}

resource "scaleway_object_bucket_server_side_encryption_configuration" "backups" {
  bucket = scaleway_object_bucket.backups.name
  rule {
    apply_server_side_encryption_by_default {
      sse_algorithm     = "aws:kms"
      kms_master_key_id = scaleway_key_manager_key.this.id
    }
  }
}

# least privilege: an application that can read and write objects (no bucket administration, no deletes of locked
# versions); its API key's secret lands in state (README, "State")
resource "scaleway_iam_application" "backup" {
  name        = "${var.name}-backup"
  description = "Trellis backups to ${local.bucket}"
  tags        = local.tags
}

data "scaleway_account_project" "this" {}

resource "scaleway_iam_policy" "backup" {
  name           = "${var.name}-backup"
  application_id = scaleway_iam_application.backup.id
  rule {
    project_ids          = [data.scaleway_account_project.this.id]
    permission_set_names = ["ObjectStorageObjectsRead", "ObjectStorageObjectsWrite", "ObjectStorageBucketsRead"]
  }
}

resource "scaleway_iam_api_key" "backup" {
  application_id     = scaleway_iam_application.backup.id
  default_project_id = data.scaleway_account_project.this.id
  description        = "Trellis backups"
}

# ---------------------------------------------------------------- kapsule
resource "scaleway_k8s_cluster" "this" {
  count                       = local.kapsule ? 1 : 0
  name                        = var.name
  version                     = var.kube_version
  cni                         = "cilium"
  private_network_id          = scaleway_vpc_private_network.this.id
  delete_additional_resources = false
  tags                        = local.tags

  auto_upgrade {
    enable                        = true
    maintenance_window_day        = "sunday"
    maintenance_window_start_hour = 3
  }
  lifecycle {
    precondition {
      condition     = length(var.operator_cidrs) > 0
      error_message = "layout kapsule needs operator_cidrs for the API ACL."
    }
  }
  depends_on = [scaleway_vpc_gateway_network.this]
}

resource "scaleway_k8s_acl" "this" {
  count      = local.kapsule ? 1 : 0
  cluster_id = scaleway_k8s_cluster.this[0].id
  dynamic "acl_rules" {
    for_each = var.operator_cidrs
    content {
      ip          = acl_rules.value
      description = "operators"
    }
  }
  # the nodes and Scaleway's control plane components
  acl_rules {
    scaleway_ranges = true
    description     = "Scaleway"
  }
}

resource "scaleway_k8s_pool" "this" {
  count               = local.kapsule ? 1 : 0
  cluster_id          = scaleway_k8s_cluster.this[0].id
  name                = "${var.name}-pool"
  node_type           = var.node_type
  zone                = var.zone
  size                = var.nodes.min
  min_size            = var.nodes.min
  max_size            = var.nodes.max
  autoscaling         = true
  autohealing         = true
  public_ip_disabled  = true
  root_volume_type    = "sbs_5k"
  wait_for_pool_ready = true
  tags                = local.tags
  upgrade_policy {
    max_surge       = 1
    max_unavailable = 1
  }
}

module "trellis" {
  source = "../../modules/trellis-k8s"
  count  = local.kapsule ? 1 : 0

  mode          = var.mode
  public_host   = var.domain
  image_digest  = var.image_digest
  storage_class = "sbs-default-retain"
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
    install = true
    service_annotations = {
      "service.beta.kubernetes.io/scw-loadbalancer-type" = "LB-S"
      "service.beta.kubernetes.io/scw-loadbalancer-zone" = var.zone
    }
  }
  cert_manager   = { install = true }
  cluster_issuer = { create = true, type = "acme", acme_email = var.acme_email }

  backup = {
    enabled     = true
    remote_type = "s3"
    bucket      = scaleway_object_bucket.backups.name
    options     = { provider = "Scaleway", endpoint = local.endpoint, region = var.region, no_check_bucket = "true" }
  }
  use_backup_credentials = true
  backup_credentials = {
    RCLONE_CONFIG_BACKUP_ACCESS_KEY_ID     = scaleway_iam_api_key.backup.access_key
    RCLONE_CONFIG_BACKUP_SECRET_ACCESS_KEY = scaleway_iam_api_key.backup.secret_key
  }

  depends_on = [scaleway_k8s_pool.this, scaleway_iam_policy.backup]
}

# ---------------------------------------------------------------- single / ha: instances
resource "scaleway_block_volume" "data" {
  for_each   = toset(local.vm_roles)
  name       = "${var.name}-${each.key}-data"
  size_in_gb = var.volume_gb
  iops       = 5000
  kms_key_id = var.volume_cmk ? scaleway_key_manager_key.this.id : null
  tags       = local.tags
}

module "cloudinit" {
  source   = "../../modules/trellis-vm-cloudinit"
  for_each = toset(local.vm_roles)

  role        = each.key
  domain      = var.domain
  image       = local.image
  acme_email  = var.acme_email
  data_device = "/dev/disk/by-id/scsi-0SCW_sbs_volume-${element(split("/", scaleway_block_volume.data[each.key].id), 1)}"
  # instances have no identity to read Secret Manager with: the secret env travels in user data (README, "State")
  secrets_env = join("\n", compact([
    "TRELLIS_SYNC_TOKENS=${join(",", var.library_tokens)}",
    var.layout == "ha" ? "TRELLIS_SYNC_REPLICA_TOKEN=${var.replica_token}" : "",
    var.metrics_token != "" ? "TRELLIS_METRICS_TOKEN=${var.metrics_token}" : "",
    "RCLONE_CONFIG_BACKUP_ACCESS_KEY_ID=${scaleway_iam_api_key.backup.access_key}",
    "RCLONE_CONFIG_BACKUP_SECRET_ACCESS_KEY=${scaleway_iam_api_key.backup.secret_key}",
  ]))
  backup = {
    remote_type = "s3"
    bucket      = scaleway_object_bucket.backups.name
    options     = { provider = "Scaleway", endpoint = local.endpoint, region = var.region, env_auth = "false", acl = "private" }
  }
}

# Inbound is dropped except HTTPS, HTTP/3 and HTTP (ACME, redirect); there is no SSH rule at all (bastion through
# the public gateway, or the serial console).
resource "scaleway_instance_security_group" "vm" {
  count                   = length(local.vm_roles) > 0 ? 1 : 0
  name                    = var.name
  stateful                = true
  inbound_default_policy  = "drop"
  outbound_default_policy = "accept"
  enable_default_security = true
  tags                    = local.tags

  inbound_rule {
    action   = "accept"
    protocol = "TCP"
    port     = 443
  }
  inbound_rule {
    action   = "accept"
    protocol = "UDP"
    port     = 443
  }
  inbound_rule {
    action   = "accept"
    protocol = "TCP"
    port     = 80
  }
}

resource "scaleway_instance_ip" "trellis" {
  count = length(local.vm_roles) > 0 ? 1 : 0
  tags  = local.tags
}

resource "scaleway_instance_server" "vm" {
  for_each              = toset(local.vm_roles)
  name                  = "${var.name}-${each.key}"
  type                  = var.node_type
  image                 = "ubuntu_noble"
  security_group_id     = scaleway_instance_security_group.vm[0].id
  additional_volume_ids = [scaleway_block_volume.data[each.key].id]
  # the flexible IP starts on the primary (or the single server); the standby only egresses through the gateway
  ip_id     = each.key == "standby" ? null : scaleway_instance_ip.trellis[0].id
  protected = true
  tags      = concat(local.tags, ["trellis-${each.key}"])
  user_data = { "cloud-init" = module.cloudinit[each.key].user_data }

  root_volume {
    volume_type           = "sbs_volume"
    size_in_gb            = 20
    delete_on_termination = true
  }
  private_network {
    pn_id = scaleway_vpc_private_network.this.id
  }
  lifecycle {
    ignore_changes = [user_data, image, ip_id]
    precondition {
      condition     = length(var.library_tokens) > 0 && (var.layout != "ha" || length(var.replica_token) >= 32)
      error_message = "single / ha need library_tokens; ha needs a replica_token of 32+ characters."
    }
  }
  depends_on = [scaleway_vpc_gateway_network.this]
}
