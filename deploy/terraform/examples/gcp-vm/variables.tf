variable "project_id" {
  description = "Google Cloud project id."
  type        = string
}

variable "region" {
  description = "Region, e.g. europe-west3."
  type        = string
  default     = "europe-west3"
}

variable "zones" {
  description = "Zones of the single server / of primary and standby (two different zones for ha)."
  type        = list(string)
  default     = ["europe-west3-a", "europe-west3-b"]
  validation {
    condition     = length(var.zones) == 2 && var.zones[0] != var.zones[1]
    error_message = "zones: two different zones."
  }
}

variable "name" {
  description = "Name prefix of every resource."
  type        = string
  default     = "trellis"
  validation {
    condition     = can(regex("^[a-z][a-z0-9-]{1,20}$", var.name))
    error_message = "name: 2-21 lower-case letters, digits or dashes."
  }
}

variable "layout" {
  description = "single, or ha (primary + standby in two zones; the static IP moves on promote, scripts/promote.sh)."
  type        = string
  default     = "single"
  validation {
    condition     = contains(["single", "ha"], var.layout)
    error_message = "layout must be single or ha."
  }
}

variable "domain" {
  description = "Public host name of the sync server."
  type        = string
}

variable "image" {
  description = "Sync server image pinned by digest (<repository>@sha256:<64 hex>)."
  type        = string
  validation {
    condition     = can(regex("@sha256:[0-9a-f]{64}$", var.image))
    error_message = "image must be pinned by digest."
  }
}

variable "machine_type" {
  description = "Machine type."
  type        = string
  default     = "e2-small"
}

variable "subnet_cidr" {
  description = "CIDR of the subnet."
  type        = string
  default     = "10.43.0.0/24"
}

variable "client_cidrs" {
  description = "Who may reach 443 (and 80 for ACME / redirect)."
  type        = list(string)
  default     = ["0.0.0.0/0"]
}

variable "data_disk_gb" {
  description = "Size of the CMEK-encrypted data disk."
  type        = number
  default     = 20
}

variable "backup_retention_days" {
  description = "Retention policy of the backup bucket (days)."
  type        = number
  default     = 30
  validation {
    condition     = var.backup_retention_days >= 1 && var.backup_retention_days <= 3650
    error_message = "backup_retention_days must be 1-3650."
  }
}

variable "dns_zone" {
  description = "Optional Cloud DNS managed zone name for an A record."
  type        = string
  default     = ""
}

variable "acme_email" {
  description = "Contact e-mail for Let's Encrypt (optional)."
  type        = string
  default     = ""
}

variable "library_tokens" {
  description = "Library tokens. Ephemeral: written to Secret Manager write-only, never stored in state."
  type        = list(string)
  sensitive   = true
  ephemeral   = true
}

variable "replica_token" {
  description = "Replication token (32+ characters) for layout ha. Ephemeral, write-only."
  type        = string
  default     = ""
  sensitive   = true
  ephemeral   = true
}

variable "secret_version" {
  description = "Bump to write a new secret version."
  type        = number
  default     = 1
}

variable "labels" {
  description = "Extra labels for every resource."
  type        = map(string)
  default     = {}
}
