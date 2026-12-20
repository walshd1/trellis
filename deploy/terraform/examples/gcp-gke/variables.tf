variable "project_id" {
  description = "Google Cloud project id."
  type        = string
}

variable "region" {
  description = "Region of the regional cluster, e.g. europe-west3 (Frankfurt)."
  type        = string
  default     = "europe-west3"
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

variable "mode" {
  description = "Chart mode: single, ha or cluster."
  type        = string
  default     = "ha"
  validation {
    condition     = contains(["single", "ha", "cluster"], var.mode)
    error_message = "mode must be single, ha or cluster."
  }
}

variable "domain" {
  description = "Public host name of the sync server (Google-managed certificate)."
  type        = string
}

variable "image_digest" {
  description = "sha256 digest of the sync server image."
  type        = string
  validation {
    condition     = can(regex("^sha256:[0-9a-f]{64}$", var.image_digest))
    error_message = "image_digest must be sha256:<64 hex>."
  }
}

variable "subnet_cidr" {
  description = "Primary range of the node subnet."
  type        = string
  default     = "10.42.0.0/20"
}

variable "pods_cidr" {
  description = "Secondary range for pods."
  type        = string
  default     = "10.44.0.0/14"
}

variable "services_cidr" {
  description = "Secondary range for services."
  type        = string
  default     = "10.48.0.0/20"
}

variable "master_cidr" {
  description = "/28 range of the private control plane."
  type        = string
  default     = "172.16.0.32/28"
}

variable "master_authorized_cidrs" {
  description = "Networks allowed to reach the control plane endpoint (office, CI). Never 0.0.0.0/0."
  type        = map(string)
  validation {
    condition     = alltrue([for c in values(var.master_authorized_cidrs) : can(cidrnetmask(c)) && c != "0.0.0.0/0"])
    error_message = "master_authorized_cidrs: CIDR blocks, not 0.0.0.0/0."
  }
}

variable "machine_type" {
  description = "Node machine type."
  type        = string
  default     = "e2-standard-2"
}

variable "nodes_per_zone" {
  description = "Minimum and maximum nodes per zone (the pool spans the region's zones)."
  type        = object({ min = number, max = number })
  default     = { min = 1, max = 3 }
}

variable "cluster_nodes" {
  description = "Mode cluster: number of Trellis nodes."
  type        = number
  default     = 2
}

variable "dns_zone" {
  description = "Optional Cloud DNS managed zone name: an A record for domain is created there."
  type        = string
  default     = ""
}

variable "backup_retention_days" {
  description = "Bucket retention policy (days): objects cannot be deleted or replaced before. Lock it by hand when you are sure (irreversible)."
  type        = number
  default     = 30
  validation {
    condition     = var.backup_retention_days >= 1 && var.backup_retention_days <= 3650
    error_message = "backup_retention_days must be 1-3650."
  }
}

variable "deletion_protection" {
  description = "Protect the cluster from terraform destroy."
  type        = bool
  default     = true
}

variable "library_tokens" {
  description = "Library tokens. Ephemeral and write-only (never in state)."
  type        = list(string)
  sensitive   = true
  ephemeral   = true
}

variable "metrics_token" {
  description = "Metrics bearer token (16+ characters). Ephemeral, write-only."
  type        = string
  sensitive   = true
  ephemeral   = true
}

variable "replica_token" {
  description = "Replication token (32+ characters) for mode ha. Ephemeral, write-only."
  type        = string
  default     = ""
  sensitive   = true
  ephemeral   = true
}

variable "node_token" {
  description = "Node token (32+ characters) for mode cluster. Ephemeral, write-only."
  type        = string
  default     = ""
  sensitive   = true
  ephemeral   = true
}

variable "secret_revision" {
  description = "Bump to rewrite the Kubernetes Secret."
  type        = number
  default     = 1
}

variable "labels" {
  description = "Extra labels for every resource."
  type        = map(string)
  default     = {}
}
