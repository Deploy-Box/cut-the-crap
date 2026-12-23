terraform {
  required_version = ">= 1.12.2"

  required_providers {
    azurerm = {
      source  = "hashicorp/azurerm"
      version = "~> 5.6"
    }
    azapi = {
      source  = "Azure/azapi"
      version = "~> 2.0"
    }
  }

  backend "azurerm" {
    use_azuread_auth = true
  }
}

provider "azurerm" {
  subscription_id = var.subscription_id

  features {}
}

moved {
  from = azurerm_dns_cname_record.static_web_app
  to   = azurerm_dns_cname_record.static_web_app[0]
}

moved {
  from = azurerm_static_web_app_custom_domain.this
  to   = azurerm_static_web_app_custom_domain.this[0]
}

resource "azurerm_resource_group" "this" {
  count    = var.create_resource_group ? 1 : 0
  name     = var.resource_group_name
  location = var.location
}

data "azurerm_resource_group" "this" {
  count = var.create_resource_group ? 0 : 1
  name  = var.resource_group_name
}

locals {
  frontend_custom_domain_enabled = var.enable_custom_domains || var.enable_website_custom_domain
  frontend_hostname              = var.additional_website_domain != "" ? var.additional_website_domain : (local.frontend_custom_domain_enabled ? var.domain_name : azurerm_static_web_app.this.default_host_name)
  api_hostname                   = var.api_domain_name
}
