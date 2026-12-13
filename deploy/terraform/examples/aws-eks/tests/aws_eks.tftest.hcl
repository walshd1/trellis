# terraform test with mock providers: no AWS account and no cluster are contacted.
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
  mock_resource "aws_eks_cluster" {
    defaults = {
      endpoint              = "https://ABCDEF.gr7.eu-central-1.eks.amazonaws.com"
      certificate_authority = [{ data = "ZmFrZQ==" }]
      identity              = [{ oidc = [{ issuer = "https://oidc.eks.eu-central-1.amazonaws.com/id/ABCDEF" }] }]
    }
  }
  mock_resource "aws_iam_openid_connect_provider" {
    defaults = { url = "https://oidc.eks.eu-central-1.amazonaws.com/id/ABCDEF", arn = "arn:aws:iam::123456789012:oidc-provider/oidc.eks.eu-central-1.amazonaws.com/id/ABCDEF" }
  }
  mock_resource "aws_cloudwatch_log_group" {
    defaults = { arn = "arn:aws:logs:eu-central-1:123456789012:log-group:/trellis/vpc-flow" }
  }
  mock_resource "aws_launch_template" {
    defaults = { id = "lt-0123456789abcdef0", latest_version = 1 }
  }
  mock_resource "aws_kms_key" {
    defaults = { arn = "arn:aws:kms:eu-central-1:123456789012:key/00000000-0000-0000-0000-000000000000" }
  }
  mock_resource "aws_iam_role" {
    defaults = { arn = "arn:aws:iam::123456789012:role/trellis-mock" }
  }
  mock_resource "aws_acm_certificate" {
    defaults = { arn = "arn:aws:acm:eu-central-1:123456789012:certificate/mock" }
  }
}
mock_provider "kubernetes" {}
mock_provider "helm" {}

variables {
  region           = "eu-central-1"
  domain           = "sync.example.com"
  image_digest     = "sha256:3333333333333333333333333333333333333333333333333333333333333333"
  api_public_cidrs = ["203.0.113.0/24"]
  library_tokens   = ["fake-library-token-000000000"]
  metrics_token    = "fake-metrics-token-0000"
  replica_token    = "fake-replica-token-0000000000000000000"
  # ephemeral variables left at their defaults are given here, or terraform test refuses the apply runs
  node_token = ""
}

run "ha_on_eks" {
  command = apply

  assert {
    condition     = one(aws_eks_cluster.this.encryption_config).resources == toset(["secrets"])
    error_message = "Kubernetes Secrets must be encrypted with the KMS key"
  }
  assert {
    condition     = one(aws_eks_cluster.this.vpc_config).endpoint_private_access && !contains(one(aws_eks_cluster.this.vpc_config).public_access_cidrs, "0.0.0.0/0")
    error_message = "API endpoint: private access on, public access limited"
  }
  assert {
    condition     = toset(aws_eks_node_group.default.subnet_ids) == toset(aws_subnet.private[*].id)
    error_message = "nodes must run in the private subnets"
  }
  assert {
    condition     = one(aws_launch_template.node.metadata_options).http_tokens == "required" && one(aws_launch_template.node.metadata_options).http_put_response_hop_limit == 1
    error_message = "nodes: IMDSv2 only, unreachable from pods (IRSA instead)"
  }
  assert {
    condition     = one(one(aws_launch_template.node.block_device_mappings).ebs).encrypted == "true"
    error_message = "node volumes must be encrypted"
  }
  assert {
    condition     = kubernetes_storage_class_v1.gp3_encrypted.parameters.encrypted == "true" && kubernetes_storage_class_v1.gp3_encrypted.parameters.kmsKeyId == aws_kms_key.trellis.arn && kubernetes_storage_class_v1.gp3_encrypted.parameters.type == "gp3"
    error_message = "StorageClass: gp3 encrypted with the customer-managed key"
  }
  assert {
    condition     = module.trellis.values.mode == "ha" && module.trellis.values.node.persistence.storageClass == "gp3-encrypted"
    error_message = "chart mode ha on the encrypted StorageClass"
  }
  assert {
    condition     = module.trellis.values.ingress.className == "alb" && module.trellis.values.ingress.annotations["alb.ingress.kubernetes.io/listen-ports"] == "[{\"HTTPS\":443}]"
    error_message = "ALB with an HTTPS listener only"
  }
  assert {
    condition     = jsondecode(aws_eks_addon.vpc_cni.configuration_values).enableNetworkPolicy == "true"
    error_message = "the VPC CNI must enforce NetworkPolicies"
  }
  assert {
    condition     = aws_s3_bucket.backups.object_lock_enabled && aws_s3_bucket_versioning.backups.versioning_configuration[0].status == "Enabled"
    error_message = "backup bucket needs versioning and Object Lock"
  }
  assert {
    condition     = jsondecode(aws_iam_role.irsa["backup"].assume_role_policy).Statement[0].Condition.StringEquals["oidc.eks.eu-central-1.amazonaws.com/id/ABCDEF:sub"] == "system:serviceaccount:trellis:trellis-backup"
    error_message = "backup role must trust only the backup service account"
  }
  assert {
    condition     = contains(module.trellis.secret_keys, "replica-token")
    error_message = "ha needs the replica token in the Secret"
  }
}

run "refuses_an_open_api_endpoint" {
  command = plan
  variables {
    api_public_cidrs = ["0.0.0.0/0"]
  }
  expect_failures = [var.api_public_cidrs]
}

run "refuses_old_kubernetes" {
  command = plan
  variables {
    kubernetes_version = "1.32"
  }
  expect_failures = [var.kubernetes_version]
}
