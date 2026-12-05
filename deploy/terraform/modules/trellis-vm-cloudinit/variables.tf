variable "role" {
  description = "single: one server. primary / standby: one half of an HA pair on two VMs (the standby follows the primary and is promoted by hand, see README)."
  type        = string
  default     = "single"
  validation {
    condition     = contains(["single", "primary", "standby"], var.role)
    error_message = "role must be single, primary or standby."
  }
}

variable "domain" {
  description = "Public host name of the sync server (DNS points at the VM, its floating IP or the load balancer)."
  type        = string
  validation {
    condition     = can(regex("^[a-z0-9]([a-z0-9.-]*[a-z0-9])?$", var.domain)) && length(var.domain) <= 253
    error_message = "domain must be a lower-case host name such as sync.example.com."
  }
}

variable "image" {
  description = "Trellis sync server image pinned by digest, e.g. ghcr.io/walshd1/trellis-sync-server@sha256:<64 hex>. Tags alone are refused."
  type        = string
  validation {
    condition     = can(regex("^[a-z0-9./:_-]+@sha256:[0-9a-f]{64}$", var.image))
    error_message = "image must be pinned by digest: <repository>@sha256:<64 hex characters>."
  }
}

variable "caddy_image" {
  description = "Caddy image (TLS termination), pinned by digest. The default is the digest server/docker-compose.yml uses."
  type        = string
  default     = "caddy:2-alpine@sha256:003a97808e781aa9f7e75cc2f43d34d461099031faf5e20faefb9f61126836f0"
  validation {
    condition     = can(regex("@sha256:[0-9a-f]{64}$", var.caddy_image))
    error_message = "caddy_image must be pinned by digest."
  }
}

variable "tls_mode" {
  description = "acme: Caddy gets a public certificate (Let's Encrypt; ports 80/443 reachable). internal: Caddy uses its own CA (behind a load balancer that re-encrypts, or air-gapped with your own trust)."
  type        = string
  default     = "acme"
  validation {
    condition     = contains(["acme", "internal"], var.tls_mode)
    error_message = "tls_mode must be acme or internal."
  }
}

variable "acme_email" {
  description = "Contact e-mail for the ACME account (optional)."
  type        = string
  default     = ""
}

variable "secrets_command" {
  description = "Shell command run as root before every start that prints the secret environment file (TRELLIS_SYNC_TOKENS=..., TRELLIS_SYNC_REPLICA_TOKEN=..., backup keys) on stdout, e.g. a secret-manager CLI call using the VM's identity. Preferred: the secrets never enter user data or Terraform state."
  type        = string
  default     = ""
  validation {
    condition     = (var.secrets_command == "") != (var.secrets_env == null)
    error_message = "Set exactly one of secrets_command (preferred) or secrets_env."
  }
}

variable "secrets_env" {
  description = "Only for targets without a secret manager: the secret environment file itself (KEY=value lines). It ends up in the VM's user data and in Terraform state; protect both. Leave null when secrets_command is set."
  type        = string
  default     = null
  sensitive   = true
}

variable "extra_env" {
  description = "Extra non-secret TRELLIS_* environment for the sync server container (docs/OPERATIONS.md, Environment variable reference)."
  type        = map(string)
  default     = {}
  validation {
    condition     = alltrue([for k in keys(var.extra_env) : can(regex("^[A-Z][A-Z0-9_]*$", k)) && !can(regex("TOKEN|SECRET|PASSWORD|PSK|KEY$", k))])
    error_message = "extra_env keys must be upper-case variable names; secrets (TOKEN, SECRET, PASSWORD, PSK, KEY) belong in the secret environment."
  }
}

variable "replication_url" {
  description = "Standby only: the URL the standby replicates from. Default https://<domain>, i.e. over TLS through the address that points at the primary."
  type        = string
  default     = ""
  validation {
    condition     = var.replication_url == "" || startswith(var.replication_url, "https://")
    error_message = "replication_url must use https://."
  }
}

variable "data_device" {
  description = "Block device of a separate data disk (e.g. /dev/disk/by-id/...). Formatted ext4 on first boot if empty and mounted at /var/lib/trellis. Empty keeps the data on the boot disk."
  type        = string
  default     = ""
}

