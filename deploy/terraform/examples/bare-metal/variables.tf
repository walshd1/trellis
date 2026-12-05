# ---------------------------------------------------------------- What to build
variable "kubernetes" {
  description = "none: the hardened Compose setup on your servers (layout single / ha). k3s: render k3s server cloud-configs for your servers. existing: install the Helm chart on a cluster you already have (any conformant Kubernetes: k3s from this or another example, Talos, VKS, Gardener, ...)."
  type        = string
  default     = "none"
  validation {
    condition     = contains(["none", "k3s", "existing"], var.kubernetes)
    error_message = "kubernetes must be none, k3s or existing."
  }
}

variable "layout" {
  description = "kubernetes = none: single (one server) or ha (primary + standby with a virtual IP moved on promote)."
  type        = string
  default     = "single"
  validation {
    condition     = contains(["single", "ha"], var.layout)
    error_message = "layout must be single or ha."
  }
}

variable "name" {
  description = "Name prefix (cloud-init instance ids and host names)."
  type        = string
  default     = "trellis"
  validation {
    condition     = can(regex("^[a-z][a-z0-9-]{1,20}$", var.name))
    error_message = "name: 2-21 lower-case letters, digits or dashes."
  }
}

variable "hosts" {
  description = "Your servers (Ubuntu 24.04 LTS, installed), keyed by role: single, or primary + standby (kubernetes = none); k3s-1, k3s-2, ... (kubernetes = k3s, k3s-1 initialises the cluster). address: where SSH reaches it (delivery = ssh) and, for k3s, its private address."
  type = map(object({
    address = string
  }))
  default = {}
  validation {
    condition     = alltrue([for k in keys(var.hosts) : contains(["single", "primary", "standby"], k) || can(regex("^k3s-[0-9]+$", k))])
    error_message = "hosts keys: single, primary, standby or k3s-<n>."
  }
}

# ---------------------------------------------------------------- Delivery
variable "delivery" {
  description = "files: write user-data / meta-data per host into output_dir, for a seed ISO, your provisioning system or scripts/apply-cloud-init.sh by hand. ssh: also copy them to each host and apply them over SSH (terraform_data with remote-exec; the SSH agent must hold a key for ssh_user)."
  type        = string
  default     = "files"
  validation {
    condition     = contains(["files", "ssh"], var.delivery)
    error_message = "delivery must be files or ssh."
  }
}

variable "output_dir" {
  description = "Directory for the rendered files (git-ignored out/ by default); one sub-directory per host, files 0600."
  type        = string
  default     = "out"
}

variable "ssh_user" {
  description = "delivery = ssh: the existing user with passwordless sudo that Terraform connects as (e.g. the installer's user)."
  type        = string
  default     = "ubuntu"
}

variable "ssh_port" {
  description = "delivery = ssh: SSH port."
  type        = number
  default     = 22
}

variable "secrets_file" {
  description = "delivery = ssh: local path of the secret environment file (KEY=value lines: TRELLIS_SYNC_TOKENS, TRELLIS_SYNC_REPLICA_TOKEN, RCLONE_CONFIG_BACKUP_*). Copied to /etc/trellis/secrets.local.env (0600) before cloud-init runs; only the path is in state, never the content."
  type        = string
  default     = ""
}

# ---------------------------------------------------------------- Trellis (kubernetes = none)
variable "domain" {
  description = "Public host name of the sync server."
  type        = string
}

variable "image" {
  description = "Sync server image pinned by digest (kubernetes = none)."
  type        = string
  default     = ""
  validation {
    condition     = var.image == "" || can(regex("@sha256:[0-9a-f]{64}$", var.image))
    error_message = "image must be pinned by digest."
  }
}

variable "tls_mode" {
  description = "acme: Let's Encrypt (80/443 reachable from the internet). internal: Caddy's own CA for internal-only networks."
  type        = string
  default     = "acme"
}

variable "acme_email" {
  description = "Contact e-mail for Let's Encrypt (optional)."
  type        = string
  default     = ""
}

