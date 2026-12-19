# Trellis on AKS: a VNet, AKS with Entra ID + Azure RBAC (local accounts off), workload identity, Cilium network
# policies, etcd Secrets encrypted with a Key Vault key (KMS), OS and data disks encrypted with a customer-managed key
# through a disk encryption set, the managed NGINX ingress (application routing add-on) serving a Key Vault
# certificate, optional Azure DNS, and nightly backups to Blob storage with a Key Vault CMK, versioning and
# version-level immutability.

data "azurerm_client_config" "current" {}

locals {
  tags = merge({ app = "trellis", managed-by = "terraform" }, var.tags)
}

resource "azurerm_resource_group" "this" {
  name     = "${var.name}-rg"
  location = var.location
  tags     = local.tags
}

# ---------------------------------------------------------------- network
resource "azurerm_virtual_network" "this" {
  name                = "${var.name}-vnet"
  location            = azurerm_resource_group.this.location
  resource_group_name = azurerm_resource_group.this.name
  address_space       = [var.vnet_cidr]
  tags                = local.tags
}

resource "azurerm_subnet" "nodes" {
  name                            = "nodes"
  resource_group_name             = azurerm_resource_group.this.name
  virtual_network_name            = azurerm_virtual_network.this.name
  address_prefixes                = [cidrsubnet(var.vnet_cidr, 6, 0)]
  default_outbound_access_enabled = false
  service_endpoint {
    service = "Microsoft.Storage"
  }
  service_endpoint {
    service = "Microsoft.KeyVault"
  }
}

# ---------------------------------------------------------------- Key Vault and keys (RBAC, purge protection, firewall)
resource "azurerm_key_vault" "this" {
  name                        = "${var.name}-kv-${substr(sha1(azurerm_resource_group.this.id), 0, 6)}"
  location                    = azurerm_resource_group.this.location
  resource_group_name         = azurerm_resource_group.this.name
  tenant_id                   = data.azurerm_client_config.current.tenant_id
  sku_name                    = "premium"
  rbac_authorization_enabled  = true
  purge_protection_enabled    = true
  soft_delete_retention_days  = 90
  enabled_for_disk_encryption = true
  network_acls {
    bypass                     = "AzureServices"
    default_action             = "Deny"
    ip_rules                   = var.operator_cidrs
    virtual_network_subnet_ids = [azurerm_subnet.nodes.id]
  }
  tags = local.tags
}

resource "azurerm_role_assignment" "operator_kv" {
  scope                = azurerm_key_vault.this.id
  role_definition_name = "Key Vault Administrator"
  principal_id         = data.azurerm_client_config.current.object_id
}

resource "azurerm_key_vault_key" "data" {
  name         = "${var.name}-data"
  key_vault_id = azurerm_key_vault.this.id
  key_type     = "RSA-HSM"
  key_size     = 3072
  key_opts     = ["decrypt", "encrypt", "sign", "unwrapKey", "verify", "wrapKey"]
  rotation_policy {
    expire_after         = "P2Y"
    notify_before_expiry = "P30D"
    automatic {
      time_after_creation = "P1Y"
    }
  }
  expiration_date = timeadd(plantimestamp(), "17520h")
  lifecycle {
    ignore_changes = [expiration_date]
  }
  depends_on = [azurerm_role_assignment.operator_kv]
}

# ---------------------------------------------------------------- disk encryption set (CMK for OS and data disks)
resource "azurerm_disk_encryption_set" "this" {
  name                      = "${var.name}-des"
  location                  = azurerm_resource_group.this.location
  resource_group_name       = azurerm_resource_group.this.name
  key_vault_key_id          = azurerm_key_vault_key.data.versionless_id
  auto_key_rotation_enabled = true
  identity {
    type = "SystemAssigned"
  }
  tags = local.tags
}

resource "azurerm_role_assignment" "des_kv" {
  scope                = azurerm_key_vault.this.id
  role_definition_name = "Key Vault Crypto Service Encryption User"
  principal_id         = azurerm_disk_encryption_set.this.identity[0].principal_id
}

