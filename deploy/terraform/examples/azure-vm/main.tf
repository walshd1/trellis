# Trellis on Azure VMs: one VM (single) or primary + standby in two zones (ha) running the hardened Compose setup,
# a user-assigned managed identity, secrets in Key Vault (write-only), OS and data disks encrypted with a
# customer-managed key (disk encryption set), an NSG that denies by default (no public SSH; optional Azure Bastion),
# Trusted Launch, a static public IP moved on promote, and nightly backups to Blob storage (CMK, versioning,
# version-level immutability).

data "azurerm_client_config" "current" {}

locals {
  tags        = merge({ app = "trellis", managed-by = "terraform" }, var.tags)
  roles       = var.layout == "ha" ? ["primary", "standby"] : ["single"]
  zones       = { single = "1", primary = "1", standby = "2" }
  suffix      = substr(sha1(azurerm_resource_group.this.id), 0, 6)
  vm_cidr     = cidrsubnet(var.vnet_cidr, 8, 1)
  bastion_net = cidrsubnet(var.vnet_cidr, 10, 0)
}

resource "azurerm_resource_group" "this" {
  name     = "${var.name}-rg"
  location = var.location
  tags     = local.tags
}

# ---------------------------------------------------------------- network + NSG (deny by default)
resource "azurerm_virtual_network" "this" {
  name                = "${var.name}-vnet"
  location            = azurerm_resource_group.this.location
  resource_group_name = azurerm_resource_group.this.name
  address_space       = [var.vnet_cidr]
  tags                = local.tags
}

resource "azurerm_subnet" "vm" {
  name                 = "servers"
  resource_group_name  = azurerm_resource_group.this.name
  virtual_network_name = azurerm_virtual_network.this.name
  address_prefixes     = [local.vm_cidr]
  service_endpoint {
    service = "Microsoft.KeyVault"
  }
  service_endpoint {
    service = "Microsoft.Storage"
  }
}

resource "azurerm_subnet" "bastion" {
  count                = var.bastion ? 1 : 0
  name                 = "AzureBastionSubnet"
  resource_group_name  = azurerm_resource_group.this.name
  virtual_network_name = azurerm_virtual_network.this.name
  address_prefixes     = [local.bastion_net]
}

resource "azurerm_network_security_group" "vm" {
  name                = "${var.name}-servers"
  location            = azurerm_resource_group.this.location
  resource_group_name = azurerm_resource_group.this.name
  tags                = local.tags

  security_rule {
    name                       = "allow-https"
    priority                   = 100
    direction                  = "Inbound"
    access                     = "Allow"
    protocol                   = "*"
    source_address_prefixes    = var.client_cidrs
    source_port_range          = "*"
    destination_address_prefix = local.vm_cidr
    destination_port_ranges    = ["80", "443"]
  }
  dynamic "security_rule" {
    for_each = var.bastion ? [1] : []
    content {
      name                       = "allow-ssh-from-bastion"
      priority                   = 200
      direction                  = "Inbound"
      access                     = "Allow"
      protocol                   = "Tcp"
      source_address_prefix      = local.bastion_net
      source_port_range          = "*"
      destination_address_prefix = local.vm_cidr
      destination_port_range     = "22"
    }
  }
  security_rule {
    name                       = "deny-all-inbound"
    priority                   = 4096
    direction                  = "Inbound"
    access                     = "Deny"
    protocol                   = "*"
    source_address_prefix      = "*"
    source_port_range          = "*"
    destination_address_prefix = "*"
    destination_port_range     = "*"
  }
  security_rule {
    name                       = "allow-web-outbound"
    priority                   = 100
    direction                  = "Outbound"
    access                     = "Allow"
    protocol                   = "Tcp"
    source_address_prefix      = local.vm_cidr
    source_port_range          = "*"
    destination_address_prefix = "Internet"
    destination_port_ranges    = ["80", "443"]
  }
  security_rule {
    name                       = "allow-azure-outbound"
    priority                   = 110
    direction                  = "Outbound"
    access                     = "Allow"
    protocol                   = "Tcp"
    source_address_prefix      = local.vm_cidr
    source_port_range          = "*"
    destination_address_prefix = "AzureCloud"
    destination_port_range     = "443"
  }
  security_rule {
    name                       = "deny-all-outbound"
    priority                   = 4096
    direction                  = "Outbound"
    access                     = "Deny"
    protocol                   = "*"
    source_address_prefix      = "*"
    source_port_range          = "*"
    destination_address_prefix = "*"
    destination_port_range     = "*"
  }
}

resource "azurerm_subnet_network_security_group_association" "vm" {
  subnet_id                 = azurerm_subnet.vm.id
  network_security_group_id = azurerm_network_security_group.vm.id
}

# ---------------------------------------------------------------- Key Vault: CMK + the secret environment
resource "azurerm_key_vault" "this" {
  name                        = "${var.name}-kv-${local.suffix}"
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
    virtual_network_subnet_ids = [azurerm_subnet.vm.id]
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

resource "azurerm_key_vault_secret" "env" {
  name         = "${var.name}-sync-server-env"
  key_vault_id = azurerm_key_vault.this.id
  content_type = "text/plain"
  value_wo = join("\n", compact([
    "TRELLIS_SYNC_TOKENS=${join(",", var.library_tokens)}",
    var.layout == "ha" ? "TRELLIS_SYNC_REPLICA_TOKEN=${var.replica_token}" : "",
  ]))
  value_wo_version = var.secret_version
  expiration_date  = timeadd(plantimestamp(), "17520h")
  lifecycle {
    ignore_changes = [expiration_date]
    precondition {
      condition     = var.layout != "ha" || length(var.replica_token) >= 32
      error_message = "layout ha needs a replica_token of 32+ characters."
    }
  }
  depends_on = [azurerm_role_assignment.operator_kv]
}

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

# ---------------------------------------------------------------- VM identity (least privilege)
resource "azurerm_user_assigned_identity" "vm" {
  name                = "${var.name}-vm"
  location            = azurerm_resource_group.this.location
  resource_group_name = azurerm_resource_group.this.name
  tags                = local.tags
}

resource "azurerm_role_assignment" "vm_secret" {
  scope                = azurerm_key_vault_secret.env.resource_versionless_id
  role_definition_name = "Key Vault Secrets User"
  principal_id         = azurerm_user_assigned_identity.vm.principal_id
}

resource "azurerm_role_assignment" "vm_backups" {
  scope                = azurerm_storage_container.backups.id
  role_definition_name = "Storage Blob Data Contributor"
  principal_id         = azurerm_user_assigned_identity.vm.principal_id
}
