# Trellis on OpenStack (Sovereign Cloud Stack or any OpenStack): a private network behind a router, a security group
# with the default rules removed (80 / 443 in, intra-group traffic, egress), servers in an anti-affinity group with
# Cinder data volumes (encrypted volume type recommended), a floating IP moved on promote (ha) or an Octavia load
# balancer in front of a k3s cluster (k3s), and backups to a versioned Swift container through an application
# credential whose access rules only reach that container.

locals {
  vm_roles  = var.layout == "single" ? ["single"] : var.layout == "ha" ? ["primary", "standby"] : []
  k3s_nodes = var.layout == "k3s" ? ["k3s-1", "k3s-2", "k3s-3"] : []
  servers   = concat(local.vm_roles, local.k3s_nodes)
  ip = merge(
    { for i, r in local.vm_roles : r => cidrhost(var.subnet_cidr, 10 + i) },
    { for i, n in local.k3s_nodes : n => cidrhost(var.subnet_cidr, 20 + i) }
  )
  container = "${var.name}-backups"
  tags      = ["trellis", "terraform"]
}

data "openstack_networking_network_v2" "external" {
  name     = var.external_network
  external = true
}

# ---------------------------------------------------------------- network
resource "openstack_networking_network_v2" "this" {
  name           = var.name
  admin_state_up = true
  tags           = local.tags
}

resource "openstack_networking_subnet_v2" "this" {
  name            = var.name
  network_id      = openstack_networking_network_v2.this.id
  cidr            = var.subnet_cidr
  ip_version      = 4
  dns_nameservers = var.dns_nameservers
  tags            = local.tags
}

resource "openstack_networking_router_v2" "this" {
  name                = var.name
  external_network_id = data.openstack_networking_network_v2.external.id
  tags                = local.tags
}

resource "openstack_networking_router_interface_v2" "this" {
  router_id = openstack_networking_router_v2.this.id
  subnet_id = openstack_networking_subnet_v2.this.id
}

# Default rules removed: nothing is allowed unless listed. Inbound 443/tcp, 443/udp, 80/tcp; SSH and the k3s API only
# from admin_cidrs; everything between members of the group (replication, k3s); all egress.
resource "openstack_networking_secgroup_v2" "this" {
  name                 = var.name
  description          = "Trellis: 80 / 443 in, intra-group, egress"
  delete_default_rules = true
  tags                 = local.tags
}

locals {
  sg_rules = merge(
    {
      "in-https" = { dir = "ingress", proto = "tcp", port = 443, remote = "0.0.0.0/0", group = false }
      "in-http3" = { dir = "ingress", proto = "udp", port = 443, remote = "0.0.0.0/0", group = false }
      "in-http"  = { dir = "ingress", proto = "tcp", port = 80, remote = "0.0.0.0/0", group = false }
      "in-group" = { dir = "ingress", proto = "", port = 0, remote = "", group = true }
      "out-all"  = { dir = "egress", proto = "", port = 0, remote = "0.0.0.0/0", group = false }
    },
    var.layout == "k3s" ? {
      "in-k3s-web"       = { dir = "ingress", proto = "tcp", port = 30080, remote = var.subnet_cidr, group = false }
      "in-k3s-websecure" = { dir = "ingress", proto = "tcp", port = 30443, remote = var.subnet_cidr, group = false }
    } : {},
    { for c in var.admin_cidrs : "in-ssh-${c}" => { dir = "ingress", proto = "tcp", port = 22, remote = c, group = false } },
    var.layout == "k3s" ? { for c in var.admin_cidrs : "in-k3s-api-${c}" => { dir = "ingress", proto = "tcp", port = 6443, remote = c, group = false } } : {}
  )
}

resource "openstack_networking_secgroup_rule_v2" "this" {
  for_each          = local.sg_rules
  security_group_id = openstack_networking_secgroup_v2.this.id
  direction         = each.value.dir
  ethertype         = "IPv4"
  protocol          = each.value.proto == "" ? null : each.value.proto
  port_range_min    = each.value.port == 0 ? null : each.value.port
  port_range_max    = each.value.port == 0 ? null : each.value.port
  remote_ip_prefix  = each.value.remote == "" ? null : each.value.remote
  remote_group_id   = each.value.group ? openstack_networking_secgroup_v2.this.id : null
  description       = each.key
}

