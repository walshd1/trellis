terraform {
  required_version = ">= 1.11.0"
  required_providers {
    hcloud = {
      source  = "hetznercloud/hcloud"
      version = "1.71.0"
    }
  }
}

# The API token comes from the HCLOUD_TOKEN environment variable (never from a file in the repository).
provider "hcloud" {}
