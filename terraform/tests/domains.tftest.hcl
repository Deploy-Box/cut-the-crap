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

run "distinct_production_domains" {
  command = plan

  plan_options {
    target = [azurerm_dns_cname_record.api]
  }

  assert {
    condition     = azurerm_dns_cname_record.api[0].name == "ctc.api" && local.api_hostname == "ctc.api.deploy-box.com"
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

run "allow_shared_name_when_api_domain_disabled" {
  command = plan

  plan_options {
    target = [azurerm_dns_cname_record.api]
  }

  variables {
    enable_custom_domains = false
    api_domain_name       = "ctc.deploy-box.com"
  }
}