resource "openstack_compute_servergroup_v2" "this" {
  name     = var.name
  policies = ["soft-anti-affinity"]
}

resource "openstack_networking_port_v2" "server" {
  for_each           = toset(local.servers)
  name               = "${var.name}-${each.key}"
  network_id         = openstack_networking_network_v2.this.id
  security_group_ids = [openstack_networking_secgroup_v2.this.id]
  admin_state_up     = true
  tags               = local.tags
  fixed_ip {
    subnet_id  = openstack_networking_subnet_v2.this.id
    ip_address = local.ip[each.key]
  }
}

# ---------------------------------------------------------------- backups: Swift
resource "openstack_objectstorage_container_v1" "backups" {
  name          = local.container
  versioning    = true
  force_destroy = false
  metadata      = { app = "trellis" }
}

# Least privilege: access rules let this credential only read, write and list the backup container. Its secret lands
# in state and user data (README, "State").
resource "openstack_identity_application_credential_v3" "backup" {
  name        = "${var.name}-backup"
  description = "Trellis backups to ${local.container}"
  roles       = ["member"]
  access_rules {
    service = "object-store"
    method  = "GET"
    path    = "/v1/*/${local.container}/**"
  }
  access_rules {
    service = "object-store"
    method  = "PUT"
    path    = "/v1/*/${local.container}/**"
  }
  access_rules {
    service = "object-store"
    method  = "HEAD"
    path    = "/v1/*/${local.container}/**"
  }
  access_rules {
    service = "object-store"
    method  = "GET"
    path    = "/v1/*/${local.container}"
  }
  access_rules {
    service = "object-store"
    method  = "HEAD"
    path    = "/v1/*/${local.container}"
  }
}

# ---------------------------------------------------------------- single / ha: Compose servers
resource "openstack_blockstorage_volume_v3" "data" {
  for_each    = toset(local.vm_roles)
  name        = "${var.name}-${each.key}-data"
  size        = var.volume_gb
  volume_type = var.volume_type == "" ? null : var.volume_type
  metadata    = { app = "trellis" }
}

module "cloudinit" {
  source   = "../../modules/trellis-vm-cloudinit"
  for_each = toset(local.vm_roles)

  role        = each.key
  domain      = var.domain
  image       = var.image
  acme_email  = var.acme_email
  data_device = "/dev/disk/by-id/virtio-${substr(openstack_blockstorage_volume_v3.data[each.key].id, 0, 20)}"
  # Barbican could hold these, but a server has no identity to read it without a stored credential: the secret env
  # travels in user data (README, "State")
  secrets_env = join("\n", compact([
    "TRELLIS_SYNC_TOKENS=${join(",", var.library_tokens)}",
    var.layout == "ha" ? "TRELLIS_SYNC_REPLICA_TOKEN=${var.replica_token}" : "",
    "RCLONE_CONFIG_BACKUP_APPLICATION_CREDENTIAL_ID=${openstack_identity_application_credential_v3.backup.id}",
    "RCLONE_CONFIG_BACKUP_APPLICATION_CREDENTIAL_SECRET=${openstack_identity_application_credential_v3.backup.secret}",
    var.backup_crypt_password != "" ? "RCLONE_CONFIG_BACKUPCRYPT_PASSWORD=${var.backup_crypt_password}" : "",
  ]))
  backup = {
    remote_type = "swift"
    bucket      = openstack_objectstorage_container_v1.backups.name
    encrypt     = var.backup_crypt_password != ""
    options     = { auth = var.auth_url, auth_version = "3", region = var.region, env_auth = "false" }
  }
}

resource "openstack_compute_instance_v2" "vm" {
  for_each     = toset(local.vm_roles)
  name         = "${var.name}-${each.key}"
  image_name   = var.server_image
  flavor_name  = var.flavor
  key_pair     = var.key_pair == "" ? null : var.key_pair
  user_data    = module.cloudinit[each.key].user_data
  config_drive = true
  tags         = concat(local.tags, ["trellis-${each.key}"])
  metadata     = { trellis-role = each.key }

  network {
    port = openstack_networking_port_v2.server[each.key].id
  }
  scheduler_hints {
    group = openstack_compute_servergroup_v2.this.id
  }
  lifecycle {
    ignore_changes = [user_data, image_name]
    precondition {
      condition     = length(var.library_tokens) > 0 && (var.layout != "ha" || length(var.replica_token) >= 32)
      error_message = "single / ha need library_tokens; ha needs a replica_token of 32+ characters."
    }
  }
  depends_on = [openstack_networking_router_interface_v2.this]
}

