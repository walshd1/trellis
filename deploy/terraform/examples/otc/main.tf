# Trellis on Open Telekom Cloud: a VPC with a NAT gateway for egress and a KMS key (customer master key, yearly
# rotation), then either CCE (HA masters over three zones, API reachable only through a trust-listed EIP or from the
# VPC, node pool with KMS-encrypted disks, a KMS StorageClass, the chart behind Traefik on an ELB, Let's Encrypt via
# cert-manager) or ECS servers running the hardened Compose setup (single, or an HA pair with an EIP moved on
# promote). Backups go to OBS with versioning, SSE-KMS and a lifecycle, written by an IAM user without any project
# permissions that a bucket policy lets write objects to that bucket only.

locals {
  cce      = var.layout == "cce"
  vm_roles = var.layout == "single" ? ["single"] : var.layout == "ha" ? ["primary", "standby"] : []
  vm_zone  = { for i, r in local.vm_roles : r => var.availability_zones[i % length(var.availability_zones)] }
  subnet   = cidrsubnet(var.vpc_cidr, 4, 0)
  bucket   = "${var.name}-backups-${var.region}"
  endpoint = "https://obs.${var.region}.otc.t-systems.com"
  image    = "ghcr.io/walshd1/trellis-sync-server@${var.image_digest}"
  tags     = { app = "trellis", managed-by = "terraform" }
}

# ---------------------------------------------------------------- network
resource "opentelekomcloud_vpc_v1" "this" {
  name = var.name
  cidr = var.vpc_cidr
  tags = local.tags
}

resource "opentelekomcloud_vpc_subnet_v1" "this" {
  name        = var.name
  vpc_id      = opentelekomcloud_vpc_v1.this.id
  cidr        = local.subnet
  gateway_ip  = cidrhost(local.subnet, 1)
  dhcp_enable = true
  dns_list    = ["100.125.4.25", "100.125.129.199"]
  tags        = local.tags
}

resource "opentelekomcloud_nat_gateway_v2" "this" {
  name                = var.name
  spec                = "1"
  router_id           = opentelekomcloud_vpc_v1.this.id
  internal_network_id = opentelekomcloud_vpc_subnet_v1.this.id
  tags                = local.tags
}

resource "opentelekomcloud_vpc_eip_v1" "nat" {
  publicip {
    type = "5_bgp"
  }
  bandwidth {
    name        = "${var.name}-nat"
    size        = 50
    share_type  = "PER"
    charge_mode = "traffic"
  }
  tags = local.tags
}

resource "opentelekomcloud_nat_snat_rule_v2" "this" {
  nat_gateway_id = opentelekomcloud_nat_gateway_v2.this.id
  network_id     = opentelekomcloud_vpc_subnet_v1.this.id
  floating_ip_id = opentelekomcloud_vpc_eip_v1.nat.id
  source_type    = 0
}

# ---------------------------------------------------------------- keys and backups
resource "opentelekomcloud_kms_key_v1" "this" {
  key_alias        = "${var.name}-data"
  key_description  = "Trellis: node and server disks, backups"
  is_enabled       = true
  rotation_enabled = true
  pending_days     = "30"
  tags             = local.tags
}

resource "opentelekomcloud_obs_bucket" "backups" {
  bucket     = local.bucket
  acl        = "private"
  versioning = true
  tags       = local.tags

  server_side_encryption {
    algorithm  = "kms"
    kms_key_id = opentelekomcloud_kms_key_v1.this.id
  }
  lifecycle_rule {
    name    = "expire-old-backups"
    enabled = true
    prefix  = "trellis/"
    expiration {
      days = var.backup_retention_days + 60
    }
    noncurrent_version_expiration {
      days = var.backup_retention_days + 1
    }
    abort_incomplete_multipart_upload {
      days = 2
    }
  }
}

# least privilege: a user with no project role; the bucket policy alone lets it read and write objects of this bucket
resource "opentelekomcloud_identity_user_v3" "backup" {
  name        = "${var.name}-backup"
  description = "Trellis backups to ${local.bucket}"
  enabled     = true
  access_type = "programmatic"
}

# The secret key lands in state (README, "State").
resource "opentelekomcloud_identity_credential_v3" "backup" {
  user_id     = opentelekomcloud_identity_user_v3.backup.id
  description = "Trellis backups"
}

resource "opentelekomcloud_obs_bucket_policy" "backups" {
  bucket = opentelekomcloud_obs_bucket.backups.bucket
  policy = jsonencode({
    Statement = [{
      Sid       = "TrellisBackupWrite"
      Effect    = "Allow"
      Principal = { ID = ["domain/${opentelekomcloud_identity_user_v3.backup.domain_id}:user/${opentelekomcloud_identity_user_v3.backup.id}"] }
      Action    = ["PutObject", "GetObject", "ListBucket", "GetBucketLocation", "ListMultipartUploadParts", "AbortMultipartUpload", "ListBucketMultipartUploads"]
      Resource  = [local.bucket, "${local.bucket}/*"]
    }]
  })
}

