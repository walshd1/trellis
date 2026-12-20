# Trellis on Proxmox VE: Ubuntu 24.04 cloud-image VMs (downloaded once per node, or cloned from a cloud-init template)
# configured by cloud-init snippets. single / ha run the hardened Compose setup (modules/trellis-vm-cloudinit) with a
# separate data disk, the Proxmox VE firewall in front and, for ha, a virtual IP that moves on promote; k3s builds
# three k3s servers (modules/k3s-cloudinit) for the Helm chart. Backups go to S3-compatible object storage.

locals {
  vm_roles  = var.layout == "single" ? ["single"] : var.layout == "ha" ? ["primary", "standby"] : []
  k3s_nodes = var.layout == "k3s" ? ["k3s-1", "k3s-2", "k3s-3"] : []
  all_keys  = concat(local.vm_roles, local.k3s_nodes)
  n_nodes   = length(var.node_names)

  # placement: ha puts the two halves on different nodes (when there are two); k3s goes round robin
  vms = { for i, k in local.all_keys : k => {
    node  = var.node_names[i % local.n_nodes]
    vm_id = var.vm_id_base + i
    kind  = contains(local.vm_roles, k) ? "compose" : "k3s"
  } }
  nodes_used = toset([for v in local.vms : v.node])
  ip         = { for k, v in var.addresses : k => split("/", v)[0] }

  secrets_env = var.secrets_command != "" ? null : join("\n", compact([
    "TRELLIS_SYNC_TOKENS=${join(",", var.library_tokens)}",
    var.layout == "ha" ? "TRELLIS_SYNC_REPLICA_TOKEN=${var.replica_token}" : "",
    var.backup_access_key != "" ? "RCLONE_CONFIG_BACKUP_ACCESS_KEY_ID=${var.backup_access_key}" : "",
    var.backup_secret_key != "" ? "RCLONE_CONFIG_BACKUP_SECRET_ACCESS_KEY=${var.backup_secret_key}" : "",
    var.backup_crypt_password != "" ? "RCLONE_CONFIG_BACKUPCRYPT_PASSWORD=${var.backup_crypt_password}" : "",
  ]))

  any_client = contains(var.client_cidrs, "0.0.0.0/0") || contains(var.client_cidrs, "::/0")
  # Proxmox VE firewall rules: an empty source means any address
  client_sources = local.any_client ? [""] : var.client_cidrs
  fw_rules = concat(
    flatten([for s in local.client_sources : [
      { comment = "HTTPS", proto = "tcp", dport = "443", source = s },
      { comment = "HTTP/3", proto = "udp", dport = "443", source = s },
      { comment = "ACME HTTP-01 and redirect", proto = "tcp", dport = "80", source = s },
    ]]),
    [for c in var.admin_cidrs : { comment = "SSH from admin networks", proto = "tcp", dport = "22", source = c }]
  )
}

