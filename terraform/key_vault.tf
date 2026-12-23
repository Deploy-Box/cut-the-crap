data "azurerm_client_config" "current" {}

resource "azurerm_key_vault" "app" {
  name                       = var.key_vault_name
  location                   = var.location
  resource_group_name        = var.resource_group_name
  tenant_id                  = data.azurerm_client_config.current.tenant_id
  sku_name                   = "standard"
  rbac_authorization_enabled = true
  purge_protection_enabled   = true
  soft_delete_retention_days = 90
}
resource "azurerm_role_assignment" "pi_vault" {
  name                 = var.pi_vault_role_assignment_id
  scope                = azurerm_key_vault.app.id
  role_definition_name = "Key Vault Secrets User"
  principal_id         = var.pi_service_principal_object_id
  principal_type       = "ServicePrincipal"
}

import {
  to = azurerm_role_assignment.pi_vault
  id = "/subscriptions/${var.subscription_id}/resourceGroups/${var.resource_group_name}/providers/Microsoft.KeyVault/vaults/${var.key_vault_name}/providers/Microsoft.Authorization/roleAssignments/${var.pi_vault_role_assignment_id}"
}
