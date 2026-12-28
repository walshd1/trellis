# Hetzner Cloud

Three layouts, chosen with `layout`:

| Layout | What you get | Rough monthly cost (check current prices) |
|---|---|---|
| `single` | one server running the hardened Compose setup (`modules/trellis-vm-cloudinit`), a volume for the data | 1 small server + volume |
| `ha` | primary + warm standby, a floating IP that `scripts/promote.sh` moves on failover | 2 servers + 2 volumes + floating IP |
| `k3s` | three k3s servers (embedded etcd, secrets encryption) behind an `lb11` TCP load balancer | 3 servers + load balancer |

Common to all: a private network (replication and k3s traffic stay on it), a placement group spreading servers
over hosts, a firewall that drops every inbound packet except 443/tcp, 443/udp and 80/tcp (ACME and the redirect),
delete and rebuild protection, and no SSH unless you list `admin_cidrs` (the Hetzner web console works without it).

## Quick start

```sh
cp terraform.tfvars.example terraform.tfvars        # edit: domain, image digest, layout
export HCLOUD_TOKEN=...                             # read & write token of this project only
export TF_VAR_library_tokens='["<token>"]' TF_VAR_backup_access_key=... TF_VAR_backup_secret_key=...
terraform init && terraform apply
terraform output public_ip                          # point the domain's A record here
```

Layout `k3s`: after the apply, follow `terraform output next_step`: copy the kubeconfig from the first server and
install the chart with [`examples/bare-metal`](../bare-metal/README.md) in `kubernetes = "existing"` mode
(`ingress_controller.service_type = "NodePort"` with node ports 30080 / 30443: the load balancer forwards TCP 80 /
443 to them, so TLS ends inside the cluster).

## Failover (layout `ha`)

```sh
terraform output promote_command                    # scripts/promote.sh <floating-ip-id> <standby>
```

The script offers to power off the old primary (split brain protection), assigns the floating IP to the standby,
and tells you to run `sudo /usr/local/sbin/trellis-promote` on it. Both servers configure the floating IP on `eth0`
at first boot, so it works wherever it is assigned. Terraform ignores later moves (`ignore_changes`).

## Backups

Nightly `trellis-sync-server backup`, then rclone to Hetzner Object Storage (S3). Create the bucket once with the S3
API, with versioning and Object Lock (Object Storage is not managed by the hcloud provider):

```sh
aws --endpoint-url https://fsn1.your-objectstorage.com s3api create-bucket --bucket trellis-backups --object-lock-enabled-for-bucket
aws --endpoint-url https://fsn1.your-objectstorage.com s3api put-object-lock-configuration --bucket trellis-backups \
  --object-lock-configuration '{"ObjectLockEnabled":"Enabled","Rule":{"DefaultRetention":{"Mode":"COMPLIANCE","Days":30}}}'
aws --endpoint-url https://fsn1.your-objectstorage.com s3api put-bucket-lifecycle-configuration --bucket trellis-backups \
  --lifecycle-configuration '{"Rules":[{"ID":"expire","Status":"Enabled","Filter":{"Prefix":""},"NoncurrentVersionExpiration":{"NoncurrentDays":31}}]}'
```

Object Storage has no customer-managed keys: set `backup_crypt_password` (an `rclone obscure`d password) so rclone
encrypts backups before upload, and keep the clear password somewhere safe.

## State

Hetzner has no secret manager and no instance identity, so the secret environment (library tokens, replica token,
Object Storage keys, crypt password) travels in the servers' user data, and user data is stored in state; the k3s
join token too. Treat the state as secret: a private, versioned bucket (`backend.tf.example`) with keys that only
reach it, or a local encrypted disk. Rotate the tokens if the state leaks.

## Data location

`fsn1`, `nbg1` (Germany) and `hel1` (Finland) keep data in the EU. Hetzner Online GmbH is a German company
(docs/DEPLOYMENT.md, "Sovereignty").

## Checks

`terraform test` (tests/hetzner.tftest.hcl, mock provider) asserts: only 80/443 open by default, servers on the
private network, no SSH passwords, the data volume mounted, deletion protection, the floating IP on the primary,
the standby role, encrypted backups, TCP pass-through to Traefik's node port, SSH limited to admin networks, and that
SSH to 0.0.0.0/0 is refused.