# ---------------------------------------------------------------- image and cloud-init snippets
resource "proxmox_download_file" "ubuntu" {
  for_each            = var.template_vm_id == null ? local.nodes_used : toset([])
  node_name           = each.key
  datastore_id        = var.image_datastore_id
  content_type        = "iso"
  file_name           = "${var.name}-ubuntu-24.04-cloudimg-amd64.img"
  url                 = var.cloud_image_url
  checksum            = var.cloud_image_checksum != "" ? var.cloud_image_checksum : null
  checksum_algorithm  = var.cloud_image_checksum != "" ? "sha256" : null
  overwrite_unmanaged = false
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
  # second disk on the VirtIO SCSI controller (scsi1)
  data_device = "/dev/disk/by-id/scsi-0QEMU_QEMU_HARDDISK_drive-scsi1"
  virtual_ip  = var.layout == "ha" && var.virtual_ip != "" ? { address = var.virtual_ip, interface = var.interface, active = each.key == "primary" } : null
  # the guest agent reports addresses to Proxmox VE and lets it freeze the file system for consistent VM backups
  extra_packages  = ["qemu-guest-agent"]
  extra_runcmd    = ["systemctl enable --now qemu-guest-agent"]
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

# The user data goes into a snippet on each VM's node. It holds the secret environment unless secrets_command is set:
# snippets are readable by node administrators (README, "Secrets").
resource "proxmox_virtual_environment_file" "user_data" {
  for_each     = local.vms
  node_name    = each.value.node
  datastore_id = var.snippets_datastore_id
  content_type = "snippets"

  source_raw {
    data      = each.value.kind == "compose" ? module.cloudinit[each.key].user_data : module.k3s[each.key].user_data
    file_name = "${var.name}-${each.key}-user-data.yaml"
  }
}

# ---------------------------------------------------------------- VMs
resource "proxmox_virtual_environment_vm" "vm" {
  for_each        = local.vms
  name            = "${var.name}-${each.key}"
  description     = "Trellis ${each.key} (managed by Terraform, deploy/terraform/examples/proxmox)"
  node_name       = each.value.node
  vm_id           = each.value.vm_id
  tags            = ["trellis", each.value.kind]
  on_boot         = true
  started         = true
  protection      = var.protection
  stop_on_destroy = true
  machine         = "q35"
  scsi_hardware   = "virtio-scsi-single"

  operating_system {
    type = "l26"
  }
  agent {
    # only the Compose VMs install qemu-guest-agent; k3s nodes would make Proxmox VE wait for it
    enabled = each.value.kind == "compose"
  }
  cpu {
    cores = var.cores
    type  = "x86-64-v2-AES"
  }
  memory {
    dedicated = var.memory_mb
  }

  dynamic "clone" {
    for_each = var.template_vm_id == null ? [] : [var.template_vm_id]
    content {
      vm_id        = clone.value
      node_name    = var.template_node != "" ? var.template_node : null
      datastore_id = var.datastore_id
      full         = true
    }
  }

  disk {
    interface    = "scsi0"
    datastore_id = var.datastore_id
    file_id      = var.template_vm_id == null ? proxmox_download_file.ubuntu[each.value.node].id : null
    size         = var.disk_gb
    discard      = "on"
    iothread     = true
    ssd          = true
  }
  dynamic "disk" {
    for_each = each.value.kind == "compose" ? [1] : []
    content {
      interface    = "scsi1"
      datastore_id = var.datastore_id
      file_format  = "raw"
      size         = var.data_disk_gb
      discard      = "on"
      iothread     = true
      ssd          = true
      backup       = true
    }
  }

  network_device {
    bridge   = var.bridge
    vlan_id  = var.vlan_id
    model    = "virtio"
    firewall = var.pve_firewall && each.value.kind == "compose"
  }

  initialization {
    datastore_id      = var.datastore_id
    user_data_file_id = proxmox_virtual_environment_file.user_data[each.key].id
    ip_config {
      ipv4 {
        address = lookup(var.addresses, each.key, "dhcp")
        gateway = contains(keys(var.addresses), each.key) && var.gateway != "" ? var.gateway : null
      }
    }
    dynamic "dns" {
      for_each = length(var.dns_servers) > 0 ? [1] : []
      content {
        servers = var.dns_servers
      }
    }
  }

  # Ubuntu cloud images log to the serial console
  serial_device {}
  vga {
    type = "serial0"
  }

  lifecycle {
    # a newer cloud image or template must not rebuild running servers
    ignore_changes = [disk[0].file_id, clone]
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

# ---------------------------------------------------------------- Proxmox VE firewall (Compose VMs)
resource "proxmox_virtual_environment_firewall_options" "vm" {
  for_each      = var.pve_firewall ? toset(local.vm_roles) : toset([])
  node_name     = proxmox_virtual_environment_vm.vm[each.key].node_name
  vm_id         = proxmox_virtual_environment_vm.vm[each.key].vm_id
  enabled       = true
  input_policy  = "DROP"
  output_policy = "ACCEPT"
  dhcp          = true
  ndp           = true
  macfilter     = true
}

resource "proxmox_virtual_environment_firewall_rules" "vm" {
  for_each  = var.pve_firewall ? toset(local.vm_roles) : toset([])
  node_name = proxmox_virtual_environment_vm.vm[each.key].node_name
  vm_id     = proxmox_virtual_environment_vm.vm[each.key].vm_id

  dynamic "rule" {
    for_each = local.fw_rules
    content {
      type    = "in"
      action  = "ACCEPT"
      comment = rule.value.comment
      proto   = rule.value.proto
      dport   = rule.value.dport
      source  = rule.value.source != "" ? rule.value.source : null
    }
  }
  depends_on = [proxmox_virtual_environment_firewall_options.vm]
}

# ---------------------------------------------------------------- warnings
check "ha_halves_on_different_nodes" {
  assert {
    condition     = var.layout != "ha" || local.n_nodes >= 2
    error_message = "layout ha with a single node: primary and standby share one host, so a node failure takes both down."
  }
}

check "off_site_backup" {
  assert {
    condition     = var.layout == "k3s" || var.backup != null
    error_message = "No backup target: set backup to S3-compatible object storage (README, \"Backups\"). VM backups to Proxmox Backup Server alone are not enough."
  }
}
