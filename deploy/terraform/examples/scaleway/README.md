# Scaleway

| Layout | What you get |
|---|---|
| `kapsule` (default) | Kapsule (Cilium) on a private network, an autoscaled, auto-healing pool with `public_ip_disabled`, the API behind an ACL (`operator_cidrs` + Scaleway ranges), Traefik on a Scaleway load balancer, Let's Encrypt via cert-manager, the chart (`modules/trellis-k8s`) |
| `single` | one instance running the hardened Compose setup (`modules/trellis-vm-cloudinit`), an SBS data volume, a flexible IP |
| `ha` | primary + standby instances; the flexible IP starts on the primary and `scripts/promote.sh` moves it |

All layouts: a private network with a public gateway (NAT for egress; its SSH bastion only with
`ssh_bastion = true` and limited to `operator_cidrs`), a Key Manager key, and backups to Object Storage with
versioning, Object Lock (COMPLIANCE, `backup_retention_days`), a lifecycle rule and SSE-KMS with that key, written by
an IAM application that only has object read / write and bucket read permissions. Instances: a stateful security
group that drops inbound traffic except 443/tcp, 443/udp and 80/tcp; no SSH rule at all; deletion protection.

## Quick start

```sh
cp terraform.tfvars.example terraform.tfvars
export SCW_ACCESS_KEY=... SCW_SECRET_KEY=... SCW_DEFAULT_PROJECT_ID=...
export TF_VAR_library_tokens='["<token>"]' TF_VAR_metrics_token=... TF_VAR_replica_token="$(openssl rand -hex 32)"
terraform init && terraform apply
terraform output dns_hint        # kapsule; single / ha: terraform output public_ip
```

Run Terraform with an IAM application whose policy is limited to the project (Kubernetes, Instances, VPC,
Object Storage, Key Manager, IAM applications), not with your personal key.

## Failover (layout `ha`)

`terraform output promote_command`: the script offers to stop the old primary, moves the flexible IP to the
standby with `scw instance ip update`, and tells you to run `sudo /usr/local/sbin/trellis-promote` there.
Terraform ignores later IP moves.

## Keys

- Backups: SSE-KMS with the Key Manager key (customer-managed, yearly rotation). If writes are refused, give the
  backup application's policy the Key Manager permission your organization uses for encryption with that key.
- Instance data volumes: `volume_cmk = true` encrypts them with the same key; Block Storage customer-managed keys are
  in private beta, so it is off by default and the volumes use Scaleway-managed encryption.
- Kapsule volumes (`sbs-default-retain`) use Scaleway-managed encryption.

## State

State holds: the backup application's API secret key; for `kapsule` the cluster's kubeconfig token; for `single` /
`ha` the user data with the secret environment (library, replica and metrics tokens, the backup key). For
`kapsule` the Trellis tokens are written write-only. Scaleway instances have no identity to read Secret Manager
with, hence the user data. Keep state in a private, versioned bucket with SSE (`backend.tf.example`).

## Data location

`fr-par`, `nl-ams`, `pl-waw` and `it-mil` are in the EU; Scaleway is a French company (Iliad group): the US CLOUD
Act does not apply to it directly. Check Scaleway's current certifications (HDS, ISO 27001; SecNumCloud is not
claimed here) in docs/DEPLOYMENT.md, "Sovereignty".

## Checks

`terraform test` (tests/scaleway.tftest.hcl, mock providers): pool without public IPs on the private network, egress
through the gateway without bastion, API ACL, versioned bucket with a COMPLIANCE lock and SSE-KMS, no full-access
permission for backups, chart mode and ingress; for `ha`: inbound dropped except 80 / 443, the flexible IP on the
primary, the data volume mounted, standby role; and that `kapsule` without operator networks is refused.
