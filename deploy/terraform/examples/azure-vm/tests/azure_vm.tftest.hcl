# terraform test with a mock azurerm provider.
mock_provider "azurerm" {
  mock_data "azurerm_client_config" {
    defaults = { tenant_id = "00000000-0000-0000-0000-000000000001", object_id = "00000000-0000-0000-0000-000000000002" }
  }
  mock_resource "azurerm_resource_group" {
    defaults = { id = "/subscriptions/00000000-0000-0000-0000-000000000000/resourceGroups/trellis-rg" }
  }
  mock_resource "azurerm_key_vault" {
    defaults = { id = "/subscriptions/00000000-0000-0000-0000-000000000000/resourceGroups/trellis-rg/providers/Microsoft.KeyVault/vaults/trellis-kv" }
  }
  mock_resource "azurerm_key_vault_key" {
    defaults = { versionless_id = "https://trellis-kv.vault.azure.net/keys/trellis-data" }
  }
  mock_resource "azurerm_key_vault_secret" {
    defaults = {
      versionless_id          = "https://trellis-kv.vault.azure.net/secrets/trellis-sync-server-env"
      resource_versionless_id = "/subscriptions/00000000-0000-0000-0000-000000000000/resourceGroups/trellis-rg/providers/Microsoft.KeyVault/vaults/trellis-kv/secrets/trellis-sync-server-env"
    }
  }
  mock_resource "azurerm_disk_encryption_set" {
    defaults = {
      id       = "/subscriptions/00000000-0000-0000-0000-000000000000/resourceGroups/trellis-rg/providers/Microsoft.Compute/diskEncryptionSets/trellis-des"
      identity = { principal_id = "00000000-0000-0000-0000-000000000003", tenant_id = "00000000-0000-0000-0000-000000000001" }
    }
  }
  mock_resource "azurerm_user_assigned_identity" {
    defaults = {
      id           = "/subscriptions/00000000-0000-0000-0000-000000000000/resourceGroups/trellis-rg/providers/Microsoft.ManagedIdentity/userAssignedIdentities/mock"
      principal_id = "00000000-0000-0000-0000-000000000004"
      client_id    = "00000000-0000-0000-0000-000000000005"
    }
  }
  mock_resource "azurerm_subnet" {
    defaults = { id = "/subscriptions/00000000-0000-0000-0000-000000000000/resourceGroups/trellis-rg/providers/Microsoft.Network/virtualNetworks/trellis-vnet/subnets/servers" }
  }
  mock_resource "azurerm_storage_account" {
    defaults = { id = "/subscriptions/00000000-0000-0000-0000-000000000000/resourceGroups/trellis-rg/providers/Microsoft.Storage/storageAccounts/trellisbk" }
  }
  mock_resource "azurerm_storage_container" {
    defaults = { id = "/subscriptions/00000000-0000-0000-0000-000000000000/resourceGroups/trellis-rg/providers/Microsoft.Storage/storageAccounts/trellisbk/blobServices/default/containers/trellis-backups" }
  }
  mock_resource "azurerm_public_ip" {
    defaults = { id = "/subscriptions/00000000-0000-0000-0000-000000000000/resourceGroups/trellis-rg/providers/Microsoft.Network/publicIPAddresses/trellis-ip" }
  }
  mock_resource "azurerm_network_interface" {
    defaults = { id = "/subscriptions/00000000-0000-0000-0000-000000000000/resourceGroups/trellis-rg/providers/Microsoft.Network/networkInterfaces/nic" }
  }
  mock_resource "azurerm_managed_disk" {
    defaults = { id = "/subscriptions/00000000-0000-0000-0000-000000000000/resourceGroups/trellis-rg/providers/Microsoft.Compute/disks/data" }
  }
  mock_resource "azurerm_linux_virtual_machine" {
    defaults = { id = "/subscriptions/00000000-0000-0000-0000-000000000000/resourceGroups/trellis-rg/providers/Microsoft.Compute/virtualMachines/vm" }
  }
  mock_resource "azurerm_network_security_group" {
    defaults = { id = "/subscriptions/00000000-0000-0000-0000-000000000000/resourceGroups/trellis-rg/providers/Microsoft.Network/networkSecurityGroups/nsg" }
  }
}

