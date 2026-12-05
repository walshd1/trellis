# Namespace (restricted Pod Security), the trellis-secrets Secret from write-only values (or an existing Secret), an
# optional monitoring namespace and cert-manager ClusterIssuer, then the chart. Chart values are built as one map and
# passed as YAML, so tests can read them back with yamldecode().

locals {
  create_secret = var.existing_secret == ""
  secret_name   = local.create_secret ? "${var.release_name}-secrets" : var.existing_secret
  chart         = var.chart != "" ? var.chart : "${path.module}/../../../helm/trellis"
  needs_replica = var.mode == "ha" || (var.mode == "cluster" && var.cluster_standbys)
  needs_node    = var.mode == "cluster"
  # the keys the Secret carries (names only; values are write-only)
  secret_keys = concat(["tokens", "metrics-token"], local.needs_replica ? ["replica-token"] : [], local.needs_node ? ["node-token"] : [])

  issuer_annotations = var.cluster_issuer.create ? { "cert-manager.io/cluster-issuer" = var.cluster_issuer.name } : {}

  values = {
    mode           = var.mode
    existingSecret = local.secret_name
    image = {
      repository = var.image_repository
      digest     = var.image_digest
    }
    config = merge({
      TRELLIS_SYNC_PUBLIC_URL  = "https://${var.public_host}"
      TRELLIS_SYNC_TRUST_PROXY = "1"
      TRELLIS_SYNC_LOG_LEVEL   = "info"
    }, var.config)
    node = {
      persistence = { size = var.volume_size, storageClass = var.storage_class }
    }
    standby = { enabled = var.cluster_standbys }
    cluster = { nodes = var.cluster_nodes }
    service = { type = var.service_type }
    ingress = {
      enabled       = var.ingress.enabled
      className     = var.ingress.class_name
      host          = var.public_host
      tlsSecretName = var.ingress.tls_secret_name
      annotations   = merge(local.issuer_annotations, var.ingress.annotations)
    }
    metrics = {
      enabled        = true
      serviceMonitor = { enabled = var.monitoring.service_monitor }
      prometheusRule = { enabled = var.monitoring.prometheus_rule }
    }
    networkPolicy = {
      enabled                  = true
      metricsNamespaceSelector = { "kubernetes.io/metadata.name" = var.monitoring.namespace }
    }
  }
}

resource "kubernetes_namespace_v1" "trellis" {
  count = var.create_namespace ? 1 : 0
  metadata {
    name = var.namespace
    labels = {
      "pod-security.kubernetes.io/enforce" = "restricted"
      "pod-security.kubernetes.io/audit"   = "restricted"
      "pod-security.kubernetes.io/warn"    = "restricted"
      "app.kubernetes.io/part-of"          = "trellis"
    }
  }
}

resource "kubernetes_namespace_v1" "monitoring" {
  count = var.monitoring.create_namespace ? 1 : 0
  metadata {
    name   = var.monitoring.namespace
    labels = { "kubernetes.io/metadata.name" = var.monitoring.namespace }
  }
}

# Write-only data: the values go to the API server but are never stored in state or plan files.
resource "kubernetes_secret_v1" "trellis" {
  count = local.create_secret ? 1 : 0
  metadata {
    name      = local.secret_name
    namespace = var.create_namespace ? kubernetes_namespace_v1.trellis[0].metadata[0].name : var.namespace
    labels    = { "app.kubernetes.io/part-of" = "trellis" }
  }
  type = "Opaque"
  data_wo = merge(
    { tokens = join("\n", var.library_tokens), "metrics-token" = var.metrics_token },
    local.needs_replica ? { "replica-token" = var.replica_token } : {},
    local.needs_node ? { "node-token" = var.node_token } : {}
  )
  data_wo_revision = var.secret_revision

  lifecycle {
    precondition {
      condition     = length(var.library_tokens) > 0 && alltrue([for t in var.library_tokens : length(t) >= 20 && length(t) <= 512])
      error_message = "library_tokens: at least one token of 20-512 characters (or set existing_secret)."
    }
    precondition {
      condition     = length(var.metrics_token) >= 16
      error_message = "metrics_token must have 16+ characters."
    }
    precondition {
      condition     = !local.needs_replica || length(var.replica_token) >= 32
      error_message = "replica_token must have 32+ characters in mode ha or with cluster standbys."
    }
    precondition {
      condition     = !local.needs_node || length(var.node_token) >= 32
      error_message = "node_token must have 32+ characters in mode cluster."
    }
  }
}

resource "kubernetes_manifest" "cluster_issuer" {
  count = var.cluster_issuer.create ? 1 : 0
  manifest = {
    apiVersion = "cert-manager.io/v1"
    kind       = "ClusterIssuer"
    metadata   = { name = var.cluster_issuer.name }
    # one of the two issuer kinds (a one-element list each, so the object types stay apart)
    spec = merge(concat(
      [for _ in(var.cluster_issuer.type == "acme" ? [1] : []) : {
        acme = {
          email               = var.cluster_issuer.acme_email
          server              = var.cluster_issuer.acme_server
          privateKeySecretRef = { name = "${var.cluster_issuer.name}-account" }
          solvers             = [{ http01 = { ingress = { ingressClassName = var.ingress.class_name } } }]
        }
      }],
      [for _ in(var.cluster_issuer.type == "ca" ? [1] : []) : {
        ca = { secretName = var.cluster_issuer.ca_secret_name }
      }]
    )...)
  }
}

resource "helm_release" "trellis" {
  name             = var.release_name
  namespace        = var.namespace
  chart            = var.chart_repository == "" ? local.chart : var.chart
  repository       = var.chart_repository == "" ? null : var.chart_repository
  version          = var.chart_repository == "" ? null : var.chart_version
  create_namespace = false
  atomic           = var.atomic
  cleanup_on_fail  = true
  wait             = true
  timeout          = 600
  max_history      = 10
  values           = compact([yamlencode(local.values), var.extra_values])

  depends_on = [kubernetes_namespace_v1.trellis, kubernetes_secret_v1.trellis, kubernetes_manifest.cluster_issuer]
}
