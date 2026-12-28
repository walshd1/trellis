terraform {
  required_version = ">= 1.11.0"
  required_providers {
    local = {
      source  = "hashicorp/local"
      version = "2.9.1"
    }
    kubernetes = {
      source  = "hashicorp/kubernetes"
      version = "3.6.0"
    }
    helm = {
      source  = "hashicorp/helm"
      version = "3.3.0"
    }
  }
}

# No cloud provider. The kubernetes and helm providers are only used with kubernetes = "existing" and read the
# kubeconfig you point them at; in the other modes they are configured but never contacted.
provider "kubernetes" {
  config_path    = var.kubernetes == "existing" ? pathexpand(var.kubeconfig_path) : null
  config_context = var.kube_context != "" ? var.kube_context : null
}

provider "helm" {
  kubernetes = {
    config_path    = var.kubernetes == "existing" ? pathexpand(var.kubeconfig_path) : null
    config_context = var.kube_context != "" ? var.kube_context : null
  }
}
