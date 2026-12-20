variable "region" {
  description = "AWS region, e.g. eu-central-1."
  type        = string
  validation {
    condition     = can(regex("^[a-z]{2}(-[a-z]+)+-[0-9]$", var.region))
    error_message = "region must look like eu-central-1."
  }
}

variable "name" {
  description = "Cluster name and resource name prefix."
  type        = string
  default     = "trellis"
  validation {
    condition     = can(regex("^[a-z][a-z0-9-]{1,30}$", var.name))
    error_message = "name: 2-31 lower-case letters, digits or dashes."
  }
}

variable "kubernetes_version" {
  description = "EKS Kubernetes version (the chart needs 1.33+; 1.35+ is recommended)."
  type        = string
  default     = "1.33"
  validation {
    condition     = can(regex("^1\\.(3[3-9])$", var.kubernetes_version))
    error_message = "kubernetes_version must be 1.33 or newer."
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
  description = "Public host name of the sync server."
  type        = string
}

variable "image_digest" {
  description = "sha256 digest of the released sync server image (ghcr.io/walshd1/trellis-sync-server)."
  type        = string
  validation {
    condition     = can(regex("^sha256:[0-9a-f]{64}$", var.image_digest))
    error_message = "image_digest must be sha256:<64 hex>."
  }
}

variable "vpc_cidr" {
  description = "CIDR of the new VPC (three private and three public subnets are carved from it)."
  type        = string
  default     = "10.41.0.0/16"
  validation {
    condition     = can(cidrnetmask(var.vpc_cidr))
    error_message = "vpc_cidr must be a CIDR block."
  }
}

variable "single_nat_gateway" {
  description = "One NAT gateway for all zones (cheaper) instead of one per zone (survives a zone outage)."
  type        = bool
  default     = true
}

variable "api_public_cidrs" {
  description = "Who may reach the Kubernetes API endpoint from the internet (your office / CI runners). Empty: private endpoint only (run Terraform from inside the VPC)."
  type        = list(string)
  validation {
    condition     = alltrue([for c in var.api_public_cidrs : can(cidrnetmask(c)) && c != "0.0.0.0/0"])
    error_message = "api_public_cidrs must be CIDR blocks, not 0.0.0.0/0."
  }
}

variable "node_instance_types" {
  description = "Instance types of the managed node group."
  type        = list(string)
  default     = ["t3.medium"]
}

variable "node_count" {
  description = "Desired / minimum / maximum nodes of the managed node group."
  type        = object({ desired = number, min = number, max = number })
  default     = { desired = 3, min = 2, max = 6 }
  validation {
    condition     = var.node_count.min <= var.node_count.desired && var.node_count.desired <= var.node_count.max
    error_message = "node_count needs min <= desired <= max."
  }
}

variable "cluster_nodes" {
  description = "Mode cluster: number of Trellis nodes."
  type        = number
  default     = 2
}

variable "acm_certificate_arn" {
  description = "ACM certificate for the ALB. Empty: one is requested for domain (DNS validation through route53_zone_id when set, otherwise validate it yourself)."
  type        = string
  default     = ""
}

variable "route53_zone_id" {
  description = "Optional Route 53 hosted zone: validates the ACM certificate and points domain at the ALB."
  type        = string
  default     = ""
}

variable "alb_inbound_cidrs" {
  description = "Who may reach the ALB on 443."
  type        = list(string)
  default     = ["0.0.0.0/0"]
}

variable "backup_retention_days" {
  description = "Object Lock retention (days) of each backup object."
  type        = number
  default     = 30
  validation {
    condition     = var.backup_retention_days >= 1 && var.backup_retention_days <= 3650
    error_message = "backup_retention_days must be 1-3650."
  }
}

variable "load_balancer_controller_version" {
  description = "Exact chart version of the AWS Load Balancer Controller (https://aws.github.io/eks-charts)."
  type        = string
  default     = "1.13.4"
}

variable "library_tokens" {
  description = "Library tokens. Ephemeral and write-only: they reach the Kubernetes Secret, never the state."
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
  description = "Bump to rewrite the Kubernetes Secret with new values."
  type        = number
  default     = 1
}

variable "tags" {
  description = "Extra tags for every resource."
  type        = map(string)
  default     = {}
}
