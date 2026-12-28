# terraform test with a mock vsphere provider: no vCenter is contacted.
mock_provider "vsphere" {
  mock_data "vsphere_datacenter" {
    defaults = { id = "datacenter-1" }
  }
  mock_data "vsphere_compute_cluster" {
    defaults = { id = "domain-c1", resource_pool_id = "resgroup-1" }
  }
  mock_data "vsphere_datastore" {
    defaults = { id = "datastore-1" }
  }
  mock_data "vsphere_network" {
    defaults = { id = "dvportgroup-1" }
  }
  mock_data "vsphere_storage_policy" {
    defaults = { id = "policy-encryption" }
  }
  mock_data "vsphere_virtual_machine" {
    defaults = {
      id                      = "42000000-0000-0000-0000-000000000001"
      guest_id                = "ubuntu64Guest"
      scsi_type               = "pvscsi"
      network_interface_types = ["vmxnet3"]
      disks                   = [{ label = "disk0", size = 10, thin_provisioned = true, eagerly_scrub = false, unit_number = 0 }]
    }
  }
  mock_resource "vsphere_virtual_machine" {
    defaults = { id = "42000000-0000-0000-0000-0000000000aa", moid = "vm-101", default_ip_address = "192.0.2.99" }
  }
}

variables {
  vsphere_server    = "vcenter.example.internal"
  vsphere_user      = "terraform@vsphere.local"
  vsphere_password  = "fake-password"
  datacenter        = "dc1"
  cluster           = "cluster1"
  datastore         = "vsanDatastore"
  network           = "trellis-pg"
  domain            = "sync.example.com"
  image             = "ghcr.io/walshd1/trellis-sync-server@sha256:9999999999999999999999999999999999999999999999999999999999999999"
  addresses         = { single = "192.0.2.10/24" }
  gateway           = "192.0.2.1"
  library_tokens    = ["fake-library-token-000000000"]
  backup            = { bucket = "trellis-backups", endpoint = "https://s3.example.internal", provider = "Minio" }
  backup_access_key = "fake-access"
  backup_secret_key = "fake-secret"
}

run "single_vm_from_the_template" {
  command = apply

  assert {
    condition     = vsphere_virtual_machine.vm["single"].clone[0].template_uuid == "42000000-0000-0000-0000-000000000001"
    error_message = "cloned from the template"
  }
  assert {
    condition     = vsphere_virtual_machine.vm["single"].disk[0].size == 20 && vsphere_virtual_machine.vm["single"].disk[1].unit_number == 1
    error_message = "boot disk grown to disk_gb; data disk on unit 1"
  }
  assert {
    condition     = strcontains(base64decode(vsphere_virtual_machine.vm["single"].extra_config["guestinfo.userdata"]), "/dev/sdb") && vsphere_virtual_machine.vm["single"].extra_config["guestinfo.userdata.encoding"] == "base64"
    error_message = "user data through guestinfo, data disk /dev/sdb"
  }
  assert {
    condition     = yamldecode(base64decode(vsphere_virtual_machine.vm["single"].extra_config["guestinfo.metadata"])).network.ethernets.ens192.addresses == ["192.0.2.10/24"]
    error_message = "static address on ens192 in the guestinfo metadata"
  }
  assert {
    condition     = module.cloudinit["single"].summary.host_firewall && module.cloudinit["single"].summary.ssh_password_auth == false && module.cloudinit["single"].summary.backup_remote == "backup:trellis-backups/trellis"
    error_message = "ufw on, no SSH passwords, S3 backups"
  }
  assert {
    condition     = length(vsphere_compute_cluster_vm_anti_affinity_rule.ha) == 0 && output.public_address == "192.0.2.10"
    error_message = "no anti-affinity rule for single; DNS target is the static address"
  }
}

run "ha_pair_with_anti_affinity_and_encryption_policy" {
  command   = apply
  state_key = "ha"
  variables {
    layout          = "ha"
    addresses       = { primary = "192.0.2.11/24", standby = "192.0.2.12/24" }
    virtual_ip      = "192.0.2.50/32"
    storage_policy  = "VM Encryption Policy"
    secrets_command = "cat /etc/trellis/secrets.local.env"
    library_tokens  = []
  }
  assert {
    condition     = vsphere_compute_cluster_vm_anti_affinity_rule.ha[0].mandatory && vsphere_compute_cluster_vm_anti_affinity_rule.ha[0].virtual_machine_ids == toset([vsphere_virtual_machine.vm["primary"].id, vsphere_virtual_machine.vm["standby"].id])
    error_message = "mandatory anti-affinity rule for the pair"
  }
  assert {
    condition     = alltrue([for d in vsphere_virtual_machine.vm["primary"].disk : d.storage_policy_id == "policy-encryption"])
    error_message = "both disks use the encryption storage policy"
  }
  assert {
    condition     = module.cloudinit["primary"].summary.virtual_ip_active && !module.cloudinit["standby"].summary.virtual_ip_active && !strcontains(base64decode(vsphere_virtual_machine.vm["primary"].extra_config["guestinfo.userdata"]), "fake-access")
    error_message = "virtual IP on the primary; with secrets_command no secret in guestinfo"
  }
  assert {
    condition     = output.public_address == "192.0.2.50" && strcontains(output.promote_command, "govc vm.power -off -force -dc=dc1 trellis-primary")
    error_message = "DNS points at the virtual IP; promote powers off the primary through vCenter"
  }
}

run "refuses_k3s_layout" {
  command = plan
  variables {
    layout = "k3s"
  }
  expect_failures = [var.layout]
}

run "refuses_ssh_to_the_world" {
  command = plan
  variables {
    admin_cidrs = ["0.0.0.0/0"]
  }
  expect_failures = [var.admin_cidrs]
}
