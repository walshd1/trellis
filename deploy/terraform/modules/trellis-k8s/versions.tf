# trellis-k8s: installs the Trellis Helm chart (deploy/helm/trellis) on any Kubernetes cluster. The caller configures
# the helm and kubernetes providers (examples/aws-eks, gcp-gke, azure-aks, bare-metal, ...).
terraform {
  required_version = ">= 1.11.0"
  required_providers {
    helm = {
      source  = "hashicorp/helm"
      version = ">= 3.0.0, < 4.0.0"
    }
    kubernetes = {
      source  = "hashicorp/kubernetes"
      version = ">= 2.38.0, < 4.0.0"
    }
  }
}
