# Trellis on STACKIT: either SKE (STACKIT Kubernetes Engine: nodes without public addresses, the API behind the ACL
# extension, the chart behind Traefik on a STACKIT load balancer, Let's Encrypt via cert-manager) or servers running
# the hardened Compose setup on a private network (single, or an HA pair with a public IP moved on promote; data
# volumes optionally encrypted with a KMS key). Backups go to an Object Storage bucket with Object Lock and a
# COMPLIANCE default retention, through a credentials group of their own.

locals {
  ske      = var.layout == "ske"
  vm_roles = var.layout == "single" ? ["single"] : var.layout == "ha" ? ["primary", "standby"] : []
  vm_zone  = { for i, r in local.vm_roles : r => var.availability_zones[i % length(var.availability_zones)] }
  bucket   = "${var.name}-backups-${substr(var.project_id, 0, 8)}"
  endpoint = "https://object.storage.${var.region}.onstackit.cloud"
  image    = "ghcr.io/walshd1/trellis-sync-server@${var.image_digest}"
  labels   = { app = "trellis", managed-by = "terraform" }
  cmk      = var.volume_kms_service_account != ""
}

# ---------------------------------------------------------------- backups: Object Storage
# Object Lock needs the project's compliance lock first; the bucket's default retention then makes every new object
# immutable for backup_retention_days (COMPLIANCE: nobody can shorten it). STACKIT Object Storage has no lifecycle
# API in the provider: expired versions are removed with an S3 lifecycle rule (README).
resource "stackit_objectstorage_compliance_lock" "this" {
  project_id = var.project_id
}

resource "stackit_objectstorage_bucket" "backups" {
  project_id  = var.project_id
  name        = local.bucket
  object_lock = true
  depends_on  = [stackit_objectstorage_compliance_lock.this]
}

resource "stackit_objectstorage_default_retention" "backups" {
  project_id  = var.project_id
  bucket_name = stackit_objectstorage_bucket.backups.name
  mode        = "COMPLIANCE"
  days        = var.backup_retention_days
}

resource "stackit_objectstorage_credentials_group" "backup" {
  project_id = var.project_id
  name       = "${var.name}-backup"
  depends_on = [stackit_objectstorage_bucket.backups]
}

# The secret key lands in state (README, "State"); rotate with rotate_when_changed.
resource "stackit_objectstorage_credential" "backup" {
  project_id           = var.project_id
  credentials_group_id = stackit_objectstorage_credentials_group.backup.credentials_group_id
  rotate_when_changed  = { revision = "1" }
}

# ---------------------------------------------------------------- ske
resource "stackit_ske_cluster" "this" {
  count                  = local.ske ? 1 : 0
  project_id             = var.project_id
  name                   = var.name
  kubernetes_version_min = var.kubernetes_version_min

  node_pools = [{
    name               = "pool"
    machine_type       = var.machine_type
    availability_zones = var.availability_zones
    minimum            = var.nodes.min
    maximum            = var.nodes.max
    max_surge          = 1
    max_unavailable    = 0
    volume_size        = 40
    labels             = local.labels
  }]

  extensions = {
    acl = { enabled = true, allowed_cidrs = var.operator_cidrs }
  }
  maintenance = {
    enable_kubernetes_version_updates    = true
    enable_machine_image_version_updates = true
    start                                = "01:00:00Z"
    end                                  = "03:00:00Z"
  }

  lifecycle {
    precondition {
      condition     = length(var.operator_cidrs) > 0
      error_message = "layout ske needs operator_cidrs for the API ACL."
    }
  }
}

resource "stackit_ske_kubeconfig" "this" {
  count          = local.ske ? 1 : 0
  project_id     = var.project_id
  cluster_name   = stackit_ske_cluster.this[0].name
  expiration     = 7200
  refresh        = true
  refresh_before = 3600
}

module "trellis" {
  source = "../../modules/trellis-k8s"
  count  = local.ske ? 1 : 0

  mode          = var.mode
  public_host   = var.domain
  image_digest  = var.image_digest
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
    bucket      = stackit_objectstorage_bucket.backups.name
    options     = { provider = "Other", endpoint = local.endpoint, region = var.region, no_check_bucket = "true" }
  }
  use_backup_credentials = true
  backup_credentials = {
    RCLONE_CONFIG_BACKUP_ACCESS_KEY_ID     = stackit_objectstorage_credential.backup.access_key
    RCLONE_CONFIG_BACKUP_SECRET_ACCESS_KEY = stackit_objectstorage_credential.backup.secret_access_key
  }

  depends_on = [stackit_ske_kubeconfig.this]
}

# ---------------------------------------------------------------- single / ha: servers
resource "stackit_network" "this" {
  count              = length(local.vm_roles) > 0 ? 1 : 0
  project_id         = var.project_id
  name               = var.name
  ipv4_prefix_length = 24
  labels             = local.labels
}

# Stateful: inbound is denied unless a rule allows it; only HTTPS, HTTP/3, HTTP (ACME, redirect) and the private
# network (replication). No SSH rule: use the server console.
resource "stackit_security_group" "vm" {
  count      = length(local.vm_roles) > 0 ? 1 : 0
  project_id = var.project_id
  name       = var.name
  stateful   = true
  labels     = local.labels
}

resource "stackit_security_group_rule" "in" {
  for_each = length(local.vm_roles) > 0 ? {
    https = { proto = "tcp", port = 443, range = "0.0.0.0/0" }
    http3 = { proto = "udp", port = 443, range = "0.0.0.0/0" }
    http  = { proto = "tcp", port = 80, range = "0.0.0.0/0" }
  } : {}
  project_id        = var.project_id
  security_group_id = stackit_security_group.vm[0].security_group_id
  direction         = "ingress"
  description       = each.key
  ip_range          = each.value.range
  protocol          = { name = each.value.proto }
  port_range        = { min = each.value.port, max = each.value.port }
}

