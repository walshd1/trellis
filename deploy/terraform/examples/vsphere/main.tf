# Trellis on VMware vSphere: VMs cloned from an Ubuntu 24.04 cloud-image template, configured by cloud-init through
# the VMware guestinfo datasource (guestinfo.metadata with the network config, guestinfo.userdata). single / ha run the
# hardened Compose setup (modules/trellis-vm-cloudinit) with a separate data disk and ufw; ha keeps the two halves on
# different ESXi hosts with a mandatory DRS anti-affinity rule and moves a virtual IP on promote.

locals {
  vm_roles = var.layout == "single" ? ["single"] : ["primary", "standby"]
  ip       = { for k, v in var.addresses : k => split("/", v)[0] }
  policy   = var.storage_policy != "" ? data.vsphere_storage_policy.this[0].id : null

  secrets_env = var.secrets_command != "" ? null : join("\n", compact([
    "TRELLIS_SYNC_TOKENS=${join(",", var.library_tokens)}",
    var.layout == "ha" ? "TRELLIS_SYNC_REPLICA_TOKEN=${var.replica_token}" : "",
    var.backup_access_key != "" ? "RCLONE_CONFIG_BACKUP_ACCESS_KEY_ID=${var.backup_access_key}" : "",
    var.backup_secret_key != "" ? "RCLONE_CONFIG_BACKUP_SECRET_ACCESS_KEY=${var.backup_secret_key}" : "",
    var.backup_crypt_password != "" ? "RCLONE_CONFIG_BACKUPCRYPT_PASSWORD=${var.backup_crypt_password}" : "",
  ]))

  # guestinfo.metadata for cloud-init's VMware datasource: instance id, host name and network config (version 2)
  static = { for k in local.vm_roles : k => contains(keys(var.addresses), k) }
  metadata = { for k in local.vm_roles : k => yamlencode({
    instance-id    = "${var.name}-${k}"
    local-hostname = "${var.name}-${k}"
    network = {
      version = 2
      ethernets = { (var.interface) = merge(concat(
        [for _ in(local.static[k] ? [] : [1]) : { dhcp4 = true }],
        [for _ in(local.static[k] ? [1] : []) : { addresses = [var.addresses[k]] }],
        [for _ in(local.static[k] && var.gateway != "" ? [1] : []) : { routes = [{ to = "default", via = var.gateway }] }],
        [for _ in(local.static[k] && length(var.dns_servers) > 0 ? [1] : []) : { nameservers = { addresses = var.dns_servers } }],
      )...) }
    }
  }) }
}

data "vsphere_datacenter" "this" {
  name = var.datacenter
}

data "vsphere_compute_cluster" "this" {
  name          = var.cluster
  datacenter_id = data.vsphere_datacenter.this.id
}

data "vsphere_datastore" "this" {
  name          = var.datastore
  datacenter_id = data.vsphere_datacenter.this.id
}

data "vsphere_network" "this" {
  name          = var.network
  datacenter_id = data.vsphere_datacenter.this.id
}

data "vsphere_virtual_machine" "template" {
  name          = var.template
  datacenter_id = data.vsphere_datacenter.this.id
}

data "vsphere_storage_policy" "this" {
  count = var.storage_policy != "" ? 1 : 0
  name  = var.storage_policy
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
  # disk1: unit 1 on the first SCSI controller
  data_device   = "/dev/sdb"
  host_firewall = var.host_firewall ? { client_cidrs = var.client_cidrs, admin_cidrs = var.admin_cidrs } : null
  virtual_ip    = var.layout == "ha" && var.virtual_ip != "" ? { address = var.virtual_ip, interface = var.interface, active = each.key == "primary" } : null
  # VMware Tools for guest operations, clean shutdown and the IP shown in vCenter
  extra_packages  = ["open-vm-tools"]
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

resource "vsphere_virtual_machine" "vm" {
  for_each          = toset(local.vm_roles)
  name              = "${var.name}-${each.key}"
  annotation        = "Trellis ${each.key} (managed by Terraform, deploy/terraform/examples/vsphere)"
  resource_pool_id  = data.vsphere_compute_cluster.this.resource_pool_id
  datastore_id      = data.vsphere_datastore.this.id
  folder            = var.folder != "" ? var.folder : null
  num_cpus          = var.cores
  memory            = var.memory_mb
  guest_id          = data.vsphere_virtual_machine.template.guest_id
  firmware          = var.firmware
  scsi_type         = data.vsphere_virtual_machine.template.scsi_type
  storage_policy_id = local.policy
  enable_disk_uuid  = true
  tags              = []

  network_interface {
    network_id   = data.vsphere_network.this.id
    adapter_type = data.vsphere_virtual_machine.template.network_interface_types[0]
  }

  disk {
    label             = "disk0"
    size              = max(var.disk_gb, data.vsphere_virtual_machine.template.disks[0].size)
    thin_provisioned  = data.vsphere_virtual_machine.template.disks[0].thin_provisioned
    storage_policy_id = local.policy
  }
  disk {
    label             = "disk1"
    unit_number       = 1
    size              = var.data_disk_gb
    thin_provisioned  = true
    storage_policy_id = local.policy
  }

  clone {
    template_uuid = data.vsphere_virtual_machine.template.id
  }

  # cloud-init's VMware datasource reads these; userdata holds the secret environment unless secrets_command is set
  extra_config = {
    "guestinfo.metadata"          = base64encode(local.metadata[each.key])
    "guestinfo.metadata.encoding" = "base64"
    "guestinfo.userdata"          = base64encode(module.cloudinit[each.key].user_data)
    "guestinfo.userdata.encoding" = "base64"
  }

  lifecycle {
    # cloud-init reads guestinfo once per instance; a new template must not rebuild a running server
    ignore_changes = [extra_config, clone]
    precondition {
      condition     = var.secrets_command != "" || (length(var.library_tokens) > 0 && (var.layout != "ha" || length(var.replica_token) >= 32))
      error_message = "single / ha need secrets_command, or library_tokens (and for ha a replica_token of 32+ characters)."
    }
    precondition {
      condition     = var.layout != "ha" || (var.virtual_ip != "" && contains(keys(var.addresses), "primary") && contains(keys(var.addresses), "standby"))
      error_message = "ha needs virtual_ip and static addresses for primary and standby."
    }
  }
}

# Never both halves on one ESXi host (DRS must be on).
resource "vsphere_compute_cluster_vm_anti_affinity_rule" "ha" {
  count               = var.layout == "ha" ? 1 : 0
  name                = "${var.name}-ha-pair"
  compute_cluster_id  = data.vsphere_compute_cluster.this.id
  virtual_machine_ids = [for r in local.vm_roles : vsphere_virtual_machine.vm[r].id]
  mandatory           = true
}

check "off_site_backup" {
  assert {
    condition     = var.backup != null
    error_message = "No backup target: set backup to S3-compatible object storage (README, \"Backups\"). VM image backups alone are not enough."
  }
}
