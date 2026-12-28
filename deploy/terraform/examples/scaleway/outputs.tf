output "public_ip" {
  description = "single / ha: the flexible IP to point the domain at. kapsule: see dns_hint."
  value       = length(local.vm_roles) > 0 ? scaleway_instance_ip.trellis[0].address : null
}

output "dns_hint" {
  description = "kapsule: point the domain at the Traefik load balancer."
  value       = local.kapsule ? "kubectl -n traefik get svc traefik -o jsonpath='{.status.loadBalancer.ingress[0].ip}'  ->  ${var.domain}" : null
}

output "kubeconfig_command" {
  description = "kapsule: write a kubeconfig with the scw CLI."
  value       = local.kapsule ? "scw k8s kubeconfig install ${element(split("/", scaleway_k8s_cluster.this[0].id), 1)} region=${var.region}" : null
}

output "promote_command" {
  description = "ha: move the flexible IP to the standby and promote it."
  value       = var.layout == "ha" ? "scripts/promote.sh ${scaleway_instance_ip.trellis[0].id} ${scaleway_instance_server.vm["standby"].id} ${scaleway_instance_server.vm["primary"].id}" : null
}

output "backup_bucket" {
  description = "Object Storage bucket and endpoint of the backups."
  value       = { bucket = scaleway_object_bucket.backups.name, endpoint = local.endpoint }
}
