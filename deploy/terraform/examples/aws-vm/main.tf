# Trellis on EC2: one instance (single) or a primary + warm standby in two AZs (ha), the hardened Compose setup from
# modules/trellis-vm-cloudinit, an Elastic IP (moved to the standby on promote by scripts/promote.sh), SSM Session
# Manager instead of SSH, secrets in Secrets Manager (write-only), encrypted EBS with a customer-managed KMS key and
# nightly backups to an S3 bucket with KMS, versioning, lifecycle and Object Lock.

data "aws_availability_zones" "available" {
  state = "available"
}

data "aws_caller_identity" "current" {}
data "aws_partition" "current" {}

data "aws_ami" "ubuntu" {
  count       = var.ami_id == "" ? 1 : 0
  most_recent = true
  owners      = ["099720109477"] # Canonical
  filter {
    name   = "name"
    values = ["ubuntu/images/hvm-ssd-gp3/ubuntu-noble-24.04-amd64-server-*"]
  }
  filter {
    name   = "virtualization-type"
    values = ["hvm"]
  }
}

locals {
  roles    = var.layout == "ha" ? ["primary", "standby"] : ["single"]
  azs      = slice(data.aws_availability_zones.available.names, 0, 2)
  ami      = var.ami_id != "" ? var.ami_id : data.aws_ami.ubuntu[0].id
  arn_base = "arn:${data.aws_partition.current.partition}"
}

# ---------------------------------------------------------------- KMS: one customer-managed key for EBS, S3, logs, secrets
resource "aws_kms_key" "trellis" {
  description             = "${var.name}: EBS, S3 backups, Secrets Manager, logs"
  enable_key_rotation     = true
  deletion_window_in_days = 30
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Sid       = "AccountAdmin"
        Effect    = "Allow"
        Principal = { AWS = "${local.arn_base}:iam::${data.aws_caller_identity.current.account_id}:root" }
        Action    = "kms:*"
        Resource  = "*"
      },
      {
        Sid       = "CloudWatchLogs"
        Effect    = "Allow"
        Principal = { Service = "logs.${var.region}.amazonaws.com" }
        Action    = ["kms:Encrypt", "kms:Decrypt", "kms:ReEncrypt*", "kms:GenerateDataKey*", "kms:DescribeKey"]
        Resource  = "*"
        Condition = { ArnLike = { "kms:EncryptionContext:aws:logs:arn" = "${local.arn_base}:logs:${var.region}:${data.aws_caller_identity.current.account_id}:*" } }
      }
    ]
  })
}

resource "aws_kms_alias" "trellis" {
  name          = "alias/${var.name}"
  target_key_id = aws_kms_key.trellis.key_id
}

# ---------------------------------------------------------------- network
resource "aws_vpc" "this" {
  cidr_block           = var.vpc_cidr
  enable_dns_support   = true
  enable_dns_hostnames = true
  tags                 = { Name = var.name }
}

# no rules: nothing uses the default security group
resource "aws_default_security_group" "this" {
  vpc_id = aws_vpc.this.id
}

resource "aws_internet_gateway" "this" {
  vpc_id = aws_vpc.this.id
}

# Instances get no automatic public IP; only the Elastic IP makes the active one reachable (on 80/443 only).
resource "aws_subnet" "public" {
  count                   = 2
  vpc_id                  = aws_vpc.this.id
  cidr_block              = cidrsubnet(var.vpc_cidr, 8, count.index)
  availability_zone       = local.azs[count.index]
  map_public_ip_on_launch = false
  tags                    = { Name = "${var.name}-${local.azs[count.index]}" }
}

resource "aws_route_table" "public" {
  vpc_id = aws_vpc.this.id
  route {
    cidr_block = "0.0.0.0/0"
    gateway_id = aws_internet_gateway.this.id
  }
}

resource "aws_route_table_association" "public" {
  count          = 2
  subnet_id      = aws_subnet.public[count.index].id
  route_table_id = aws_route_table.public.id
}

resource "aws_cloudwatch_log_group" "flow" {
  name              = "/${var.name}/vpc-flow"
  retention_in_days = 365
  kms_key_id        = aws_kms_key.trellis.arn
}

resource "aws_iam_role" "flow" {
  name = "${var.name}-vpc-flow"
  assume_role_policy = jsonencode({
    Version   = "2012-10-17"
    Statement = [{ Effect = "Allow", Principal = { Service = "vpc-flow-logs.amazonaws.com" }, Action = "sts:AssumeRole" }]
  })
}

resource "aws_iam_role_policy" "flow" {
  name = "write-flow-logs"
  role = aws_iam_role.flow.id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect   = "Allow"
      Action   = ["logs:CreateLogStream", "logs:PutLogEvents", "logs:DescribeLogStreams"]
      Resource = "${aws_cloudwatch_log_group.flow.arn}:*"
    }]
  })
}

resource "aws_flow_log" "this" {
  vpc_id          = aws_vpc.this.id
  traffic_type    = "ALL"
  log_destination = aws_cloudwatch_log_group.flow.arn
  iam_role_arn    = aws_iam_role.flow.arn
}

