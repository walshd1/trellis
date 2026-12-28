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
  description = "Region: fr-par (Paris), nl-ams (Amsterdam) or pl-waw (Warsaw)."
  type        = string
  default     = "fr-par"
  validation {
    condition     = contains(["fr-par", "nl-ams", "pl-waw", "it-mil"], var.region)
    error_message = "region must be fr-par, nl-ams, pl-waw or it-mil."
  }
}

variable "zone" {
  description = "Zone of the instances, public gateway and volumes, e.g. fr-par-2."
  type        = string
  default     = "fr-par-2"
  validation {
    condition     = can(regex("^[a-z]{2}-[a-z]{3}-[1-3]$", var.zone))
    error_message = "zone is a Scaleway zone such as fr-par-2."
  }
}

variable "layout" {
  description = "kapsule: managed Kubernetes with the chart. single: one instance. ha: primary + standby instances with a flexible IP moved on promote."
  type        = string
  default     = "kapsule"
  validation {
    condition     = contains(["kapsule", "single", "ha"], var.layout)
    error_message = "layout must be kapsule, single or ha."
  }
}

variable "domain" {
  description = "Public host name of the sync server."
  type        = string
}

variable "subnet_cidr" {
  description = "IPv4 subnet of the private network."
  type        = string
  default     = "10.80.0.0/22"
  validation {
    condition     = can(cidrnetmask(var.subnet_cidr))
    error_message = "subnet_cidr must be a CIDR block."
  }
}

variable "operator_cidrs" {
  description = "Networks allowed to reach the Kubernetes API (kapsule) or the public gateway's SSH bastion (single / ha with ssh). Never 0.0.0.0/0."
  type        = list(string)
  default     = []
  validation {
    condition     = alltrue([for c in var.operator_cidrs : can(cidrnetmask(c)) && c != "0.0.0.0/0"])
    error_message = "operator_cidrs: CIDR blocks, not 0.0.0.0/0."
  }
}

variable "kube_version" {
  description = "Kapsule Kubernetes version (scw k8s version list)."
  type        = string
  default     = "1.33"
}

variable "node_type" {
  description = "Node / instance type."
  type        = string
  default     = "PRO2-XS"
}

variable "nodes" {
  description = "kapsule pool: minimum and maximum (autoscaling)."
  type        = object({ min = number, max = number })
  default     = { min = 3, max = 5 }
  validation {
    condition     = var.nodes.min >= 1 && var.nodes.max >= var.nodes.min
    error_message = "nodes: min >= 1 and max >= min."
  }
}

variable "volume_gb" {
  description = "Data volume size per instance (single / ha)."
  type        = number
  default     = 20
}

variable "volume_cmk" {
  description = "Encrypt the instances' data volumes with the Key Manager key (Block Storage customer-managed keys are in private beta: enable only when your organization has access)."
  type        = bool
  default     = false
}

variable "ssh_bastion" {
  description = "single / ha: enable the public gateway's SSH bastion (port 61000, operator_cidrs only). Instances never get public SSH."
  type        = bool
  default     = false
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
