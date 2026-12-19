terraform {
  required_version = ">= 1.11.0"
  required_providers {
    xenorchestra = {
      source  = "vatesfr/xenorchestra"
      version = "0.42.0"
    }
  }
}

# Talks to Xen Orchestra (XOA or XO from sources), not to the hosts. Credentials from the environment: XOA_TOKEN (an
# authentication token of a dedicated XO user, preferred) or XOA_USER / XOA_PASSWORD.
provider "xenorchestra" {
  url      = var.xoa_url
  insecure = var.xoa_insecure
}
