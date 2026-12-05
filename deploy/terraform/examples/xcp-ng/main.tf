# Trellis on XCP-ng through Xen Orchestra: VMs cloned from a cloud-init ready Ubuntu 24.04 template, configured by the
# cloud-config and network config XO passes on a config drive (removed after the first boot). single / ha run the
# hardened Compose setup (modules/trellis-vm-cloudinit) with a separate data disk and ufw; ha adds a virtual IP that
# moves on promote; k3s builds three k3s servers (modules/k3s-cloudinit) for the Helm chart.

locals {
  vm_roles  = var.layout == "single" ? ["single"] : var.layout == "ha" ? ["primary", "standby"] : []
  k3s_nodes = var.layout == "k3s" ? ["k3s-1", "k3s-2", "k3s-3"] : []
  all_keys  = concat(local.vm_roles, local.k3s_nodes)
  vms = { for i, k in local.all_keys : k => {
    kind = contains(local.vm_roles, k) ? "compose" : "k3s"
    host = length(var.affinity_host_ids) > 0 ? var.affinity_host_ids[i % length(var.affinity_host_ids)] : null
  } }
  ip  = { for k, v in var.addresses : k => split("/", v)[0] }
  gib = 1024 * 1024 * 1024

  secrets_env = var.secrets_command != "" ? null : join("\n", compact([
    "TRELLIS_SYNC_TOKENS=${join(",", var.library_tokens)}",
    var.layout == "ha" ? "TRELLIS_SYNC_REPLICA_TOKEN=${var.replica_token}" : "",
    var.backup_access_key != "" ? "RCLONE_CONFIG_BACKUP_ACCESS_KEY_ID=${var.backup_access_key}" : "",
    var.backup_secret_key != "" ? "RCLONE_CONFIG_BACKUP_SECRET_ACCESS_KEY=${var.backup_secret_key}" : "",
    var.backup_crypt_password != "" ? "RCLONE_CONFIG_BACKUPCRYPT_PASSWORD=${var.backup_crypt_password}" : "",
  ]))

  # cloud-init network config (version 2) per VM: the static address, or DHCP (single-element lists keep the optional
  # parts' object types apart)
  static = { for k in local.all_keys : k => contains(keys(var.addresses), k) }
  network_config = { for k in local.all_keys : k => yamlencode({
    version = 2
    ethernets = { (var.interface) = merge(concat(
      [for _ in(local.static[k] ? [] : [1]) : { dhcp4 = true }],
      [for _ in(local.static[k] ? [1] : []) : { addresses = [var.addresses[k]] }],
      [for _ in(local.static[k] && var.gateway != "" ? [1] : []) : { routes = [{ to = "default", via = var.gateway }] }],
      [for _ in(local.static[k] && length(var.dns_servers) > 0 ? [1] : []) : { nameservers = { addresses = var.dns_servers } }],
    )...) }
  }) }
}

data "xenorchestra_pool" "this" {
  name_label = var.pool
}

data "xenorchestra_template" "ubuntu" {
  name_label = var.template
  pool_id    = data.xenorchestra_pool.this.id
}

data "xenorchestra_network" "this" {
  name_label = var.network
  pool_id    = data.xenorchestra_pool.this.id
}

data "xenorchestra_sr" "this" {
  name_label = var.sr
  pool_id    = data.xenorchestra_pool.this.id
}

module "cloudinit" {
  source   = "../../modules/trellis-vm-cloudinit"
  for_each = toset(local.vm_roles)

  role                = each.key
  domain              = var.domain
  image               = var.image
  tls_mode            = var.tls_mode
  acme_email          = var.acme_email
  ssh_authorized_keys = var.ssh_public_keys
  # second VDI (position 1) on the Xen PV block driver
  data_device   = "/dev/xvdb"
  host_firewall = var.host_firewall ? { client_cidrs = var.client_cidrs, admin_cidrs = var.admin_cidrs } : null
  virtual_ip    = var.layout == "ha" && var.virtual_ip != "" ? { address = var.virtual_ip, interface = var.interface, active = each.key == "primary" } : null
  # the guest agent reports addresses and memory to XO
  extra_packages  = ["xe-guest-utilities"]
  secrets_command = var.secrets_command
  secrets_env     = local.secrets_env
  backup = var.backup == null ? null : {
    remote_type = "s3"
    bucket      = var.backup.bucket
    encrypt     = var.backup_crypt_password != ""
    options = merge(
      { provider = var.backup.provider, endpoint = var.backup.endpoint, env_auth = "false", acl = "private" },
      var.backup.region != "" ? { region = var.backup.region } : {}
    )
  }
}

