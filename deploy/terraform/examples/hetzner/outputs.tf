output "public_ip" {
  description = "Address to point the domain at: the floating IP (ha), the server (single) or the load balancer (k3s)."
  value = (var.layout == "ha" ? hcloud_floating_ip.trellis[0].ip_address :
    var.layout == "single" ? hcloud_server.vm["single"].ipv4_address :
  hcloud_load_balancer.k3s[0].ipv4)
}

output "servers" {
  description = "Server name and private address per role / node."
  value = merge(
    { for r, s in hcloud_server.vm : r => { name = s.name, private_ip = local.ip[r] } },
    { for n, s in hcloud_server.k3s : n => { name = s.name, private_ip = local.ip[n] } }
  )
}

output "promote_command" {
  description = "Layout ha: move the floating IP to the standby and promote it."
  value       = var.layout == "ha" ? "scripts/promote.sh ${hcloud_floating_ip.trellis[0].id} ${hcloud_server.vm["standby"].name}" : null
}

output "next_step" {
  description = "Layout k3s: how to install the chart."
  value       = var.layout == "k3s" ? "Copy /etc/rancher/k3s/k3s.yaml from ${var.name}-k3s-1 and set server: https://${hcloud_server.k3s["k3s-1"].ipv4_address}:6443 (needs admin_cidrs; or an SSH tunnel), then apply examples/bare-metal with kubernetes = \"existing\" (README)." : null
}
