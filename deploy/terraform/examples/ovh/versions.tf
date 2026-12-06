terraform {
  required_version = ">= 1.11.0"
  required_providers {
    ovh = {
      source  = "ovh/ovh"
      version = "2.26.0"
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

# Credentials from the environment: OVH_ENDPOINT (ovh-eu), and an OAuth2 service account (OVH_CLIENT_ID /
# OVH_CLIENT_SECRET) with an IAM policy limited to this Public Cloud project, or application keys.
provider "ovh" {}

# The kubeconfig of the managed cluster (client certificate) is read from the cluster resource: it lands in state.
locals {
  kube = one(ovh_cloud_project_kube.this.kubeconfig_attributes)
}

provider "kubernetes" {
  host                   = local.kube.host
  cluster_ca_certificate = base64decode(local.kube.cluster_ca_certificate)
  client_certificate     = base64decode(local.kube.client_certificate)
  client_key             = base64decode(local.kube.client_key)
}

provider "helm" {
  kubernetes = {
    host                   = local.kube.host
    cluster_ca_certificate = base64decode(local.kube.cluster_ca_certificate)
    client_certificate     = base64decode(local.kube.client_certificate)
    client_key             = base64decode(local.kube.client_key)
  }
}
