terraform {
  required_version = ">= 1.11.0"
  required_providers {
    openstack = {
      source  = "terraform-provider-openstack/openstack"
      version = "3.5.1"
    }
  }
}

# Credentials from the environment or clouds.yaml (OS_CLOUD, or OS_AUTH_URL + an application credential limited to
# this project). Works on Sovereign Cloud Stack clouds and any OpenStack with Nova, Neutron, Cinder, Octavia and
# Swift (or Ceph RGW's Swift API).
provider "openstack" {}
