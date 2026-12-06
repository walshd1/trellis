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
  description = "Data center location: de/fra (Frankfurt), de/txl (Berlin), de/fra/2, es/vit (Logroño), fr/par (Paris), gb/lhr, ..."
  type        = string
  default     = "de/fra"
  validation {
    condition     = can(regex("^[a-z]{2}/[a-z]{3}(/[0-9])?$", var.location))
    error_message = "location is an IONOS location such as de/fra."
  }
}

variable "s3_region" {
  description = "IONOS Object Storage region of the backup bucket (eu-central-3 = Berlin, de = Frankfurt, eu-central-2 = Berlin, eu-south-2 = Logroño)."
  type        = string
  default     = "eu-central-3"
}

variable "layout" {
  description = "k8s: Managed Kubernetes (private node pool) with the chart. single: one server. ha: primary + standby servers sharing a failover IP."
  type        = string
  default     = "k8s"
  validation {
    condition     = contains(["k8s", "single", "ha"], var.layout)
    error_message = "layout must be k8s, single or ha."
  }
}

variable "domain" {
  description = "Public host name of the sync server."
  type        = string
}

variable "private_cidr" {
  description = "Range of the private LAN (servers) / node subnet (k8s)."
  type        = string
  default     = "10.90.0.0/24"
  validation {
    condition     = can(cidrnetmask(var.private_cidr))
    error_message = "private_cidr must be a CIDR block."
  }
}

variable "operator_cidrs" {
  description = "Networks allowed to reach the Kubernetes API (k8s). Never 0.0.0.0/0."
  type        = list(string)
  default     = []
  validation {
    condition     = alltrue([for c in var.operator_cidrs : can(cidrnetmask(c)) && c != "0.0.0.0/0"])
    error_message = "operator_cidrs: CIDR blocks, not 0.0.0.0/0."
  }
}

variable "k8s_version" {
  description = "Managed Kubernetes version (exact, e.g. 1.33.2)."
  type        = string
  default     = "1.33.2"
  validation {
    condition     = can(regex("^1\\.[0-9]+\\.[0-9]+$", var.k8s_version))
    error_message = "k8s_version must be an exact version such as 1.33.2."
  }
}

variable "size" {
  description = "Node / server size: cores, RAM (MB) and SSD storage (GB)."
  type        = object({ cores = number, ram_mb = number, storage_gb = number })
  default     = { cores = 2, ram_mb = 8192, storage_gb = 40 }
}

variable "nodes" {
  description = "k8s node pool: minimum and maximum (autoscaling)."
  type        = object({ min = number, max = number })
  default     = { min = 3, max = 5 }
  validation {
    condition     = var.nodes.min >= 1 && var.nodes.max >= var.nodes.min
    error_message = "nodes: min >= 1 and max >= min."
  }
}

variable "server_image" {
  description = "single / ha: image name or alias of the boot volume."
  type        = string
  default     = "ubuntu:24.04"
}

variable "volume_gb" {
  description = "Data volume size per server (single / ha)."
  type        = number
  default     = 20
}

variable "backup_access_key" {
  description = "Object Storage access key of a dedicated IONOS user that only reaches the backup bucket (bucket policy, README). k8s: written write-only; single / ha: user data and state."
  type        = string
  sensitive   = true
}

variable "backup_secret_key" {
  description = "Object Storage secret key of that user."
  type        = string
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
