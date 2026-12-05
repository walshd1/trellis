output "cluster_name" {
  description = "AKS cluster name."
  value       = azurerm_kubernetes_cluster.this.name
}

output "kubeconfig_command" {
  description = "Writes a kubeconfig entry (Entra ID sign-in through kubelogin)."
  value       = "az aks get-credentials --resource-group ${azurerm_resource_group.this.name} --name ${azurerm_kubernetes_cluster.this.name} && kubelogin convert-kubeconfig -l azurecli"
}

output "public_url" {
  description = "Public URL of the sync server."
  value       = module.trellis.public_url
}

output "key_vault_name" {
  description = "Key Vault holding the CMK and the TLS certificate."
  value       = azurerm_key_vault.this.name
}

output "backup_container" {
  description = "Storage account / container of the nightly backups."
  value       = "${azurerm_storage_account.backups.name}/${azurerm_storage_container.backups.name}"
}