# Deny by default: only 443 (TCP + UDP for HTTP/3) and 80 (ACME, redirect) in; no SSH. Out: HTTPS (image, S3, SSM,
# Secrets Manager, ACME, peer replication) and HTTP to the Ubuntu mirrors, DNS and NTP through the VPC resolver.
resource "aws_security_group" "trellis" {
  name        = "${var.name}-server"
  description = "Trellis sync server: HTTPS in, no SSH"
  vpc_id      = aws_vpc.this.id
}

resource "aws_vpc_security_group_ingress_rule" "https" {
  for_each          = toset(var.client_cidrs)
  security_group_id = aws_security_group.trellis.id
  description       = "HTTPS"
  cidr_ipv4         = each.value
  ip_protocol       = "tcp"
  from_port         = 443
  to_port           = 443
}

resource "aws_vpc_security_group_ingress_rule" "http3" {
  for_each          = toset(var.client_cidrs)
  security_group_id = aws_security_group.trellis.id
  description       = "HTTP/3"
  cidr_ipv4         = each.value
  ip_protocol       = "udp"
  from_port         = 443
  to_port           = 443
}

resource "aws_vpc_security_group_ingress_rule" "acme" {
  for_each          = toset(var.client_cidrs)
  security_group_id = aws_security_group.trellis.id
  description       = "ACME HTTP-01 and redirect to HTTPS"
  cidr_ipv4         = each.value
  ip_protocol       = "tcp"
  from_port         = 80
  to_port           = 80
}

resource "aws_vpc_security_group_egress_rule" "out" {
  for_each          = { https = 443, http = 80 }
  security_group_id = aws_security_group.trellis.id
  description       = "outbound ${each.key}"
  cidr_ipv4         = "0.0.0.0/0"
  ip_protocol       = "tcp"
  from_port         = each.value
  to_port           = each.value
}

# ---------------------------------------------------------------- secrets (write-only: never in state)
resource "aws_secretsmanager_secret" "trellis" {
  name                    = "${var.name}/sync-server-env"
  description             = "Trellis secret environment (TRELLIS_SYNC_TOKENS, TRELLIS_SYNC_REPLICA_TOKEN)"
  kms_key_id              = aws_kms_key.trellis.arn
  recovery_window_in_days = 30
}

resource "aws_secretsmanager_secret_version" "trellis" {
  secret_id = aws_secretsmanager_secret.trellis.id
  secret_string_wo = join("\n", compact([
    "TRELLIS_SYNC_TOKENS=${join(",", var.library_tokens)}",
    var.layout == "ha" ? "TRELLIS_SYNC_REPLICA_TOKEN=${var.replica_token}" : "",
  ]))
  secret_string_wo_version = var.secret_version

  lifecycle {
    precondition {
      condition     = var.layout != "ha" || length(var.replica_token) >= 32
      error_message = "layout ha needs a replica_token of 32+ characters."
    }
  }
}

# ---------------------------------------------------------------- backups: S3 + KMS + versioning + Object Lock
resource "aws_s3_bucket" "backups" {
  bucket_prefix       = "${var.name}-backups-"
  object_lock_enabled = true
  force_destroy       = false
}

resource "aws_s3_bucket_public_access_block" "backups" {
  bucket                  = aws_s3_bucket.backups.id
  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

resource "aws_s3_bucket_ownership_controls" "backups" {
  bucket = aws_s3_bucket.backups.id
  rule {
    object_ownership = "BucketOwnerEnforced"
  }
}

resource "aws_s3_bucket_versioning" "backups" {
  bucket = aws_s3_bucket.backups.id
  versioning_configuration {
    status = "Enabled"
  }
}

resource "aws_s3_bucket_server_side_encryption_configuration" "backups" {
  bucket = aws_s3_bucket.backups.id
  rule {
    apply_server_side_encryption_by_default {
      sse_algorithm     = "aws:kms"
      kms_master_key_id = aws_kms_key.trellis.arn
    }
    bucket_key_enabled = true
  }
}

resource "aws_s3_bucket_object_lock_configuration" "backups" {
  bucket = aws_s3_bucket.backups.id
  rule {
    default_retention {
      mode = var.object_lock_mode
      days = var.backup_retention_days
    }
  }
  depends_on = [aws_s3_bucket_versioning.backups]
}

resource "aws_s3_bucket_lifecycle_configuration" "backups" {
  bucket = aws_s3_bucket.backups.id
  rule {
    id     = "expire-old-backups"
    status = "Enabled"
    filter {}
    expiration {
      days = var.backup_retention_days + 60
    }
    noncurrent_version_expiration {
      noncurrent_days = var.backup_retention_days
    }
    abort_incomplete_multipart_upload {
      days_after_initiation = 7
    }
  }
  depends_on = [aws_s3_bucket_versioning.backups]
}

resource "aws_s3_bucket_policy" "backups" {
  bucket = aws_s3_bucket.backups.id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Sid       = "TLSOnly"
      Effect    = "Deny"
      Principal = "*"
      Action    = "s3:*"
      Resource  = [aws_s3_bucket.backups.arn, "${aws_s3_bucket.backups.arn}/*"]
      Condition = { Bool = { "aws:SecureTransport" = "false" } }
    }]
  })
  depends_on = [aws_s3_bucket_public_access_block.backups]
}