module "k3s" {
  source   = "../../modules/k3s-cloudinit"
  for_each = toset(local.k3s_nodes)

  role                = "server"
  k3s_version         = var.k3s_version
  token               = var.k3s_token
  server_url          = each.key == "k3s-1" ? "" : "https://${lookup(local.ip, "k3s-1", "")}:6443"
  tls_san             = compact([lookup(local.ip, each.key, "")])
  ssh_authorized_keys = var.ssh_public_keys
}

resource "xenorchestra_vm" "vm" {
  for_each         = local.vms
  name_label       = "${var.name}-${each.key}"
  name_description = "Trellis ${each.key} (managed by Terraform, deploy/terraform/examples/xcp-ng)"
  template         = data.xenorchestra_template.ubuntu.id
  cpus             = var.cores
  memory_max       = var.memory_mb * 1024 * 1024
  auto_poweron     = true
  affinity_host    = each.value.host
  tags             = ["trellis", each.value.kind]
  # XO refuses to delete a VM with destroy blocked until the flag is cleared
  blocked_operations = var.protection ? ["destroy"] : []

  cloud_config         = each.value.kind == "compose" ? module.cloudinit[each.key].user_data : module.k3s[each.key].user_data
  cloud_network_config = local.network_config[each.key]
  # the config drive holds the cloud-config (and, without secrets_command, the secret environment): gone after boot
  destroy_cloud_config_vdi_after_boot = true

  network {
    network_id = data.xenorchestra_network.this.id
  }

  disk {
    sr_id      = data.xenorchestra_sr.this.id
    name_label = "${var.name}-${each.key}-boot"
    size       = var.disk_gb * local.gib
  }
  dynamic "disk" {
    for_each = each.value.kind == "compose" ? [1] : []
    content {
      sr_id      = data.xenorchestra_sr.this.id
      name_label = "${var.name}-${each.key}-data"
      size       = var.data_disk_gb * local.gib
    }
  }

  lifecycle {
    # user data is read once at first boot; a new template must not rebuild a running server
    ignore_changes = [cloud_config, cloud_network_config, template, destroy_cloud_config_vdi_after_boot]
    precondition {
      condition     = each.value.kind != "compose" || var.secrets_command != "" || (length(var.library_tokens) > 0 && (var.layout != "ha" || length(var.replica_token) >= 32))
      error_message = "single / ha need secrets_command, or library_tokens (and for ha a replica_token of 32+ characters)."
    }
    precondition {
      condition     = var.layout != "ha" || (var.virtual_ip != "" && contains(keys(var.addresses), "primary") && contains(keys(var.addresses), "standby"))
      error_message = "ha needs virtual_ip and static addresses for primary and standby."
    }
    precondition {
      condition     = var.layout != "k3s" || (length(var.k3s_token) >= 32 && alltrue([for n in local.k3s_nodes : contains(keys(var.addresses), n)]))
      error_message = "k3s needs a k3s_token of 32+ characters and static addresses for k3s-1..3."
    }
  }
}

check "ha_halves_on_different_hosts" {
  assert {
    condition     = var.layout != "ha" || length(distinct(var.affinity_host_ids)) >= 2
    error_message = "layout ha without two affinity_host_ids: XO may start primary and standby on the same host."
  }
}

check "off_site_backup" {
  assert {
    condition     = var.layout == "k3s" || var.backup != null
    error_message = "No backup target: set backup to S3-compatible object storage (README, \"Backups\"). XO VM backups alone are not enough."
  }
}
