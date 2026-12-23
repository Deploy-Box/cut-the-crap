variable "subscription_id" {
  description = "Azure subscription containing the web app and DNS zone"
  type        = string
}

variable "environment" {
  description = "Deployment environment used for resource naming"
  type        = string

  validation {
    condition     = contains(["prod", "dev"], var.environment)
    error_message = "environment must be prod or dev."
  }
}

variable "resource_group_name" {
  description = "Resource group for this application environment"
  type        = string
}

variable "create_resource_group" {
  description = "Whether Terraform creates the application resource group"
  type        = bool
  default     = false
}

variable "location" {
  description = "Location for the application resources"
  type        = string
}

variable "static_web_app_name" {
  description = "Azure Static Web App name"
  type        = string
}

variable "static_web_app_location" {
  description = "Azure Static Web App region"
  type        = string
}

variable "key_vault_name" {
  description = "Globally unique name of the application Key Vault"
  type        = string
}

variable "domain_name" {
  description = "Subdomain to bind to the Static Web App"
  type        = string

  validation {
    condition     = endswith(var.domain_name, ".${var.dns_zone_name}") && var.domain_name != var.dns_zone_name
    error_message = "domain_name must be a subdomain of dns_zone_name."
  }
}

variable "additional_website_domain" {
  description = "Additional primary website domain, with DNS managed in the existing zone"
  type        = string
  default     = ""

  validation {
    condition     = var.additional_website_domain == "" || (endswith(var.additional_website_domain, ".${var.dns_zone_name}") && var.additional_website_domain != var.domain_name)
    error_message = "additional_website_domain must be a different subdomain of dns_zone_name."
  }
}

variable "api_domain_name" {
  description = "Subdomain for the Raspberry Pi API"
  type        = string

  validation {
    condition     = endswith(var.api_domain_name, ".${var.dns_zone_name}") && var.api_domain_name != var.dns_zone_name
    error_message = "api_domain_name must be a subdomain of dns_zone_name."
  }

  validation {
    condition = (
      lower(var.api_domain_name) != lower(var.domain_name) &&
      (var.additional_website_domain == "" || lower(var.api_domain_name) != lower(var.additional_website_domain))
    )
    error_message = "api_domain_name must differ from the website domains."
  }
}

variable "enable_custom_domains" {
  description = "Whether to create website DNS records"
  type        = bool
  default     = true
}

variable "enable_website_custom_domain" {
  description = "Bind the website domain using externally managed DNS"
  type        = bool
  default     = false
}

variable "raspberry_pi_public_ip" {
  description = "Public IPv4 address of the existing Raspberry Pi reverse proxy"
  type        = string
  default     = "74.215.28.39"
}

variable "pi_service_principal_object_id" {
  description = "Object ID of the environment-specific Entra service principal on the Pi"
  type        = string
}

variable "pi_vault_role_assignment_id" {
  description = "GUID of the existing environment Key Vault Secrets User assignment"
  type        = string
}
variable "dns_zone_name" {
  description = "Existing Azure DNS zone"
  type        = string
}

variable "dns_zone_resource_group_name" {
  description = "Resource group containing the existing DNS zone"
  type        = string
}
