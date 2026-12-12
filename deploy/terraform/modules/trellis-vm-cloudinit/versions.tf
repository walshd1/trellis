# trellis-vm-cloudinit: renders the cloud-init document of a VM that runs the hardened Trellis Compose setup.
# It uses no provider: the output is a string every VM example passes as user data.
terraform {
  required_version = ">= 1.11.0"
}
