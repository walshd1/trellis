variable "project_id" {
  description = "STACKIT project id."
  type        = string
  validation {
    condition     = can(regex("^[0-9a-f-]{36}$", var.project_id))
    error_message = "project_id is a UUID."
  }
}

variable "region" {
  description = "STACKIT region (eu01: Germany; eu02: Austria)."
  type        = string
  default     = "eu01"
  validation {
    condition     = can(regex("^eu0[1-9]$", var.region))
    error_message = "region must be eu01, eu02, ..."
  }
}

variable "availability_zones" {
  description = "Zones for the node pool (ske) and the servers (primary first)."
  type        = list(string)
  default     = ["eu01-1", "eu01-2", "eu01-3"]
  validation {
    condition     = length(var.availability_zones) >= 1
    error_message = "at least one zone."
  }
}

variable "name" {
  description = "Name prefix of every resource (ske: the cluster name, at most 11 characters)."
  type        = string
  default     = "trellis"
  validation {
    condition     = can(regex("^[a-z][a-z0-9-]{1,10}$", var.name))
    error_message = "name: 2-11 lower-case letters, digits or dashes."
  }
}

variable "layout" {
  description = "ske: STACKIT Kubernetes Engine with the chart. single: one server. ha: primary + standby servers with a public IP moved on promote."
  type        = string
  default     = "ske"
  validation {
    condition     = contains(["ske", "single", "ha"], var.layout)
    error_message = "layout must be ske, single or ha."
  }
}

variable "domain" {
  description = "Public host name of the sync server."
  type        = string
}

variable "operator_cidrs" {
  description = "Networks allowed to reach the Kubernetes API (ske ACL extension). Never 0.0.0.0/0."
  type        = list(string)
  default     = []
  validation {
    condition     = alltrue([for c in var.operator_cidrs : can(cidrnetmask(c)) && c != "0.0.0.0/0"])
    error_message = "operator_cidrs: CIDR blocks, not 0.0.0.0/0."
  }
}

variable "kubernetes_version_min" {
  description = "Minimum Kubernetes version of the SKE cluster (patch updates are automatic)."
  type        = string
  default     = "1.33"
}

variable "machine_type" {
  description = "Node / server machine type."
  type        = string
  default     = "c2i.2"
}

variable "nodes" {
  description = "ske node pool: minimum and maximum (spread over availability_zones)."
  type        = object({ min = number, max = number })
  default     = { min = 3, max = 6 }
  validation {
    condition     = var.nodes.min >= 1 && var.nodes.max >= var.nodes.min
    error_message = "nodes: min >= 1 and max >= min."
  }
}

variable "server_image_id" {
  description = "single / ha: id of an Ubuntu 24.04 image in the region (stackit image list)."
  type        = string
  default     = ""
}

variable "volume_gb" {
  description = "Data volume size per server (single / ha)."
  type        = number
  default     = 20
}

variable "volume_kms_service_account" {
  description = "single / ha: e-mail of a service account allowed to use the KMS key; when set, data volumes are encrypted with a customer-managed KMS key."
  type        = string
  default     = ""
}

variable "backup_crypt_password" {
  description = "Optional rclone-obscured password to encrypt backups client-side (single / ha)."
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
