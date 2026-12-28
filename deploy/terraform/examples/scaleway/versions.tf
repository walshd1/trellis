terraform {
  required_version = ">= 1.11.0"
  required_providers {
    scaleway = {
      source  = "scaleway/scaleway"
      version = "2.94.1"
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

# SCW_ACCESS_KEY / SCW_SECRET_KEY / SCW_DEFAULT_PROJECT_ID from the environment (an IAM application limited to the
# project, README).
provider "scaleway" {
  region = var.region
  zone   = var.zone
}

# Layout kapsule: the cluster's kubeconfig token is read from the cluster resource and lands in state.
locals {
  kube = try(scaleway_k8s_cluster.this[0].kubeconfig[0], { host = "", token = "", cluster_ca_certificate = "" })
}

provider "kubernetes" {
  host                   = local.kube.host
  token                  = local.kube.token
  cluster_ca_certificate = local.kube.cluster_ca_certificate == "" ? "" : base64decode(local.kube.cluster_ca_certificate)
}

provider "helm" {
  kubernetes = {
    host                   = local.kube.host
    token                  = local.kube.token
    cluster_ca_certificate = local.kube.cluster_ca_certificate == "" ? "" : base64decode(local.kube.cluster_ca_certificate)
  }
}