# ---------------------------------------------------------------- cce
resource "opentelekomcloud_vpc_eip_v1" "api" {
  count = local.cce && var.api_eip ? 1 : 0
  publicip {
    type = "5_bgp"
  }
  bandwidth {
    name        = "${var.name}-api"
    size        = 5
    share_type  = "PER"
    charge_mode = "traffic"
  }
  tags = local.tags
}

resource "opentelekomcloud_cce_cluster_v3" "this" {
  count                      = local.cce ? 1 : 0
  name                       = var.name
  cluster_type               = "VirtualMachine"
  cluster_version            = var.cluster_version
  flavor_id                  = "cce.s2.small"
  vpc_id                     = opentelekomcloud_vpc_v1.this.id
  subnet_id                  = opentelekomcloud_vpc_subnet_v1.this.id
  container_network_type     = "vpc-router"
  authentication_mode        = "rbac"
  multi_az                   = true
  eip                        = var.api_eip ? opentelekomcloud_vpc_eip_v1.api[0].publicip[0].ip_address : null
  api_access_trustlist       = var.api_eip ? var.operator_cidrs : null
  enable_deletion_protection = true
  delete_all_storage         = "false"
  labels                     = local.tags

  lifecycle {
    precondition {
      condition     = !var.api_eip || length(var.operator_cidrs) > 0
      error_message = "an API EIP needs operator_cidrs for the trust list."
    }
    precondition {
      condition     = var.key_pair != ""
      error_message = "layout cce needs key_pair for the nodes."
    }
  }
}

resource "opentelekomcloud_cce_node_pool_v3" "this" {
  count              = local.cce ? 1 : 0
  cluster_id         = opentelekomcloud_cce_cluster_v3.this[0].id
  name               = "${var.name}-pool"
  flavor             = var.node_flavor
  availability_zone  = "random"
  key_pair           = var.key_pair
  initial_node_count = var.nodes.min
  min_node_count     = var.nodes.min
  max_node_count     = var.nodes.max
  scale_enable       = true
  user_tags          = local.tags

  root_volume {
    size       = 50
    volumetype = "SSD"
    kms_id     = opentelekomcloud_kms_key_v1.this.id
  }
  data_volumes {
    size       = 100
    volumetype = "SSD"
    kms_id     = opentelekomcloud_kms_key_v1.this.id
  }
}

resource "kubernetes_storage_class_v1" "evs_kms" {
  count = local.cce ? 1 : 0
  metadata {
    name = "csi-disk-kms"
  }
  storage_provisioner    = "everest-csi-provisioner"
  reclaim_policy         = "Retain"
  volume_binding_mode    = "WaitForFirstConsumer"
  allow_volume_expansion = true
  parameters = {
    "csi.storage.k8s.io/csi-driver-name" = "disk.csi.everest.io"
    "csi.storage.k8s.io/fstype"          = "ext4"
    "everest.io/disk-volume-type"        = "SSD"
    "everest.io/crypt-key-id"            = opentelekomcloud_kms_key_v1.this.id
  }
  depends_on = [opentelekomcloud_cce_node_pool_v3.this]
}

module "trellis" {
  source = "../../modules/trellis-k8s"
  count  = local.cce ? 1 : 0

  mode          = var.mode
  public_host   = var.domain
  image_digest  = var.image_digest
  storage_class = kubernetes_storage_class_v1.evs_kms[0].metadata[0].name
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
      "kubernetes.io/elb.class" = "union"
      "kubernetes.io/elb.autocreate" = jsonencode({
        type                 = "public"
        bandwidth_name       = "${var.name}-elb"
        bandwidth_chargemode = "traffic"
        bandwidth_size       = 10
        bandwidth_sharetype  = "PER"
        eip_type             = "5_bgp"
      })
    }
  }
  cert_manager   = { install = true }
  cluster_issuer = { create = true, type = "acme", acme_email = var.acme_email }

  backup = {
    enabled     = true
    remote_type = "s3"
    bucket      = opentelekomcloud_obs_bucket.backups.bucket
    options     = { provider = "HuaweiOBS", endpoint = local.endpoint, region = var.region, no_check_bucket = "true" }
  }
  use_backup_credentials = true
  backup_credentials = {
    RCLONE_CONFIG_BACKUP_ACCESS_KEY_ID     = opentelekomcloud_identity_credential_v3.backup.access
    RCLONE_CONFIG_BACKUP_SECRET_ACCESS_KEY = opentelekomcloud_identity_credential_v3.backup.secret
  }

  depends_on = [opentelekomcloud_cce_node_pool_v3.this, opentelekomcloud_nat_snat_rule_v2.this]
}

# ---------------------------------------------------------------- single / ha: ECS
# Default rules deleted: nothing in, only what is listed below; egress HTTPS, HTTP and DNS for updates, image pulls,
# ACME and backups.
resource "opentelekomcloud_networking_secgroup_v2" "vm" {
  count                = length(local.vm_roles) > 0 ? 1 : 0
  name                 = var.name
  description          = "Trellis servers: 80 / 443 in"
  delete_default_rules = true
}

