mock_provider "azurerm" {
  mock_data "azurerm_client_config" {
    defaults = {
      tenant_id = "00000000-0000-0000-0000-000000000000"
    }
  }
  mock_data "azurerm_resource_group" {
    defaults = {
      id = "/subscriptions/00000000-0000-0000-0000-000000000000/resourceGroups/test"
    }
  }
}
mock_provider "azapi" {}

override_resource {
  target          = azurerm_key_vault.app
  override_during = plan
  values = {
    id = "/subscriptions/00000000-0000-0000-0000-000000000000/resourceGroups/mock/providers/Microsoft.KeyVault/vaults/mock"
  }
}


override_resource {
  target          = azurerm_dns_a_record.api
  override_during = plan
  values = {
    id = "/subscriptions/00000000-0000-0000-0000-000000000000/resourceGroups/mock/providers/Microsoft.Network/dnszones/deploy-box.com/A/mock"
  }
}

override_resource {
  target          = azurerm_role_assignment.pi_vault
  override_during = plan
  values = {
    id = "/subscriptions/00000000-0000-0000-0000-000000000000/resourceGroups/mock/providers/Microsoft.KeyVault/vaults/mock/providers/Microsoft.Authorization/roleAssignments/00000000-0000-0000-0000-000000000000"
  }
}


run "dev_api_domain_preserves_website_dns" {
  command = plan

  assert {
    condition     = azurerm_dns_a_record.api.name == "dev.ctc.api" && local.api_hostname == "dev.ctc.api.deploy-box.com"
    error_message = "The development API must use its dedicated DNS record."
  }

  assert {
    condition     = length(azurerm_dns_cname_record.static_web_app) == 0 && local.frontend_custom_domain_enabled
    error_message = "The development website must retain its externally managed DNS."
  }

  assert {
    condition     = azurerm_dns_a_record.api.records == toset(["74.215.28.39"])
    error_message = "Development DNS must point to the Raspberry Pi."
  }
}

run "reject_dev_website_as_api_domain" {
  command = plan

  variables {
    api_domain_name = "dev.ctc.deploy-box.com"
  }

  expect_failures = [var.api_domain_name]
}
