# ---------------------------------------------------------------- vCenter connection and placement
variable "vsphere_server" {
  description = "vCenter host name, e.g. vcenter.example.internal."
  type        = string
}

variable "vsphere_user" {
  description = "vCenter user for Terraform (a dedicated account with the role in the README), from TF_VAR_vsphere_user."
  type        = string
}

variable "vsphere_password" {
  description = "Password of vsphere_user, from TF_VAR_vsphere_password. Provider configuration is not stored in state."
  type        = string
  sensitive   = true
}

variable "vsphere_insecure" {
  description = "Accept an unverified vCenter certificate. Prefer false with the vCenter CA in the system trust store."
  type        = bool
  default     = false
}

variable "datacenter" {
  description = "vSphere datacenter."
  type        = string
}

variable "cluster" {
  description = "Compute cluster (DRS on, for the anti-affinity rule of layout ha)."
  type        = string
}

variable "datastore" {
  description = "Datastore for the VM disks (vSAN or VMFS; see storage_policy for encryption)."
  type        = string
}

variable "storage_policy" {
  description = "Optional VM storage policy name, e.g. a VM Encryption policy so the disks are encrypted with keys from your key provider. Empty: datastore default."
  type        = string
  default     = ""
}

variable "network" {
  description = "Port group the VMs attach to."
  type        = string
}

variable "folder" {
  description = "VM folder relative to the datacenter's VM folder; empty: the root."
  type        = string
  default     = ""
}

variable "template" {
  description = "Ubuntu 24.04 cloud-image template (the OVA from cloud-images.ubuntu.com, imported and converted to a template; README, \"Template\")."
  type        = string
  default     = "ubuntu-24.04-cloudimg"
}

# ---------------------------------------------------------------- Layout and sizes
variable "firmware" {
  description = "Firmware of the VMs; must match the template (bios for the imported Ubuntu OVA unless you changed it, efi for a template built with UEFI)."
  type        = string
  default     = "bios"
  validation {
    condition     = contains(["bios", "efi"], var.firmware)
    error_message = "firmware must be bios or efi."
  }
}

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
  description = "single: one VM. ha: primary + standby kept on different ESXi hosts by a DRS anti-affinity rule, with a virtual IP moved on promote. For Kubernetes use vSphere Kubernetes Service and examples/bare-metal (README)."
  type        = string
  default     = "single"
  validation {
    condition     = contains(["single", "ha"], var.layout)
    error_message = "layout must be single or ha."
  }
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
  description = "Boot disk size in GiB (at least the template's disk size)."
  type        = number
  default     = 20
}

variable "data_disk_gb" {
  description = "Size of the separate data disk (unit 1 on the first SCSI controller: /dev/sdb), mounted at /var/lib/trellis."
  type        = number
  default     = 20
}

# ---------------------------------------------------------------- Network
variable "addresses" {
  description = "Static IPv4 address per VM in CIDR form, keyed single / primary / standby. A VM without an entry uses DHCP. ha needs static addresses."
  type        = map(string)
  default     = {}
  validation {
    condition     = alltrue([for k, v in var.addresses : contains(["single", "primary", "standby"], k) && can(cidrhost(v, 0))])
    error_message = "addresses: keys single, primary, standby; values in CIDR form such as 192.0.2.10/24."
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
  description = "Name of the VM's NIC inside Ubuntu (VMXNET3 on Ubuntu 24.04: ens192). Carries the static address and, in layout ha, the virtual IP."
  type        = string
  default     = "ens192"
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

variable "host_firewall" {
  description = "ufw on the Compose VMs: inbound denied except 443/tcp, 443/udp and 80/tcp from client_cidrs and SSH from admin_cidrs."
  type        = bool
  default     = true
}

variable "client_cidrs" {
  description = "Who may reach 443 (and 80 for ACME / redirect). Include the standby's address when you narrow it (it replicates over https://<domain>)."
  type        = list(string)
  default     = ["0.0.0.0/0", "::/0"]
}

variable "admin_cidrs" {
  description = "Networks allowed to reach SSH. Empty: console only (vSphere web console)."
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
  description = "Preferred: a command run on the VM before every start that prints the secret environment (e.g. an OpenBao / Vault agent template, sops -d, or cat of a file you copy in by hand). Secrets then stay out of the VM properties and Terraform state. Empty: the variables below are written into the user data."
  type        = string
  default     = ""
}

variable "library_tokens" {
  description = "Library tokens (single / ha) when secrets_command is empty. They land in the guestinfo.userdata property (readable by vCenter administrators) and in state."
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

