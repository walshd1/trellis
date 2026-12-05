# Bare metal and existing servers

No cloud provider: Trellis on servers you already run (a rented dedicated server, a box in a rack, a home lab), or
the Helm chart on a Kubernetes cluster you already have. Three modes:

| `kubernetes` | What you get |
|---|---|
| `none` (default) | the hardened Compose setup (`modules/trellis-vm-cloudinit`) as cloud-init files per server; layout `single`, or `ha` (primary + standby with a virtual IP moved by `scripts/promote.sh`) |
| `k3s` | k3s server cloud-configs (`modules/k3s-cloudinit`) for your servers; then run this example again with `existing` |
| `existing` | the chart (`modules/trellis-k8s`) on any conformant cluster: k3s from here or from the Hetzner / OpenStack / Proxmox / XCP-ng examples, Talos, vSphere Kubernetes Service, Gardener, Cluster API, ... |

Two ways to deliver the cloud-init files (`delivery`):

- `files` (default): Terraform writes `out/<server>/user-data` (0600) and `meta-data`; you put them on the server
  (below), bake them into a seed ISO, or hand them to your provisioning system (MAAS, Tinkerbell, Foreman, PXE).
- `ssh`: Terraform also copies them and runs `scripts/apply-cloud-init.sh` on each server through `terraform_data`
  with `remote-exec`, over SSH with your agent's key. The secret environment file (`secrets_file`) is copied from
  your disk first; only its path is in state.

Compose servers get what the VM examples get: Docker Compose with Caddy, the image pinned by digest, keys-only SSH,
root login off, ufw (inbound denied except 443/tcp, 443/udp and 80/tcp from `client_cidrs`, SSH only from
`admin_cidrs`; existing rules are kept), unattended security updates, nightly backups to S3-compatible object
storage, and optionally a separate data disk (`data_device`).

## Prerequisites

- Ubuntu 24.04 LTS installed on each server, reachable over SSH by a user with passwordless sudo (`ssh_user`) if you
  use `delivery = "ssh"`. cloud-init is part of Ubuntu Server; the script installs it if it is missing.
- Terraform >= 1.11 or OpenTofu. Nothing else: no API, no account.
- DNS for `domain`; with `tls_mode = "acme"` ports 80/443 reachable from the internet (router port forward to the
  server or the virtual IP). Internal-only networks: `tls_mode = "internal"` and distribute Caddy's root CA.
- Keys, not passwords: cloud-init switches SSH password login off and creates `trellis-admin` with
  `ssh_public_keys`. Make sure your key works before you apply, and with `host_firewall` set `admin_cidrs`.

## Quick start (Compose, files)

```sh
cp terraform.tfvars.example terraform.tfvars        # edit: domain, image digest, backup
terraform init && terraform apply                   # writes out/single/user-data and meta-data
(umask 077; cat > secrets.env) <<'EOF'
TRELLIS_SYNC_TOKENS=<library token>
RCLONE_CONFIG_BACKUP_ACCESS_KEY_ID=...
RCLONE_CONFIG_BACKUP_SECRET_ACCESS_KEY=...
EOF
scp secrets.env out/single/* scripts/apply-cloud-init.sh admin@server:
ssh admin@server 'sudo install -D -m 600 secrets.env /etc/trellis/secrets.local.env && rm secrets.env &&
  sudo sh apply-cloud-init.sh user-data meta-data'
```

The secret environment never enters the files or the state: by default (`secrets_command`) the server reads
`/etc/trellis/secrets.local.env` before every start. Set `secrets_command = ""` and `library_tokens` only if you
accept the tokens in `out/` and in state.

Fresh install instead of an installed server: boot the Ubuntu cloud image (or the server installer with
`autoinstall`) with a NoCloud seed, `cloud-localds seed.iso out/single/user-data out/single/meta-data`, on a USB
stick or as virtual media through the BMC; copy the secrets file in afterwards and `sudo systemctl start trellis`.

## Over SSH

```hcl
delivery     = "ssh"
ssh_user     = "ubuntu"
hosts        = { single = { address = "198.51.100.10" } }
admin_cidrs  = ["203.0.113.7/32"]                  # your address, or ufw closes SSH behind you
secrets_file = "/home/me/trellis/secrets.env"     # copied to /etc/trellis/secrets.local.env
```