# ---------------------------------------------------------------- instance identity (least privilege)
resource "aws_iam_role" "instance" {
  name = "${var.name}-instance"
  assume_role_policy = jsonencode({
    Version   = "2012-10-17"
    Statement = [{ Effect = "Allow", Principal = { Service = "ec2.amazonaws.com" }, Action = "sts:AssumeRole" }]
  })
}

resource "aws_iam_role_policy_attachment" "ssm" {
  role       = aws_iam_role.instance.name
  policy_arn = "${local.arn_base}:iam::aws:policy/AmazonSSMManagedInstanceCore"
}

resource "aws_iam_role_policy" "instance" {
  name = "trellis"
  role = aws_iam_role.instance.id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      { Sid = "ReadSecret", Effect = "Allow", Action = ["secretsmanager:GetSecretValue"], Resource = aws_secretsmanager_secret.trellis.arn },
      { Sid = "UseKey", Effect = "Allow", Action = ["kms:Decrypt", "kms:GenerateDataKey"], Resource = aws_kms_key.trellis.arn },
      { Sid = "ListBackups", Effect = "Allow", Action = ["s3:ListBucket"], Resource = aws_s3_bucket.backups.arn },
      { Sid = "WriteBackups", Effect = "Allow", Action = ["s3:PutObject", "s3:GetObject"], Resource = "${aws_s3_bucket.backups.arn}/*" },
    ]
  })
}

resource "aws_iam_instance_profile" "instance" {
  name = "${var.name}-instance"
  role = aws_iam_role.instance.name
}

# ---------------------------------------------------------------- data volumes + instances
resource "aws_ebs_volume" "data" {
  for_each          = toset(local.roles)
  availability_zone = local.azs[index(local.roles, each.key)]
  size              = var.data_volume_gb
  type              = "gp3"
  encrypted         = true
  kms_key_id        = aws_kms_key.trellis.arn
  tags              = { Name = "${var.name}-${each.key}-data" }
}

module "cloudinit" {
  source   = "../../modules/trellis-vm-cloudinit"
  for_each = toset(local.roles)

  role       = each.key
  domain     = var.domain
  image      = var.image
  acme_email = var.acme_email
  # Nitro: the volume shows up as NVMe with its id (without the dash) in the serial
  data_device     = "/dev/disk/by-id/nvme-Amazon_Elastic_Block_Store_${replace(aws_ebs_volume.data[each.key].id, "-", "")}"
  secrets_command = "aws secretsmanager get-secret-value --region ${var.region} --secret-id ${aws_secretsmanager_secret.trellis.arn} --query SecretString --output text"
  extra_runcmd    = ["snap install aws-cli --classic"]
  backup = {
    remote_type = "s3"
    bucket      = aws_s3_bucket.backups.id
    options = {
      provider               = "AWS"
      region                 = var.region
      server_side_encryption = "aws:kms"
      sse_kms_key_id         = aws_kms_key.trellis.arn
    }
  }
}

resource "aws_instance" "trellis" {
  for_each               = toset(local.roles)
  ami                    = local.ami
  instance_type          = var.instance_type
  subnet_id              = aws_subnet.public[index(local.roles, each.key)].id
  vpc_security_group_ids = [aws_security_group.trellis.id]
  iam_instance_profile   = aws_iam_instance_profile.instance.name
  user_data              = module.cloudinit[each.key].user_data
  monitoring             = true
  ebs_optimized          = true

  metadata_options {
    http_endpoint               = "enabled"
    http_tokens                 = "required" # IMDSv2 only
    http_put_response_hop_limit = 1
  }

  root_block_device {
    volume_type = "gp3"
    volume_size = 20
    encrypted   = true
    kms_key_id  = aws_kms_key.trellis.arn
  }

  tags = { Name = "${var.name}-${each.key}", "trellis-role" = each.key }

  lifecycle {
    ignore_changes = [ami, user_data]
  }
}

resource "aws_volume_attachment" "data" {
  for_each    = toset(local.roles)
  device_name = "/dev/sdf"
  volume_id   = aws_ebs_volume.data[each.key].id
  instance_id = aws_instance.trellis[each.key].id
}

# ---------------------------------------------------------------- public address
resource "aws_eip" "trellis" {
  domain = "vpc"
  tags   = { Name = var.name }
}

# Points at the primary (or the single instance). scripts/promote.sh moves it; Terraform then leaves it where it is.
resource "aws_eip_association" "trellis" {
  allocation_id = aws_eip.trellis.id
  instance_id   = aws_instance.trellis[local.roles[0]].id
  lifecycle {
    ignore_changes = [instance_id]
  }
}

resource "aws_route53_record" "trellis" {
  count   = var.route53_zone_id == "" ? 0 : 1
  zone_id = var.route53_zone_id
  name    = var.domain
  type    = "A"
  ttl     = 60
  records = [aws_eip.trellis.public_ip]
}
