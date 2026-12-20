variable "service_name" {
  description = "Public Cloud project id."
  type        = string
  validation {
    condition     = can(regex("^[0-9a-f]{32}$", var.service_name))
    error_message = "service_name is the 32-character project id."
  }
}

variable "region" {
  description = "Public Cloud region with Managed Kubernetes, e.g. GRA9 (Gravelines), SBG5 (Strasbourg), DE1 (Frankfurt), WAW1 (Warsaw)."
  type        = string
  default     = "GRA9"
  validation {
    condition     = can(regex("^[A-Z]{2,4}[0-9]*(-[A-Z0-9-]+)?$", var.region))
    error_message = "region is an OVHcloud region code such as GRA9 or EU-WEST-PAR."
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

variable "domain" {
  description = "Public host name of the sync server."
  type        = string
}

variable "vlan_id" {
  description = "vRack VLAN of the private network (the project must be attached to a vRack)."
  type        = number
  default     = 42
  validation {
    condition     = var.vlan_id >= 1 && var.vlan_id <= 4000
    error_message = "vlan_id must be 1-4000."
  }
}

variable "subnet_cidr" {
  description = "Private subnet of the nodes and load balancers."
  type        = string
  default     = "10.60.0.0/20"
  validation {
    condition     = can(cidrnetmask(var.subnet_cidr))
    error_message = "subnet_cidr must be a CIDR block."
  }
}

variable "api_allowed_cidrs" {
  description = "Networks allowed to reach the Kubernetes API (office, CI). Never 0.0.0.0/0."
  type        = list(string)
  validation {
    condition     = length(var.api_allowed_cidrs) > 0 && alltrue([for c in var.api_allowed_cidrs : can(cidrnetmask(c)) && c != "0.0.0.0/0"])
    error_message = "api_allowed_cidrs: at least one CIDR block, not 0.0.0.0/0."
  }
}

variable "kube_version" {
  description = "Kubernetes minor version of the cluster."
  type        = string
  default     = "1.33"
}

variable "flavor" {
  description = "Node flavor (b3-8 = 2 vCPU / 8 GB)."
  type        = string
  default     = "b3-8"
}

variable "nodes" {
  description = "Node pool size: minimum and maximum (autoscaling)."
  type        = object({ min = number, max = number })
  default     = { min = 3, max = 5 }
  validation {
    condition     = var.nodes.min >= 1 && var.nodes.max >= var.nodes.min
    error_message = "nodes: min >= 1 and max >= min."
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

variable "acme_email" {
  description = "Contact e-mail for Let's Encrypt (cert-manager ACME issuer)."
  type        = string
  validation {
    condition     = can(regex("^[^@ ]+@[^@ ]+$", var.acme_email))
    error_message = "acme_email must be an e-mail address."
  }
}

variable "backup_retention_days" {
  description = "Object Lock retention of each backup, in days; the lifecycle removes old versions after it."
  type        = number
  default     = 30
  validation {
    condition     = var.backup_retention_days >= 1 && var.backup_retention_days <= 3650
    error_message = "backup_retention_days must be 1-3650."
  }
}

variable "availability_zones" {
  description = "Zones of a 3-AZ region (one node pool per zone), e.g. [\"eu-west-par-a\", \"eu-west-par-b\", \"eu-west-par-c\"]. Empty: the single zone of a 1-AZ region."
  type        = list(string)
  default     = ["eu-west-par-a", "eu-west-par-b", "eu-west-par-c"]
}

variable "storage_class" {
  description = "StorageClass of the node volumes (Cinder high-speed; OVHcloud encrypts block storage at rest with its own keys, no customer-managed keys on Managed Kubernetes)."
  type        = string
  default     = "csi-cinder-high-speed"
}
