terraform {
  required_version = ">= 1.11.0"
  required_providers {
    proxmox = {
      source  = "bpg/proxmox"
      version = "0.125.1"
    }
  }
}

# API token from the environment: PROXMOX_VE_API_TOKEN='terraform@pve!trellis=<uuid>' (a token of a user with the
# role in the README, never root@pam). Snippets (the cloud-init user data) are uploaded over SSH to the node, so an
# SSH agent with a key for proxmox_ssh_username must be loaded.
provider "proxmox" {
  endpoint = var.proxmox_endpoint
  insecure = var.proxmox_insecure

  ssh {
    agent    = true
    username = var.proxmox_ssh_username
  }
}