`terraform apply` copies the secrets, the user data and the script, then runs cloud-init once. A change to the
rendered configuration re-runs it on the next apply (`triggers_replace` holds only a hash). If a stage fails when run
on a live system, run `sudo sh apply-cloud-init.sh user-data meta-data --reboot` by hand: cloud-init then runs at
boot.

## Failover (layout `ha`)

Two servers on the same LAN segment, `hosts` for `primary` and `standby`, a free address on that segment as
`virtual_ip` (DNS or the router's port forward points here), `interface` (the NIC that carries it), the same secret
environment on both plus `TRELLIS_SYNC_REPLICA_TOKEN`, and ideally `fence_command` for an out-of-band power-off
(IPMI, Redfish, a switched PDU).

```sh
terraform output promote_command
# scripts/promote.sh --standby trellis-admin@192.0.2.12 --fence 'ipmitool -I lanplus -H bmc-primary -U fence -E chassis power off'
```

`promote.sh` fences the old primary (or, without `fence_command`, releases the address and stops the service over
SSH, asking you to confirm when it does not answer), then runs `trellis-vip up` (duplicate address detection: it
refuses while another host answers for the address) and `trellis-promote` on the standby. The address stays only with
its owner: a fenced primary that boots again does not take it back. The same script serves the Proxmox VE, XCP-ng and
vSphere examples with their own fence commands. Rebuild the old primary later as the new standby
(docs/OPERATIONS.md, "Promote runbook"). keepalived (VRRP) can move the address automatically, but then it moves
without a promotion: keep it manual unless you also automate promote and fencing.

## k3s on your servers, then the chart

```hcl
kubernetes = "k3s"
hosts      = { "k3s-1" = { address = "192.0.2.21" }, "k3s-2" = { address = "192.0.2.22" }, "k3s-3" = { address = "192.0.2.23" } }
# TF_VAR_k3s_token="$(openssl rand -hex 32)"
```

Apply (files or SSH), wait for the nodes, fetch the kubeconfig (`terraform output k3s_kubeconfig`), then in a
separate state (a copy of this directory or another workspace) apply with `kubernetes = "existing"`:

```hcl
kubernetes         = "existing"
kubeconfig_path    = "./k3s.yaml"
domain             = "sync.example.com"
image_digest       = "sha256:<digest of the release>"
ingress_controller = { install = true, service_type = "NodePort", node_ports = { web = 30080, websecure = 30443 } }
cluster_issuer     = { create = true, acme_email = "ops@example.com" }
storage_class      = "longhorn-encrypted"           # k3s default local-path is node-local and unencrypted
# TF_VAR_chart_library_tokens='["<token>"]' TF_VAR_chart_metrics_token=...   (ephemeral: never in state)
```

Forward 80 / 443 to the node ports on any node (or put a TCP load balancer / MetalLB in front). Talos: create the
cluster with the `siderolabs/talos` provider or `talosctl`, then use `existing` the same way.

## Backups

Compose: nightly `trellis-sync-server backup` + `verify` on the ready primary, then `rclone copy --immutable` to the
S3 bucket in `backup` (MinIO, Ceph RGW or Garage on another machine or site, or an EU provider off-site; versioning
and Object Lock on). The keys come from the secret environment (`RCLONE_CONFIG_BACKUP_*`); `encrypt = true` adds
rclone crypt (`RCLONE_CONFIG_BACKUPCRYPT_PASSWORD`, obscured). Chart: `chart_backup` with
`chart_backup_credentials` (ephemeral). A copy on the same server is not a backup.

## State

`files` / `ssh` with the default `secrets_command`: state holds the rendered user data without secrets, and the k3s
token in `k3s` mode. `existing`: the chart's tokens are ephemeral and write-only and never reach state. Keep state
private anyway: `backend.tf.example` has PostgreSQL and S3-compatible (MinIO) backends. `out/` is git-ignored.

## Checks

`terraform test` (tests/bare_metal.tftest.hcl, mock providers, no file written): single server files with 0600
user data and NoCloud meta-data, secrets from the server's file, ufw, encrypted backups, nothing applied over SSH;
`ha` over SSH (plan only): secrets and cloud-config applied to both servers, virtual IP on the primary, a promote
command that fences out of band; `k3s`: three cloud-configs joining the first; `existing`: the chart with Traefik
for the domain; and refusals of SSH delivery behind ufw without `admin_cidrs` and of `ha` without a virtual IP.
