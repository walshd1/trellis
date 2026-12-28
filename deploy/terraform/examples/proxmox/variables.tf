# ---------------------------------------------------------------- Proxmox VE connection and placement
variable "proxmox_endpoint" {
  description = "Proxmox VE API endpoint, e.g. https://pve1.example.internal:8006/."
  type        = string
  validation {
    condition     = startswith(var.proxmox_endpoint, "https://")
    error_message = "proxmox_endpoint must use https://."
  }
}

variable "proxmox_insecure" {
  description = "Skip TLS verification of the API (self-signed node certificate). Prefer false with the cluster CA in the system trust store."
  type        = bool
  default     = false
}

variable "proxmox_ssh_username" {
  description = "SSH user on the nodes for snippet uploads (the provider writes the cloud-init user data into the snippets datastore over SSH)."
  type        = string
  default     = "root"
}

variable "node_names" {
  description = "Proxmox VE nodes to place VMs on, in order: single on the first; ha puts primary and standby on the first two (different nodes); k3s spreads three VMs round robin."
  type        = list(string)
  validation {
    condition     = length(var.node_names) > 0
    error_message = "node_names needs at least one node."
  }
}

variable "datastore_id" {
  description = "Datastore for VM disks and the cloud-init drive (e.g. local-lvm, local-zfs, a Ceph RBD pool). Use an encrypted one (ZFS native encryption, LUKS under LVM, encrypted Ceph) for the data disk."
  type        = string
  default     = "local-lvm"
}

variable "snippets_datastore_id" {
  description = "File datastore with the snippets content type enabled (pvesm set local --content iso,vztmpl,backup,snippets)."
  type        = string
  default     = "local"
}

variable "image_datastore_id" {
  description = "File datastore with the iso content type for the downloaded cloud image (ignored with template_vm_id)."
  type        = string
  default     = "local"
}

variable "cloud_image_url" {
  description = "Ubuntu 24.04 LTS cloud image. Pin a dated release directory (https://cloud-images.ubuntu.com/releases/noble/release-YYYYMMDD/) together with cloud_image_checksum for repeatable builds."
  type        = string
  default     = "https://cloud-images.ubuntu.com/releases/24.04/release/ubuntu-24.04-server-cloudimg-amd64.img"
  validation {
    condition     = startswith(var.cloud_image_url, "https://")
    error_message = "cloud_image_url must use https://."
  }
}

variable "cloud_image_checksum" {
  description = "sha256 of the cloud image (from the release directory's SHA256SUMS). Empty skips the check."
  type        = string
  default     = ""
  validation {
    condition     = var.cloud_image_checksum == "" || can(regex("^[0-9a-f]{64}$", var.cloud_image_checksum))
    error_message = "cloud_image_checksum must be empty or 64 hex characters."
  }
}

variable "template_vm_id" {
  description = "Clone this cloud-init ready VM template (README, \"Template\") instead of downloading the cloud image. null downloads."
  type        = number
  default     = null
}

variable "template_node" {
  description = "Node holding template_vm_id when it is not on the target node (shared storage or a full clone across nodes). Empty: the target node."
  type        = string
  default     = ""
}

# ---------------------------------------------------------------- Layout and sizes
variable "name" {
  description = "Name prefix of every VM and file."
  type        = string
  default     = "trellis"
  validation {
    condition     = can(regex("^[a-z][a-z0-9-]{1,20}$", var.name))
    error_message = "name: 2-21 lower-case letters, digits or dashes."
  }
}

variable "layout" {
  description = "single: one VM. ha: primary + standby on two nodes with a virtual IP moved on promote. k3s: three k3s server VMs (install the chart afterwards with examples/bare-metal, kubernetes = \"existing\")."
  type        = string
  default     = "single"
  validation {
    condition     = contains(["single", "ha", "k3s"], var.layout)
    error_message = "layout must be single, ha or k3s."
  }
}

variable "vm_id_base" {
  description = "First VM id; the VMs take consecutive ids from here (single / primary / standby, or k3s-1..3)."
  type        = number
  default     = 4100
}

variable "cores" {
  description = "vCPUs per VM (docs/CAPACITY.md: 2 carry a few hundred active devices)."
  type        = number
  default     = 2
}

variable "memory_mb" {
  description = "Memory per VM in MiB."
  type        = number
  default     = 4096
}

variable "disk_gb" {
  description = "Boot disk size in GiB."
  type        = number
  default     = 20
}

variable "data_disk_gb" {
  description = "Size of the separate data disk (single / ha), mounted at /var/lib/trellis."
  type        = number
  default     = 20
}

variable "protection" {
  description = "Proxmox VE protection flag: the VMs and their disks cannot be removed until it is cleared."
  type        = bool
  default     = true
}

# ---------------------------------------------------------------- Network
variable "bridge" {
  description = "Bridge of the VM network interface."
  type        = string
  default     = "vmbr0"
}

variable "vlan_id" {
  description = "VLAN tag of the VM interface (null: untagged)."
  type        = number
  default     = null
}

