output "public_ip" {
  description = "single / ha: address to point the domain at (the reserved IP for ha). doks: see dns_hint."
  value = (var.layout == "ha" ? digitalocean_reserved_ip.trellis[0].ip_address :
  var.layout == "single" ? digitalocean_droplet.vm["single"].ipv4_address : null)
}

output "dns_hint" {
  description = "doks: point the domain at the Traefik load balancer."
  value       = local.doks ? "kubectl -n traefik get svc traefik -o jsonpath='{.status.loadBalancer.ingress[0].ip}'  ->  ${var.domain}" : null
}

output "kubeconfig_command" {
  description = "doks: write a kubeconfig with doctl (short-lived credentials)."
  value       = local.doks ? "doctl kubernetes cluster kubeconfig save ${digitalocean_kubernetes_cluster.this[0].id}" : null
}

output "promote_command" {
  description = "ha: move the reserved IP to the standby and promote it."
  value       = var.layout == "ha" ? "scripts/promote.sh ${digitalocean_reserved_ip.trellis[0].ip_address} ${digitalocean_droplet.vm["standby"].id}" : null
}

output "backup_bucket" {
  description = "Spaces bucket and endpoint of the backups."
  value       = { bucket = digitalocean_spaces_bucket.backups.name, endpoint = local.endpoint }
}
