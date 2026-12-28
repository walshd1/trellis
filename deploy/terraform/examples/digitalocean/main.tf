# Trellis on DigitalOcean: a VPC, then either DOKS (HA control plane behind a control-plane firewall, the chart
# behind Traefik on a DigitalOcean load balancer, Let's Encrypt via cert-manager) or Droplets running the hardened
# Compose setup (single, or an HA pair with a reserved IP). Backups go to a versioned Spaces bucket with a
# lifecycle, through a Spaces key that may only read and write that bucket.

locals {
  doks     = var.layout == "doks"
  vm_roles = var.layout == "single" ? ["single"] : var.layout == "ha" ? ["primary", "standby"] : []
  bucket   = "${var.name}-backups-${var.region}"
  endpoint = "https://${var.region}.digitaloceanspaces.com"
  image    = "ghcr.io/walshd1/trellis-sync-server@${var.image_digest}"
  tags     = ["trellis", "terraform"]
}

resource "digitalocean_vpc" "this" {
  name     = var.name
  region   = var.region
  ip_range = var.vpc_cidr
}

# ---------------------------------------------------------------- backups: Spaces
# Spaces encrypts at rest with DigitalOcean's keys and has no Object Lock: versioning keeps overwritten and deleted
# backups for the noncurrent window, and the key below cannot touch other buckets.
resource "digitalocean_spaces_bucket" "backups" {
  name   = local.bucket
  region = var.region
  acl    = "private"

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
      days = var.backup_retention_days + 1
    }
  }
}

# The secret key lands in state (README, "State").
resource "digitalocean_spaces_key" "backup" {
  name = "${var.name}-backup"
  grant {
    bucket     = digitalocean_spaces_bucket.backups.name
    permission = "readwrite"
  }
}

# ---------------------------------------------------------------- doks
resource "digitalocean_kubernetes_cluster" "this" {
  count                            = local.doks ? 1 : 0
  name                             = var.name
  region                           = var.region
  version                          = var.kube_version
  vpc_uuid                         = digitalocean_vpc.this.id
  ha                               = true
  auto_upgrade                     = true
  surge_upgrade                    = true
  destroy_all_associated_resources = false
  tags                             = local.tags

  control_plane_firewall {
    enabled           = true
    allowed_addresses = var.operator_cidrs
  }
  maintenance_policy {
    day        = "sunday"
    start_time = "03:00"
  }
  node_pool {
    name       = "${var.name}-pool"
    size       = var.node_size
    auto_scale = true
    min_nodes  = var.nodes.min
    max_nodes  = var.nodes.max
    tags       = local.tags
  }
  lifecycle {
    precondition {
      condition     = length(var.operator_cidrs) > 0
      error_message = "layout doks needs operator_cidrs for the control-plane firewall."
    }
  }
}

module "trellis" {
  source = "../../modules/trellis-k8s"
  count  = local.doks ? 1 : 0

  mode          = var.mode
  public_host   = var.domain
  image_digest  = var.image_digest
  storage_class = "do-block-storage-retain"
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
      "service.beta.kubernetes.io/do-loadbalancer-name"                             = var.name
      "service.beta.kubernetes.io/do-loadbalancer-size-unit"                        = "1"
      "service.beta.kubernetes.io/do-loadbalancer-disable-lets-encrypt-dns-records" = "true"
    }
  }
  cert_manager   = { install = true }
  cluster_issuer = { create = true, type = "acme", acme_email = var.acme_email }

  backup = {
    enabled     = true
    remote_type = "s3"
    bucket      = digitalocean_spaces_bucket.backups.name
    options     = { provider = "DigitalOcean", endpoint = local.endpoint, no_check_bucket = "true" }
  }
  use_backup_credentials = true
  backup_credentials = {
    RCLONE_CONFIG_BACKUP_ACCESS_KEY_ID     = digitalocean_spaces_key.backup.access_key
    RCLONE_CONFIG_BACKUP_SECRET_ACCESS_KEY = digitalocean_spaces_key.backup.secret_key
  }

  depends_on = [digitalocean_kubernetes_cluster.this]
}

# ---------------------------------------------------------------- single / ha: Droplets
resource "digitalocean_volume" "data" {
  for_each                = toset(local.vm_roles)
  name                    = "${var.name}-${each.key}-data"
  region                  = var.region
  size                    = var.volume_gb
  initial_filesystem_type = "ext4"
  description             = "Trellis data (${each.key})"
  tags                    = local.tags
}

module "cloudinit" {
  source   = "../../modules/trellis-vm-cloudinit"
  for_each = toset(local.vm_roles)

