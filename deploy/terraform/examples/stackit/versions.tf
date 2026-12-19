terraform {
  required_version = ">= 1.11.0"
  required_providers {
    stackit = {
      source  = "stackitcloud/stackit"
      version = "0.124.0"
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

# A service account key file from the environment: STACKIT_SERVICE_ACCOUNT_KEY_PATH (service account with roles on
# this project only).
provider "stackit" {
  default_region = var.region
}

# Layout ske: a short-lived kubeconfig (stackit_ske_kubeconfig, refreshed before expiry) lands in state.
locals {
  kubeconfig = try(yamldecode(stackit_ske_kubeconfig.this[0].kube_config), null)
  kube = local.kubeconfig == null ? { host = "", ca = "", cert = "", key = "" } : {
    host = local.kubeconfig.clusters[0].cluster.server
    ca   = local.kubeconfig.clusters[0].cluster["certificate-authority-data"]
    cert = local.kubeconfig.users[0].user["client-certificate-data"]
    key  = local.kubeconfig.users[0].user["client-key-data"]
  }
}

provider "kubernetes" {
  host                   = local.kube.host
  cluster_ca_certificate = local.kube.ca == "" ? "" : base64decode(local.kube.ca)
  client_certificate     = local.kube.cert == "" ? "" : base64decode(local.kube.cert)
  client_key             = local.kube.key == "" ? "" : base64decode(local.kube.key)
}

provider "helm" {
  kubernetes = {
    host                   = local.kube.host
    cluster_ca_certificate = local.kube.ca == "" ? "" : base64decode(local.kube.ca)
    client_certificate     = local.kube.cert == "" ? "" : base64decode(local.kube.cert)
    client_key             = local.kube.key == "" ? "" : base64decode(local.kube.key)
  }
}
