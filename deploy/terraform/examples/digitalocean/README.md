# DigitalOcean

| Layout | What you get |
|---|---|
| `doks` (default) | DOKS with an HA control plane behind a control-plane firewall (`operator_cidrs`), an autoscaled node pool in the VPC, Traefik on a DigitalOcean load balancer, Let's Encrypt via cert-manager, the chart (`modules/trellis-k8s`, mode `single` / `ha` / `cluster`) |
| `single` | one Droplet running the hardened Compose setup (`modules/trellis-vm-cloudinit`) with a data volume |
| `ha` | primary + standby Droplets; a reserved IP that `scripts/promote.sh` moves on failover |

All layouts: a VPC, backups to a private, versioned Spaces bucket with a lifecycle rule, through a Spaces key
granted `readwrite` on that bucket only. Droplets: a cloud firewall that drops inbound traffic except 443/tcp,
443/udp, 80/tcp and the VPC; no SSH unless you set `ssh_keys` and `operator_cidrs`; the Droplet agent off (use the
Recovery Console).

## Quick start

```sh
cp terraform.tfvars.example terraform.tfvars
export DIGITALOCEAN_TOKEN=... SPACES_ACCESS_KEY_ID=... SPACES_SECRET_ACCESS_KEY=...
export TF_VAR_library_tokens='["<token>"]' TF_VAR_metrics_token=... TF_VAR_replica_token="$(openssl rand -hex 32)"
terraform init && terraform apply
terraform output dns_hint        # doks; single / ha: terraform output public_ip
```

Use a custom-scoped API token (droplet, kubernetes, vpc, firewall, reserved_ip, block_storage, spaces_key, load_balancer)
rather than a full-access token.

## Failover (layout `ha`)

`terraform output promote_command` runs `scripts/promote.sh <reserved-ip> <standby-id>`: it offers to power off the
old primary, assigns the reserved IP to the standby and tells you to run `sudo /usr/local/sbin/trellis-promote`.

## Limits

- **No customer-managed keys.** Volumes and Spaces are encrypted at rest with DigitalOcean's keys. Set
  `backup_crypt_password` (single / ha) to encrypt backups client-side.
- **No Object Lock on Spaces** today: versioning plus the noncurrent-version window protect against overwrites, and
  the Spaces key cannot delete other buckets, but a stolen key can delete objects in its bucket. Copy backups to a
  second provider with Object Lock if ransomware-proof backups matter.
- **US jurisdiction.** DigitalOcean is a US company: data in `fra1` / `ams3` stays in the EU, but the CLOUD Act
  applies (docs/DEPLOYMENT.md, "Sovereignty").

## Provider version

The brief named `digitalocean` v1.23.0. That tag is a 2018 release of the old v1 line: it has no DOKS
control-plane firewall, no Spaces keys and no reserved IPs. This example pins a current 2.x release instead.
`terraform init` downloads it from the registry; for the offline validation here it was built from source
(docs: deploy/terraform/README.md).

## State

State holds: the Spaces key's secret; for `doks` the cluster's kubeconfig token (short-lived); for `single` / `ha`
the user data with the secret environment (library, replica and metrics tokens, the Spaces key, the crypt password).
For `doks` the Trellis tokens are written write-only and stay out of state. Use a private, versioned state bucket
(`backend.tf.example`).

## Checks

`terraform test` (tests/digitalocean.tftest.hcl, mock providers): HA control plane behind the firewall, cluster in the
VPC, private versioned bucket with a lifecycle, a bucket-scoped key, chart mode and ingress class; for `ha`: Droplets
in the VPC, no SSH without keys, the reserved IP on the primary, standby role, no SSH passwords; refusals of `doks`
without operator networks and of 0.0.0.0/0.
