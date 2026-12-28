variable "subscription_id" {
  description = "Azure subscription id."
  type        = string
}

variable "location" {
  description = "Azure region, e.g. germanywestcentral or westeurope."
  type        = string
  default     = "germanywestcentral"
}

variable "name" {
  description = "Name prefix (lower-case letters and digits; also used for the Key Vault and storage account names)."
  type        = string
  default     = "trellis"
  validation {
    condition     = can(regex("^[a-z][a-z0-9]{2,11}$", var.name))
    error_message = "name: 3-12 lower-case letters or digits (storage account and Key Vault naming rules)."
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
  description = "sha256 digest of the sync server image."
  type        = string
  validation {
    condition     = can(regex("^sha256:[0-9a-f]{64}$", var.image_digest))
    error_message = "image_digest must be sha256:<64 hex>."
  }
}

variable "kubernetes_version" {
  description = "AKS Kubernetes version (1.33+, 1.35+ recommended); null takes the region's default."
  type        = string
  default     = null
}

variable "vnet_cidr" {
  description = "Address space of the VNet."
  type        = string
  default     = "10.45.0.0/16"
}

variable "operator_cidrs" {
  description = "Public networks of whoever runs Terraform / kubectl (API server, Key Vault and storage firewalls). Never 0.0.0.0/0."
  type        = list(string)
  validation {
    condition     = length(var.operator_cidrs) > 0 && alltrue([for c in var.operator_cidrs : can(cidrnetmask(c)) && c != "0.0.0.0/0"])
    error_message = "operator_cidrs: at least one CIDR block, not 0.0.0.0/0."
  }
}

variable "admin_group_object_ids" {
  description = "Entra ID groups that get cluster admin (Azure RBAC for Kubernetes)."
  type        = list(string)
  default     = []
}

variable "node_vm_size" {
  description = "VM size of the node pool."
  type        = string
  default     = "Standard_D2s_v5"
}

variable "node_count" {
  description = "Minimum and maximum nodes (autoscaler), spread over zones 1-3."
  type        = object({ min = number, max = number })
  default     = { min = 3, max = 6 }
}

variable "cluster_nodes" {
  description = "Mode cluster: number of Trellis nodes."
  type        = number
  default     = 2
}

variable "tls_certificate_keyvault_uri" {
  description = "Key Vault certificate URI (https://<vault>.vault.azure.net/certificates/<name>) the managed NGINX ingress (application routing add-on) serves for domain. Import or create it in the example's Key Vault."
  type        = string
  validation {
    condition     = can(regex("^https://[a-z0-9-]+\\.vault\\.azure\\.net/certificates/", var.tls_certificate_keyvault_uri))
    error_message = "tls_certificate_keyvault_uri must be a Key Vault certificate URI."
  }
}

variable "dns_zone_id" {
  description = "Optional Azure DNS zone id: the application routing add-on then manages the record for domain."
  type        = string
  default     = ""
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

variable "tags" {
  description = "Extra tags for every resource."
  type        = map(string)
  default     = {}
}