resource "openstack_compute_volume_attach_v2" "data" {
  for_each    = toset(local.vm_roles)
  instance_id = openstack_compute_instance_v2.vm[each.key].id
  volume_id   = openstack_blockstorage_volume_v3.data[each.key].id
}

resource "openstack_networking_floatingip_v2" "trellis" {
  count       = length(local.vm_roles) > 0 ? 1 : 0
  pool        = var.external_network
  description = "Trellis service address"
  tags        = local.tags
}

# Starts on the primary (or the single server); scripts/promote.sh moves it, Terraform leaves it where it is.
resource "openstack_networking_floatingip_associate_v2" "trellis" {
  count       = length(local.vm_roles) > 0 ? 1 : 0
  floating_ip = openstack_networking_floatingip_v2.trellis[0].address
  port_id     = openstack_networking_port_v2.server[local.vm_roles[0]].id
  lifecycle {
    ignore_changes = [port_id]
  }
  depends_on = [openstack_networking_router_interface_v2.this]
}

# ---------------------------------------------------------------- k3s: three servers behind Octavia
module "k3s" {
  source   = "../../modules/k3s-cloudinit"
  for_each = toset(local.k3s_nodes)

  role              = "server"
  k3s_version       = var.k3s_version
  token             = var.k3s_token
  server_url        = each.key == "k3s-1" ? "" : "https://${local.ip["k3s-1"]}:6443"
  private_interface = "ens3"
  tls_san           = [local.ip[each.key]]
}

resource "openstack_compute_instance_v2" "k3s" {
  for_each     = toset(local.k3s_nodes)
  name         = "${var.name}-${each.key}"
  image_name   = var.server_image
  flavor_name  = var.flavor
  key_pair     = var.key_pair == "" ? null : var.key_pair
  user_data    = module.k3s[each.key].user_data
  config_drive = true
  tags         = concat(local.tags, ["trellis-k3s"])
  network {
    port = openstack_networking_port_v2.server[each.key].id
  }
  scheduler_hints {
    group = openstack_compute_servergroup_v2.this.id
  }
  lifecycle {
    ignore_changes = [user_data, image_name]
  }
  depends_on = [openstack_networking_router_interface_v2.this]
}

resource "openstack_lb_loadbalancer_v2" "k3s" {
  count         = var.layout == "k3s" ? 1 : 0
  name          = var.name
  vip_subnet_id = openstack_networking_subnet_v2.this.id
  tags          = local.tags
}

# TCP pass-through to Traefik's node ports: TLS ends in the cluster (cert-manager), Octavia never sees plaintext.
resource "openstack_lb_listener_v2" "k3s" {
  for_each        = var.layout == "k3s" ? { "443" = 30443, "80" = 30080 } : {}
  name            = "${var.name}-${each.key}"
  loadbalancer_id = openstack_lb_loadbalancer_v2.k3s[0].id
  protocol        = "TCP"
  protocol_port   = tonumber(each.key)
}

resource "openstack_lb_pool_v2" "k3s" {
  for_each    = openstack_lb_listener_v2.k3s
  name        = each.value.name
  listener_id = each.value.id
  protocol    = "TCP"
  lb_method   = "ROUND_ROBIN"
}

resource "openstack_lb_monitor_v2" "k3s" {
  for_each    = openstack_lb_pool_v2.k3s
  pool_id     = each.value.id
  type        = "TCP"
  delay       = 10
  timeout     = 5
  max_retries = 3
}

resource "openstack_lb_member_v2" "k3s" {
  for_each      = { for p in setproduct(keys(openstack_lb_pool_v2.k3s), local.k3s_nodes) : "${p[0]}-${p[1]}" => { listener = p[0], node = p[1] } }
  pool_id       = openstack_lb_pool_v2.k3s[each.value.listener].id
  address       = local.ip[each.value.node]
  protocol_port = each.value.listener == "443" ? 30443 : 30080
  subnet_id     = openstack_networking_subnet_v2.this.id
}

resource "openstack_networking_floatingip_v2" "lb" {
  count   = var.layout == "k3s" ? 1 : 0
  pool    = var.external_network
  port_id = openstack_lb_loadbalancer_v2.k3s[0].vip_port_id
  tags    = local.tags
}
