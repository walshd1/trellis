variable "region" {
  description = "Open Telekom Cloud region: eu-de (Germany, Biere/Magdeburg) or eu-nl (Netherlands)."
  type        = string
  default     = "eu-de"
  validation {
    condition     = contains(["eu-de", "eu-nl", "eu-ch2"], var.region)
    error_message = "region must be eu-de, eu-nl or eu-ch2."
  }
}

variable "availability_zones" {
  description = "Zones for the masters, the node pool and the servers (primary first)."
  type        = list(string)
  default     = ["eu-de-01", "eu-de-02", "eu-de-03"]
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
  description = "cce: Cloud Container Engine with the chart. single: one ECS. ha: primary + standby ECS with an EIP moved on promote."
  type        = string
  default     = "cce"
  validation {
    condition     = contains(["cce", "single", "ha"], var.layout)
    error_message = "layout must be cce, single or ha."
  }
}

variable "domain" {
  description = "Public host name of the sync server."
  type        = string
}

variable "vpc_cidr" {
  description = "Range of the VPC (the subnet takes its first /20)."
  type        = string
  default     = "10.100.0.0/16"
  validation {
    condition     = can(cidrnetmask(var.vpc_cidr))
    error_message = "vpc_cidr must be a CIDR block."
  }
}

variable "api_eip" {
  description = "cce: give the API an EIP, reachable only from operator_cidrs (trust list). false: API inside the VPC only (run Terraform from a VPN / bastion in the VPC)."
  type        = bool
  default     = true
}

variable "operator_cidrs" {
  description = "Networks allowed to reach the CCE API through its EIP. Never 0.0.0.0/0."
  type        = list(string)
  default     = []
  validation {
    condition     = alltrue([for c in var.operator_cidrs : can(cidrnetmask(c)) && c != "0.0.0.0/0"])
    error_message = "operator_cidrs: CIDR blocks, not 0.0.0.0/0."
  }
}

variable "cluster_version" {
  description = "CCE Kubernetes version, e.g. v1.33 (the chart needs 1.33+; pick the newest CCE offers)."
  type        = string
  default     = "v1.33"
}

variable "node_flavor" {
  description = "Node / ECS flavor."
  type        = string
  default     = "s3.large.4"
}

variable "nodes" {
  description = "cce node pool: minimum and maximum (autoscaling)."
  type        = object({ min = number, max = number })
  default     = { min = 3, max = 6 }
  validation {
    condition     = var.nodes.min >= 1 && var.nodes.max >= var.nodes.min
    error_message = "nodes: min >= 1 and max >= min."
  }
}

variable "key_pair" {
  description = "Name of an existing key pair for the nodes / servers (OTC requires one or a password; the security groups never open SSH)."
  type        = string
  default     = ""
}

variable "server_image_id" {
  description = "single / ha: id of a Ubuntu 24.04 image (Standard_Ubuntu_24.04_latest)."
  type        = string
  default     = ""
}

variable "volume_gb" {
  description = "Data disk size per server (single / ha)."
  type        = number
  default     = 20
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