  role                = each.key
  domain              = var.domain
  image               = local.image
  acme_email          = var.acme_email
  ssh_authorized_keys = []
  data_device         = "/dev/disk/by-id/scsi-0DO_Volume_${var.name}-${each.key}-data"
  # no secret manager on DigitalOcean: the secret env travels in user data (README, "State")
  secrets_env = join("\n", compact([
    "TRELLIS_SYNC_TOKENS=${join(",", var.library_tokens)}",
    var.layout == "ha" ? "TRELLIS_SYNC_REPLICA_TOKEN=${var.replica_token}" : "",
    var.metrics_token != "" ? "TRELLIS_METRICS_TOKEN=${var.metrics_token}" : "",
    "RCLONE_CONFIG_BACKUP_ACCESS_KEY_ID=${digitalocean_spaces_key.backup.access_key}",
    "RCLONE_CONFIG_BACKUP_SECRET_ACCESS_KEY=${digitalocean_spaces_key.backup.secret_key}",
    var.backup_crypt_password != "" ? "RCLONE_CONFIG_BACKUPCRYPT_PASSWORD=${var.backup_crypt_password}" : "",
  ]))
  backup = {
    remote_type = "s3"
    bucket      = digitalocean_spaces_bucket.backups.name
    encrypt     = var.backup_crypt_password != ""
    options     = { provider = "DigitalOcean", endpoint = local.endpoint, env_auth = "false", acl = "private" }
  }
}

resource "digitalocean_droplet" "vm" {
  for_each      = toset(local.vm_roles)
  name          = "${var.name}-${each.key}"
  region        = var.region
  size          = var.node_size
  image         = "ubuntu-24-04-x64"
  vpc_uuid      = digitalocean_vpc.this.id
  ipv6          = true
  monitoring    = true
  droplet_agent = false
  ssh_keys      = var.ssh_keys
  volume_ids    = [digitalocean_volume.data[each.key].id]
  user_data     = module.cloudinit[each.key].user_data
  tags          = concat(local.tags, ["trellis-${each.key}"])

  lifecycle {
    ignore_changes = [user_data, image]
    precondition {
      condition     = length(var.library_tokens) > 0 && (var.layout != "ha" || length(var.replica_token) >= 32)
      error_message = "single / ha need library_tokens; ha needs a replica_token of 32+ characters."
    }
  }
}

# Cloud firewall: everything inbound is dropped except the rules listed; SSH only from operator networks and only
# when SSH keys are set. The VPC is not filtered between Droplets (replication).
resource "digitalocean_firewall" "vm" {
  count       = length(local.vm_roles) > 0 ? 1 : 0
  name        = var.name
  droplet_ids = [for d in digitalocean_droplet.vm : d.id]

  inbound_rule {
    protocol         = "tcp"
    port_range       = "443"
    source_addresses = ["0.0.0.0/0", "::/0"]
  }
  inbound_rule {
    protocol         = "udp"
    port_range       = "443"
    source_addresses = ["0.0.0.0/0", "::/0"]
  }
  inbound_rule {
    protocol         = "tcp"
    port_range       = "80"
    source_addresses = ["0.0.0.0/0", "::/0"]
  }
  dynamic "inbound_rule" {
    for_each = length(var.ssh_keys) > 0 && length(var.operator_cidrs) > 0 ? [1] : []
    content {
      protocol         = "tcp"
      port_range       = "22"
      source_addresses = var.operator_cidrs
    }
  }
  inbound_rule {
    protocol         = "tcp"
    port_range       = "1-65535"
    source_addresses = [var.vpc_cidr]
  }
  outbound_rule {
    protocol              = "tcp"
    port_range            = "1-65535"
    destination_addresses = ["0.0.0.0/0", "::/0"]
  }
  outbound_rule {
    protocol              = "udp"
    port_range            = "53"
    destination_addresses = ["0.0.0.0/0", "::/0"]
  }
  outbound_rule {
    protocol              = "udp"
    port_range            = "123"
    destination_addresses = ["0.0.0.0/0", "::/0"]
  }
}

resource "digitalocean_reserved_ip" "trellis" {
  count  = var.layout == "ha" ? 1 : 0
  region = var.region
}

# Starts on the primary; scripts/promote.sh moves it, Terraform leaves it where it is.
resource "digitalocean_reserved_ip_assignment" "trellis" {
  count      = var.layout == "ha" ? 1 : 0
  ip_address = digitalocean_reserved_ip.trellis[0].ip_address
  droplet_id = digitalocean_droplet.vm["primary"].id
  lifecycle {
    ignore_changes = [droplet_id]
  }
}