override_resource {
  target = azurerm_subnet.bastion
  values = { id = "/subscriptions/00000000-0000-0000-0000-000000000000/resourceGroups/trellis-rg/providers/Microsoft.Network/virtualNetworks/trellis-vnet/subnets/AzureBastionSubnet" }
}

variables {
  subscription_id = "00000000-0000-0000-0000-000000000000"
  domain          = "sync.example.com"
  image           = "ghcr.io/walshd1/trellis-sync-server@sha256:7777777777777777777777777777777777777777777777777777777777777777"
  operator_cidrs  = ["203.0.113.10/32"]
  # a syntactically valid RSA public key with a random modulus: no private key exists for it
  admin_ssh_public_key = "ssh-rsa AAAAB3NzaC1yc2EAAAADAQABAAABAQChpdiGv0sVZa1ebL9LQR0k/suFzmWaV1mhqUyKYHwhF5C5ksfsjy3wHF/LzWFRAdIjaOITYa84e1kjyRWZMmNTQdwVf4/NXodp7T8uYL/69j6CN3upL3f3HbnJ7yo4Rez0ENImp/zbVOcZNm8xs5Ei54rlgiXc02KZf/rIvDZlAJbNpEBhpgKbraoxOjNTF+5L5qSlfqUFzTe2zqKsQ0e0GiTvGMHMcbUoEpnqfxed4a3uUYlJiNo4btxs/xms2Qkbu364nxh60FvGukszEP/lKIOmNEi8jUcH18xxbE//aSE9+4D+cKLCMWV5sysvPDIbJ9wDOW/5DHsFLWvdKYqB test-only-no-private-key"
  library_tokens       = ["fake-library-token-000000000"]
  # ephemeral variables left at their defaults are given here, or terraform test refuses the apply runs
  replica_token = ""
}

run "single_vm_without_public_ssh" {
  command = apply

  assert {
    condition     = alltrue([for r in azurerm_network_security_group.vm.security_rule : !(r.direction == "Inbound" && r.access == "Allow" && (r.destination_port_range == "22" || contains(r.destination_port_ranges, "22")))])
    error_message = "no inbound SSH without Bastion"
  }
  assert {
    condition     = anytrue([for r in azurerm_network_security_group.vm.security_rule : r.direction == "Inbound" && r.access == "Deny" && r.source_address_prefix == "*"])
    error_message = "inbound denied by default"
  }
  assert {
    condition     = azurerm_linux_virtual_machine.trellis["single"].disable_password_authentication && azurerm_linux_virtual_machine.trellis["single"].secure_boot_enabled
    error_message = "no password login, Trusted Launch"
  }
  assert {
    condition     = one(azurerm_linux_virtual_machine.trellis["single"].os_disk).disk_encryption_set_id == azurerm_disk_encryption_set.this.id && azurerm_managed_disk.data["single"].disk_encryption_set_id == azurerm_disk_encryption_set.this.id
    error_message = "OS and data disks with the customer-managed key"
  }
  assert {
    condition     = !strcontains(module.cloudinit["single"].compose_yaml, "fake-library-token") && module.cloudinit["single"].summary.secrets_from == "command"
    error_message = "secrets come from Key Vault"
  }
  assert {
    condition     = !azurerm_storage_account.backups.shared_access_key_enabled && one(azurerm_storage_account.backups.immutability_policy).period_since_creation_in_days == 30
    error_message = "backups: Entra ID only, immutable"
  }
  assert {
    condition     = length(azurerm_bastion_host.this) == 0
    error_message = "Bastion only when asked"
  }
}

run "ha_pair_with_bastion" {
  command   = apply
  state_key = "ha"
  variables {
    layout        = "ha"
    bastion       = true
    replica_token = "fake-replica-token-0000000000000000000"
  }
  assert {
    condition     = azurerm_linux_virtual_machine.trellis["primary"].zone != azurerm_linux_virtual_machine.trellis["standby"].zone
    error_message = "primary and standby in different zones"
  }
  assert {
    condition     = anytrue([for r in azurerm_network_security_group.vm.security_rule : r.destination_port_range == "22" && r.source_address_prefix == cidrsubnet("10.46.0.0/16", 10, 0)])
    error_message = "SSH only from the Bastion subnet"
  }
  assert {
    condition     = azurerm_network_interface.vm["standby"].ip_configuration[0].public_ip_address_id == null
    error_message = "the standby starts without the public IP"
  }
}
