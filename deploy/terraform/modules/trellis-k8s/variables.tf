variable "mode" {
  description = "Chart mode: single (one node), ha (node + warm standby) or cluster (proxies, control node, N nodes)."
  type        = string
  default     = "single"
  validation {
    condition     = contains(["single", "ha", "cluster"], var.mode)
    error_message = "mode must be single, ha or cluster."
  }
}

variable "release_name" {
  description = "Helm release name."
  type        = string
  default     = "trellis"
}

variable "namespace" {
  description = "Namespace of the release. Created with the restricted Pod Security Standard unless create_namespace is false."
  type        = string
  default     = "trellis"
}

variable "create_namespace" {
  description = "Create the namespace (labelled pod-security.kubernetes.io/enforce=restricted)."
  type        = bool
  default     = true
}

variable "chart" {
  description = "Chart location: a local path (default: this repository's deploy/helm/trellis) or a chart name in an OCI registry when chart_repository is set."
  type        = string
  default     = ""
}

variable "chart_repository" {
  description = "Optional chart repository, e.g. oci://ghcr.io/walshd1/charts. Empty installs from the local path."
  type        = string
  default     = ""
  validation {
    condition     = var.chart_repository == "" || startswith(var.chart_repository, "oci://") || startswith(var.chart_repository, "https://")
    error_message = "chart_repository must be an oci:// or https:// URL."
  }
}

variable "chart_version" {
  description = "Exact chart version when installing from a repository (ignored for a local path)."
  type        = string
  default     = null
}

variable "image_repository" {
  description = "Image repository of the sync server."
  type        = string
  default     = "ghcr.io/walshd1/trellis-sync-server"
}

variable "image_digest" {
  description = "sha256:... digest of the sync server image (recommended; empty uses the chart's appVersion tag)."
  type        = string
  default     = ""
  validation {
    condition     = var.image_digest == "" || can(regex("^sha256:[0-9a-f]{64}$", var.image_digest))
    error_message = "image_digest must be empty or sha256:<64 hex characters>."
  }
}

variable "public_host" {
  description = "Public host name of the sync server (TRELLIS_SYNC_PUBLIC_URL and the Ingress host)."
  type        = string
  validation {
    condition     = can(regex("^[a-z0-9]([a-z0-9.-]*[a-z0-9])?$", var.public_host))
    error_message = "public_host must be a lower-case host name."
  }
}

variable "existing_secret" {
  description = "Name of a Secret you manage (keys: tokens, metrics-token, replica-token for ha, node-token for cluster), e.g. synced from a secret manager by the External Secrets Operator. Empty: this module creates trellis-secrets from the write-only variables below."
  type        = string
  default     = ""
}

variable "library_tokens" {
  description = "Library tokens (20-512 characters each). Ephemeral and write-only: they reach the Secret but never Terraform state or plan files. Needed when existing_secret is empty."
  type        = list(string)
  default     = []
  sensitive   = true
  ephemeral   = true
}

variable "metrics_token" {
  description = "Bearer token for the metrics listener (16+ characters). Ephemeral, write-only."
  type        = string
  default     = ""
  sensitive   = true
  ephemeral   = true
}

variable "replica_token" {
  description = "Replication token for mode ha / cluster standbys (32+ characters). Ephemeral, write-only."
  type        = string
  default     = ""
  sensitive   = true
  ephemeral   = true
}

variable "node_token" {
  description = "Shared secret between proxies, nodes and control for mode cluster (32+ characters). Ephemeral, write-only."
  type        = string
  default     = ""
  sensitive   = true
  ephemeral   = true
}

variable "secret_revision" {
  description = "Bump to write new secret values (write-only attributes are only sent when this changes)."
  type        = number
  default     = 1
}

variable "storage_class" {
  description = "StorageClass of the node volumes (encrypted class from the example, e.g. gp3-encrypted). Empty: cluster default."
  type        = string
  default     = ""
}

variable "volume_size" {
  description = "Size of each node volume."
  type        = string
  default     = "10Gi"
}

variable "cluster_nodes" {
  description = "Mode cluster: number of nodes."
  type        = number
  default     = 2
  validation {
    condition     = var.cluster_nodes >= 1 && var.cluster_nodes <= 64
    error_message = "cluster_nodes must be between 1 and 64."
  }
}

variable "cluster_standbys" {
  description = "Mode cluster: give every node a warm standby (needs replica_token)."
  type        = bool
  default     = false
}

variable "ingress" {
  description = "Ingress of the chart (TLS always). class_name: the ingress class (traefik, the controller ingress_controller installs; alb, gce, webapprouting.kubernetes.azure.com, ...); annotations: the controller's own settings for a long read timeout and no buffering on /v1/events and a body limit of 60 MB or more (the chart sets none)."
  type = object({
    enabled         = optional(bool, true)
    class_name      = optional(string, "traefik")
    tls_secret_name = optional(string, "trellis-tls")
    annotations     = optional(map(string), {})
  })
  default = {}
}

variable "service_type" {
  description = "Service type of the entry point (ClusterIP behind an Ingress; LoadBalancer for an L4 load balancer such as an NLB)."
  type        = string
  default     = "ClusterIP"
  validation {
    condition     = contains(["ClusterIP", "LoadBalancer", "NodePort"], var.service_type)
    error_message = "service_type must be ClusterIP, LoadBalancer or NodePort."
  }
}

variable "monitoring" {
  description = "Monitoring: namespace whose pods may scrape metrics (NetworkPolicy), whether to create it, and Prometheus Operator objects."
  type = object({
    namespace        = optional(string, "monitoring")
    create_namespace = optional(bool, false)
    service_monitor  = optional(bool, false)
    prometheus_rule  = optional(bool, false)
  })
  default = {}
}

