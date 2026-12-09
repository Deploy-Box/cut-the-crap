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

run "dev_api_domain_preserves_website_dns" {
  command = plan

  plan_options {
    target = [azurerm_dns_cname_record.api, azurerm_dns_cname_record.static_web_app]
  }

  assert {
    condition     = azurerm_dns_cname_record.api[0].name == "dev.ctc.api" && local.api_hostname == "dev.ctc.api.deploy-box.com"
    error_message = "The development API must use its dedicated DNS record."
  }

  assert {
    condition     = length(azurerm_dns_cname_record.static_web_app) == 0 && local.frontend_custom_domain_enabled
    error_message = "The development website must retain its externally managed DNS."
  }

  assert {
    condition     = local.function_settings.WORKOS_REDIRECT_URI == "https://func-cutthecrap-api-dev.azurewebsites.net/api/v1/auth/callback"
    error_message = "The existing development WorkOS callback must remain unchanged."
  }
}

run "reject_dev_website_as_api_domain" {
  command = plan

  variables {
    api_domain_name = "dev.ctc.deploy-box.com"
  }

  expect_failures = [var.api_domain_name]
}
