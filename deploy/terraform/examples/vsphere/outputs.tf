output "public_address" {
  description = "Address to point the domain at: the virtual IP (ha) or the VM's static address (single; DHCP: default_ip_address once VMware Tools report it)."
  value = (var.layout == "ha" ? split("/", var.virtual_ip)[0] :
  lookup(local.ip, "single", vsphere_virtual_machine.vm["single"].default_ip_address))
}

output "vms" {
  description = "Name, managed object id and configured address per role."
  value = { for k, v in vsphere_virtual_machine.vm : k => {
    name    = v.name
    moid    = v.moid
    address = lookup(var.addresses, k, "dhcp")
  } }
}

output "promote_command" {
  description = "Layout ha: power off the primary through vCenter (govc, GOVC_URL set), move the virtual IP and promote the standby."
  value = var.layout == "ha" ? join(" ", [
    "../bare-metal/scripts/promote.sh",
    "--standby trellis-admin@${lookup(local.ip, "standby", "")}",
    "--fence 'govc vm.power -off -force -dc=${var.datacenter} ${vsphere_virtual_machine.vm["primary"].name}'",
  ]) : null
}
