output "namespace" {
  description = "Namespace of the release."
  value       = var.namespace
}

output "release_name" {
  description = "Helm release name."
  value       = helm_release.trellis.name
}

output "secret_name" {
  description = "Secret the chart reads (created here or existing_secret)."
  value       = local.secret_name
}

output "secret_keys" {
  description = "Keys of the Secret (names only)."
  value       = local.secret_keys
}

output "values" {
  description = "The chart values this module passes (no secrets)."
  value       = local.values
}

output "public_url" {
  description = "Public URL of the sync server."
  value       = "https://${var.public_host}"
}

output "fullname" {
  description = "The chart's object name prefix (Ingress, Services, StatefulSets: <fullname>-node, ...)."
  value       = local.fullname
}
