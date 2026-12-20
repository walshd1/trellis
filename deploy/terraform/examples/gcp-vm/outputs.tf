output "public_ip" {
  description = "Static IP of the active server."
  value       = google_compute_address.trellis.address
}

output "instances" {
  description = "Instance name per role."
  value       = { for r, i in google_compute_instance.trellis : r => i.name }
}

output "ssh_via_iap" {
  description = "Shell access through Identity-Aware Proxy (no public SSH)."
  value       = { for r, i in google_compute_instance.trellis : r => "gcloud compute ssh ${i.name} --zone ${i.zone} --tunnel-through-iap" }
}

output "promote_command" {
  description = "Layout ha: fail over to the standby."
  value       = var.layout == "ha" ? "scripts/promote.sh ${var.project_id} ${var.region} ${var.name} ${var.zones[0]} ${var.zones[1]}" : null
}

output "backup_bucket" {
  description = "GCS bucket of the nightly backups."
  value       = google_storage_bucket.backups.name
}
