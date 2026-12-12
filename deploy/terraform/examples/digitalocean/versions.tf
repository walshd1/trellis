terraform {
  required_version = ">= 1.11.0"
  required_providers {
    # README, "Provider version": the brief's v1.23.0 is a 2018 release without DOKS control-plane firewalls or
    # Spaces keys; this example needs a current v2 release.
    digitalocean = {
      source  = "digitalocean/digitalocean"
      version = "2.110.0"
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

# DIGITALOCEAN_TOKEN (a custom-scoped token) and SPACES_ACCESS_KEY_ID / SPACES_SECRET_ACCESS_KEY (to create the
# bucket) come from the environment.
provider "digitalocean" {}

# Layout doks: the cluster's kubeconfig (a short-lived token) is read from the cluster resource and lands in state.
# The other layouts never touch these providers.
locals {
  kube = try(digitalocean_kubernetes_cluster.this[0].kube_config[0], { host = "", token = "", cluster_ca_certificate = "" })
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
