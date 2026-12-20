output "public_ip" {
  description = "single / ha: the service address to point the domain at. k8s: see dns_hint."
  value       = length(local.vm_roles) > 0 ? ionoscloud_ipblock.vm[0].ips[0] : null
}

output "dns_hint" {
  description = "k8s: point the domain at the Traefik load balancer."
  value       = local.k8s ? "kubectl -n traefik get svc traefik -o jsonpath='{.status.loadBalancer.ingress[0].ip}'  ->  ${var.domain}" : null
}

output "kubeconfig_command" {
  description = "k8s: write a kubeconfig with ionosctl."
  value       = local.k8s ? "ionosctl k8s kubeconfig get --cluster-id ${ionoscloud_k8s_cluster.this[0].id} > ~/.kube/${var.name}.yaml" : null
}

output "promote_command" {
  description = "ha: move the failover IP to the standby and promote it."
  value       = var.layout == "ha" ? "scripts/promote.sh ${ionoscloud_datacenter.this.id} ${ionoscloud_lan.public[0].id} ${ionoscloud_ipblock.vm[0].ips[0]} ${ionoscloud_server.vm["standby"].id} ${ionoscloud_server.vm["standby"].primary_nic} ${ionoscloud_server.vm["primary"].id}" : null
}

output "backup_bucket" {
  description = "Object Storage bucket and endpoint of the backups."
  value       = { bucket = ionoscloud_s3_bucket.backups.name, endpoint = local.endpoint }
}
