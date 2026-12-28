output "cluster_name" {
  description = "GKE cluster name."
  value       = google_container_cluster.this.name
}

output "kubeconfig_command" {
  description = "Writes a kubeconfig entry for the cluster."
  value       = "gcloud container clusters get-credentials ${google_container_cluster.this.name} --region ${var.region} --project ${var.project_id}"
}

output "public_ip" {
  description = "Global address of the load balancer (A record for domain unless dns_zone is set)."
  value       = google_compute_global_address.trellis.address
}

output "public_url" {
  description = "Public URL of the sync server."
  value       = module.trellis.public_url
}

output "backup_bucket" {
  description = "GCS bucket of the nightly backups."
  value       = google_storage_bucket.backups.name
}

output "kms_key" {
  description = "Cloud KMS key used for Secrets, disks and backups."
  value       = google_kms_crypto_key.trellis.id
}
