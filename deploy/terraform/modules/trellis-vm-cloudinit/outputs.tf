output "user_data" {
  description = "The cloud-config document (#cloud-config). Sensitive because it holds secrets_env when that is used."
  value       = "#cloud-config\n${yamlencode(local.cloud_config)}"
  sensitive   = true
}

output "compose_yaml" {
  description = "The Compose file written to /opt/trellis/compose.yml (no secrets)."
  value       = local.compose
}

output "caddyfile" {
  description = "The Caddyfile written to /etc/trellis/Caddyfile."
  value       = local.caddyfile
}

output "environment" {
  description = "Non-secret environment of the sync server container."
  value       = local.env
}

output "summary" {
  description = "Facts the examples and tests check: role, SSH password login, backup target, secret source."
  value = {
    role               = var.role
    ssh_password_auth  = false
    ssh_keys           = length(var.ssh_authorized_keys)
    backup_enabled     = local.backup_on
    backup_remote      = local.remote_path
    secrets_from       = var.secrets_command != "" ? "command" : "user-data"
    unattended_upgrade = true
    image              = var.image
    host_firewall      = var.host_firewall != null
    virtual_ip         = try(var.virtual_ip.address, null)
    virtual_ip_active  = local.vip_active
  }
}
