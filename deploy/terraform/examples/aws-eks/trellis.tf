# The encrypted StorageClass, the ACM certificate, the chart (modules/trellis-k8s) behind an ALB, optional Route 53.

resource "kubernetes_storage_class_v1" "gp3_encrypted" {
  metadata {
    name = "gp3-encrypted"
  }
  storage_provisioner    = "ebs.csi.aws.com"
  reclaim_policy         = "Retain"
  volume_binding_mode    = "WaitForFirstConsumer"
  allow_volume_expansion = true
  parameters = {
    type      = "gp3"
    encrypted = "true"
    kmsKeyId  = aws_kms_key.trellis.arn
  }
  depends_on = [aws_eks_addon.ebs_csi]
}

resource "aws_acm_certificate" "trellis" {
  count             = var.acm_certificate_arn == "" ? 1 : 0
  domain_name       = var.domain
  validation_method = "DNS"
  lifecycle {
    create_before_destroy = true
  }
}

resource "aws_route53_record" "acm" {
  for_each = var.acm_certificate_arn == "" && var.route53_zone_id != "" ? {
    for o in aws_acm_certificate.trellis[0].domain_validation_options : o.domain_name => o
  } : {}
  zone_id = var.route53_zone_id
  name    = each.value.resource_record_name
  type    = each.value.resource_record_type
  records = [each.value.resource_record_value]
  ttl     = 300
}

resource "aws_acm_certificate_validation" "trellis" {
  count                   = var.acm_certificate_arn == "" && var.route53_zone_id != "" ? 1 : 0
  certificate_arn         = aws_acm_certificate.trellis[0].arn
  validation_record_fqdns = [for r in aws_route53_record.acm : r.fqdn]
}

locals {
  certificate_arn = var.acm_certificate_arn != "" ? var.acm_certificate_arn : (
    var.route53_zone_id != "" ? aws_acm_certificate_validation.trellis[0].certificate_arn : aws_acm_certificate.trellis[0].arn
  )
}

module "trellis" {
  source = "../../modules/trellis-k8s"

  mode          = var.mode
  public_host   = var.domain
  image_digest  = var.image_digest
  storage_class = kubernetes_storage_class_v1.gp3_encrypted.metadata[0].name
  cluster_nodes = var.cluster_nodes

  library_tokens  = var.library_tokens
  metrics_token   = var.metrics_token
  replica_token   = var.replica_token
  node_token      = var.node_token
  secret_revision = var.secret_revision

  # TLS ends at the ALB (ACM, TLS 1.2+/1.3 policy); ALB to pod is plain HTTP inside the VPC, limited to the ALB by the
  # chart's NetworkPolicy peers when clientFrom is set. /ready answers 200 only on the primary, so the ALB sends
  # traffic to the primary in mode ha.
  ingress = {
    class_name = "alb"
    annotations = {
      "alb.ingress.kubernetes.io/scheme"                   = "internet-facing"
      "alb.ingress.kubernetes.io/target-type"              = "ip"
      "alb.ingress.kubernetes.io/listen-ports"             = "[{\"HTTPS\":443}]"
      "alb.ingress.kubernetes.io/certificate-arn"          = local.certificate_arn
      "alb.ingress.kubernetes.io/ssl-policy"               = "ELBSecurityPolicy-TLS13-1-2-2021-06"
      "alb.ingress.kubernetes.io/inbound-cidrs"            = join(",", var.alb_inbound_cidrs)
      "alb.ingress.kubernetes.io/healthcheck-path"         = "/ready"
      "alb.ingress.kubernetes.io/load-balancer-attributes" = "idle_timeout.timeout_seconds=3600,routing.http.drop_invalid_header_fields.enabled=true"
    }
  }

  backup = {
    enabled                     = true
    remote_type                 = "s3"
    bucket                      = aws_s3_bucket.backups.id
    options                     = { provider = "AWS", region = var.region, server_side_encryption = "aws:kms", sse_kms_key_id = aws_kms_key.trellis.arn }
    service_account_annotations = { "eks.amazonaws.com/role-arn" = aws_iam_role.irsa["backup"].arn }
    automount_token             = true # the projected IRSA token
  }

  depends_on = [helm_release.lbc, aws_eks_addon.vpc_cni]
}

data "kubernetes_ingress_v1" "trellis" {
  count = var.route53_zone_id != "" ? 1 : 0
  metadata {
    name      = module.trellis.fullname
    namespace = module.trellis.namespace
  }
  depends_on = [module.trellis]
}

resource "aws_route53_record" "trellis" {
  count   = var.route53_zone_id != "" ? 1 : 0
  zone_id = var.route53_zone_id
  name    = var.domain
  type    = "CNAME"
  ttl     = 300
  records = [data.kubernetes_ingress_v1.trellis[0].status[0].load_balancer[0].ingress[0].hostname]
}
