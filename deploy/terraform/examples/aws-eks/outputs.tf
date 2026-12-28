output "cluster_name" {
  description = "EKS cluster name."
  value       = aws_eks_cluster.this.name
}

output "kubeconfig_command" {
  description = "Writes a kubeconfig entry for the cluster."
  value       = "aws eks update-kubeconfig --region ${var.region} --name ${aws_eks_cluster.this.name}"
}

output "public_url" {
  description = "Public URL of the sync server."
  value       = module.trellis.public_url
}

output "acm_validation_records" {
  description = "DNS records that validate the ACM certificate when no Route 53 zone is given (create them at your DNS provider)."
  value       = var.acm_certificate_arn == "" && var.route53_zone_id == "" ? aws_acm_certificate.trellis[0].domain_validation_options : []
}

output "backup_bucket" {
  description = "S3 bucket of the nightly backups."
  value       = aws_s3_bucket.backups.id
}

output "kms_key_arn" {
  description = "Customer-managed KMS key (Secrets, EBS, S3, logs)."
  value       = aws_kms_key.trellis.arn
}
