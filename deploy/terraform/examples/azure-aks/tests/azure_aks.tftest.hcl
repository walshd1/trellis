# terraform test with mock providers: no subscription and no cluster are contacted.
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
    defaults = {
      id             = "https://trellis-kv.vault.azure.net/keys/trellis-data/0123456789abcdef0123456789abcdef"
      versionless_id = "https://trellis-kv.vault.azure.net/keys/trellis-data"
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
    defaults = { id = "/subscriptions/00000000-0000-0000-0000-000000000000/resourceGroups/trellis-rg/providers/Microsoft.Network/virtualNetworks/trellis-vnet/subnets/nodes" }
  }
  mock_resource "azurerm_storage_account" {
    defaults = { id = "/subscriptions/00000000-0000-0000-0000-000000000000/resourceGroups/trellis-rg/providers/Microsoft.Storage/storageAccounts/trellisbk" }
  }
  mock_resource "azurerm_storage_container" {
    defaults = { id = "/subscriptions/00000000-0000-0000-0000-000000000000/resourceGroups/trellis-rg/providers/Microsoft.Storage/storageAccounts/trellisbk/blobServices/default/containers/trellis-backups" }
  }
  mock_resource "azurerm_kubernetes_cluster" {
    defaults = {
      id              = "/subscriptions/00000000-0000-0000-0000-000000000000/resourceGroups/trellis-rg/providers/Microsoft.ContainerService/managedClusters/trellis-aks"
      oidc_issuer_url = "https://germanywestcentral.oic.prod-aks.azure.com/tenant/guid/"
      kube_config     = [{ host = "https://trellis.hcp.germanywestcentral.azmk8s.io:443", cluster_ca_certificate = "ZmFrZQ==", client_certificate = "", client_key = "", password = "", username = "" }]
      web_app_routing = { web_app_routing_identity = [{ object_id = "00000000-0000-0000-0000-000000000006", client_id = "x", user_assigned_identity_id = "y" }] }
    }
  }
}
mock_provider "kubernetes" {}
mock_provider "helm" {}

variables {
  subscription_id              = "00000000-0000-0000-0000-000000000000"
  domain                       = "sync.example.com"
  image_digest                 = "sha256:6666666666666666666666666666666666666666666666666666666666666666"
  operator_cidrs               = ["203.0.113.10/32"]
  tls_certificate_keyvault_uri = "https://trellis-kv.vault.azure.net/certificates/sync"
  library_tokens               = ["fake-library-token-000000000"]
  metrics_token                = "fake-metrics-token-0000"
  replica_token                = "fake-replica-token-0000000000000000000"
  # ephemeral variables left at their defaults are given here, or terraform test refuses the apply runs
  node_token = ""
}

run "aks_with_cmk_and_workload_identity" {
  command = apply

  assert {
    condition     = azurerm_kubernetes_cluster.this.local_account_disabled && one(azurerm_kubernetes_cluster.this.azure_active_directory_role_based_access_control).azure_rbac_enabled
    error_message = "Entra ID + Azure RBAC only, no local accounts"
  }
  assert {
    condition     = azurerm_kubernetes_cluster.this.workload_identity_enabled && azurerm_kubernetes_cluster.this.oidc_issuer_enabled
    error_message = "workload identity must be on"
  }
  assert {
    condition     = azurerm_kubernetes_cluster.this.disk_encryption_set_id == azurerm_disk_encryption_set.this.id && kubernetes_storage_class_v1.managed_csi_cmk.parameters.diskEncryptionSetID == azurerm_disk_encryption_set.this.id
    error_message = "OS and data disks with the customer-managed key"
  }
  assert {
    condition     = one(azurerm_kubernetes_cluster.this.key_management_service).key_vault_key_id == azurerm_key_vault_key.data.id
    error_message = "etcd Secrets encrypted with the Key Vault key"
  }
  assert {
    condition     = one(azurerm_kubernetes_cluster.this.network_profile).network_policy == "cilium"
    error_message = "NetworkPolicies must be enforced"
  }
  assert {
    condition     = !one(azurerm_kubernetes_cluster.this.default_node_pool).node_public_ip_enabled
    error_message = "nodes have no public IPs"
  }
  assert {
    condition     = azurerm_key_vault.this.purge_protection_enabled && one(azurerm_key_vault.this.network_acls).default_action == "Deny"
    error_message = "Key Vault: purge protection, firewall deny by default"
  }
  assert {
    condition     = !azurerm_storage_account.backups.shared_access_key_enabled && azurerm_storage_account.backups.min_tls_version == "TLS1_2" && one(azurerm_storage_account.backups.blob_properties).versioning_enabled
    error_message = "backup account: Entra ID only, TLS 1.2, versioning"
  }
  assert {
    condition     = one(azurerm_storage_account.backups.immutability_policy).period_since_creation_in_days == 30 && one(azurerm_storage_account.backups.customer_managed_key).key_vault_key_id == azurerm_key_vault_key.data.versionless_id
    error_message = "backups: immutability and CMK"
  }
  assert {
    condition     = azurerm_federated_identity_credential.backup.subject == "system:serviceaccount:trellis:trellis-backup"
    error_message = "backup identity federated with the backup service account only"
  }
  assert {
    condition     = module.trellis.values.ingress.className == "webapprouting.kubernetes.azure.com" && module.trellis.values.mode == "ha"
    error_message = "managed NGINX ingress, mode ha"
  }
}

run "refuses_an_open_operator_range" {
  command = plan
  variables {
    operator_cidrs = ["0.0.0.0/0"]
  }
  expect_failures = [var.operator_cidrs]
}
