# terraform test with a mock AWS provider: nothing is created in an account.
mock_provider "aws" {
  mock_data "aws_availability_zones" {
    defaults = { names = ["eu-central-1a", "eu-central-1b", "eu-central-1c"] }
  }
  mock_data "aws_partition" {
    defaults = { partition = "aws" }
  }
  mock_data "aws_caller_identity" {
    defaults = { account_id = "123456789012" }
  }
  mock_data "aws_ami" {
    defaults = { id = "ami-0123456789abcdef0" }
  }
  mock_resource "aws_ebs_volume" {
    defaults = { id = "vol-0123456789abcdef0" }
  }
  mock_resource "aws_cloudwatch_log_group" {
    defaults = { arn = "arn:aws:logs:eu-central-1:123456789012:log-group:/trellis/vpc-flow" }
  }
  mock_resource "aws_iam_role" {
    defaults = { arn = "arn:aws:iam::123456789012:role/trellis-mock" }
  }
  mock_resource "aws_kms_key" {
    defaults = { arn = "arn:aws:kms:eu-central-1:123456789012:key/00000000-0000-0000-0000-000000000000" }
  }
  mock_resource "aws_secretsmanager_secret" {
    defaults = { arn = "arn:aws:secretsmanager:eu-central-1:123456789012:secret:trellis/sync-server-env-AbCdEf" }
  }
}

variables {
  region         = "eu-central-1"
  domain         = "sync.example.com"
  image          = "ghcr.io/walshd1/trellis-sync-server@sha256:2222222222222222222222222222222222222222222222222222222222222222"
  library_tokens = ["fake-library-token-000000000"]
  # ephemeral variables left at their defaults are given here, or terraform test refuses the apply runs
  replica_token = ""
}

run "single_is_private_encrypted_and_has_no_ssh" {
  command = apply

  assert {
    condition     = aws_instance.trellis["single"].metadata_options[0].http_tokens == "required"
    error_message = "IMDSv2 must be required"
  }
  assert {
    condition     = aws_instance.trellis["single"].root_block_device[0].encrypted && aws_ebs_volume.data["single"].encrypted && aws_ebs_volume.data["single"].kms_key_id == aws_kms_key.trellis.arn
    error_message = "root and data volumes must be encrypted with the customer-managed key"
  }
  assert {
    condition     = aws_kms_key.trellis.enable_key_rotation
    error_message = "KMS key rotation must be on"
  }
  assert {
    condition     = alltrue([for s in aws_subnet.public : !s.map_public_ip_on_launch])
    error_message = "instances get no automatic public IP"
  }
  assert {
    condition = alltrue(concat(
      [for r in aws_vpc_security_group_ingress_rule.https : r.from_port == 443],
      [for r in aws_vpc_security_group_ingress_rule.http3 : r.from_port == 443],
      [for r in aws_vpc_security_group_ingress_rule.acme : r.from_port == 80]
    ))
    error_message = "only 80 and 443 may be open; no SSH"
  }
  assert {
    condition     = length(aws_default_security_group.this.ingress) == 0 && length(aws_default_security_group.this.egress) == 0
    error_message = "the default security group must have no rules"
  }
  assert {
    condition     = aws_s3_bucket.backups.object_lock_enabled && aws_s3_bucket_versioning.backups.versioning_configuration[0].status == "Enabled"
    error_message = "backups need versioning and Object Lock"
  }
  assert {
    condition     = one(one(aws_s3_bucket_server_side_encryption_configuration.backups.rule).apply_server_side_encryption_by_default).sse_algorithm == "aws:kms"
    error_message = "backups must be KMS-encrypted"
  }
  assert {
    condition     = aws_s3_bucket_public_access_block.backups.block_public_acls && aws_s3_bucket_public_access_block.backups.restrict_public_buckets
    error_message = "backup bucket must block public access"
  }
  assert {
    condition     = module.cloudinit["single"].summary.ssh_password_auth == false && strcontains(aws_instance.trellis["single"].user_data, "secretsmanager get-secret-value")
    error_message = "user data: no SSH passwords, secrets fetched from Secrets Manager"
  }
  assert {
    condition     = !strcontains(aws_instance.trellis["single"].user_data, "fake-library-token")
    error_message = "library tokens must never be in user data"
  }
  assert {
    condition     = aws_eip_association.trellis.instance_id == aws_instance.trellis["single"].id
    error_message = "the Elastic IP points at the server"
  }
}

run "ha_pair_spans_two_zones" {
  command   = apply
  state_key = "ha" # a fresh state: the association ignores later instance changes on purpose
  variables {
    layout        = "ha"
    replica_token = "fake-replica-token-0000000000000000000"
  }
  assert {
    condition     = length(aws_instance.trellis) == 2 && aws_instance.trellis["primary"].subnet_id != aws_instance.trellis["standby"].subnet_id
    error_message = "primary and standby in different subnets / zones"
  }
  assert {
    condition     = module.cloudinit["standby"].environment.TRELLIS_SYNC_ROLE == "standby" && module.cloudinit["primary"].environment.TRELLIS_SYNC_ROLE == "primary"
    error_message = "roles must reach the Compose environment"
  }
  assert {
    condition     = aws_eip_association.trellis.instance_id == aws_instance.trellis["primary"].id
    error_message = "the Elastic IP starts on the primary"
  }
}

run "ha_refuses_a_short_replica_token" {
  command = plan
  variables {
    layout        = "ha"
    replica_token = "short"
  }
  expect_failures = [aws_secretsmanager_secret_version.trellis]
}

run "refuses_an_unpinned_image" {
  command = plan
  variables {
    image = "ghcr.io/walshd1/trellis-sync-server:1.0.0"
  }
  expect_failures = [var.image]
}
