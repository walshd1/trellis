variable "name" {
  description = "Name prefix of every resource."
  type        = string
  default     = "trellis"
  validation {
    condition     = can(regex("^[a-z][a-z0-9-]{1,20}$", var.name))
    error_message = "name: 2-21 lower-case letters, digits or dashes."
  }
}

variable "location" {
  description = "Hetzner location: fsn1 (Falkenstein), nbg1 (Nuremberg) or hel1 (Helsinki) keep data in the EU."
  type        = string
  default     = "fsn1"
  validation {
    condition     = contains(["fsn1", "nbg1", "hel1", "ash", "hil", "sin"], var.location)
    error_message = "location must be a Hetzner Cloud location."
  }
}

variable "layout" {
  description = "single: one server. ha: primary + standby with a floating IP moved on promote. k3s: three k3s servers behind a load balancer (install the chart afterwards, README)."
  type        = string
  default     = "single"
  validation {
    condition     = contains(["single", "ha", "k3s"], var.layout)
    error_message = "layout must be single, ha or k3s."
  }
}

variable "domain" {
  description = "Public host name of the sync server."
  type        = string
}

variable "image" {
  description = "Sync server image pinned by digest (single / ha)."
  type        = string
  validation {
    condition     = can(regex("@sha256:[0-9a-f]{64}$", var.image))
    error_message = "image must be pinned by digest."
  }
}

variable "server_type" {
  description = "Server type (check the current list: hcloud server-type list)."
  type        = string
  default     = "cx22"
}

variable "network_cidr" {
  description = "Private network range."
  type        = string
  default     = "10.50.0.0/16"
}

variable "client_cidrs" {
  description = "Who may reach 443 (and 80 for ACME / redirect)."
  type        = list(string)
  default     = ["0.0.0.0/0", "::/0"]
}

variable "admin_cidrs" {
  description = "Networks allowed to reach SSH (and the k3s API on 6443). Empty by default: use the Hetzner console."
  type        = list(string)
  default     = []
  validation {
    condition     = !contains(var.admin_cidrs, "0.0.0.0/0") && !contains(var.admin_cidrs, "::/0")
    error_message = "admin_cidrs must not open SSH to the whole internet."
  }
}

variable "ssh_public_keys" {
  description = "SSH public keys for the admin user (optional)."
  type        = list(string)
  default     = []
}

variable "volume_gb" {
  description = "Size of each data volume (single / ha)."
  type        = number
  default     = 20
}

variable "k3s_version" {
  description = "Exact k3s release for layout k3s."
  type        = string
  default     = "v1.33.4+k3s1"
}

variable "k3s_token" {
  description = "k3s join token (32+ characters) for layout k3s. Lands in user data and state."
  type        = string
  default     = ""
  sensitive   = true
}

variable "backup" {
  description = "Backups to Hetzner Object Storage (S3): an existing bucket with versioning and Object Lock (README: create it with the S3 API), and its endpoint."
  type = object({
    bucket   = string
    endpoint = optional(string, "")
  })
}

variable "backup_access_key" {
  description = "Object Storage access key. Hetzner has no instance identity: it lands in user data and state."
  type        = string
  sensitive   = true
}

variable "backup_secret_key" {
  description = "Object Storage secret key (user data and state)."
  type        = string
  sensitive   = true
}

variable "backup_crypt_password" {
  description = "Optional rclone-obscured password (rclone obscure) to encrypt backups client-side before upload. Recommended: Object Storage has no customer-managed keys."
  type        = string
  default     = ""
  sensitive   = true
}

variable "library_tokens" {
  description = "Library tokens (single / ha). Without a secret manager they land in user data and state."
  type        = list(string)
  default     = []
  sensitive   = true
}

variable "replica_token" {
  description = "Replication token (32+ characters) for layout ha."
  type        = string
  default     = ""
  sensitive   = true
}

variable "acme_email" {
  description = "Contact e-mail for Let's Encrypt (optional)."
  type        = string
  default     = ""
}