resource "stackit_security_group_rule" "private" {
  count                    = length(local.vm_roles) > 0 ? 1 : 0
  project_id               = var.project_id
  security_group_id        = stackit_security_group.vm[0].security_group_id
  direction                = "ingress"
  description              = "replication between the servers"
  remote_security_group_id = stackit_security_group.vm[0].security_group_id
  protocol                 = { name = "tcp" }
  port_range               = { min = 443, max = 443 }
}

resource "stackit_network_interface" "vm" {
  for_each           = toset(local.vm_roles)
  project_id         = var.project_id
  network_id         = stackit_network.this[0].network_id
  name               = "${var.name}-${each.key}"
  security           = true
  security_group_ids = [stackit_security_group.vm[0].security_group_id]
  labels             = local.labels
}

resource "stackit_kms_keyring" "this" {
  count        = local.cmk ? 1 : 0
  project_id   = var.project_id
  display_name = var.name
  description  = "Trellis data volumes"
}

resource "stackit_kms_key" "data" {
  count        = local.cmk ? 1 : 0
  project_id   = var.project_id
  keyring_id   = stackit_kms_keyring.this[0].keyring_id
  display_name = "${var.name}-data"
  algorithm    = "aes_256_gcm"
  purpose      = "symmetric_encrypt_decrypt"
  protection   = "software"
}

resource "stackit_volume" "data" {
  for_each          = toset(local.vm_roles)
  project_id        = var.project_id
  name              = "${var.name}-${each.key}-data"
  availability_zone = local.vm_zone[each.key]
  size              = var.volume_gb
  performance_class = "storage_premium_perf2"
  labels            = local.labels
  encryption_parameters = local.cmk ? {
    kek_keyring_id  = stackit_kms_keyring.this[0].keyring_id
    kek_key_id      = stackit_kms_key.data[0].key_id
    kek_key_version = 1
    service_account = var.volume_kms_service_account
  } : null
}

module "cloudinit" {
  source   = "../../modules/trellis-vm-cloudinit"
  for_each = toset(local.vm_roles)

  role        = each.key
  domain      = var.domain
  image       = local.image
  acme_email  = var.acme_email
  data_device = "/dev/disk/by-id/virtio-${substr(stackit_volume.data[each.key].volume_id, 0, 20)}"
  secrets_env = join("\n", compact([
    "TRELLIS_SYNC_TOKENS=${join(",", var.library_tokens)}",
    var.layout == "ha" ? "TRELLIS_SYNC_REPLICA_TOKEN=${var.replica_token}" : "",
    var.metrics_token != "" ? "TRELLIS_METRICS_TOKEN=${var.metrics_token}" : "",
    "RCLONE_CONFIG_BACKUP_ACCESS_KEY_ID=${stackit_objectstorage_credential.backup.access_key}",
    "RCLONE_CONFIG_BACKUP_SECRET_ACCESS_KEY=${stackit_objectstorage_credential.backup.secret_access_key}",
    var.backup_crypt_password != "" ? "RCLONE_CONFIG_BACKUPCRYPT_PASSWORD=${var.backup_crypt_password}" : "",
  ]))
  backup = {
    remote_type = "s3"
    bucket      = stackit_objectstorage_bucket.backups.name
    encrypt     = var.backup_crypt_password != ""
    options     = { provider = "Other", endpoint = local.endpoint, region = var.region, env_auth = "false", acl = "private" }
  }
}

resource "stackit_server" "vm" {
  for_each           = toset(local.vm_roles)
  project_id         = var.project_id
  name               = "${var.name}-${each.key}"
  machine_type       = var.machine_type
  availability_zone  = local.vm_zone[each.key]
  network_interfaces = [stackit_network_interface.vm[each.key].network_interface_id]
  user_data          = module.cloudinit[each.key].user_data
  labels             = merge(local.labels, { trellis-role = each.key })
  boot_volume = {
    source_type           = "image"
    source_id             = var.server_image_id
    size                  = 20
    delete_on_termination = true
  }
  lifecycle {
    ignore_changes = [user_data, boot_volume]
    precondition {
      condition     = var.server_image_id != "" && length(var.library_tokens) > 0 && (var.layout != "ha" || length(var.replica_token) >= 32)
      error_message = "single / ha need server_image_id and library_tokens; ha needs a replica_token of 32+ characters."
    }
  }
}

resource "stackit_server_volume_attach" "data" {
  for_each   = toset(local.vm_roles)
  project_id = var.project_id
  server_id  = stackit_server.vm[each.key].server_id
  volume_id  = stackit_volume.data[each.key].volume_id
}

# The public IP starts on the primary (or the single server); scripts/promote.sh moves it, Terraform leaves it.
resource "stackit_public_ip" "trellis" {
  count                = length(local.vm_roles) > 0 ? 1 : 0
  project_id           = var.project_id
  network_interface_id = stackit_network_interface.vm[local.vm_roles[0]].network_interface_id
  labels               = local.labels
  lifecycle {
    ignore_changes = [network_interface_id]
  }
}

# The standby needs outbound access (image pulls, backups) before it holds the service address: an egress-only IP
# (the security group still only admits 80 / 443).
resource "stackit_public_ip" "standby_egress" {
  count                = var.layout == "ha" ? 1 : 0
  project_id           = var.project_id
  network_interface_id = stackit_network_interface.vm["standby"].network_interface_id
  labels               = merge(local.labels, { purpose = "egress" })
}
