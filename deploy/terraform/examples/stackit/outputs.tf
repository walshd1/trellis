output "public_ip" {
  description = "single / ha: the address to point the domain at. ske: see dns_hint."
  value       = length(local.vm_roles) > 0 ? stackit_public_ip.trellis[0].ip : null
}

output "dns_hint" {
  description = "ske: point the domain at the Traefik load balancer."
  value       = local.ske ? "kubectl -n traefik get svc traefik -o jsonpath='{.status.loadBalancer.ingress[0].ip}'  ->  ${var.domain}" : null
}

output "kubeconfig_command" {
  description = "ske: write a kubeconfig with the STACKIT CLI."
  value       = local.ske ? "stackit ske kubeconfig create ${var.name} --project-id ${var.project_id}" : null
}

output "promote_command" {
  description = "ha: move the public IP to the standby and promote it."
  value       = var.layout == "ha" ? "scripts/promote.sh ${var.project_id} ${stackit_public_ip.trellis[0].public_ip_id} ${stackit_public_ip.standby_egress[0].public_ip_id} ${stackit_network_interface.vm["standby"].network_interface_id} ${stackit_server.vm["primary"].server_id}" : null
}

output "backup_bucket" {
  description = "Object Storage bucket and endpoint of the backups."
  value       = { bucket = stackit_objectstorage_bucket.backups.name, endpoint = local.endpoint }
}
