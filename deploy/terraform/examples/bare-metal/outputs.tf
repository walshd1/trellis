output "files" {
  description = "Rendered cloud-init files per server (user-data 0600, meta-data)."
  value = { for k, f in local_sensitive_file.user_data : k => {
    user_data = f.filename
    meta_data = local_file.meta_data[k].filename
  } }
}

output "next_step" {
  description = "What to do with the files."
  value = (var.kubernetes == "existing" ? "Chart installed: point ${var.domain} at the ingress (node ports 30080 / 30443 or the LoadBalancer address)." :
    var.delivery == "ssh" ? "Applied over SSH. Check: ssh trellis-admin@<server> sudo cloud-init status --long" :
  "Per server: scp ${var.output_dir}/<server>/* scripts/apply-cloud-init.sh <server>: && ssh <server> sudo sh apply-cloud-init.sh user-data meta-data (or build a seed ISO: cloud-localds seed.iso user-data meta-data)")
}

output "promote_command" {
  description = "Layout ha: fence the primary (fence_command, or SSH), move the virtual IP and promote the standby."
  value = local.compose && var.layout == "ha" ? join(" ", compact([
    "scripts/promote.sh",
    "--standby trellis-admin@${try(var.hosts["standby"].address, "<standby>")}",
    var.fence_command != "" ? "--fence '${var.fence_command}'" : "--old trellis-admin@${try(var.hosts["primary"].address, "<primary>")}",
  ])) : null
}

output "k3s_kubeconfig" {
  description = "kubernetes = k3s: where the kubeconfig is, for a second run of this example with kubernetes = \"existing\"."
  value       = local.k3s ? "ssh k3s-admin@${local.k3s_first} sudo cat /etc/rancher/k3s/k3s.yaml > k3s.yaml; set server: https://${local.k3s_first}:6443" : null
}

output "chart" {
  description = "kubernetes = existing: release, namespace and public URL."
  value       = var.kubernetes == "existing" ? { release = module.trellis[0].release_name, namespace = module.trellis[0].namespace, url = module.trellis[0].public_url } : null
}
