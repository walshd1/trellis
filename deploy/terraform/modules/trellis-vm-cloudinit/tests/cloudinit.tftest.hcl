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
