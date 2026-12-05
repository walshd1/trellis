terraform {
  required_version = ">= 1.11.0"
  required_providers {
    vsphere = {
      source  = "hashicorp/vsphere"
      version = "2.12.0"
    }
  }
}

# A dedicated vCenter account (README, "Prerequisites"); user and password from TF_VAR_vsphere_user and
# TF_VAR_vsphere_password. Provider configuration never lands in state.
provider "vsphere" {
  vsphere_server       = var.vsphere_server
  user                 = var.vsphere_user
  password             = var.vsphere_password
  allow_unverified_ssl = var.vsphere_insecure
}
