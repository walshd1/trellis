variable "subscription_id" {
  description = "Azure subscription id."
  type        = string
}

variable "location" {
  description = "Azure region, e.g. germanywestcentral."
  type        = string
  default     = "germanywestcentral"
}

variable "name" {
  description = "Name prefix (3-12 lower-case letters or digits)."
  type        = string
  default     = "trellis"
  validation {
    condition     = can(regex("^[a-z][a-z0-9]{2,11}$", var.name))
    error_message = "name: 3-12 lower-case letters or digits."
  }
}

variable "layout" {
  description = "single, or ha (primary + standby in zones 1 and 2; the public IP moves on promote, scripts/promote.sh)."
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

variable "vm_size" {
  description = "VM size (SCSI data disks: the data disk appears as /dev/disk/azure/scsi1/lun0)."
  type        = string
  default     = "Standard_B2s"
}

variable "vnet_cidr" {
  description = "Address space of the VNet."
  type        = string
  default     = "10.46.0.0/16"
}

variable "client_cidrs" {
  description = "Who may reach 443 (and 80 for ACME / redirect)."
  type        = list(string)
  default     = ["0.0.0.0/0"]
}

variable "operator_cidrs" {
  description = "Public networks of whoever runs Terraform (Key Vault and storage firewalls). Never 0.0.0.0/0."
  type        = list(string)
  validation {
    condition     = length(var.operator_cidrs) > 0 && alltrue([for c in var.operator_cidrs : can(cidrnetmask(c)) && c != "0.0.0.0/0"])
    error_message = "operator_cidrs: at least one CIDR block, not 0.0.0.0/0."
  }
}

variable "admin_ssh_public_key" {
  description = "SSH public key Azure requires at creation (password login is off). SSH is reachable only through Azure Bastion, when enabled."
  type        = string
}

variable "bastion" {
  description = "Create Azure Bastion (Standard, native-client tunnelling) for shell access. Without it there is no inbound SSH path at all (use Run Command)."
  type        = bool
  default     = false
}

variable "data_disk_gb" {
  description = "Size of the CMK-encrypted data disk."
  type        = number
  default     = 32
}

variable "encryption_at_host" {
  description = "Encrypt temp disks and caches at the host (needs the EncryptionAtHost feature registered on the subscription)."
  type        = bool
  default     = false
}

variable "backup_retention_days" {
  description = "Version-level immutability period of the backup storage account (days)."
  type        = number
  default     = 30
  validation {
    condition     = var.backup_retention_days >= 1 && var.backup_retention_days <= 3650
    error_message = "backup_retention_days must be 1-3650."
  }
}

variable "dns_zone" {
  description = "Optional Azure DNS zone: { name, resource_group } for an A record."
  type        = object({ name = string, resource_group = string })
  default     = null
}

variable "acme_email" {
  description = "Contact e-mail for Let's Encrypt (optional)."
  type        = string
  default     = ""
}

variable "library_tokens" {
  description = "Library tokens. Ephemeral: written to Key Vault write-only, never stored in state."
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
  description = "Bump to write a new Key Vault secret version."
  type        = number
  default     = 1
}

variable "tags" {
  description = "Extra tags for every resource."
  type        = map(string)
  default     = {}
}
