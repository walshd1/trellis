output "public_ip" {
  description = "Static public IP of the active server."
  value       = azurerm_public_ip.trellis.ip_address
}

output "vms" {
  description = "VM name per role."
  value       = { for r, v in azurerm_linux_virtual_machine.trellis : r => v.name }
}

output "shell_access" {
  description = "Shell access without public SSH: Bastion tunnel (bastion = true) or Run Command."
  value = { for r, v in azurerm_linux_virtual_machine.trellis : r => var.bastion ?
    "az network bastion ssh --name ${azurerm_bastion_host.this[0].name} --resource-group ${azurerm_resource_group.this.name} --target-resource-id ${v.id} --auth-type ssh-key --username azureadmin --ssh-key <private key>" :
  "az vm run-command invoke --resource-group ${azurerm_resource_group.this.name} --name ${v.name} --command-id RunShellScript --scripts '<command>'" }
}

output "promote_command" {
  description = "Layout ha: move the public IP to the standby and promote it."
  value       = var.layout == "ha" ? "scripts/promote.sh ${azurerm_resource_group.this.name} ${var.name}" : null
}

output "key_vault_name" {
  description = "Key Vault holding the CMK and the secret environment."
  value       = azurerm_key_vault.this.name
}

output "backup_container" {
  description = "Storage account / container of the nightly backups."
  value       = "${azurerm_storage_account.backups.name}/${azurerm_storage_container.backups.name}"
}
