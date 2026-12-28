terraform {
  required_version = ">= 1.11.0"
  required_providers {
    opentelekomcloud = {
      source  = "opentelekomcloud/opentelekomcloud"
      version = "1.37.15"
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

# Credentials from the environment (OS_ACCESS_KEY / OS_SECRET_KEY of an IAM user limited to this project, or
# OS_USERNAME / OS_PASSWORD with OS_DOMAIN_NAME); auth URL and project from OS_AUTH_URL / OS_PROJECT_NAME.
provider "opentelekomcloud" {
  auth_url = "https://iam.${var.region}.otc.t-systems.com/v3"
}

# Layout cce: the cluster's client certificate is read from the cluster resource and lands in state.
locals {
  kube = local.cce ? {
    host = var.api_eip ? opentelekomcloud_cce_cluster_v3.this[0].external : opentelekomcloud_cce_cluster_v3.this[0].internal
    ca   = opentelekomcloud_cce_cluster_v3.this[0].certificate_clusters[0].certificate_authority_data
    cert = opentelekomcloud_cce_cluster_v3.this[0].certificate_users[0].client_certificate_data
    key  = opentelekomcloud_cce_cluster_v3.this[0].certificate_users[0].client_key_data
  } : { host = "", ca = "", cert = "", key = "" }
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
