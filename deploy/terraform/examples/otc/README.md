# Open Telekom Cloud

Open Telekom Cloud is operated by T-Systems (Deutsche Telekom) in Germany (`eu-de`), the Netherlands (`eu-nl`) and
Switzerland (`eu-ch2`).

| Layout | What you get |
|---|---|
| `cce` (default) | CCE with three masters over zones (`cce.s2.small`), RBAC, deletion protection; the API reachable only through a trust-listed EIP (`operator_cidrs`) or, with `api_eip = false`, from the VPC only; an autoscaled node pool with KMS-encrypted root and data disks; a `csi-disk-kms` StorageClass; Traefik on an ELB; Let's Encrypt via cert-manager; the chart (`modules/trellis-k8s`) |
| `single` | one ECS running the hardened Compose setup (`modules/trellis-vm-cloudinit`), KMS-encrypted system and data disks |
| `ha` | primary + standby ECS in different zones; an EIP that starts on the primary and `scripts/promote.sh` moves |

All layouts: a VPC with a NAT gateway (SNAT) for egress, a KMS customer master key with rotation, backups to OBS with
versioning, SSE-KMS with that key and a lifecycle rule, written by an IAM user that has no project role at all:
the bucket policy alone lets it read and write objects of the backup bucket (no delete). ECS: a security group with
the default rules removed, only 443/tcp, 443/udp and 80/tcp inbound and HTTPS / HTTP / DNS / NTP outbound; no SSH.

## Quick start

```sh
cp terraform.tfvars.example terraform.tfvars
export OS_ACCESS_KEY=... OS_SECRET_KEY=... OS_PROJECT_NAME=eu-de_trellis OS_DOMAIN_NAME=OTC-EU-DE-000000000010000XXXXX
export TF_VAR_library_tokens='["<token>"]' TF_VAR_metrics_token=... TF_VAR_replica_token="$(openssl rand -hex 32)"
terraform init && terraform apply
terraform output dns_hint        # cce; single / ha: terraform output public_ip
```

## OBS Object Lock (WORM)

OBS supports WORM retention, but the provider has no resource for it. Turn it on once with the OBS API or console
(bucket, "WORM", compliance mode, `backup_retention_days`), after the first apply; versioning is already on.

## State

State holds: the backup user's AK/SK; for `cce` the cluster's client certificate and key; for `single` / `ha` the user
data with the secret environment (library, replica and metrics tokens, the backup AK/SK). For `cce` the Trellis
tokens are written write-only. Reading them from CSMS through an ECS agency would keep them out of user data; this
example does not do that yet.

## Data location and attestations

T-Systems is a German company; `eu-de` is in Germany. Open Telekom Cloud publishes a BSI C5 attestation: check the
provider's current attestation and its scope (docs/DEPLOYMENT.md, "Sovereignty").

## Checks

`terraform test` (tests/otc.tftest.hcl, mock providers): masters over zones and the API trust list, KMS-encrypted node
disks and StorageClass, private versioned bucket with SSE-KMS, a bucket policy for the backup user only and without
delete, key rotation, chart mode and ingress; for `ha`: default security group rules removed and only 80 / 443 in,
KMS-encrypted disks, zones apart, standby role; and that an API EIP without operator networks is refused.
