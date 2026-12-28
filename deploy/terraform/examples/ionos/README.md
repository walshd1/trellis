# IONOS Cloud

| Layout | What you get |
|---|---|
| `k8s` (default) | Managed Kubernetes as a **private** cluster: nodes on a private LAN of the data center, outbound through a reserved NAT gateway IP, the API limited to `operator_cidrs`, an autoscaled node pool, Traefik on a load balancer, Let's Encrypt via cert-manager, the chart (`modules/trellis-k8s`) |
| `single` | one server running the hardened Compose setup (`modules/trellis-vm-cloudinit`) with an SSD data volume |
| `ha` | primary (zone 1) + standby (zone 2) sharing a service IP through IP failover; `scripts/promote.sh` moves it |

All layouts: a virtual data center in `location`, backups to IONOS Object Storage with versioning, Object Lock
(COMPLIANCE, `backup_retention_days`), SSE, public access blocked and a lifecycle rule. Servers: the ingress
firewall is active on the public NIC and drops everything except 443/tcp, 443/udp and 80/tcp; a second NIC on a
private LAN carries replication; no SSH (use the remote console).

## Quick start

```sh
cp terraform.tfvars.example terraform.tfvars
export IONOS_TOKEN=... IONOS_S3_ACCESS_KEY=... IONOS_S3_SECRET_KEY=...      # Terraform's own user
export TF_VAR_backup_access_key=... TF_VAR_backup_secret_key=...             # the backup user's keys
export TF_VAR_library_tokens='["<token>"]' TF_VAR_metrics_token=... TF_VAR_replica_token="$(openssl rand -hex 32)"
terraform init && terraform apply
terraform output dns_hint        # k8s; single / ha: terraform output public_ip
```

### Backup credentials

IONOS Object Storage keys belong to a user. Create a dedicated user (DCD, User Manager) with no data center rights,
generate an Object Storage key for it, and grant it only this bucket with a bucket policy (its canonical user id),
for example `s3:PutObject`, `s3:GetObject`, `s3:ListBucket` on `arn:aws:s3:::<bucket>` and `<bucket>/*`. Pass its keys
as `backup_access_key` / `backup_secret_key`.

## Keys

Block storage and Object Storage are encrypted at rest with IONOS-managed keys; there is no customer-managed key
option in the provider today. The sync server's library data is end-to-end encrypted by the clients
(docs/SECURITY-MODEL.md).

## State

State holds: the cluster-admin token and CA (k8s, read through a data source); for `single` / `ha` the user data with
the secret environment (library, replica and metrics tokens, the backup keys). For `k8s` the Trellis tokens and the
backup keys are written write-only and stay out of state.

## Data location and attestations

IONOS SE is a German company; `de/fra`, `de/txl` and `de/fra/2` are in Germany. IONOS publishes a BSI C5 attestation
for IONOS Cloud: check the provider's current attestation and its scope (docs/DEPLOYMENT.md, "Sovereignty").

## Checks

`terraform test` (tests/ionos.tftest.hcl, mock providers): private cluster behind the NAT IP, API allow list,
private node LAN, versioned COMPLIANCE-locked bucket, public access blocked, chart mode and ingress; for `ha`: the
ingress firewall with only 80 / 443, the service IP on both NICs with failover, zones apart, standby role; and that
`k8s` without operator networks is refused.