variable "backup" {
  description = "Nightly backup (trellis-sync-server backup + verify, then rclone copy to object storage). remote_type is an rclone backend (s3, gcs, azureblob); options are rclone options for it (no secrets: credentials come from the VM identity or from RCLONE_CONFIG_BACKUP_* lines in the secret environment). encrypt wraps the remote in rclone crypt (RCLONE_CONFIG_BACKUPCRYPT_PASSWORD in the secret environment)."
  type = object({
    remote_type = string
    bucket      = string
    prefix      = optional(string, "trellis")
    options     = optional(map(string), {})
    schedule    = optional(string, "*-*-* 03:15:00")
    keep_local  = optional(number, 3)
    encrypt     = optional(bool, false)
  })
  default = null
  validation {
    condition     = var.backup == null || contains(["s3", "gcs", "azureblob", "swift"], try(var.backup.remote_type, ""))
    error_message = "backup.remote_type must be s3, gcs, azureblob or swift."
  }
}

variable "ssh_authorized_keys" {
  description = "SSH public keys for the admin user. Empty by default: use the target's session manager (SSM, IAP, Bastion, console). Password login is always off."
  type        = list(string)
  default     = []
}

variable "admin_user" {
  description = "Name of the admin user cloud-init creates (sudo with key only)."
  type        = string
  default     = "trellis-admin"
}

variable "install_packages" {
  description = "Install Docker, rclone and unattended-upgrades from the distribution (Ubuntu 24.04 LTS). false for images that already contain them (air-gapped)."
  type        = bool
  default     = true
}

variable "extra_packages" {
  description = "Further distribution packages (for example a secret-manager CLI used by secrets_command)."
  type        = list(string)
  default     = []
}

variable "extra_runcmd" {
  description = "Commands run once on first boot before the service starts (for example installing the secret-manager CLI)."
  type        = list(string)
  default     = []
}

variable "metrics" {
  description = "Expose the metrics listener on the private interface (TRELLIS_METRICS=1; put TRELLIS_METRICS_TOKEN in the secret environment). Bind address, e.g. 10.0.1.10:9464."
  type        = string
  default     = ""
}

variable "host_firewall" {
  description = "ufw on the VM, for targets without a provider firewall (on-prem hypervisors, bare metal): inbound denied except 443/tcp, 443/udp and 80/tcp from client_cidrs, SSH from admin_cidrs and the metrics port from metrics_cidrs. Note that Docker publishes ports past ufw: only Caddy's 80/443 (and the metrics bind address) are published. null leaves the host firewall alone."
  type = object({
    client_cidrs  = optional(list(string), ["0.0.0.0/0", "::/0"])
    admin_cidrs   = optional(list(string), [])
    metrics_cidrs = optional(list(string), [])
  })
  default = null
  validation {
    condition     = var.host_firewall == null || (!contains(try(var.host_firewall.admin_cidrs, []), "0.0.0.0/0") && !contains(try(var.host_firewall.admin_cidrs, []), "::/0"))
    error_message = "host_firewall.admin_cidrs must not open SSH to the whole internet."
  }
}

variable "virtual_ip" {
  description = "A LAN address that moves between the two halves of an HA pair where no cloud API moves one (on-prem hypervisors, bare metal). Both VMs get /usr/local/sbin/trellis-vip up|down|status; the one with active = true (the primary) brings it up at first boot. address in CIDR form (e.g. 192.0.2.50/32 or /24), interface the NIC that carries it (ens18 on Proxmox, ens192 on vSphere, enX0 on XCP-ng)."
  type = object({
    address   = string
    interface = string
    active    = optional(bool, false)
  })
  default = null
  validation {
    condition     = var.virtual_ip == null || (can(cidrhost(try(var.virtual_ip.address, ""), 0)) && can(regex("^[a-zA-Z0-9._-]{1,15}$", try(var.virtual_ip.interface, ""))))
    error_message = "virtual_ip.address must be in CIDR form (192.0.2.50/32) and interface a network interface name."
  }
}
