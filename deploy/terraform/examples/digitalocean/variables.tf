variable "name" {
  description = "Name prefix of every resource."
  type        = string
  default     = "trellis"
  validation {
    condition     = can(regex("^[a-z][a-z0-9-]{1,20}$", var.name))
    error_message = "name: 2-21 lower-case letters, digits or dashes."
  }
}

variable "region" {
  description = "Region: fra1 (Frankfurt), ams3 (Amsterdam) or lon1 (London) keep data in Europe."
  type        = string
  default     = "fra1"
  validation {
    condition     = can(regex("^[a-z]{3}[0-9]$", var.region))
    error_message = "region is a DigitalOcean region slug such as fra1."
  }
}

variable "layout" {
  description = "doks: managed Kubernetes with the chart. single: one Droplet. ha: primary + standby Droplets with a reserved IP moved on promote."
  type        = string
  default     = "doks"
  validation {
    condition     = contains(["doks", "single", "ha"], var.layout)
    error_message = "layout must be doks, single or ha."
  }
}

variable "domain" {
  description = "Public host name of the sync server."
  type        = string
}

variable "vpc_cidr" {
  description = "Range of the VPC."
  type        = string
  default     = "10.70.0.0/20"
  validation {
    condition     = can(cidrnetmask(var.vpc_cidr))
    error_message = "vpc_cidr must be a CIDR block."
  }
}

variable "operator_cidrs" {
  description = "Networks allowed to reach the Kubernetes API (doks) or SSH (single / ha, only when ssh_keys are set). Never 0.0.0.0/0."
  type        = list(string)
  default     = []
  validation {
    condition     = alltrue([for c in var.operator_cidrs : can(cidrnetmask(c)) && c != "0.0.0.0/0" && c != "::/0"])
    error_message = "operator_cidrs: CIDR blocks, not the whole internet."
  }
}

variable "kube_version" {
  description = "DOKS version slug (doctl kubernetes options versions)."
  type        = string
  default     = "1.33.1-do.0"
}

variable "node_size" {
  description = "Node / Droplet size slug."
  type        = string
  default     = "s-2vcpu-4gb"
}

variable "nodes" {
  description = "doks node pool: minimum and maximum (autoscaling)."
  type        = object({ min = number, max = number })
  default     = { min = 3, max = 5 }
  validation {
    condition     = var.nodes.min >= 1 && var.nodes.max >= var.nodes.min
    error_message = "nodes: min >= 1 and max >= min."
  }
}

variable "volume_gb" {
  description = "Data volume size per Droplet (single / ha)."
  type        = number
  default     = 20
}

variable "ssh_keys" {
  description = "Fingerprints / ids of DigitalOcean SSH keys for the admin user (single / ha; empty: Recovery Console only)."
  type        = list(string)
  default     = []
}

variable "backup_crypt_password" {
  description = "Optional rclone-obscured password to encrypt backups client-side (single / ha): Spaces has no customer-managed keys."
  type        = string
  default     = ""
  sensitive   = true
}

variable "mode" {
  description = "Kubernetes layout: chart mode single, ha or cluster."
  type        = string
  default     = "ha"
  validation {
    condition     = contains(["single", "ha", "cluster"], var.mode)
    error_message = "mode must be single, ha or cluster."
  }
}

variable "image_digest" {
  description = "sha256 digest of the sync server image."
  type        = string
  validation {
    condition     = can(regex("^sha256:[0-9a-f]{64}$", var.image_digest))
    error_message = "image_digest must be sha256:<64 hex>."
  }
}

variable "cluster_nodes" {
  description = "Mode cluster: number of Trellis nodes."
  type        = number
  default     = 2
}

variable "library_tokens" {
  description = "Library tokens. Kubernetes: written write-only to the cluster (not in state). VMs: in user data, so in state."
  type        = list(string)
  sensitive   = true
}

variable "metrics_token" {
  description = "Metrics bearer token (16+ characters). Kubernetes: write-only. VMs: user data and state."
  type        = string
  default     = ""
  sensitive   = true
}

variable "replica_token" {
  description = "Replication token (32+ characters) for chart mode ha or the VM HA pair. Kubernetes: write-only. VMs: user data and state."
  type        = string
  default     = ""
  sensitive   = true
}

variable "node_token" {
  description = "Node token (32+ characters) for chart mode cluster. Write-only."
  type        = string
  default     = ""
  sensitive   = true
}

variable "secret_revision" {
  description = "Bump to rewrite the Kubernetes Secret."
  type        = number
  default     = 1
}

variable "acme_email" {
  description = "Contact e-mail for Let's Encrypt (cert-manager ACME issuer)."
  type        = string
  validation {
    condition     = can(regex("^[^@ ]+@[^@ ]+$", var.acme_email))
    error_message = "acme_email must be an e-mail address."
  }
}

variable "backup_retention_days" {
  description = "Retention of each backup, in days (Object Lock where the target has it); the lifecycle removes old versions after it."
  type        = number
  default     = 30
  validation {
    condition     = var.backup_retention_days >= 1 && var.backup_retention_days <= 3650
    error_message = "backup_retention_days must be 1-3650."
  }
}
