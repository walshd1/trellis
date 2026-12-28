terraform {
  required_version = ">= 1.11.0"
  required_providers {
    ionoscloud = {
      source  = "ionos-cloud/ionoscloud"
      version = "6.7.44"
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

# IONOS_TOKEN (a token of a dedicated user in a group with rights on this contract's resources only), and
# IONOS_S3_ACCESS_KEY / IONOS_S3_SECRET_KEY for the bucket resources, from the environment.
provider "ionoscloud" {
  s3_region = var.s3_region
}

# Layout k8s: the kubeconfig of the managed cluster is read through a data source and lands in state.
data "ionoscloud_k8s_cluster" "this" {
  count = local.k8s ? 1 : 0
  id    = ionoscloud_k8s_cluster.this[0].id
}

locals {
  kube = local.k8s ? {
    host  = data.ionoscloud_k8s_cluster.this[0].server
    ca    = data.ionoscloud_k8s_cluster.this[0].ca_crt
    token = data.ionoscloud_k8s_cluster.this[0].user_tokens["cluster-admin"]
  } : { host = "", ca = "", token = "" }
}

provider "kubernetes" {
  host                   = local.kube.host
  cluster_ca_certificate = local.kube.ca == "" ? "" : base64decode(local.kube.ca)
  token                  = local.kube.token
}

provider "helm" {
  kubernetes = {
    host                   = local.kube.host
    cluster_ca_certificate = local.kube.ca == "" ? "" : base64decode(local.kube.ca)
    token                  = local.kube.token
  }
}