variable "data_device" {
  description = "Optional separate block device for the data, e.g. /dev/disk/by-id/nvme-... (formatted ext4 only if it has no file system, mounted at /var/lib/trellis). Empty keeps the data on the system disk."
  type        = string
  default     = ""
}

variable "install_packages" {
  description = "Install Docker, rclone and unattended-upgrades from the Ubuntu archive. false for prepared or air-gapped servers."
  type        = bool
  default     = true
}

variable "secrets_command" {
  description = "Command the server runs before every start to print the secret environment. Default: the file delivery = ssh copies (or you copy by hand). Set it to \"\" to put library_tokens etc. into the user data instead (then they are in the files and in state)."
  type        = string
  default     = "cat /etc/trellis/secrets.local.env"
}

variable "library_tokens" {
  description = "Only when secrets_command is empty: library tokens written into the user data."
  type        = list(string)
  default     = []
  sensitive   = true
}

variable "replica_token" {
  description = "Only when secrets_command is empty, layout ha: replication token (32+ characters)."
  type        = string
  default     = ""
  sensitive   = true
}

variable "backup" {
  description = "Nightly backups to S3-compatible object storage on another machine or site (MinIO, Ceph RGW, Garage, an EU provider). Credentials as RCLONE_CONFIG_BACKUP_ACCESS_KEY_ID / _SECRET_ACCESS_KEY in the secret environment. encrypt: rclone crypt before upload (RCLONE_CONFIG_BACKUPCRYPT_PASSWORD there too). null: no off-site backup (a check warns)."
  type = object({
    bucket   = string
    endpoint = string
    provider = optional(string, "Other")
    region   = optional(string, "")
    encrypt  = optional(bool, false)
  })
  default = null
}

variable "interface" {
  description = "Layout ha: network interface that carries the virtual IP (ip -br link)."
  type        = string
  default     = "eno1"
}

variable "virtual_ip" {
  description = "Layout ha: the service address (CIDR, e.g. 192.0.2.50/32) on the servers' LAN that moves between primary and standby (trellis-vip). Point DNS (or your router's port forward) here."
  type        = string
  default     = ""
  validation {
    condition     = var.virtual_ip == "" || can(cidrhost(var.virtual_ip, 0))
    error_message = "virtual_ip must be empty or in CIDR form, e.g. 192.0.2.50/32."
  }
}

variable "fence_command" {
  description = "Layout ha: optional command that powers the old primary off out of band for promote.sh, e.g. ipmitool -I lanplus -H bmc-primary.example.internal -U fence -E chassis power off (password in IPMI_PASSWORD), or a smart PDU / Redfish call."
  type        = string
  default     = ""
}

variable "host_firewall" {
  description = "ufw on the servers: inbound denied except 443/tcp, 443/udp and 80/tcp from client_cidrs and SSH from admin_cidrs. Existing ufw rules are kept."
  type        = bool
  default     = true
}

variable "client_cidrs" {
  description = "Who may reach 443 (and 80 for ACME / redirect). Include the standby when you narrow it (it replicates over https://<domain>)."
  type        = list(string)
  default     = ["0.0.0.0/0", "::/0"]
}

variable "admin_cidrs" {
  description = "Networks allowed to reach SSH. Needed with delivery = ssh and host_firewall (or SSH is closed behind you)."
  type        = list(string)
  default     = []
  validation {
    condition     = !contains(var.admin_cidrs, "0.0.0.0/0") && !contains(var.admin_cidrs, "::/0")
    error_message = "admin_cidrs must not open SSH to the whole internet."
  }
}

variable "ssh_public_keys" {
  description = "SSH public keys for the trellis-admin user cloud-init creates (promote.sh logs in with it). Password login is switched off."
  type        = list(string)
  default     = []
}

# ---------------------------------------------------------------- k3s (kubernetes = k3s)
variable "k3s_version" {
  description = "Exact k3s release."
  type        = string
  default     = "v1.33.4+k3s1"
}

variable "k3s_token" {
  description = "k3s join token (32+ characters). In the rendered files and state: protect both."
  type        = string
  default     = ""
  sensitive   = true
}