variable "addresses" {
  description = "Static IPv4 address per VM in CIDR form, keyed single / primary / standby / k3s-1 / k3s-2 / k3s-3. A VM without an entry uses DHCP. ha and k3s need static addresses (the standby and the k3s servers find their peers by address)."
  type        = map(string)
  default     = {}
  validation {
    condition     = alltrue([for k, v in var.addresses : contains(["single", "primary", "standby", "k3s-1", "k3s-2", "k3s-3"], k) && can(cidrhost(v, 0))])
    error_message = "addresses: keys single, primary, standby, k3s-1..3; values in CIDR form such as 192.0.2.10/24."
  }
}

variable "gateway" {
  description = "Default gateway for the static addresses."
  type        = string
  default     = ""
}

variable "dns_servers" {
  description = "DNS servers for static addresses (empty: the node's)."
  type        = list(string)
  default     = []
}

variable "interface" {
  description = "Name of the VM's NIC inside Ubuntu (virtio on Proxmox VE: ens18). Carries the virtual IP in layout ha."
  type        = string
  default     = "ens18"
}

variable "virtual_ip" {
  description = "Layout ha: the service address (CIDR, e.g. 192.0.2.50/32) that moves between primary and standby (trellis-vip). Point DNS here."
  type        = string
  default     = ""
  validation {
    condition     = var.virtual_ip == "" || can(cidrhost(var.virtual_ip, 0))
    error_message = "virtual_ip must be empty or in CIDR form, e.g. 192.0.2.50/32."
  }
}

variable "pve_firewall" {
  description = "Proxmox VE firewall on the Compose VMs: input policy DROP, 443/tcp, 443/udp and 80/tcp from client_cidrs, SSH from admin_cidrs. Takes effect once the datacenter firewall is enabled (README)."
  type        = bool
  default     = true
}

variable "client_cidrs" {
  description = "Who may reach 443 (and 80 for ACME / redirect). Include the standby's address when you narrow it (it replicates over https://<domain>)."
  type        = list(string)
  default     = ["0.0.0.0/0", "::/0"]
}

variable "admin_cidrs" {
  description = "Networks allowed to reach SSH. Empty: console only (Proxmox VE noVNC / serial console)."
  type        = list(string)
  default     = []
  validation {
    condition     = !contains(var.admin_cidrs, "0.0.0.0/0") && !contains(var.admin_cidrs, "::/0")
    error_message = "admin_cidrs must not open SSH to the whole internet."
  }
}

variable "ssh_public_keys" {
  description = "SSH public keys for the admin user (optional; promote.sh needs SSH to the standby)."
  type        = list(string)
  default     = []
}

# ---------------------------------------------------------------- Trellis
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

variable "tls_mode" {
  description = "acme: Let's Encrypt (80/443 must be reachable from the internet, or use a DNS-01 capable proxy in front). internal: Caddy's own CA, for internal-only networks (distribute its root to the devices)."
  type        = string
  default     = "acme"
}

variable "acme_email" {
  description = "Contact e-mail for Let's Encrypt (optional)."
  type        = string
  default     = ""
}

variable "secrets_command" {
  description = "Preferred: a command run on the VM before every start that prints the secret environment (e.g. an OpenBao / Vault agent template, sops -d, or cat of a file you copy in by hand). Secrets then stay out of the snippet, the cloud-init drive and Terraform state. Empty: the variables below are written into the user data."
  type        = string
  default     = ""
}

variable "library_tokens" {
  description = "Library tokens (single / ha) when secrets_command is empty. They land in the snippet on the node and in state."
  type        = list(string)
  default     = []
  sensitive   = true
}

variable "replica_token" {
  description = "Replication token (32+ characters) for layout ha when secrets_command is empty."
  type        = string
  default     = ""
  sensitive   = true
}

variable "backup" {
  description = "Nightly backups to S3-compatible object storage: on-prem MinIO / Ceph RGW / Garage, or an off-site EU provider bucket (versioning and Object Lock on). null: no off-site backup (a check warns)."
  type = object({
    bucket   = string
    endpoint = string
    provider = optional(string, "Other")
    region   = optional(string, "")
  })
  default = null
}

variable "backup_access_key" {
  description = "Object storage access key (user data and state; or put RCLONE_CONFIG_BACKUP_ACCESS_KEY_ID in the secrets_command output instead)."
  type        = string
  default     = ""
  sensitive   = true
}

variable "backup_secret_key" {
  description = "Object storage secret key (user data and state)."
  type        = string
  default     = ""
  sensitive   = true
}

variable "backup_crypt_password" {
  description = "Optional rclone-obscured password to encrypt backups before upload (recommended unless the bucket encrypts with keys you hold)."
  type        = string
  default     = ""
  sensitive   = true
}

# ---------------------------------------------------------------- k3s
variable "k3s_version" {
  description = "Exact k3s release for layout k3s."
  type        = string
  default     = "v1.33.4+k3s1"
}

variable "k3s_token" {
  description = "k3s join token (32+ characters) for layout k3s. Lands in the snippets and state."
  type        = string
  default     = ""
  sensitive   = true
}