variable "cluster_issuer" {
  description = "Optional cert-manager ClusterIssuer (cert-manager must be installed). ACME with HTTP-01 through the ingress class, or a CA issuer from an existing CA Secret in the cert-manager namespace (internal CA)."
  type = object({
    create         = optional(bool, false)
    name           = optional(string, "trellis-issuer")
    type           = optional(string, "acme")
    acme_email     = optional(string, "")
    acme_server    = optional(string, "https://acme-v02.api.letsencrypt.org/directory")
    ca_secret_name = optional(string, "")
  })
  default = {}
  validation {
    condition     = contains(["acme", "ca"], var.cluster_issuer.type)
    error_message = "cluster_issuer.type must be acme or ca."
  }
}

variable "config" {
  description = "Extra non-secret TRELLIS_SYNC_* settings for the chart's ConfigMap."
  type        = map(string)
  default     = {}
  validation {
    condition     = alltrue([for k in keys(var.config) : !can(regex("TOKEN|SECRET|PASSWORD|PSK", k))])
    error_message = "Secrets do not belong in the ConfigMap; use the Secret."
  }
}

variable "extra_values" {
  description = "Further chart values (YAML string), applied after the module's values. No secrets."
  type        = string
  default     = ""
}

variable "atomic" {
  description = "Roll back the release when an install or upgrade fails."
  type        = bool
  default     = true
}

variable "backup" {
  description = <<-EOT
    Nightly backup CronJob per node volume: trellis-sync-server backup, then rclone copy to object storage.
    remote_type: rclone backend (s3, gcs, azureblob, swift); options: rclone options (no secrets), e.g. { provider = "AWS", region = "eu-central-1" }.
    Credentials: workload identity via service_account_annotations / pod_labels, or credentials_secret (an existing Secret with RCLONE_CONFIG_BACKUP_* keys).
    component: "node" (default) or "standby" after a promotion in mode ha.
  EOT
  type = object({
    enabled                     = optional(bool, false)
    schedule                    = optional(string, "15 3 * * *")
    remote_type                 = optional(string, "s3")
    bucket                      = optional(string, "")
    prefix                      = optional(string, "trellis")
    options                     = optional(map(string), {})
    credentials_secret          = optional(string, "")
    service_account_annotations = optional(map(string), {})
    pod_labels                  = optional(map(string), {})
    automount_token             = optional(bool, false)
    component                   = optional(string, "node")
    rclone_image                = optional(string, "rclone/rclone:1.75.2@sha256:2687085f718d3c628f7fdfb77c52a1d344332aed543110bb88088f2c70d43eb5")
    trellis_image               = optional(string, "")
    scratch_size                = optional(string, "5Gi")
  })
  default = {}
  validation {
    condition     = !var.backup.enabled || (var.backup.bucket != "" && contains(["s3", "gcs", "azureblob", "swift"], var.backup.remote_type))
    error_message = "backup: set bucket and a remote_type of s3, gcs, azureblob or swift."
  }
  validation {
    condition     = can(regex("@sha256:[0-9a-f]{64}$", var.backup.rclone_image)) && (var.backup.trellis_image == "" || can(regex("@sha256:[0-9a-f]{64}$", var.backup.trellis_image)))
    error_message = "backup images must be pinned by digest."
  }
  validation {
    condition     = !var.backup.enabled || var.image_digest != "" || var.backup.trellis_image != ""
    error_message = "backup needs the sync server image by digest (image_digest or backup.trellis_image)."
  }
  validation {
    condition     = contains(["node", "standby"], var.backup.component)
    error_message = "backup.component must be node or standby."
  }
  validation {
    condition     = alltrue([for k in keys(var.backup.options) : !can(regex("(?i)secret|password|key$", k)) || k == "sse_kms_key_id"])
    error_message = "backup.options must not hold credentials; use credentials_secret or workload identity."
  }
}

variable "ingress_controller" {
  description = "Install Traefik as the ingress controller (class = ingress.class_name) behind a LoadBalancer Service; service_annotations select the provider's load balancer options (or NodePort / ClusterIP for MetalLB-less bare metal)."
  type = object({
    install             = optional(bool, false)
    chart_version       = optional(string, "36.3.0")
    service_type        = optional(string, "LoadBalancer")
    service_annotations = optional(map(string), {})
    # fixed node ports when service_type is NodePort (an external load balancer targets them)
    node_ports = optional(object({ web = number, websecure = number }))
  })
  default = {}
}

variable "cert_manager" {
  description = "Install cert-manager (with its CRDs) for the ClusterIssuer. repository may point at an internal mirror (air-gapped)."
  type = object({
    install       = optional(bool, false)
    chart_version = optional(string, "v1.18.2")
    repository    = optional(string, "https://charts.jetstack.io")
  })
  default = {}
}

variable "backup_credentials" {
  description = "Object storage keys for the backup CronJob when the target has no workload identity, as RCLONE_CONFIG_BACKUP_* variables (e.g. { RCLONE_CONFIG_BACKUP_ACCESS_KEY_ID = ..., RCLONE_CONFIG_BACKUP_SECRET_ACCESS_KEY = ... }). Ephemeral and write-only: stored in a Secret, never in state."
  type        = map(string)
  default     = {}
  sensitive   = true
  ephemeral   = true
}

variable "backup_credentials_revision" {
  description = "Bump to rewrite the backup credentials Secret."
  type        = number
  default     = 1
}

variable "use_backup_credentials" {
  description = "Create the backup credentials Secret from backup_credentials (the map is ephemeral and cannot decide resource counts, hence this switch)."
  type        = bool
  default     = false
}
