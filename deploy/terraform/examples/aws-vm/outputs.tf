output "public_ip" {
  description = "Elastic IP of the active server (point the domain's A record here unless route53_zone_id is set)."
  value       = aws_eip.trellis.public_ip
}

output "instances" {
  description = "Instance id per role."
  value       = { for r, i in aws_instance.trellis : r => i.id }
}

output "ssm_session" {
  description = "Shell access without SSH (Session Manager plugin for the AWS CLI)."
  value       = { for r, i in aws_instance.trellis : r => "aws ssm start-session --region ${var.region} --target ${i.id}" }
}

output "promote_command" {
  description = "Layout ha: move the Elastic IP to the standby and promote it (after the primary is down or cut off)."
  value       = var.layout == "ha" ? "scripts/promote.sh ${var.region} ${aws_eip.trellis.allocation_id} ${aws_instance.trellis["standby"].id}" : null
}

output "backup_bucket" {
  description = "S3 bucket of the nightly backups (KMS, versioning, Object Lock)."
  value       = aws_s3_bucket.backups.id
}

output "secret_arn" {
  description = "Secrets Manager secret holding the sync server's secret environment."
  value       = aws_secretsmanager_secret.trellis.arn
}

output "kms_key_arn" {
  description = "Customer-managed KMS key (EBS, S3, Secrets Manager, logs)."
  value       = aws_kms_key.trellis.arn
}
