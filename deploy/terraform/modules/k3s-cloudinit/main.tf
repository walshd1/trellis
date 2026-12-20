# k3s-cloudinit: cloud-init for a k3s server or agent (Ubuntu 24.04), used by the Hetzner, Proxmox and XCP-ng
# examples' k3s layouts. Pinned k3s version (the install script checks the binary's sha256 against the release),
# Kubernetes Secrets encrypted at rest, built-in Traefik and ServiceLB off (modules/trellis-k8s installs Traefik; the
# provider's or MetalLB's load balancer fronts it), the API bound to the private network, SSH keys only, unattended
# security updates. The chart is installed afterwards with modules/trellis-k8s (see the bare-metal example).

terraform {
  required_version = ">= 1.11.0"
}

variable "role" {
  description = "server (first control-plane node, or a further one with server_url) or agent."
  type        = string
  validation {
    condition     = contains(["server", "agent"], var.role)
    error_message = "role must be server or agent."
  }
}

variable "k3s_version" {
  description = "Exact k3s release, e.g. v1.33.4+k3s1."
  type        = string
  validation {
    condition     = can(regex("^v1\\.(3[3-9])\\.[0-9]+\\+k3s[0-9]+$", var.k3s_version))
    error_message = "k3s_version must be an exact release (v1.33 or newer: the Trellis chart needs it), e.g. v1.33.4+k3s1."
  }
}

variable "token" {
  description = "Cluster join token (32+ characters). It ends up in user data and Terraform state: protect both."
  type        = string
  sensitive   = true
  validation {
    condition     = length(var.token) >= 32
    error_message = "token must have 32+ characters."
  }
}

variable "server_url" {
  description = "https://<first server private IP>:6443 for agents and additional servers; empty on the first server."
  type        = string
  default     = ""
}

variable "private_interface" {
  description = "Network interface of the private network (flannel and the API bind to it), e.g. enp7s0 on Hetzner."
  type        = string
  default     = ""
}

variable "tls_san" {
  description = "Extra names / addresses for the API server certificate (load balancer, private IP)."
  type        = list(string)
  default     = []
}

variable "ssh_authorized_keys" {
  description = "SSH public keys for the admin user (empty: console access only)."
  type        = list(string)
  default     = []
}

variable "airgap" {
  description = "Air-gapped: do not download; the k3s binary, install script and images are already on the image (/usr/local/bin/k3s, /opt/k3s/install.sh, /var/lib/rancher/k3s/agent/images/)."
  type        = bool
  default     = false
}

variable "registry_mirror" {
  description = "Optional registry mirror for every image pull (air-gapped or rate-limited networks), e.g. https://registry.internal:5000."
  type        = string
  default     = ""
}

locals {
  first  = var.role == "server" && var.server_url == ""
  common = var.private_interface == "" ? [] : ["--flannel-iface=${var.private_interface}"]
  server_flags = concat(local.common, [
    "--secrets-encryption",
    "--disable=traefik",
    "--disable=servicelb",
    "--write-kubeconfig-mode=0600",
    "--protect-kernel-defaults",
    ], [for s in var.tls_san : "--tls-san=${s}"],
    local.first ? ["--cluster-init"] : []
  )
  flags   = var.role == "server" ? local.server_flags : local.common
  command = var.role == "server" ? "server" : "agent"
  install = var.airgap ? "INSTALL_K3S_SKIP_DOWNLOAD=true sh /opt/k3s/install.sh" : "curl -sfL https://get.k3s.io | sh -s -"
  env = join(" ", compact([
    "INSTALL_K3S_VERSION='${var.k3s_version}'",
    "K3S_TOKEN_FILE=/etc/rancher/k3s/token",
    var.server_url == "" ? "" : "K3S_URL='${var.server_url}'",
    "INSTALL_K3S_EXEC='${local.command} ${join(" ", local.flags)}'",
  ]))

  cloud_config = {
    ssh_pwauth      = false
    disable_root    = true
    package_update  = !var.airgap
    package_upgrade = !var.airgap
    packages        = var.airgap ? [] : ["unattended-upgrades", "ca-certificates", "curl"]
    users = [{
      name                = "k3s-admin"
      groups              = ["sudo"]
      shell               = "/bin/bash"
      sudo                = "ALL=(ALL) NOPASSWD:ALL"
      lock_passwd         = true
      ssh_authorized_keys = var.ssh_authorized_keys
    }]
    write_files = concat([
      { path = "/etc/rancher/k3s/token", permissions = "0600", owner = "root:root", content = var.token },
      { path = "/etc/ssh/sshd_config.d/10-hardening.conf", permissions = "0644", owner = "root:root", content = "PasswordAuthentication no\nKbdInteractiveAuthentication no\nPermitRootLogin no\n" },
      { path = "/etc/apt/apt.conf.d/20auto-upgrades", permissions = "0644", owner = "root:root", content = "APT::Periodic::Update-Package-Lists \"1\";\nAPT::Periodic::Unattended-Upgrade \"1\";\n" },
      # kubelet --protect-kernel-defaults needs these
      { path = "/etc/sysctl.d/90-kubelet.conf", permissions = "0644", owner = "root:root", content = "vm.panic_on_oom=0\nvm.overcommit_memory=1\nkernel.panic=10\nkernel.panic_on_oops=1\n" },
      ], var.registry_mirror == "" ? [] : [
      { path = "/etc/rancher/k3s/registries.yaml", permissions = "0600", owner = "root:root", content = yamlencode({ mirrors = { "docker.io" = { endpoint = [var.registry_mirror] }, "ghcr.io" = { endpoint = [var.registry_mirror] }, "registry.k8s.io" = { endpoint = [var.registry_mirror] } } }) },
    ])
    runcmd = [
      ["sysctl", "--system"],
      ["systemctl", "restart", "ssh"],
      ["sh", "-c", "${local.env} ${local.install}"],
    ]
  }
}

output "user_data" {
  description = "cloud-config for the node (sensitive: holds the join token)."
  value       = "#cloud-config\n${yamlencode(local.cloud_config)}"
  sensitive   = true
}

output "install_command" {
  description = "The k3s install command (without the token)."
  value       = "${local.env} ${local.install}"
}
