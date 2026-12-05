# terraform test: the rendered cloud-config of each role (no provider, no VM).

variables {
  domain          = "sync.example.com"
  image           = "ghcr.io/walshd1/trellis-sync-server@sha256:0000000000000000000000000000000000000000000000000000000000000000"
  secrets_command = "cat /run/fake-secret"
}

run "single_defaults_are_hardened" {
  command = plan

  assert {
    condition     = yamldecode(trimprefix(output.user_data, "#cloud-config\n")).ssh_pwauth == false
    error_message = "SSH password login must be off"
  }
  assert {
    condition     = yamldecode(trimprefix(output.user_data, "#cloud-config\n")).disable_root == true
    error_message = "root login must be off"
  }
  assert {
    condition     = length(yamldecode(trimprefix(output.user_data, "#cloud-config\n")).users[0].ssh_authorized_keys) == 0
    error_message = "no SSH key by default"
  }
  assert {
    condition     = strcontains(output.user_data, "PasswordAuthentication no") && strcontains(output.user_data, "PermitRootLogin no")
    error_message = "sshd hardening drop-in missing"
  }
  assert {
    condition     = strcontains(output.user_data, "unattended-upgrades") && strcontains(output.user_data, "APT::Periodic::Unattended-Upgrade \"1\"")
    error_message = "unattended security updates must be on"
  }
  assert {
    condition     = strcontains(output.compose_yaml, "@sha256:0000000000000000000000000000000000000000000000000000000000000000")
    error_message = "image must be pinned by digest in the Compose file"
  }
  assert {
    condition     = strcontains(output.compose_yaml, "read_only: true") && strcontains(output.compose_yaml, "cap_drop: [ALL]") && strcontains(output.compose_yaml, "no-new-privileges:true")
    error_message = "Compose hardening missing"
  }
  assert {
    condition     = !contains(keys(output.environment), "TRELLIS_SYNC_ROLE")
    error_message = "single mode sets no role"
  }
  assert {
    condition     = output.summary.secrets_from == "command" && !strcontains(output.user_data, "secrets.env.inline")
    error_message = "secrets must come from the command, not user data"
  }
  assert {
    condition     = strcontains(output.user_data, "trellis.service") && !strcontains(output.user_data, "trellis-backup.timer")
    error_message = "unit present; no backup timer without a backup target"
  }
}

run "standby_replicates_over_tls_and_backs_up" {
  command = plan
  variables {
    role = "standby"
    backup = {
      remote_type = "s3"
      bucket      = "trellis-backups"
      options     = { provider = "AWS", region = "eu-central-1", server_side_encryption = "aws:kms" }
    }
    data_device = "/dev/disk/by-id/fake"
  }
  assert {
    condition     = output.environment.TRELLIS_SYNC_ROLE == "standby" && output.environment.TRELLIS_SYNC_REPLICA_FROM == "https://sync.example.com"
    error_message = "standby must replicate from https://<domain>"
  }
  assert {
    condition     = strcontains(output.user_data, "trellis-backup.timer") && output.summary.backup_remote == "backup:trellis-backups/trellis"
    error_message = "backup timer and remote expected"
  }
  assert {
    condition     = strcontains(output.user_data, "env_auth = true") && !strcontains(output.user_data, "secret_access_key")
    error_message = "backup credentials come from the VM identity"
  }
  assert {
    condition     = strcontains(output.user_data, "LABEL=trellis-data")
    error_message = "data disk must be mounted"
  }
}

run "inline_secrets_for_targets_without_a_secret_manager" {
  command = plan
  variables {
    secrets_command = ""
    secrets_env     = "TRELLIS_SYNC_TOKENS=fake-token-for-tests-only-0000"
    backup          = { remote_type = "s3", bucket = "b", encrypt = true }
  }
  assert {
    condition     = output.summary.secrets_from == "user-data" && output.summary.backup_remote == "backupcrypt:"
    error_message = "inline secrets and crypt remote expected"
  }
}

