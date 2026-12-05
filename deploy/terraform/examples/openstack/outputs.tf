output "public_ip" {
  description = "Address to point the domain at: the floating IP of the server (single / ha) or of the load balancer (k3s)."
  value       = var.layout == "k3s" ? openstack_networking_floatingip_v2.lb[0].address : openstack_networking_floatingip_v2.trellis[0].address
}

output "servers" {
  description = "Server name and private address per role / node."
  value       = { for s in local.servers : s => { name = "${var.name}-${s}", private_ip = local.ip[s] } }
}

output "promote_command" {
  description = "ha: move the floating IP to the standby and promote it."
  value       = var.layout == "ha" ? "scripts/promote.sh ${openstack_networking_floatingip_v2.trellis[0].address} ${openstack_networking_port_v2.server["standby"].id} ${openstack_compute_instance_v2.vm["primary"].id}" : null
}

output "backup_container" {
  description = "Swift container of the backups."
  value       = openstack_objectstorage_container_v1.backups.name
}

output "next_step" {
  description = "k3s: how to install the chart."
  value       = var.layout == "k3s" ? "Copy /etc/rancher/k3s/k3s.yaml from ${var.name}-k3s-1 (console, or SSH with admin_cidrs), then apply examples/bare-metal with kubernetes = \"existing\" and Traefik node ports 30080 / 30443 (README)." : null
}
