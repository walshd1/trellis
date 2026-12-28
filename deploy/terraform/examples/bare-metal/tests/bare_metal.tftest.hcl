# terraform test with mock providers: no file is written, no server or cluster is contacted. Runs that would execute
# SSH provisioners (delivery = ssh) only plan.
mock_provider "local" {}
mock_provider "kubernetes" {}
mock_provider "helm" {}

variables {
  domain = "sync.example.com"
  image  = "ghcr.io/walshd1/trellis-sync-server@sha256:7777777777777777777777777777777777777777777777777777777777777777"
  backup = { bucket = "trellis-backups", endpoint = "https://minio.example.internal:9000", provider = "Minio", encrypt = true }
  # ephemeral variables left at their defaults are given here, or terraform test refuses the apply runs
  chart_library_tokens     = []
  chart_metrics_token      = ""
  chart_replica_token      = ""
  chart_node_token         = ""
  chart_backup_credentials = {}
}

run "single_server_files" {
  command = apply

  assert {
    condition     = keys(local_sensitive_file.user_data) == ["single"] && local_sensitive_file.user_data["single"].filename == "out/single/user-data" && local_sensitive_file.user_data["single"].file_permission == "0600"
    error_message = "one user-data file, 0600, under out/"
  }
  assert {
    condition     = local_file.meta_data["single"].content == "instance-id: trellis-single\nlocal-hostname: trellis-single\n"
    error_message = "NoCloud meta-data with the instance id"
  }
  assert {
    condition     = module.cloudinit["single"].summary.secrets_from == "command" && strcontains(local_sensitive_file.user_data["single"].content, "cat /etc/trellis/secrets.local.env")
    error_message = "secrets come from the file on the server by default, never from the user data"
  }
  assert {
    condition     = module.cloudinit["single"].summary.host_firewall && module.cloudinit["single"].summary.backup_remote == "backupcrypt:" && module.cloudinit["single"].summary.ssh_password_auth == false
    error_message = "ufw, encrypted backups, no SSH passwords"
  }
  assert {
    condition     = length(terraform_data.apply) == 0 && length(module.trellis) == 0 && length(module.k3s) == 0
    error_message = "files only: nothing applied over SSH, no chart, no k3s"
  }
}

run "ha_pair_over_ssh" {
  command = plan
  variables {
    layout        = "ha"
    delivery      = "ssh"
    hosts         = { primary = { address = "192.0.2.11" }, standby = { address = "192.0.2.12" } }
    virtual_ip    = "192.0.2.50/32"
    interface     = "enp1s0"
    admin_cidrs   = ["192.0.2.0/24"]
    secrets_file  = "/home/ops/trellis-secrets.env"
    fence_command = "ipmitool -I lanplus -H bmc-primary.example.internal -U fence -E chassis power off"
  }
  assert {
    condition     = length(terraform_data.apply) == 2 && length(terraform_data.secrets) == 2
    error_message = "secrets file and cloud-config applied on both servers"
  }
  assert {
    condition     = module.cloudinit["primary"].summary.virtual_ip_active && !module.cloudinit["standby"].summary.virtual_ip_active && module.cloudinit["standby"].environment.TRELLIS_SYNC_ROLE == "standby"
    error_message = "virtual IP on the primary; standby role"
  }
  assert {
    condition     = strcontains(output.promote_command, "--standby trellis-admin@192.0.2.12") && strcontains(output.promote_command, "--fence 'ipmitool")
    error_message = "promote fences out of band"
  }
}

run "k3s_servers" {
  command = apply
  variables {
    kubernetes = "k3s"
    hosts      = { "k3s-1" = { address = "192.0.2.21" }, "k3s-2" = { address = "192.0.2.22" }, "k3s-3" = { address = "192.0.2.23" } }
    k3s_token  = "fake-k3s-join-token-00000000000000000"
  }
  assert {
    condition     = length(local_sensitive_file.user_data) == 3 && length(module.cloudinit) == 0
    error_message = "three k3s cloud-configs, no Compose"
  }
  assert {
    condition     = !strcontains(module.k3s["k3s-1"].install_command, "K3S_URL") && strcontains(module.k3s["k3s-3"].install_command, "K3S_URL='https://192.0.2.21:6443'")
    error_message = "k3s-1 initialises, the others join it"
  }
  assert {
    condition     = strcontains(output.k3s_kubeconfig, "192.0.2.21")
    error_message = "kubeconfig hint names the first server"
  }
}

run "chart_on_an_existing_cluster" {
  command = apply
  variables {
    kubernetes           = "existing"
    image_digest         = "sha256:7777777777777777777777777777777777777777777777777777777777777777"
    chart_library_tokens = ["fake-library-token-000000000"]
    chart_metrics_token  = "fake-metrics-token-0000"
    cluster_issuer       = { create = true, acme_email = "ops@example.com" }
  }
  assert {
    condition     = length(module.trellis) == 1 && length(local_sensitive_file.user_data) == 0
    error_message = "chart only, no cloud-init files"
  }
  assert {
    condition     = module.trellis[0].values.ingress.className == "traefik" && module.trellis[0].public_url == "https://sync.example.com"
    error_message = "Traefik ingress for the domain"
  }
  assert {
    condition     = output.chart.namespace == "trellis"
    error_message = "release in the trellis namespace"
  }
}

run "ssh_with_firewall_needs_admin_networks" {
  command = plan
  variables {
    delivery = "ssh"
    hosts    = { single = { address = "192.0.2.10" } }
  }
  expect_failures = [terraform_data.apply["single"]]
}

run "ha_needs_a_virtual_ip" {
  command = plan
  variables {
    layout = "ha"
  }
  # the fencing check warns as well (no fence_command)
  expect_failures = [local_sensitive_file.user_data["primary"], local_sensitive_file.user_data["standby"], check.ha_fencing]
}
