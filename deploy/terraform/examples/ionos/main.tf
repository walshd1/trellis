# Trellis on IONOS Cloud: a virtual data center, then either Managed Kubernetes as a private cluster (nodes on a
# private LAN behind a NAT gateway IP, API limited to operator networks, the chart behind Traefik with Let's
# Encrypt via cert-manager) or servers running the hardened Compose setup (single, or an HA pair sharing a failover
# IP), with an ingress firewall on the public NIC and a private LAN for replication. Backups go to IONOS Object
# Storage with versioning, Object Lock (COMPLIANCE), SSE, public access blocked and a lifecycle rule.

locals {
  k8s      = var.layout == "k8s"
  vm_roles = var.layout == "single" ? ["single"] : var.layout == "ha" ? ["primary", "standby"] : []
  bucket   = "${var.name}-backups-${replace(var.location, "/", "-")}"
  endpoint = "https://s3.${var.s3_region}.ionoscloud.com"
  image    = "ghcr.io/walshd1/trellis-sync-server@${var.image_digest}"
}

resource "ionoscloud_datacenter" "this" {
  name                = var.name
  location            = var.location
  description         = "Trellis sync server"
  sec_auth_protection = false
}

# ---------------------------------------------------------------- backups: Object Storage
resource "ionoscloud_s3_bucket" "backups" {
  name                = local.bucket
  region              = var.s3_region
  object_lock_enabled = true
  force_destroy       = false
  tags                = { app = "trellis" }
}

resource "ionoscloud_s3_bucket_versioning" "backups" {
  bucket = ionoscloud_s3_bucket.backups.name
  versioning_configuration {
    status = "Enabled"
  }
}

resource "ionoscloud_s3_bucket_object_lock_configuration" "backups" {
  bucket              = ionoscloud_s3_bucket.backups.name
  object_lock_enabled = "Enabled"
  rule {
    default_retention {
      mode = "COMPLIANCE"
      days = var.backup_retention_days
    }
  }
  depends_on = [ionoscloud_s3_bucket_versioning.backups]
}

resource "ionoscloud_s3_bucket_server_side_encryption_configuration" "backups" {
  bucket = ionoscloud_s3_bucket.backups.name
  rule {
    apply_server_side_encryption_by_default {
      sse_algorithm = "AES256"
    }
  }
}