variable "k3s_private_interface" {
  description = "Interface of the network the servers talk over (flannel binds to it); empty: the default route's."
  type        = string
  default     = ""
}

# ---------------------------------------------------------------- existing cluster (kubernetes = existing)
variable "kubeconfig_path" {
  description = "kubeconfig of the cluster (kubernetes = existing)."
  type        = string
  default     = "~/.kube/config"
}

variable "kube_context" {
  description = "Context in the kubeconfig (empty: current)."
  type        = string
  default     = ""
}

variable "chart_mode" {
  description = "Chart mode: single, ha (node + warm standby) or cluster."
  type        = string
  default     = "single"
}

variable "image_digest" {
  description = "sha256:... digest of the sync server image for the chart."
  type        = string
  default     = ""
}

variable "storage_class" {
  description = "StorageClass of the node volumes (an encrypted one: Longhorn with encryption, Ceph RBD with encryption, vSphere CSI with an encryption policy). Empty: cluster default (k3s: local-path, node-local and unencrypted)."
  type        = string
  default     = ""
}

variable "ingress" {
  description = "Chart Ingress settings (modules/trellis-k8s ingress), e.g. { class_name = \"traefik\" }."
  type        = any
  default     = { class_name = "traefik" }
}

variable "ingress_controller" {
  description = "Install Traefik (modules/trellis-k8s ingress_controller). Bare metal without a load balancer: { install = true, service_type = \"NodePort\", node_ports = { web = 30080, websecure = 30443 } }; with MetalLB keep service_type LoadBalancer."
  type        = any
  default     = { install = true, service_type = "NodePort", node_ports = { web = 30080, websecure = 30443 } }
}

variable "cert_manager" {
  description = "Install cert-manager (modules/trellis-k8s cert_manager)."
  type        = any
  default     = { install = true }
}

variable "cluster_issuer" {
  description = "cert-manager ClusterIssuer (modules/trellis-k8s cluster_issuer): ACME through the ingress class, or a CA issuer for an internal CA."
  type        = any
  default     = { create = true }
}

variable "chart_backup" {
  description = "Backup CronJob of the chart (modules/trellis-k8s backup), e.g. { enabled = true, bucket = \"trellis-backups\", options = { provider = \"Minio\", endpoint = \"https://minio.example.internal\" } } with chart_backup_credentials."
  type        = any
  default     = {}
}

variable "existing_secret" {
  description = "Name of a Secret you manage (External Secrets Operator, sealed-secrets) instead of the chart_* tokens below."
  type        = string
  default     = ""
}

variable "chart_library_tokens" {
  description = "Library tokens for the chart's Secret. Ephemeral and write-only: never in plan or state."
  type        = list(string)
  default     = []
  sensitive   = true
  ephemeral   = true
}

variable "chart_metrics_token" {
  description = "Metrics bearer token for the chart (16+ characters). Ephemeral."
  type        = string
  default     = ""
  sensitive   = true
  ephemeral   = true
}

variable "chart_replica_token" {
  description = "Replication token for chart_mode ha / cluster standbys (32+ characters). Ephemeral."
  type        = string
  default     = ""
  sensitive   = true
  ephemeral   = true
}

variable "chart_node_token" {
  description = "Node token for chart_mode cluster (32+ characters). Ephemeral."
  type        = string
  default     = ""
  sensitive   = true
  ephemeral   = true
}

variable "chart_backup_credentials" {
  description = "RCLONE_CONFIG_BACKUP_* keys for the chart's backup CronJob. Ephemeral; set use_chart_backup_credentials too."
  type        = map(string)
  default     = {}
  sensitive   = true
  ephemeral   = true
}

variable "use_chart_backup_credentials" {
  description = "Create the backup credentials Secret from chart_backup_credentials."
  type        = bool
  default     = false
}

variable "secret_revision" {
  description = "Bump to write new chart secret values (write-only attributes are only sent when this changes)."
  type        = number
  default     = 1
}
