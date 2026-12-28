# XCP-ng (Xen Orchestra)

Trellis on an XCP-ng pool through Xen Orchestra with the
[vatesfr/xenorchestra](https://registry.terraform.io/providers/vatesfr/xenorchestra) provider. VMs are cloned from
a cloud-init ready Ubuntu 24.04 template; XO hands them the cloud-config and a network config on a config drive,
which is removed after the first boot.

| Layout | What you get |
|---|---|
| `single` (default) | one VM running the hardened Compose setup (`modules/trellis-vm-cloudinit`) with a separate data VDI |
| `ha` | primary + standby (on different hosts with `affinity_host_ids`); a virtual IP starts on the primary, `promote.sh` force-stops the primary through XO and moves the address |
| `k3s` | three k3s server VMs (`modules/k3s-cloudinit`); install the chart with [`examples/bare-metal`](../bare-metal/README.md) |

Compose VMs: the data VDI (`/dev/xvdb`, ext4, mounted `noexec,nosuid,nodev` at `/var/lib/trellis`), ufw (inbound
denied except 443/tcp, 443/udp and 80/tcp from `client_cidrs`, SSH only from `admin_cidrs`), keys-only SSH,
unattended security updates, the Xen guest utilities, nightly backups to S3-compatible object storage, and the
`destroy` operation blocked in XO.

## Prerequisites

- XCP-ng 8.2 / 8.3 with Xen Orchestra (XOA or built from sources) reachable from where Terraform runs; Terraform
  >= 1.11 or OpenTofu.
- A dedicated XO user with access to the pool, the template, the network and the SR (an ACL or resource set), and an
  authentication token for it: `export XOA_TOKEN=...` (or `XOA_USER` / `XOA_PASSWORD`).
- A cloud-init ready template (below), a shared SR if you want live migration, and DNS for `domain`; for
  `tls_mode = "acme"` ports 80/443 reachable from the internet.

## Template

Import the Ubuntu 24.04 cloud image (the `.ova` or `.vhd` from `https://cloud-images.ubuntu.com/releases/noble/`,
checked against `SHA256SUMS`) as a VM in XO, keep it powered off, and convert it to a template named as in
`template`. XO's hub templates with cloud-init support work as well. The VM network interface inside Ubuntu is `enX0`
(set `interface` if yours differs: the static address and the virtual IP use it). Terraform ignores later template
changes, so a new template never rebuilds a running server.

## Quick start

```sh
cp terraform.tfvars.example terraform.tfvars        # edit: pool, SR, addresses, domain, image digest
export XOA_TOKEN=...
export TF_VAR_library_tokens='["<token>"]' TF_VAR_backup_access_key=... TF_VAR_backup_secret_key=...
terraform init && terraform apply
terraform output public_address                     # point the domain's A record here
```

## Failover (layout `ha`)

Set `addresses` for `primary` and `standby`, `virtual_ip` (DNS points here), two `affinity_host_ids`, `admin_cidrs`
and `ssh_public_keys`.

```sh
terraform output promote_command
# ../bare-metal/scripts/promote.sh --standby trellis-admin@192.0.2.12 --fence 'xo-cli vm.stop id=<uuid> force=true'
```

`xo-cli` must be registered against your XO (`xo-cli register https://xo.example.internal <user>`). The script
force-stops the old primary (fencing), takes the virtual IP on the standby (`trellis-vip up`, refused while the old
address still answers) and runs `trellis-promote`. A fenced primary that boots again does not take the address back.
Do not let XO's HA restart policy (`high_availability`) bring the old primary back while the standby is promoted.
Rebuild the old primary later as the new standby (docs/OPERATIONS.md, "Promote runbook").

## Layout `k3s`

Three server VMs with static addresses (`addresses` for `k3s-1..3`). Install the chart with
[`examples/bare-metal`](../bare-metal/README.md) in `kubernetes = "existing"` mode with
`ingress_controller = { install = true, service_type = "NodePort", node_ports = { web = 30080, websecure = 30443 } }`
and forward 80 / 443 from your router or load balancer to the node ports, or install MetalLB (L2) and keep
`service_type = "LoadBalancer"`. The k3s VMs get no host firewall here: keep them on a network segment that only
your load balancer and administrators reach.

## Backups

Nightly `trellis-sync-server backup` + `verify` on the ready primary, then `rclone copy --immutable` to the S3 bucket
in `backup` (MinIO, Ceph RGW, Garage, or an EU provider's object storage off-site) with versioning and Object Lock on.
Set `backup_crypt_password` to encrypt before upload unless the storage encrypts with keys you hold. XO's VM backups
(delta or continuous replication) are a useful second layer, not a replacement: restore drills use
`trellis-sync-server restore` (docs/OPERATIONS.md, "Backups").

## Secrets

`secrets_command` is preferred: it runs on the VM before every start and prints the secret environment (an OpenBao /
Vault agent, `sops -d`, or `cat /etc/trellis/secrets.local.env` for a file you copy in over SSH). Without it the
tokens and keys are part of the cloud-config: XO keeps it with the VM, the config drive has it until the first boot
ends, and the state has it.

## State

State holds the cloud-config (with the secret environment unless `secrets_command` is set) and the k3s token. Keep it
in a private backend you run (see `backend.tf.example`: S3-compatible with lock files, or PostgreSQL), encrypted
and versioned.

## Checks

`terraform test` (tests/xcp_ng.tftest.hcl, mock provider): single VM from the template with boot and data VDIs, the
data device and config-drive removal, static network config, ufw default deny without an SSH rule, `destroy`
blocked, S3 backups; `ha`: different affinity hosts, virtual IP on the primary on `enX0`, a promote command that
force-stops the primary's UUID; `k3s`: three servers without data disks joining the first; DHCP without an address;
and that SSH to 0.0.0.0/0 is refused.
