output "public_ip" {
  description = "single / ha: the EIP to point the domain at. cce: see dns_hint."
  value       = length(local.vm_roles) > 0 ? opentelekomcloud_vpc_eip_v1.trellis[0].publicip[0].ip_address : null
}

output "dns_hint" {
  description = "cce: point the domain at the ELB that Traefik's Service created."
  value       = local.cce ? "kubectl -n traefik get svc traefik -o jsonpath='{.status.loadBalancer.ingress[0].ip}'  ->  ${var.domain}" : null
}

output "api_endpoint" {
  description = "cce: the API endpoint Terraform uses (EIP or VPC-internal)."
  value       = local.cce ? local.kube.host : null
}

output "promote_command" {
  description = "ha: move the EIP to the standby and promote it."
  value       = var.layout == "ha" ? "scripts/promote.sh ${opentelekomcloud_vpc_eip_v1.trellis[0].id} ${opentelekomcloud_ecs_instance_v1.vm["standby"].nics[0].port_id} ${opentelekomcloud_ecs_instance_v1.vm["primary"].id}" : null
}

output "backup_bucket" {
  description = "OBS bucket and endpoint of the backups."
  value       = { bucket = opentelekomcloud_obs_bucket.backups.bucket, endpoint = local.endpoint }
}