run "refuses_a_tag_without_digest" {
  command = plan
  variables {
    image = "ghcr.io/walshd1/trellis-sync-server:latest"
  }
  expect_failures = [var.image]
}

run "refuses_two_secret_sources" {
  command = plan
  variables {
    secrets_env = "TRELLIS_SYNC_TOKENS=x"
  }
  expect_failures = [var.secrets_command]
}

run "refuses_secrets_in_extra_env" {
  command = plan
  variables {
    extra_env = { TRELLIS_SYNC_REPLICA_TOKEN = "nope" }
  }
  expect_failures = [var.extra_env]
}

run "on_prem_primary_with_host_firewall_and_virtual_ip" {
  command = plan
  variables {
    role          = "primary"
    host_firewall = { admin_cidrs = ["192.0.2.0/24"], metrics_cidrs = ["192.0.2.5/32"] }
    virtual_ip    = { address = "192.0.2.50/32", interface = "ens18", active = true }
  }
  assert {
    condition     = contains(yamldecode(trimprefix(output.user_data, "#cloud-config\n")).runcmd, ["ufw", "default", "deny", "incoming"]) && contains(yamldecode(trimprefix(output.user_data, "#cloud-config\n")).runcmd, ["ufw", "--force", "enable"])
    error_message = "ufw denies inbound by default and is enabled"
  }
  assert {
    condition     = contains(yamldecode(trimprefix(output.user_data, "#cloud-config\n")).runcmd, ["ufw", "allow", "proto", "tcp", "from", "192.0.2.0/24", "to", "any", "port", "22", "comment", "admin-ssh"]) && length([for c in yamldecode(trimprefix(output.user_data, "#cloud-config\n")).runcmd : c if contains(c, "22")]) == 1
    error_message = "SSH only from the admin network"
  }
  assert {
    condition     = contains(yamldecode(trimprefix(output.user_data, "#cloud-config\n")).runcmd, ["/usr/local/sbin/trellis-vip", "up"]) && strcontains(output.user_data, "addr='192.0.2.50/32'") && strcontains(output.user_data, "dev='ens18'") && contains(yamldecode(trimprefix(output.user_data, "#cloud-config\n")).runcmd, ["systemctl", "enable", "trellis-vip.service"])
    error_message = "the primary brings the virtual IP up on ens18"
  }
  assert {
    condition     = contains(yamldecode(trimprefix(output.user_data, "#cloud-config\n")).packages, "ufw") && contains(yamldecode(trimprefix(output.user_data, "#cloud-config\n")).packages, "iputils-arping")
    error_message = "ufw and arping installed"
  }
  assert {
    condition     = output.summary.host_firewall && output.summary.virtual_ip == "192.0.2.50/32" && output.summary.virtual_ip_active
    error_message = "summary reports the firewall and the active virtual IP"
  }
}

run "standby_gets_the_vip_script_but_not_the_address" {
  command = plan
  variables {
    role       = "standby"
    virtual_ip = { address = "192.0.2.50/24", interface = "ens192" }
  }
  assert {
    condition     = strcontains(output.user_data, "/usr/local/sbin/trellis-vip") && !contains(yamldecode(trimprefix(output.user_data, "#cloud-config\n")).runcmd, ["/usr/local/sbin/trellis-vip", "up"])
    error_message = "the standby has trellis-vip but does not take the address"
  }
  assert {
    condition     = !output.summary.host_firewall && !strcontains(output.user_data, "ufw")
    error_message = "no host firewall unless asked for"
  }
}

run "refuses_host_firewall_ssh_to_the_world" {
  command = plan
  variables {
    host_firewall = { admin_cidrs = ["0.0.0.0/0"] }
  }
  expect_failures = [var.host_firewall]
}

run "refuses_a_virtual_ip_without_prefix" {
  command = plan
  variables {
    virtual_ip = { address = "192.0.2.50", interface = "ens18" }
  }
  expect_failures = [var.virtual_ip]
}
