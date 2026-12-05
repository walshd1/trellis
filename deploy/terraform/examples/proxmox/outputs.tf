output "public_address" {
  description = "Address to point the domain at: the virtual IP (ha) or the VM's static address (single; DHCP: see the VM's summary in Proxmox VE). k3s: see next_step."
  value = (var.layout == "ha" ? split("/", var.virtual_ip)[0] :
  var.layout == "single" ? lookup(local.ip, "single", "dhcp (see the VM summary)") : null)
}

output "vms" {
  description = "Name, node, VM id and configured address per role / k3s node."
  value = { for k, v in proxmox_virtual_environment_vm.vm : k => {
    name    = v.name
    node    = v.node_name
    vm_id   = v.vm_id
    address = lookup(var.addresses, k, "dhcp")
  } }
}

output "promote_command" {
  description = "Layout ha: fence the primary through Proxmox VE, move the virtual IP and promote the standby."
  value = var.layout == "ha" ? join(" ", [
    "../bare-metal/scripts/promote.sh",
    "--standby trellis-admin@${lookup(local.ip, "standby", "")}",
    "--fence '${format("ssh %s@%s qm stop %d", var.proxmox_ssh_username, local.vms["primary"].node, local.vms["primary"].vm_id)}'",
  ]) : null
}

output "next_step" {
  description = "Layout k3s: how to install the chart."
  value       = var.layout == "k3s" ? "Copy /etc/rancher/k3s/k3s.yaml from ${var.name}-k3s-1 (sudo, SSH with admin_cidrs or the console), set server: https://${lookup(local.ip, "k3s-1", "")}:6443, then apply examples/bare-metal with kubernetes = \"existing\" (README, \"Layout k3s\")." : null
}
