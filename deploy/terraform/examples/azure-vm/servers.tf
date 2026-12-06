# Backup storage, disks, VMs, public IP, optional Bastion and DNS.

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
  name                              = "${var.name}bk${local.suffix}"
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
  immutability_policy {
    allow_protected_append_writes = false
    period_since_creation_in_days = var.backup_retention_days
    state                         = "Unlocked"
  }
  network_rules {
    default_action             = "Deny"
    bypass                     = ["AzureServices"]
    ip_rules                   = [for c in var.operator_cidrs : trimsuffix(c, "/32")]
    virtual_network_subnet_ids = [azurerm_subnet.vm.id]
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

# ---------------------------------------------------------------- servers
resource "azurerm_public_ip" "trellis" {
  name                = "${var.name}-ip"
  location            = azurerm_resource_group.this.location
  resource_group_name = azurerm_resource_group.this.name
  allocation_method   = "Static"
  sku                 = "Standard"
  zones               = ["1", "2", "3"]
  tags                = local.tags
}

resource "azurerm_network_interface" "vm" {
  for_each            = toset(local.roles)
  name                = "${var.name}-${each.key}-nic"
  location            = azurerm_resource_group.this.location
  resource_group_name = azurerm_resource_group.this.name
  tags                = local.tags
  ip_configuration {
    name                          = "primary"
    subnet_id                     = azurerm_subnet.vm.id
    private_ip_address_allocation = "Dynamic"
    # only the active server holds the public IP; promote.sh moves it
    public_ip_address_id = each.key == local.roles[0] ? azurerm_public_ip.trellis.id : null
  }
  lifecycle {
    ignore_changes = [ip_configuration[0].public_ip_address_id]
  }
}

resource "azurerm_managed_disk" "data" {
  for_each                      = toset(local.roles)
  name                          = "${var.name}-${each.key}-data"
  location                      = azurerm_resource_group.this.location
  resource_group_name           = azurerm_resource_group.this.name
  zone                          = local.zones[each.key]
  storage_account_type          = "Premium_LRS"
  create_option                 = "Empty"
  disk_size_gb                  = var.data_disk_gb
  disk_encryption_set_id        = azurerm_disk_encryption_set.this.id
  network_access_policy         = "DenyAll"
  public_network_access_enabled = false
  tags                          = local.tags
  depends_on                    = [azurerm_role_assignment.des_kv]
}

locals {
  # the VM reads its secret environment from Key Vault with its managed identity (IMDS token, Key Vault REST API)
  secrets_command = join(" && ", [
    "tok=$(curl -sf -H Metadata:true 'http://169.254.169.254/metadata/identity/oauth2/token?api-version=2018-02-01&resource=https%3A%2F%2Fvault.azure.net&client_id=${azurerm_user_assigned_identity.vm.client_id}' | python3 -c 'import json,sys;print(json.load(sys.stdin)[\"access_token\"])')",
    "curl -sf -H \"Authorization: Bearer $tok\" '${azurerm_key_vault_secret.env.versionless_id}?api-version=7.4' | python3 -c 'import json,sys;print(json.load(sys.stdin)[\"value\"])'",
  ])
}

module "cloudinit" {
  source   = "../../modules/trellis-vm-cloudinit"
  for_each = toset(local.roles)

  role            = each.key
  domain          = var.domain
  image           = var.image
  acme_email      = var.acme_email
  data_device     = "/dev/disk/azure/scsi1/lun0"
  secrets_command = local.secrets_command
  backup = {
    remote_type = "azureblob"
    bucket      = azurerm_storage_container.backups.name
    options     = { account = azurerm_storage_account.backups.name, msi_client_id = azurerm_user_assigned_identity.vm.client_id }
  }
}

resource "azurerm_linux_virtual_machine" "trellis" {
  for_each                        = toset(local.roles)
  name                            = "${var.name}-${each.key}"
  location                        = azurerm_resource_group.this.location
  resource_group_name             = azurerm_resource_group.this.name
  zone                            = local.zones[each.key]
  size                            = var.vm_size
  admin_username                  = "azureadmin"
  disable_password_authentication = true
  network_interface_ids           = [azurerm_network_interface.vm[each.key].id]
  custom_data                     = base64encode(module.cloudinit[each.key].user_data)
  secure_boot_enabled             = true
  vtpm_enabled                    = true
  encryption_at_host_enabled      = var.encryption_at_host
  allow_extension_operations      = true
  patch_mode                      = "ImageDefault"
  tags                            = merge(local.tags, { trellis-role = each.key })

  admin_ssh_key {
    username   = "azureadmin"
    public_key = var.admin_ssh_public_key
  }

  identity {
    type         = "UserAssigned"
    identity_ids = [azurerm_user_assigned_identity.vm.id]
  }

  os_disk {
    caching                = "ReadWrite"
    storage_account_type   = "Premium_LRS"
    disk_encryption_set_id = azurerm_disk_encryption_set.this.id
  }

  source_image_reference {
    publisher = "Canonical"
    offer     = "ubuntu-24_04-lts"
    sku       = "server"
    version   = "latest"
  }

  boot_diagnostics {}

  lifecycle {
    ignore_changes = [custom_data]
  }
  depends_on = [azurerm_role_assignment.des_kv, azurerm_role_assignment.vm_secret]
}

resource "azurerm_virtual_machine_data_disk_attachment" "data" {
  for_each           = toset(local.roles)
  managed_disk_id    = azurerm_managed_disk.data[each.key].id
  virtual_machine_id = azurerm_linux_virtual_machine.trellis[each.key].id
  lun                = 0
  caching            = "ReadOnly"
}

# ---------------------------------------------------------------- optional Bastion and DNS
resource "azurerm_public_ip" "bastion" {
  count               = var.bastion ? 1 : 0
  name                = "${var.name}-bastion-ip"
  location            = azurerm_resource_group.this.location
  resource_group_name = azurerm_resource_group.this.name
  allocation_method   = "Static"
  sku                 = "Standard"
  tags                = local.tags
}

resource "azurerm_bastion_host" "this" {
  count               = var.bastion ? 1 : 0
  name                = "${var.name}-bastion"
  location            = azurerm_resource_group.this.location
  resource_group_name = azurerm_resource_group.this.name
  sku                 = "Standard"
  tunneling_enabled   = true
  tags                = local.tags
  ip_configuration {
    name                 = "bastion"
    subnet_id            = azurerm_subnet.bastion[0].id
    public_ip_address_id = azurerm_public_ip.bastion[0].id
  }
}

resource "azurerm_dns_a_record" "trellis" {
  count               = var.dns_zone == null ? 0 : 1
  name                = trimsuffix(var.domain, ".${var.dns_zone.name}")
  zone_name           = var.dns_zone.name
  resource_group_name = var.dns_zone.resource_group
  ttl                 = 60
  target_resource_id  = azurerm_public_ip.trellis.id
}