resource "opentelekomcloud_networking_secgroup_rule_v2" "vm" {
  for_each = length(local.vm_roles) > 0 ? {
    in-https  = { dir = "ingress", proto = "tcp", port = 443, remote = "0.0.0.0/0" }
    in-http3  = { dir = "ingress", proto = "udp", port = 443, remote = "0.0.0.0/0" }
    in-http   = { dir = "ingress", proto = "tcp", port = 80, remote = "0.0.0.0/0" }
    out-https = { dir = "egress", proto = "tcp", port = 443, remote = "0.0.0.0/0" }
    out-http  = { dir = "egress", proto = "tcp", port = 80, remote = "0.0.0.0/0" }
    out-dns   = { dir = "egress", proto = "udp", port = 53, remote = "0.0.0.0/0" }
    out-ntp   = { dir = "egress", proto = "udp", port = 123, remote = "0.0.0.0/0" }
  } : {}
  security_group_id = opentelekomcloud_networking_secgroup_v2.vm[0].id
  direction         = each.value.dir
  ethertype         = "IPv4"
  protocol          = each.value.proto
  port_range_min    = each.value.port
  port_range_max    = each.value.port
  remote_ip_prefix  = each.value.remote
  description       = each.key
}

module "cloudinit" {
  source   = "../../modules/trellis-vm-cloudinit"
  for_each = toset(local.vm_roles)

  role        = each.key
  domain      = var.domain
  image       = local.image
  acme_email  = var.acme_email
  data_device = "/dev/vdb"
  # the secret env travels in user data (README, "State"; CSMS through an ECS agency is the alternative)
  secrets_env = join("\n", compact([
    "TRELLIS_SYNC_TOKENS=${join(",", var.library_tokens)}",
    var.layout == "ha" ? "TRELLIS_SYNC_REPLICA_TOKEN=${var.replica_token}" : "",
    var.metrics_token != "" ? "TRELLIS_METRICS_TOKEN=${var.metrics_token}" : "",
    "RCLONE_CONFIG_BACKUP_ACCESS_KEY_ID=${opentelekomcloud_identity_credential_v3.backup.access}",
    "RCLONE_CONFIG_BACKUP_SECRET_ACCESS_KEY=${opentelekomcloud_identity_credential_v3.backup.secret}",
  ]))
  backup = {
    remote_type = "s3"
    bucket      = opentelekomcloud_obs_bucket.backups.bucket
    options     = { provider = "HuaweiOBS", endpoint = local.endpoint, region = var.region, env_auth = "false", acl = "private" }
  }
}

resource "opentelekomcloud_ecs_instance_v1" "vm" {
  for_each                    = toset(local.vm_roles)
  name                        = "${var.name}-${each.key}"
  image_id                    = var.server_image_id
  flavor                      = var.node_flavor
  vpc_id                      = opentelekomcloud_vpc_v1.this.id
  availability_zone           = local.vm_zone[each.key]
  key_name                    = var.key_pair
  security_groups             = [opentelekomcloud_networking_secgroup_v2.vm[0].id]
  system_disk_type            = "SSD"
  system_disk_size            = 20
  system_disk_kms_id          = opentelekomcloud_kms_key_v1.this.id
  delete_disks_on_termination = false
  auto_recovery               = true
  user_data                   = module.cloudinit[each.key].user_data
  tags                        = merge(local.tags, { trellis-role = each.key })

  nics {
    network_id = opentelekomcloud_vpc_subnet_v1.this.id
  }
  data_disks {
    type   = "SSD"
    size   = var.volume_gb
    kms_id = opentelekomcloud_kms_key_v1.this.id
  }

  lifecycle {
    ignore_changes = [user_data, image_id]
    precondition {
      condition     = var.server_image_id != "" && var.key_pair != "" && length(var.library_tokens) > 0 && (var.layout != "ha" || length(var.replica_token) >= 32)
      error_message = "single / ha need server_image_id, key_pair and library_tokens; ha needs a replica_token of 32+ characters."
    }
  }
  depends_on = [opentelekomcloud_nat_snat_rule_v2.this]
}

# The EIP starts on the primary (or the single server); scripts/promote.sh moves it, Terraform leaves it there.
resource "opentelekomcloud_vpc_eip_v1" "trellis" {
  count = length(local.vm_roles) > 0 ? 1 : 0
  publicip {
    type    = "5_bgp"
    port_id = opentelekomcloud_ecs_instance_v1.vm[local.vm_roles[0]].nics[0].port_id
  }
  bandwidth {
    name        = "${var.name}-trellis"
    size        = 50
    share_type  = "PER"
    charge_mode = "traffic"
  }
  tags = local.tags
  lifecycle {
    ignore_changes = [publicip[0].port_id]
  }
}
