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
  description = "single: one server. ha: primary + standby with a floating IP moved on promote. k3s: three k3s servers behind an Octavia load balancer (install the chart with examples/bare-metal, kubernetes = \"existing\")."
  type        = string
  default     = "single"
  validation {
    condition     = contains(["single", "ha", "k3s"], var.layout)
    error_message = "layout must be single, ha or k3s."
  }
}

variable "auth_url" {
  description = "Keystone URL of the cloud (rclone uses it for Swift backups), e.g. https://keystone.example-scs.cloud:5000/v3."
  type        = string
  validation {
    condition     = startswith(var.auth_url, "https://")
    error_message = "auth_url must use https://."
  }
}

variable "region" {
  description = "OpenStack region name (rclone's Swift region)."
  type        = string
  default     = "RegionOne"
}

variable "external_network" {
  description = "Name of the external (provider) network for the router and floating IPs (OVHcloud: Ext-Net)."
  type        = string
  default     = "public"
}

variable "domain" {
  description = "Public host name of the sync server."
  type        = string
}

variable "image" {
  description = "Sync server image pinned by digest (single / ha)."
  type        = string
  validation {
    condition     = can(regex("@sha256:[0-9a-f]{64}$", var.image))
    error_message = "image must be pinned by digest."
  }
}

variable "acme_email" {
  description = "Contact e-mail for Let's Encrypt (optional)."
  type        = string
  default     = ""
}

variable "server_image" {
  description = "Glance image name of the servers (an Ubuntu 24.04 cloud image)."
  type        = string
  default     = "Ubuntu 24.04"
}

variable "flavor" {
  description = "Flavor of the servers (SCS standard names such as SCS-2V-4 or SCS-2V-4-20s)."
  type        = string
  default     = "SCS-2V-4"
}

variable "volume_type" {
  description = "Cinder volume type of the data volumes. Use an encrypted type (SCS: a type whose description carries [scs:encrypted]; ask your provider) so data is encrypted at rest with keys held in Barbican."
  type        = string
  default     = ""
}

variable "volume_gb" {
  description = "Data volume size per server (single / ha)."
  type        = number
  default     = 20
}

variable "subnet_cidr" {
  description = "Range of the private subnet."
  type        = string
  default     = "10.110.0.0/24"
  validation {
    condition     = can(cidrnetmask(var.subnet_cidr))
    error_message = "subnet_cidr must be a CIDR block."
  }
}

variable "dns_nameservers" {
  description = "DNS servers handed out on the private subnet."
  type        = list(string)
  default     = ["9.9.9.9", "149.112.112.112"]
}

variable "admin_cidrs" {
  description = "Networks allowed to reach SSH (and the k3s API on 6443). Empty by default: use the console."
  type        = list(string)
  default     = []
  validation {
    condition     = !contains(var.admin_cidrs, "0.0.0.0/0") && !contains(var.admin_cidrs, "::/0")
    error_message = "admin_cidrs must not open SSH to the whole internet."
  }
}

variable "key_pair" {
  description = "Optional Nova key pair for the admin user."
  type        = string
  default     = ""
}

variable "k3s_version" {
  description = "Exact k3s release for layout k3s."
  type        = string
  default     = "v1.33.4+k3s1"
}

variable "k3s_token" {
  description = "k3s join token (32+ characters) for layout k3s. Lands in user data and state."
  type        = string
  default     = ""
  sensitive   = true
}

variable "library_tokens" {
  description = "Library tokens (single / ha): in user data, so in state."
  type        = list(string)
  default     = []
  sensitive   = true
}

variable "replica_token" {
  description = "Replication token (32+ characters) for layout ha."
  type        = string
  default     = ""
  sensitive   = true
}

variable "backup_crypt_password" {
  description = "Optional rclone-obscured password to encrypt backups client-side before they reach Swift."
  type        = string
  default     = ""
  sensitive   = true
}