# ---------------------------------------------------------------- cluster identity and AKS
resource "azurerm_user_assigned_identity" "cluster" {
  name                = "${var.name}-aks"
  location            = azurerm_resource_group.this.location
  resource_group_name = azurerm_resource_group.this.name
  tags                = local.tags
}

resource "azurerm_role_assignment" "cluster" {
  for_each = {
    kms     = { scope = azurerm_key_vault.this.id, role = "Key Vault Crypto User" }
    des     = { scope = azurerm_disk_encryption_set.this.id, role = "Reader" }
    network = { scope = azurerm_subnet.nodes.id, role = "Network Contributor" }
  }
  scope                = each.value.scope
  role_definition_name = each.value.role
  principal_id         = azurerm_user_assigned_identity.cluster.principal_id
}

resource "azurerm_kubernetes_cluster" "this" {
  name                      = "${var.name}-aks"
  location                  = azurerm_resource_group.this.location
  resource_group_name       = azurerm_resource_group.this.name
  dns_prefix                = var.name
  kubernetes_version        = var.kubernetes_version
  sku_tier                  = "Standard"
  automatic_upgrade_channel = "patch"
  node_os_upgrade_channel   = "NodeImage"
  local_account_disabled    = true
  oidc_issuer_enabled       = true
  workload_identity_enabled = true
  azure_policy_enabled      = true
  disk_encryption_set_id    = azurerm_disk_encryption_set.this.id
  tags                      = local.tags

  identity {
    type         = "UserAssigned"
    identity_ids = [azurerm_user_assigned_identity.cluster.id]
  }

  azure_active_directory_role_based_access_control {
    azure_rbac_enabled     = true
    admin_group_object_ids = var.admin_group_object_ids
    tenant_id              = data.azurerm_client_config.current.tenant_id
  }

  api_server_access_profile {
    authorized_ip_ranges = var.operator_cidrs
  }

  default_node_pool {
    name                   = "system"
    vm_size                = var.node_vm_size
    vnet_subnet_id         = azurerm_subnet.nodes.id
    zones                  = ["1", "2", "3"]
    auto_scaling_enabled   = true
    min_count              = var.node_count.min
    max_count              = var.node_count.max
    os_disk_type           = "Managed"
    os_sku                 = "AzureLinux"
    node_public_ip_enabled = false
    upgrade_settings {
      max_surge = "33%"
    }
  }

  node_provisioning_profile {
    mode = "Manual"
  }

  network_profile {
    network_plugin      = "azure"
    network_plugin_mode = "overlay"
    network_data_plane  = "cilium"
    network_policy      = "cilium"
    load_balancer_sku   = "standard"
  }

  # etcd encryption of Kubernetes Secrets with the Key Vault key
  key_management_service {
    key_vault_key_id         = azurerm_key_vault_key.data.id
    key_vault_network_access = "Public"
  }

  key_vault_secrets_provider {
    secret_rotation_enabled = true
  }

  web_app_routing {
    dns_zone_ids = var.dns_zone_id == "" ? [] : [var.dns_zone_id]
  }

  depends_on = [azurerm_role_assignment.cluster, azurerm_role_assignment.des_kv]
}

# the application routing add-on reads the TLS certificate from Key Vault and (optionally) writes the DNS record
resource "azurerm_role_assignment" "web_app_routing_kv" {
  scope                = azurerm_key_vault.this.id
  role_definition_name = "Key Vault Secrets User"
  principal_id         = azurerm_kubernetes_cluster.this.web_app_routing[0].web_app_routing_identity[0].object_id
}

resource "azurerm_role_assignment" "web_app_routing_dns" {
  count                = var.dns_zone_id == "" ? 0 : 1
  scope                = var.dns_zone_id
  role_definition_name = "DNS Zone Contributor"
  principal_id         = azurerm_kubernetes_cluster.this.web_app_routing[0].web_app_routing_identity[0].object_id
}