resource "ionoscloud_s3_bucket_public_access_block" "backups" {
  bucket                  = ionoscloud_s3_bucket.backups.name
  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

resource "ionoscloud_s3_bucket_lifecycle_configuration" "backups" {
  bucket = ionoscloud_s3_bucket.backups.name
  rule {
    id     = "expire-old-backups"
    status = "Enabled"
    filter {
      prefix = "trellis/"
    }
    expiration {
      days = var.backup_retention_days + 60
    }
    noncurrent_version_expiration {
      noncurrent_days = var.backup_retention_days + 1
    }
    abort_incomplete_multipart_upload {
      days_after_initiation = 2
    }
  }
}

# ---------------------------------------------------------------- k8s: private cluster
resource "ionoscloud_ipblock" "nat" {
  count    = local.k8s ? 1 : 0
  name     = "${var.name}-nat"
  location = var.location
  size     = 1
}

resource "ionoscloud_lan" "nodes" {
  count         = local.k8s ? 1 : 0
  datacenter_id = ionoscloud_datacenter.this.id
  name          = "${var.name}-nodes"
  public        = false
}

resource "ionoscloud_k8s_cluster" "this" {
  count                 = local.k8s ? 1 : 0
  name                  = var.name
  k8s_version           = var.k8s_version
  location              = var.location
  public                = false
  nat_gateway_ip        = ionoscloud_ipblock.nat[0].ips[0]
  node_subnet           = var.private_cidr
  api_subnet_allow_list = var.operator_cidrs
  maintenance_window {
    day_of_the_week = "Sunday"
    time            = "03:00:00Z"
  }
  lifecycle {
    precondition {
      condition     = length(var.operator_cidrs) > 0
      error_message = "layout k8s needs operator_cidrs for the API allow list."
    }
  }
}

resource "ionoscloud_k8s_node_pool" "this" {
  count             = local.k8s ? 1 : 0
  name              = "${var.name}-pool"
  k8s_cluster_id    = ionoscloud_k8s_cluster.this[0].id
  datacenter_id     = ionoscloud_datacenter.this.id
  k8s_version       = var.k8s_version
  availability_zone = "AUTO"
  cores_count       = var.size.cores
  ram_size          = var.size.ram_mb
  storage_size      = var.size.storage_gb
  storage_type      = "SSD"
  node_count        = var.nodes.min
  auto_scaling {
    min_node_count = var.nodes.min
    max_node_count = var.nodes.max
  }
  lans {
    id   = tonumber(ionoscloud_lan.nodes[0].id)
    dhcp = true
  }
  maintenance_window {
    day_of_the_week = "Sunday"
    time            = "04:00:00Z"
  }
}

module "trellis" {
  source = "../../modules/trellis-k8s"
  count  = local.k8s ? 1 : 0

  mode          = var.mode
  public_host   = var.domain
  image_digest  = var.image_digest
  storage_class = "ionos-enterprise-ssd"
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
  ingress_controller = { install = true }
  cert_manager       = { install = true }
  cluster_issuer     = { create = true, type = "acme", acme_email = var.acme_email }

  backup = {
    enabled     = true
    remote_type = "s3"
    bucket      = ionoscloud_s3_bucket.backups.name
    options     = { provider = "IONOS", endpoint = local.endpoint, region = var.s3_region, no_check_bucket = "true" }
  }
  use_backup_credentials = true
  backup_credentials = {
    RCLONE_CONFIG_BACKUP_ACCESS_KEY_ID     = var.backup_access_key
    RCLONE_CONFIG_BACKUP_SECRET_ACCESS_KEY = var.backup_secret_key
  }

  depends_on = [ionoscloud_k8s_node_pool.this]
}

# ---------------------------------------------------------------- single / ha: servers
resource "ionoscloud_lan" "public" {
  count         = length(local.vm_roles) > 0 ? 1 : 0
  datacenter_id = ionoscloud_datacenter.this.id
  name          = "${var.name}-public"
  public        = true
}

resource "ionoscloud_lan" "private" {
  count         = length(local.vm_roles) > 0 ? 1 : 0
  datacenter_id = ionoscloud_datacenter.this.id
  name          = "${var.name}-private"
  public        = false
}

# one service IP (shared by the HA pair through IP failover) plus one own address per server
resource "ionoscloud_ipblock" "vm" {
  count    = length(local.vm_roles) > 0 ? 1 : 0
  name     = var.name
  location = var.location
  size     = 1 + length(local.vm_roles)
}

module "cloudinit" {
  source   = "../../modules/trellis-vm-cloudinit"
  for_each = toset(local.vm_roles)

  role        = each.key
  domain      = var.domain
  image       = local.image
  acme_email  = var.acme_email
  data_device = "/dev/vdb"
  # no instance identity to read a secret store with: the secret env travels in user data (README, "State")
  secrets_env = join("\n", compact([
    "TRELLIS_SYNC_TOKENS=${join(",", var.library_tokens)}",
    var.layout == "ha" ? "TRELLIS_SYNC_REPLICA_TOKEN=${var.replica_token}" : "",
    var.metrics_token != "" ? "TRELLIS_METRICS_TOKEN=${var.metrics_token}" : "",
    "RCLONE_CONFIG_BACKUP_ACCESS_KEY_ID=${var.backup_access_key}",
    "RCLONE_CONFIG_BACKUP_SECRET_ACCESS_KEY=${var.backup_secret_key}",
  ]))
  backup = {
    remote_type = "s3"
    bucket      = ionoscloud_s3_bucket.backups.name
    options     = { provider = "IONOS", endpoint = local.endpoint, region = var.s3_region, env_auth = "false", acl = "private" }
  }
}

resource "ionoscloud_server" "vm" {
  for_each          = toset(local.vm_roles)
  name              = "${var.name}-${each.key}"
  datacenter_id     = ionoscloud_datacenter.this.id
  cores             = var.size.cores
  ram               = var.size.ram_mb
  availability_zone = each.key == "standby" ? "ZONE_2" : "ZONE_1"
  image_name        = var.server_image
  type              = "ENTERPRISE"

  volume {
    name      = "${var.name}-${each.key}-boot"
    size      = 20
    disk_type = "SSD Standard"
    user_data = base64encode(module.cloudinit[each.key].user_data)
  }

  # Public NIC with the ingress firewall on: everything not listed below is dropped.
  nic {
    name            = "public"
    lan             = tonumber(ionoscloud_lan.public[0].id)
    dhcp            = true
    firewall_active = true
    firewall_type   = "INGRESS"
    # own address + the service address (IP failover needs it on every NIC of the group)
    ips = [ionoscloud_ipblock.vm[0].ips[index(local.vm_roles, each.key) + 1], ionoscloud_ipblock.vm[0].ips[0]]
    dynamic "firewall" {
      for_each = { https = ["TCP", 443], http3 = ["UDP", 443], http = ["TCP", 80] }
      content {
        name             = firewall.key
        protocol         = firewall.value[0]
        port_range_start = firewall.value[1]
        port_range_end   = firewall.value[1]
      }
    }
  }

  lifecycle {
    ignore_changes = [volume[0].user_data, image_name, nic[0].ips]
    precondition {
      condition     = length(var.library_tokens) > 0 && (var.layout != "ha" || length(var.replica_token) >= 32)
      error_message = "single / ha need library_tokens; ha needs a replica_token of 32+ characters."
    }
  }
}

resource "ionoscloud_nic" "private" {
  for_each        = toset(local.vm_roles)
  datacenter_id   = ionoscloud_datacenter.this.id
  server_id       = ionoscloud_server.vm[each.key].id
  lan             = tonumber(ionoscloud_lan.private[0].id)
  name            = "private"
  dhcp            = true
  firewall_active = false
}

resource "ionoscloud_volume" "data" {
  for_each          = toset(local.vm_roles)
  datacenter_id     = ionoscloud_datacenter.this.id
  server_id         = ionoscloud_server.vm[each.key].id
  name              = "${var.name}-${each.key}-data"
  size              = var.volume_gb
  disk_type         = "SSD Premium"
  bus               = "VIRTIO"
  availability_zone = "AUTO"
  licence_type      = "OTHER"
}

# HA: the service IP fails over between the two public NICs; it starts on the primary, scripts/promote.sh moves it.
resource "ionoscloud_ipfailover" "trellis" {
  count         = var.layout == "ha" ? 1 : 0
  datacenter_id = ionoscloud_datacenter.this.id
  lan_id        = ionoscloud_lan.public[0].id
  ip            = ionoscloud_ipblock.vm[0].ips[0]
  nicuuid       = ionoscloud_server.vm["primary"].primary_nic
  lifecycle {
    ignore_changes = [nicuuid]
  }
}
