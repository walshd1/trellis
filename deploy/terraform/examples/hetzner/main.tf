# Trellis on Hetzner Cloud: servers on a private network with a deny-by-default firewall, volumes for the data,
# a floating IP for failover (ha), or a three-node k3s cluster behind a load balancer (k3s), and backups to Hetzner
# Object Storage (S3, versioning + Object Lock on the bucket, optional client-side encryption).

locals {
  vm_roles  = var.layout == "single" ? ["single"] : var.layout == "ha" ? ["primary", "standby"] : []
  k3s_nodes = var.layout == "k3s" ? ["k3s-1", "k3s-2", "k3s-3"] : []
  subnet    = cidrsubnet(var.network_cidr, 8, 1)
  # private addresses: VMs from .10, k3s nodes from .20
  ip = merge(
    { for i, r in local.vm_roles : r => cidrhost(local.subnet, 10 + i) },
    { for i, n in local.k3s_nodes : n => cidrhost(local.subnet, 20 + i) }
  )
  endpoint = var.backup.endpoint != "" ? var.backup.endpoint : "https://${var.location}.your-objectstorage.com"
  labels   = { app = "trellis", managed-by = "terraform" }
}

resource "hcloud_network" "this" {
  name     = var.name
  ip_range = var.network_cidr
  labels   = local.labels
}

resource "hcloud_network_subnet" "this" {
  network_id   = hcloud_network.this.id
  type         = "cloud"
  network_zone = var.location == "ash" ? "us-east" : var.location == "hil" ? "us-west" : var.location == "sin" ? "ap-southeast" : "eu-central"
  ip_range     = local.subnet
}

# Inbound is denied except the rules below (Hetzner firewalls drop unmatched inbound traffic); the private network
# is not filtered, so replication and k3s traffic stay on it.
resource "hcloud_firewall" "this" {
  name   = var.name
  labels = local.labels

  rule {
    description = "HTTPS"
    direction   = "in"
    protocol    = "tcp"
    port        = "443"
    source_ips  = var.client_cidrs
  }
  rule {
    description = "HTTP/3"
    direction   = "in"
    protocol    = "udp"
    port        = "443"
    source_ips  = var.client_cidrs
  }
  rule {
    description = "ACME HTTP-01 and redirect"
    direction   = "in"
    protocol    = "tcp"
    port        = "80"
    source_ips  = var.client_cidrs
  }
  dynamic "rule" {
    for_each = length(var.admin_cidrs) > 0 ? ["22", "6443"] : []
    content {
      description = rule.value == "22" ? "SSH from admin networks" : "k3s API from admin networks"
      direction   = "in"
      protocol    = "tcp"
      port        = rule.value
      source_ips  = var.admin_cidrs
    }
  }
}

resource "hcloud_placement_group" "this" {
  name   = var.name
  type   = "spread"
  labels = local.labels
}

# ---------------------------------------------------------------- single / ha: Compose servers
resource "hcloud_volume" "data" {
  for_each          = toset(local.vm_roles)
  name              = "${var.name}-${each.key}-data"
  size              = var.volume_gb
  location          = var.location
  delete_protection = true
  labels            = local.labels
}

module "cloudinit" {
  source   = "../../modules/trellis-vm-cloudinit"
  for_each = toset(local.vm_roles)

  role                = each.key
  domain              = var.domain
  image               = var.image
  acme_email          = var.acme_email
  ssh_authorized_keys = var.ssh_public_keys
  data_device         = "/dev/disk/by-id/scsi-0HC_Volume_${hcloud_volume.data[each.key].id}"
  # both halves of an HA pair carry the floating IP on eth0, so it works wherever promote.sh assigns it
  extra_runcmd = var.layout == "ha" ? [
    "printf 'network:\\n  version: 2\\n  ethernets:\\n    eth0:\\n      addresses:\\n        - %s/32\\n' '${hcloud_floating_ip.trellis[0].ip_address}' > /etc/netplan/60-floating-ip.yaml && chmod 600 /etc/netplan/60-floating-ip.yaml && netplan apply",
  ] : []
  # no secret manager or instance identity on Hetzner: the secret env travels in user data (README, "State")
  secrets_env = join("\n", compact([
    "TRELLIS_SYNC_TOKENS=${join(",", var.library_tokens)}",
    var.layout == "ha" ? "TRELLIS_SYNC_REPLICA_TOKEN=${var.replica_token}" : "",
    "RCLONE_CONFIG_BACKUP_ACCESS_KEY_ID=${var.backup_access_key}",
    "RCLONE_CONFIG_BACKUP_SECRET_ACCESS_KEY=${var.backup_secret_key}",
    var.backup_crypt_password != "" ? "RCLONE_CONFIG_BACKUPCRYPT_PASSWORD=${var.backup_crypt_password}" : "",
  ]))
  backup = {
    remote_type = "s3"
    bucket      = var.backup.bucket
    encrypt     = var.backup_crypt_password != ""
    options     = { provider = "Other", endpoint = local.endpoint, env_auth = "false", acl = "private" }
  }
}

