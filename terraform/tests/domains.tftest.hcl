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


run "distinct_production_domains" {
  command = plan

  assert {
    condition     = azurerm_dns_a_record.api.name == "ctc.api" && local.api_hostname == "ctc.api.deploy-box.com"
    error_message = "The production API must use its dedicated DNS record."
  }
}

run "reject_primary_website_domain" {
  command = plan

  variables {
    api_domain_name = "ctc-web.deploy-box.com"
  }

  expect_failures = [var.api_domain_name]
}

run "reject_additional_website_domain" {
  command = plan

  variables {
    api_domain_name = "CTC.deploy-box.com"
  }

  expect_failures = [var.api_domain_name]
}

run "api_domain_is_required_when_website_dns_is_disabled" {
  command = plan

  variables {
    enable_custom_domains = false
  }

  assert {
    condition     = azurerm_dns_a_record.api.records == toset(["74.215.28.39"])
    error_message = "Production API DNS must always point to the Raspberry Pi."
  }
}
