variable "region" {
  description = "AWS region, e.g. eu-central-1."
  type        = string
  validation {
    condition     = can(regex("^[a-z]{2}(-[a-z]+)+-[0-9]$", var.region))
    error_message = "region must look like eu-central-1."
  }
}

variable "name" {
  description = "Name prefix of every resource."
  type        = string
  default     = "trellis"
  validation {
    condition     = can(regex("^[a-z][a-z0-9-]{1,20}$", var.name))
    error_message = "name: 2-21 lower-case letters, digits or dashes, starting with a letter."
  }
}

variable "layout" {
  description = "single: one EC2 instance. ha: primary + warm standby in two availability zones; the Elastic IP moves on promote (scripts/promote.sh)."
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

variable "instance_type" {
  description = "EC2 instance type (Nitro, so EBS volumes appear as NVMe)."
  type        = string
  default     = "t3.small"
}

variable "ami_id" {
  description = "AMI id; empty picks the newest Canonical Ubuntu 24.04 LTS amd64 image."
  type        = string
  default     = ""
}

variable "vpc_cidr" {
  description = "CIDR of the new VPC."
  type        = string
  default     = "10.40.0.0/16"
  validation {
    condition     = can(cidrnetmask(var.vpc_cidr))
    error_message = "vpc_cidr must be a CIDR block."
  }
}

variable "client_cidrs" {
  description = "Who may reach HTTPS (443) and the ACME/redirect port 80. Default: everyone (the apps sync from anywhere)."
  type        = list(string)
  default     = ["0.0.0.0/0"]
  validation {
    condition     = alltrue([for c in var.client_cidrs : can(cidrnetmask(c))])
    error_message = "client_cidrs must be CIDR blocks."
  }
}

variable "data_volume_gb" {
  description = "Size of the encrypted data volume (GiB)."
  type        = number
  default     = 20
  validation {
    condition     = var.data_volume_gb >= 8
    error_message = "data_volume_gb must be at least 8."
  }
}

variable "backup_retention_days" {
  description = "Object Lock retention of each backup object (days) and expiry of non-current versions."
  type        = number
  default     = 30
  validation {
    condition     = var.backup_retention_days >= 1 && var.backup_retention_days <= 3650
    error_message = "backup_retention_days must be 1-3650."
  }
}

variable "object_lock_mode" {
  description = "GOVERNANCE (privileged users can shorten retention) or COMPLIANCE (nobody can, not even the root user)."
  type        = string
  default     = "GOVERNANCE"
  validation {
    condition     = contains(["GOVERNANCE", "COMPLIANCE"], var.object_lock_mode)
    error_message = "object_lock_mode must be GOVERNANCE or COMPLIANCE."
  }
}

variable "route53_zone_id" {
  description = "Optional Route 53 hosted zone id: creates an A record for domain pointing at the Elastic IP."
  type        = string
  default     = ""
}

variable "acme_email" {
  description = "Contact e-mail for Let's Encrypt (optional)."
  type        = string
  default     = ""
}

variable "library_tokens" {
  description = "Library tokens (20-512 characters each). Ephemeral: written to Secrets Manager with a write-only attribute, never stored in state."
  type        = list(string)
  sensitive   = true
  ephemeral   = true
}

variable "replica_token" {
  description = "Replication token for layout ha (32+ characters). Ephemeral, write-only."
  type        = string
  default     = ""
  sensitive   = true
  ephemeral   = true
}

variable "secret_version" {
  description = "Bump to write new secret values to Secrets Manager (write-only attributes are sent only when this changes)."
  type        = number
  default     = 1
}

variable "tags" {
  description = "Extra tags for every resource."
  type        = map(string)
  default     = {}
}
