# Module `trellis-k8s`

Installs the Trellis Helm chart ([deploy/helm/trellis](../../../helm/trellis)) on any Kubernetes cluster, in mode
`single`, `ha` or `cluster`. The caller configures the `helm` and `kubernetes` providers.

What it creates:

| Object | Notes |
| --- | --- |
| Namespace | labelled `pod-security.kubernetes.io/enforce=restricted` (`create_namespace = false` to skip) |
| Secret `<release>-secrets` | keys `tokens`, `metrics-token`, plus `replica-token` (ha, cluster standbys) and `node-token` (cluster). Written with the provider's **write-only** `data_wo`: the values come from **ephemeral** variables and never reach the state or a plan file. Bump `secret_revision` to rotate. Skipped when `existing_secret` names a Secret you manage (External Secrets Operator, Sealed Secrets, CSI driver). |
| Monitoring namespace | optional, labelled `kubernetes.io/metadata.name`; the chart's NetworkPolicy lets only that namespace scrape metrics |
| cert-manager ClusterIssuer | optional: ACME HTTP-01 through the ingress class, or a CA issuer (internal CA) |
| Helm release | values built from the inputs (`output.values`), `atomic`, `wait`, history 10 |

```hcl
module "trellis" {
  source         = "../../modules/trellis-k8s"
  mode           = "ha"
  public_host    = "sync.example.com"
  image_digest   = "sha256:<digest of the release>"
  storage_class  = "gp3-encrypted"
  library_tokens = var.library_tokens # ephemeral = true in the root module
  metrics_token  = var.metrics_token
  replica_token  = var.replica_token
}
```

Chart source: the local path by default; for a published chart set `chart = "trellis"`,
`chart_repository = "oci://<registry>/<path>"` and an exact `chart_version`.

Ephemeral input variables must be supplied on every `plan` and `apply` (for example `TF_VAR_library_tokens='["..."]'`
from your secret store); they are not saved in plan files.

Tests: `terraform test` in this directory (mock providers; modes, Secret keys, no secret in values or state, the
restricted namespace, the issuer, refusals).
