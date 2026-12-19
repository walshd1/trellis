# terraform test with a mock proxmox provider: no Proxmox VE node is contacted.
mock_provider "proxmox" {
  mock_resource "proxmox_download_file" {
    defaults = { id = "local:iso/trellis-ubuntu-24.04-cloudimg-amd64.img" }
  }
  mock_resource "proxmox_virtual_environment_file" {
    defaults = { id = "local:snippets/trellis-user-data.yaml" }
  }
}

variables {
  proxmox_endpoint  = "https://pve1.example.internal:8006/"
  node_names        = ["pve1", "pve2", "pve3"]
  domain            = "sync.example.com"
  image             = "ghcr.io/walshd1/trellis-sync-server@sha256:9999999999999999999999999999999999999999999999999999999999999999"
  addresses         = { single = "192.0.2.10/24" }
  gateway           = "192.0.2.1"
  library_tokens    = ["fake-library-token-000000000"]
  backup            = { bucket = "trellis-backups", endpoint = "https://minio.example.internal:9000", provider = "Minio" }
  backup_access_key = "fake-access"
  backup_secret_key = "fake-secret"
}

run "single_vm_from_the_cloud_image" {
  command = apply

  assert {
    condition     = length(proxmox_virtual_environment_vm.vm) == 1 && proxmox_virtual_environment_vm.vm["single"].node_name == "pve1" && proxmox_virtual_environment_vm.vm["single"].vm_id == 4100
    error_message = "one VM on the first node with the first id"
  }
  assert {
    condition     = proxmox_virtual_environment_vm.vm["single"].disk[0].file_id == proxmox_download_file.ubuntu["pve1"].id && length(proxmox_download_file.ubuntu) == 1
    error_message = "boot disk imported from the cloud image downloaded to the node"
  }
  assert {
    condition     = proxmox_virtual_environment_vm.vm["single"].disk[1].interface == "scsi1" && strcontains(proxmox_virtual_environment_file.user_data["single"].source_raw[0].data, "scsi-0QEMU_QEMU_HARDDISK_drive-scsi1")
    error_message = "the data disk on scsi1 is the one cloud-init formats and mounts"
  }
  assert {
    condition     = proxmox_virtual_environment_vm.vm["single"].initialization[0].user_data_file_id == proxmox_virtual_environment_file.user_data["single"].id && proxmox_virtual_environment_file.user_data["single"].content_type == "snippets"
    error_message = "cloud-init user data comes from the snippet"
  }
  assert {
    condition     = proxmox_virtual_environment_vm.vm["single"].initialization[0].ip_config[0].ipv4[0].address == "192.0.2.10/24" && proxmox_virtual_environment_vm.vm["single"].initialization[0].ip_config[0].ipv4[0].gateway == "192.0.2.1"
    error_message = "static address and gateway"
  }
  assert {
    condition     = proxmox_virtual_environment_firewall_options.vm["single"].input_policy == "DROP" && proxmox_virtual_environment_vm.vm["single"].network_device[0].firewall
    error_message = "Proxmox VE firewall drops unmatched inbound traffic"
  }
  assert {
    condition     = alltrue([for r in proxmox_virtual_environment_firewall_rules.vm["single"].rule : contains(["80", "443"], r.dport)])
    error_message = "only 80 and 443 are open by default (no SSH)"
  }
  assert {
    condition     = module.cloudinit["single"].summary.backup_remote == "backup:trellis-backups/trellis" && module.cloudinit["single"].summary.ssh_password_auth == false && module.cloudinit["single"].summary.secrets_from == "user-data"
    error_message = "backups to S3; no SSH passwords; inline secrets without secrets_command"
  }
  assert {
    condition     = proxmox_virtual_environment_vm.vm["single"].protection && output.public_address == "192.0.2.10"
    error_message = "protected VM; DNS target is its address"
  }
}

run "ha_pair_on_two_nodes_with_virtual_ip" {
  command   = apply
  state_key = "ha"
  variables {
    layout          = "ha"
    addresses       = { primary = "192.0.2.11/24", standby = "192.0.2.12/24" }
    virtual_ip      = "192.0.2.50/32"
    secrets_command = "cat /etc/trellis/secrets.local.env"
    library_tokens  = []
    admin_cidrs     = ["192.0.2.0/24"]
  }
  assert {
    condition     = proxmox_virtual_environment_vm.vm["primary"].node_name != proxmox_virtual_environment_vm.vm["standby"].node_name
    error_message = "primary and standby on different nodes"
  }
  assert {
    condition     = module.cloudinit["primary"].summary.virtual_ip_active && !module.cloudinit["standby"].summary.virtual_ip_active && module.cloudinit["standby"].environment.TRELLIS_SYNC_ROLE == "standby"
    error_message = "the primary holds the virtual IP; the standby follows"
  }
  assert {
    condition     = module.cloudinit["primary"].summary.secrets_from == "command" && !strcontains(proxmox_virtual_environment_file.user_data["primary"].source_raw[0].data, "fake-access")
    error_message = "with secrets_command no secret reaches the snippet"
  }
  assert {
    condition     = anytrue([for r in proxmox_virtual_environment_firewall_rules.vm["primary"].rule : r.dport == "22" && r.source == "192.0.2.0/24"])
    error_message = "SSH only from the admin network"
  }
  assert {
    condition     = output.public_address == "192.0.2.50" && strcontains(output.promote_command, "qm stop 4100") && strcontains(output.promote_command, "--standby trellis-admin@192.0.2.12")
    error_message = "DNS points at the virtual IP; promote fences the primary's VM id"
  }
}

run "k3s_cluster_from_a_template" {
  command   = apply
  state_key = "k3s"
  variables {
    layout         = "k3s"
    template_vm_id = 9000
    addresses      = { "k3s-1" = "192.0.2.21/24", "k3s-2" = "192.0.2.22/24", "k3s-3" = "192.0.2.23/24" }
    k3s_token      = "fake-k3s-join-token-00000000000000000"
    library_tokens = []
    backup         = null
  }
  assert {
    condition     = length(proxmox_virtual_environment_vm.vm) == 3 && length(proxmox_download_file.ubuntu) == 0 && proxmox_virtual_environment_vm.vm["k3s-2"].clone[0].vm_id == 9000
    error_message = "three VMs cloned from the template, no download"
  }
  assert {
    condition     = length(toset([for v in proxmox_virtual_environment_vm.vm : v.node_name])) == 3
    error_message = "one k3s server per node"
  }
  assert {
    condition     = strcontains(module.k3s["k3s-2"].install_command, "K3S_URL='https://192.0.2.21:6443'") && length(proxmox_virtual_environment_firewall_options.vm) == 0
    error_message = "further servers join the first; no Compose firewall objects"
  }
}

run "ha_needs_a_virtual_ip" {
  command = plan
  variables {
    layout        = "ha"
    addresses     = { primary = "192.0.2.11/24", standby = "192.0.2.12/24" }
    replica_token = "fake-replica-token-0000000000000000000"
  }
  expect_failures = [proxmox_virtual_environment_vm.vm["primary"], proxmox_virtual_environment_vm.vm["standby"]]
}

run "refuses_ssh_to_the_world" {
  command = plan
  variables {
    admin_cidrs = ["0.0.0.0/0"]
  }
  expect_failures = [var.admin_cidrs]
}
