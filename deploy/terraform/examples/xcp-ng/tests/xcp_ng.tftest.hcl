# terraform test with a mock xenorchestra provider: no Xen Orchestra is contacted.
mock_provider "xenorchestra" {
  mock_data "xenorchestra_pool" {
    defaults = { id = "pool-0000" }
  }
  mock_data "xenorchestra_template" {
    defaults = { id = "template-0000" }
  }
  mock_data "xenorchestra_network" {
    defaults = { id = "network-0000" }
  }
  mock_data "xenorchestra_sr" {
    defaults = { id = "sr-0000" }
  }
  mock_resource "xenorchestra_vm" {
    defaults = { id = "11111111-2222-3333-4444-555555555555" }
  }
}

variables {
  xoa_url           = "wss://xo.example.internal"
  pool              = "pool-a"
  sr                = "shared-nfs"
  domain            = "sync.example.com"
  image             = "ghcr.io/walshd1/trellis-sync-server@sha256:9999999999999999999999999999999999999999999999999999999999999999"
  addresses         = { single = "192.0.2.10/24" }
  gateway           = "192.0.2.1"
  dns_servers       = ["192.0.2.1"]
  library_tokens    = ["fake-library-token-000000000"]
  backup            = { bucket = "trellis-backups", endpoint = "https://s3.example.internal", provider = "Ceph" }
  backup_access_key = "fake-access"
  backup_secret_key = "fake-secret"
}

run "single_vm_from_the_template" {
  command = apply

  assert {
    condition     = length(xenorchestra_vm.vm) == 1 && xenorchestra_vm.vm["single"].template == "template-0000" && length(xenorchestra_vm.vm["single"].disk) == 2
    error_message = "one VM from the template with a boot and a data disk"
  }
  assert {
    condition     = strcontains(xenorchestra_vm.vm["single"].cloud_config, "/dev/xvdb") && xenorchestra_vm.vm["single"].destroy_cloud_config_vdi_after_boot
    error_message = "the second VDI is the data disk; the config drive is removed after boot"
  }
  assert {
    condition     = yamldecode(xenorchestra_vm.vm["single"].cloud_network_config).ethernets.enX0.addresses == ["192.0.2.10/24"] && yamldecode(xenorchestra_vm.vm["single"].cloud_network_config).ethernets.enX0.routes[0].via == "192.0.2.1"
    error_message = "static address and default route in the network config"
  }
  assert {
    condition     = module.cloudinit["single"].summary.host_firewall && contains(yamldecode(trimprefix(xenorchestra_vm.vm["single"].cloud_config, "#cloud-config\n")).runcmd, ["ufw", "default", "deny", "incoming"])
    error_message = "ufw denies inbound by default"
  }
  assert {
    condition     = length([for c in yamldecode(trimprefix(xenorchestra_vm.vm["single"].cloud_config, "#cloud-config\n")).runcmd : c if contains(c, "22")]) == 0
    error_message = "no SSH rule without admin_cidrs"
  }
  assert {
    condition     = xenorchestra_vm.vm["single"].blocked_operations == toset(["destroy"]) && module.cloudinit["single"].summary.backup_remote == "backup:trellis-backups/trellis"
    error_message = "destroy blocked; backups to S3"
  }
}

run "ha_pair_on_two_hosts_with_virtual_ip" {
  command   = apply
  state_key = "ha"
  variables {
    layout            = "ha"
    addresses         = { primary = "192.0.2.11/24", standby = "192.0.2.12/24" }
    virtual_ip        = "192.0.2.50/32"
    replica_token     = "fake-replica-token-0000000000000000000"
    affinity_host_ids = ["host-a", "host-b"]
    admin_cidrs       = ["192.0.2.0/24"]
  }
  assert {
    condition     = xenorchestra_vm.vm["primary"].affinity_host == "host-a" && xenorchestra_vm.vm["standby"].affinity_host == "host-b"
    error_message = "primary and standby start on different hosts"
  }
  assert {
    condition     = module.cloudinit["primary"].summary.virtual_ip_active && !module.cloudinit["standby"].summary.virtual_ip_active && strcontains(xenorchestra_vm.vm["standby"].cloud_config, "dev='enX0'")
    error_message = "the primary holds the virtual IP on enX0"
  }
  assert {
    condition     = output.public_address == "192.0.2.50" && strcontains(output.promote_command, "xo-cli vm.stop id=11111111-2222-3333-4444-555555555555 force=true")
    error_message = "DNS points at the virtual IP; promote force-stops the primary through XO"
  }
}

run "k3s_cluster" {
  command   = apply
  state_key = "k3s"
  variables {
    layout         = "k3s"
    addresses      = { "k3s-1" = "192.0.2.21/24", "k3s-2" = "192.0.2.22/24", "k3s-3" = "192.0.2.23/24" }
    k3s_token      = "fake-k3s-join-token-00000000000000000"
    library_tokens = []
    backup         = null
  }
  assert {
    condition     = length(xenorchestra_vm.vm) == 3 && alltrue([for v in xenorchestra_vm.vm : length(v.disk) == 1])
    error_message = "three k3s servers without data disks"
  }
  assert {
    condition     = strcontains(module.k3s["k3s-3"].install_command, "K3S_URL='https://192.0.2.21:6443'")
    error_message = "further servers join the first"
  }
}

run "dhcp_without_an_address" {
  command   = plan
  state_key = "dhcp"
  variables {
    addresses = {}
  }
  assert {
    condition     = yamldecode(xenorchestra_vm.vm["single"].cloud_network_config).ethernets.enX0.dhcp4 == true
    error_message = "DHCP when no static address is given"
  }
}

run "refuses_ssh_to_the_world" {
  command = plan
  variables {
    admin_cidrs = ["0.0.0.0/0"]
  }
  expect_failures = [var.admin_cidrs]
}
