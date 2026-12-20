output "public_address" {
  description = "Address to point the domain at: the virtual IP (ha) or the VM's static address (single; DHCP: see the VM in XO). k3s: see next_step."
  value = (var.layout == "ha" ? split("/", var.virtual_ip)[0] :
  var.layout == "single" ? lookup(local.ip, "single", "dhcp (see the VM in Xen Orchestra)") : null)
}

output "vms" {
  description = "Name, UUID and configured address per role / k3s node."
  value = { for k, v in xenorchestra_vm.vm : k => {
    name    = v.name_label
    id      = v.id
    address = lookup(var.addresses, k, "dhcp")
  } }
}

output "promote_command" {
  description = "Layout ha: force-stop the primary through Xen Orchestra (xo-cli), move the virtual IP and promote the standby."
  value = var.layout == "ha" ? join(" ", [
    "../bare-metal/scripts/promote.sh",
    "--standby trellis-admin@${lookup(local.ip, "standby", "")}",
    "--fence 'xo-cli vm.stop id=${xenorchestra_vm.vm["primary"].id} force=true'",
  ]) : null
}

output "next_step" {
  description = "Layout k3s: how to install the chart."
  value       = var.layout == "k3s" ? "Copy /etc/rancher/k3s/k3s.yaml from ${var.name}-k3s-1 (sudo, SSH with admin access or the XO console), set server: https://${lookup(local.ip, "k3s-1", "")}:6443, then apply examples/bare-metal with kubernetes = \"existing\" (README, \"Layout k3s\")." : null
}
