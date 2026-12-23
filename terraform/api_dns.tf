resource "azurerm_dns_a_record" "api" {
  name                = trimsuffix(var.api_domain_name, ".${var.dns_zone_name}")
  zone_name           = var.dns_zone_name
  resource_group_name = var.dns_zone_resource_group_name
  ttl                 = 300
  records             = [var.raspberry_pi_public_ip]
}

# These records were created by Azure CLI during the Pi cutover.
import {
  to = azurerm_dns_a_record.api
  id = "/subscriptions/${var.subscription_id}/resourceGroups/${var.dns_zone_resource_group_name}/providers/Microsoft.Network/dnsZones/${var.dns_zone_name}/A/${trimsuffix(var.api_domain_name, ".${var.dns_zone_name}")}"
}

# The previous API CNAME could overlap a website host in legacy state.
removed {
  from = azurerm_dns_cname_record.api

  lifecycle {
    destroy = false
  }
}