resource "hcloud_server" "vm" {
  for_each           = toset(local.vm_roles)
  name               = "${var.name}-${each.key}"
  server_type        = var.server_type
  image              = "ubuntu-24.04"
  location           = var.location
  placement_group_id = hcloud_placement_group.this.id
  firewall_ids       = [hcloud_firewall.this.id]
  user_data          = module.cloudinit[each.key].user_data
  delete_protection  = true
  rebuild_protection = true
  labels             = merge(local.labels, { trellis-role = each.key })

  public_net {
    ipv4_enabled = true
    ipv6_enabled = true
  }
  network {
    network_id = hcloud_network.this.id
    ip         = local.ip[each.key]
  }
  lifecycle {
    ignore_changes = [user_data, image]
    precondition {
      condition     = length(var.library_tokens) > 0 && (var.layout != "ha" || length(var.replica_token) >= 32)
      error_message = "single / ha need library_tokens; ha needs a replica_token of 32+ characters."
    }
  }
  depends_on = [hcloud_network_subnet.this]
}

resource "hcloud_volume_attachment" "data" {
  for_each  = toset(local.vm_roles)
  volume_id = hcloud_volume.data[each.key].id
  server_id = hcloud_server.vm[each.key].id
  automount = false
}

resource "hcloud_floating_ip" "trellis" {
  count             = var.layout == "ha" ? 1 : 0
  name              = var.name
  type              = "ipv4"
  home_location     = var.location
  delete_protection = true
  labels            = local.labels
}

# Starts on the primary; scripts/promote.sh moves it, Terraform leaves it where it is.
resource "hcloud_floating_ip_assignment" "trellis" {
  count          = var.layout == "ha" ? 1 : 0
  floating_ip_id = hcloud_floating_ip.trellis[0].id
  server_id      = hcloud_server.vm["primary"].id
  lifecycle {
    ignore_changes = [server_id]
  }
}

# ---------------------------------------------------------------- k3s: three servers behind a load balancer
module "k3s" {
  source   = "../../modules/k3s-cloudinit"
  for_each = toset(local.k3s_nodes)

  role                = "server"
  k3s_version         = var.k3s_version
  token               = var.k3s_token
  server_url          = each.key == "k3s-1" ? "" : "https://${local.ip["k3s-1"]}:6443"
  private_interface   = "enp7s0"
  tls_san             = [local.ip[each.key], hcloud_load_balancer.k3s[0].ipv4]
  ssh_authorized_keys = var.ssh_public_keys
}

resource "hcloud_server" "k3s" {
  for_each           = toset(local.k3s_nodes)
  name               = "${var.name}-${each.key}"
  server_type        = var.server_type
  image              = "ubuntu-24.04"
  location           = var.location
  placement_group_id = hcloud_placement_group.this.id
  firewall_ids       = [hcloud_firewall.this.id]
  user_data          = module.k3s[each.key].user_data
  delete_protection  = true
  rebuild_protection = true
  labels             = merge(local.labels, { trellis-role = "k3s" })
  public_net {
    ipv4_enabled = true
    ipv6_enabled = true
  }
  network {
    network_id = hcloud_network.this.id
    ip         = local.ip[each.key]
  }
  lifecycle {
    ignore_changes = [user_data, image]
  }
  depends_on = [hcloud_network_subnet.this]
}

resource "hcloud_load_balancer" "k3s" {
  count              = var.layout == "k3s" ? 1 : 0
  name               = var.name
  load_balancer_type = "lb11"
  location           = var.location
  delete_protection  = true
  labels             = local.labels
}

resource "hcloud_load_balancer_network" "k3s" {
  count            = var.layout == "k3s" ? 1 : 0
  load_balancer_id = hcloud_load_balancer.k3s[0].id
  network_id       = hcloud_network.this.id
  ip               = cidrhost(local.subnet, 5)
  depends_on       = [hcloud_network_subnet.this]
}

resource "hcloud_load_balancer_target" "k3s" {
  for_each         = toset(local.k3s_nodes)
  type             = "server"
  load_balancer_id = hcloud_load_balancer.k3s[0].id
  server_id        = hcloud_server.k3s[each.key].id
  use_private_ip   = true
  depends_on       = [hcloud_load_balancer_network.k3s]
}

# TCP pass-through to Traefik's node ports (modules/trellis-k8s ingress_controller.node_ports): TLS ends in the
# cluster with cert-manager certificates, so the load balancer never sees plaintext.
resource "hcloud_load_balancer_service" "k3s" {
  for_each         = var.layout == "k3s" ? { "443" = 30443, "80" = 30080 } : {}
  load_balancer_id = hcloud_load_balancer.k3s[0].id
  protocol         = "tcp"
  listen_port      = tonumber(each.key)
  destination_port = each.value
  health_check {
    protocol = "tcp"
    port     = each.value
    interval = 10
    timeout  = 5
    retries  = 3
  }
}
