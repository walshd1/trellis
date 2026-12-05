# terraform test with mock providers: no cluster is contacted.
mock_provider "helm" {}
mock_provider "kubernetes" {}

variables {
  public_host    = "sync.example.com"
  image_digest   = "sha256:1111111111111111111111111111111111111111111111111111111111111111"
  library_tokens = ["fake-library-token-000000000"]
  metrics_token  = "fake-metrics-token-0000"
}

run "single_mode" {
  # apply against the mocks, so computed attributes (the Secret's stored data) are known
  command = apply
  assert {
    condition     = yamldecode(helm_release.trellis.values[0]).mode == "single"
    error_message = "chart mode single expected"
  }
  assert {
    condition     = yamldecode(helm_release.trellis.values[0]).existingSecret == "trellis-secrets"
    error_message = "the chart must read the module's Secret"
  }
  assert {
    condition     = kubernetes_namespace_v1.trellis[0].metadata[0].labels["pod-security.kubernetes.io/enforce"] == "restricted"
    error_message = "namespace must enforce the restricted Pod Security Standard"
  }
  assert {
    condition     = output.secret_keys == ["tokens", "metrics-token"]
    error_message = "single mode needs tokens and metrics-token only"
  }
  assert {
    condition     = kubernetes_secret_v1.trellis[0].data == null || length(kubernetes_secret_v1.trellis[0].data) == 0
    error_message = "secret values must not be in the (state-stored) data attribute"
  }
  assert {
    condition     = yamldecode(helm_release.trellis.values[0]).networkPolicy.enabled && yamldecode(helm_release.trellis.values[0]).networkPolicy.metricsNamespaceSelector["kubernetes.io/metadata.name"] == "monitoring"
    error_message = "NetworkPolicies on, metrics only from the monitoring namespace"
  }
  assert {
    condition     = yamldecode(helm_release.trellis.values[0]).image.digest == var.image_digest
    error_message = "image digest must reach the chart"
  }
  assert {
    condition     = !strcontains(helm_release.trellis.values[0], "fake-library-token")
    error_message = "tokens must never appear in chart values"
  }
  assert {
    condition     = length(kubernetes_manifest.cluster_issuer) == 0
    error_message = "no ClusterIssuer unless asked"
  }
}

run "ha_mode_needs_a_replica_token" {
  command = plan
  variables {
    mode          = "ha"
    replica_token = "fake-replica-token-0000000000000000000"
  }
  assert {
    condition     = yamldecode(helm_release.trellis.values[0]).mode == "ha" && contains(output.secret_keys, "replica-token")
    error_message = "ha mode with replica-token expected"
  }
}

run "ha_mode_refuses_a_short_replica_token" {
  command = plan
  variables {
    mode          = "ha"
    replica_token = "short"
  }
  expect_failures = [kubernetes_secret_v1.trellis]
}

run "cluster_mode_with_issuer" {
  command = plan
  variables {
    mode             = "cluster"
    cluster_nodes    = 3
    cluster_standbys = true
    replica_token    = "fake-replica-token-0000000000000000000"
    node_token       = "fake-node-token-00000000000000000000000"
    cluster_issuer   = { create = true, acme_email = "ops@example.com" }
    monitoring       = { create_namespace = true, service_monitor = true }
  }
  assert {
    condition     = yamldecode(helm_release.trellis.values[0]).cluster.nodes == 3 && yamldecode(helm_release.trellis.values[0]).standby.enabled
    error_message = "cluster values expected"
  }
  assert {
    condition     = contains(output.secret_keys, "node-token") && contains(output.secret_keys, "replica-token")
    error_message = "cluster with standbys needs node-token and replica-token"
  }
  assert {
    condition     = yamldecode(helm_release.trellis.values[0]).ingress.annotations["cert-manager.io/cluster-issuer"] == "trellis-issuer"
    error_message = "ingress must request a certificate from the issuer"
  }
  assert {
    condition     = kubernetes_namespace_v1.monitoring[0].metadata[0].labels["kubernetes.io/metadata.name"] == "monitoring"
    error_message = "monitoring namespace label expected"
  }
}

run "existing_secret_creates_none" {
  command = plan
  variables {
    existing_secret = "from-external-secrets"
    library_tokens  = []
    metrics_token   = ""
  }
  assert {
    condition     = length(kubernetes_secret_v1.trellis) == 0 && yamldecode(helm_release.trellis.values[0]).existingSecret == "from-external-secrets"
    error_message = "existing Secret must be used as is"
  }
}

run "refuses_secrets_in_config" {
  command = plan
  variables {
    config = { TRELLIS_SYNC_BROKER_PSK = "x" }
  }
  expect_failures = [var.config]
}
