# STACKIT

STACKIT is the cloud of the Schwarz group (Germany, Austria). The provider is Apache-2.0.

| Layout | What you get |
|---|---|
| `ske` (default) | SKE with automatic Kubernetes and OS image updates, a node pool over three zones (nodes without public addresses), the API behind the ACL extension (`operator_cidrs`), Traefik on a STACKIT load balancer, Let's Encrypt via cert-manager, the chart (`modules/trellis-k8s`) |
| `single` | one server on a private network running the hardened Compose setup (`modules/trellis-vm-cloudinit`), a data volume, a public IP |
| `ha` | primary + standby in different zones; the service IP starts on the primary, `scripts/promote.sh` moves it; the standby has an egress-only IP |

All layouts: backups to an Object Storage bucket with Object Lock and a COMPLIANCE default retention
(`backup_retention_days`), written with a credentials group of their own. Servers: a stateful security group with
only 443/tcp, 443/udp and 80/tcp inbound (plus 443 between the two servers); no SSH (use the server console); data
volumes encrypted with a customer-managed KMS key when you set `volume_kms_service_account`.

## Quick start

```sh
cp terraform.tfvars.example terraform.tfvars
export STACKIT_SERVICE_ACCOUNT_KEY_PATH=~/.stackit/sa-key.json   # service account with roles on this project only
export TF_VAR_library_tokens='["<token>"]' TF_VAR_metrics_token=... TF_VAR_replica_token="$(openssl rand -hex 32)"
terraform init && terraform apply
terraform output dns_hint        # ske; single / ha: terraform output public_ip
```

## Lifecycle of old backups

The provider has no lifecycle resource for Object Storage. Add one with the S3 API once (the backup credentials
cannot, they only write objects; use a project admin's credentials):

```sh
aws --endpoint-url https://object.storage.eu01.onstackit.cloud s3api put-bucket-lifecycle-configuration --bucket <bucket> \
  --lifecycle-configuration '{"Rules":[{"ID":"expire","Status":"Enabled","Filter":{"Prefix":"trellis/"},"NoncurrentVersionExpiration":{"NoncurrentDays":31},"Expiration":{"Days":90}}]}'
```

Credentials groups reach every bucket of the project by default; add a bucket policy if other buckets live in the
same project.

## State

State holds: the Object Storage secret key; for `ske` a short-lived kubeconfig (2 hours, refreshed an hour before it
expires); for `single` / `ha` the user data with the secret environment (library, replica and metrics tokens, the
backup key, the crypt password). For `ske` the Trellis tokens are written write-only. STACKIT servers have no
instance identity that could read Secrets Manager without a stored password, hence the user data.

## Data location and attestations

`eu01` is in Germany, `eu02` in Austria. STACKIT publishes a BSI C5 Type 2 attestation for its cloud services: check
the provider's current attestation and its scope (docs/DEPLOYMENT.md, "Sovereignty").

## Checks

`terraform test` (tests/stackit.tftest.hcl, mock providers): API ACL, Object Lock in COMPLIANCE mode, chart mode and
ingress; for `ha`: only 80 / 443 inbound, KMS-encrypted volumes, the service IP on the primary, zones apart, standby
role, no SSH passwords; and that `ske` without operator networks is refused.
