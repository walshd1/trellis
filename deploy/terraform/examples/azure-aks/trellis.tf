# CMK StorageClass, Blob backups through workload identity, the chart behind the managed NGINX ingress.

resource "kubernetes_storage_class_v1" "managed_csi_cmk" {
  metadata {
    name = "managed-csi-cmk"
  }
  storage_provisioner    = "disk.csi.azure.com"
  reclaim_policy         = "Retain"
  volume_binding_mode    = "WaitForFirstConsumer"
  allow_volume_expansion = true
  parameters = {
    skuName             = "Premium_ZRS"
    diskEncryptionSetID = azurerm_disk_encryption_set.this.id
  }
}

# ---------------------------------------------------------------- backups: Blob with CMK, versioning, immutability
resource "azurerm_user_assigned_identity" "storage" {
  name                = "${var.name}-storage-cmk"
  location            = azurerm_resource_group.this.location
  resource_group_name = azurerm_resource_group.this.name
  tags                = local.tags
}

resource "azurerm_role_assignment" "storage_kv" {
  scope                = azurerm_key_vault.this.id
  role_definition_name = "Key Vault Crypto Service Encryption User"
  principal_id         = azurerm_user_assigned_identity.storage.principal_id
}

resource "azurerm_storage_account" "backups" {
  name                              = "${var.name}bk${substr(sha1(azurerm_resource_group.this.id), 0, 8)}"
  location                          = azurerm_resource_group.this.location
  resource_group_name               = azurerm_resource_group.this.name
  account_tier                      = "Standard"
  account_replication_type          = "ZRS"
  account_kind                      = "StorageV2"
  min_tls_version                   = "TLS1_2"
  https_traffic_only_enabled        = true
  shared_access_key_enabled         = false
  default_to_oauth_authentication   = true
  allow_nested_items_to_be_public   = false
  cross_tenant_replication_enabled  = false
  infrastructure_encryption_enabled = true
  local_user_enabled                = false
  tags                              = local.tags

  identity {
    type         = "UserAssigned"
    identity_ids = [azurerm_user_assigned_identity.storage.id]
  }

  customer_managed_key {
    key_vault_key_id          = azurerm_key_vault_key.data.versionless_id
    user_assigned_identity_id = azurerm_user_assigned_identity.storage.id
  }

  blob_properties {
    versioning_enabled = true
    delete_retention_policy {
      days = 30
    }
    container_delete_retention_policy {
      days = 30
    }
  }

  # version-level immutability (WORM): every blob version is kept for the period; Unlocked can still be shortened,
  # set state = "Locked" when you are sure (irreversible)
  immutability_policy {
    allow_protected_append_writes = false
    period_since_creation_in_days = var.backup_retention_days
    state                         = "Unlocked"
  }

  network_rules {
    default_action             = "Deny"
    bypass                     = ["AzureServices"]
    ip_rules                   = [for c in var.operator_cidrs : trimsuffix(c, "/32")]
    virtual_network_subnet_ids = [azurerm_subnet.nodes.id]
  }

  depends_on = [azurerm_role_assignment.storage_kv]
}

resource "azurerm_storage_container" "backups" {
  name                  = "trellis-backups"
  storage_account_id    = azurerm_storage_account.backups.id
  container_access_type = "private"
}

resource "azurerm_storage_management_policy" "backups" {
  storage_account_id = azurerm_storage_account.backups.id
  rule {
    name    = "expire-old-backups"
    enabled = true
    filters {
      blob_types   = ["blockBlob"]
      prefix_match = ["trellis-backups/"]
    }
    actions {
      base_blob {
        delete_after_days_since_creation_greater_than = var.backup_retention_days + 60
      }
      version {
        delete_after_days_since_creation = var.backup_retention_days + 1
      }
    }
  }
}

resource "azurerm_user_assigned_identity" "backup" {
  name                = "${var.name}-backup"
  location            = azurerm_resource_group.this.location
  resource_group_name = azurerm_resource_group.this.name
  tags                = local.tags
}

resource "azurerm_federated_identity_credential" "backup" {
  name                      = "trellis-backup"
  user_assigned_identity_id = azurerm_user_assigned_identity.backup.id
  issuer                    = azurerm_kubernetes_cluster.this.oidc_issuer_url
  subject                   = "system:serviceaccount:trellis:trellis-backup"
  audience                  = ["api://AzureADTokenExchange"]
}

resource "azurerm_role_assignment" "backup" {
  scope                = azurerm_storage_container.backups.id
  role_definition_name = "Storage Blob Data Contributor"
  principal_id         = azurerm_user_assigned_identity.backup.principal_id
}

module "trellis" {
  source = "../../modules/trellis-k8s"

  mode          = var.mode
  public_host   = var.domain
  image_digest  = var.image_digest
  storage_class = kubernetes_storage_class_v1.managed_csi_cmk.metadata[0].name
  cluster_nodes = var.cluster_nodes

  library_tokens  = var.library_tokens
  metrics_token   = var.metrics_token
  replica_token   = var.replica_token
  node_token      = var.node_token
  secret_revision = var.secret_revision

  # the add-on's managed NGINX terminates TLS with the Key Vault certificate; the chart sets no controller annotations,
  # so its long-stream and body-size settings are given here
  ingress = {
    class_name = "webapprouting.kubernetes.azure.com"
    annotations = {
      "kubernetes.azure.com/tls-cert-keyvault-uri"     = var.tls_certificate_keyvault_uri
      "nginx.ingress.kubernetes.io/proxy-body-size"    = "60m"
      "nginx.ingress.kubernetes.io/proxy-read-timeout" = "3600"
      "nginx.ingress.kubernetes.io/proxy-send-timeout" = "3600"
      "nginx.ingress.kubernetes.io/proxy-buffering"    = "off"
      "nginx.ingress.kubernetes.io/ssl-redirect"       = "true"
    }
  }

  backup = {
    enabled                     = true
    remote_type                 = "azureblob"
    bucket                      = azurerm_storage_container.backups.name
    options                     = { account = azurerm_storage_account.backups.name }
    service_account_annotations = { "azure.workload.identity/client-id" = azurerm_user_assigned_identity.backup.client_id }
    pod_labels                  = { "azure.workload.identity/use" = "true" }
  }

  depends_on = [azurerm_kubernetes_cluster.this]
}
