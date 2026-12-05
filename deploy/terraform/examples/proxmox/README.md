# Proxmox VE

Trellis on your own Proxmox VE cluster with the [bpg/proxmox](https://registry.terraform.io/providers/bpg/proxmox)
provider. VMs boot the Ubuntu 24.04 LTS cloud image (downloaded once per node, or cloned from a cloud-init template)
and are configured by cloud-init snippets.

| Layout | What you get |
|---|---|
| `single` (default) | one VM running the hardened Compose setup (`modules/trellis-vm-cloudinit`) with a separate data disk |
| `ha` | primary + standby on two different nodes; a virtual IP starts on the primary, `promote.sh` fences the primary with `qm stop` and moves the address |
| `k3s` | three k3s server VMs (`modules/k3s-cloudinit`), one per node; install the chart with [`examples/bare-metal`](../bare-metal/README.md) |

Compose VMs: data disk on `scsi1` (formatted ext4 on first boot, mounted `noexec,nosuid,nodev` at
`/var/lib/trellis`), the Proxmox VE firewall in front (input policy DROP; 443/tcp, 443/udp and 80/tcp from
`client_cidrs`; SSH only from `admin_cidrs`), qemu-guest-agent, keys-only SSH, unattended security updates, and
nightly backups to S3-compatible object storage. VMs carry the Proxmox VE protection flag.

## Prerequisites

- Proxmox VE 8 or 9, Terraform >= 1.11 (or OpenTofu), an SSH agent with a key for `proxmox_ssh_username` on every
  node (the provider uploads snippets over SSH).
- A file datastore with the `snippets` content type: `pvesm set local --content iso,vztmpl,backup,snippets`.
- An API token, not a password: create a user `terraform@pve`, a role with `Datastore.AllocateSpace`,
  `Datastore.AllocateTemplate`, `Datastore.Audit`, `Sys.Audit`, `Sys.Modify` (downloads), `SDN.Use`, `VM.Allocate`,
  `VM.Audit`, `VM.Clone`, `VM.Config.*`, `VM.PowerMgmt` and the guest agent privilege of your version, and a token
  with privilege separation off (or the role granted to the token too). Check the provider documentation for the
  exact list of your Proxmox VE version.
- The datacenter firewall enabled (Datacenter → Firewall → Options), otherwise the per-VM firewall objects exist but
  do nothing. Check the node rules first so you do not lock yourself out of the web UI.
- DNS for `domain` pointing at the VM (or the virtual IP), and for `tls_mode = "acme"` ports 80/443 reachable from
  the internet (port forwarding on your router). Internal-only: `tls_mode = "internal"` and distribute Caddy's root.

## Quick start

```sh
cp terraform.tfvars.example terraform.tfvars        # edit: nodes, datastore, addresses, domain, image digest
export PROXMOX_VE_API_TOKEN='terraform@pve!trellis=<uuid>'
eval "$(ssh-agent)" && ssh-add ~/.ssh/pve
export TF_VAR_library_tokens='["<token>"]' TF_VAR_backup_access_key=... TF_VAR_backup_secret_key=...
terraform init && terraform apply
terraform output public_address                     # point the domain's A record here
```

## Template

Instead of downloading the image per node, clone a template (`template_vm_id`, and `template_node` if it lives on
another node). A minimal one:

```sh
qm create 9000 --name ubuntu-2404-cloudinit --memory 2048 --net0 virtio,bridge=vmbr0 --scsihw virtio-scsi-single
qm set 9000 --scsi0 local-zfs:0,import-from=/var/lib/vz/template/iso/noble-server-cloudimg-amd64.img
qm set 9000 --ide2 local-zfs:cloudinit --boot order=scsi0 --serial0 socket --vga serial0
qm template 9000
```

Pin the image: download a dated release (`https://cloud-images.ubuntu.com/releases/noble/release-YYYYMMDD/`) and
check it against that directory's `SHA256SUMS`; for downloads set `cloud_image_url` and `cloud_image_checksum`.
Terraform ignores later changes of the image or template, so a newer one never rebuilds a running server.

## Failover (layout `ha`)

Set `addresses` for `primary` and `standby`, `virtual_ip` (DNS points here), `admin_cidrs` and `ssh_public_keys`
(the script reaches the standby over SSH), and on both halves the same tokens.

```sh
terraform output promote_command
# ../bare-metal/scripts/promote.sh --standby trellis-admin@192.0.2.12 --fence 'ssh root@pve1 qm stop 4100'
```

The script stops the primary's VM through Proxmox VE (fencing), takes the virtual IP on the standby
(`trellis-vip up`, which refuses while another host still answers for the address) and runs `trellis-promote`.
`trellis-vip` keeps the address only on the host that owns it: a fenced primary that boots again does not take it
back. Later rebuild the old primary as the new standby (docs/OPERATIONS.md, "Promote runbook"): swap the
`addresses` of `primary` and `standby` and run `terraform apply -replace='proxmox_virtual_environment_vm.vm["standby"]'`
after clearing its protection flag, or re-seed it by hand with `trellis-sync-server standby --from https://<domain>`.

Do not use Proxmox VE HA (`ha-manager`) to restart the primary elsewhere while the standby is promoted: that is
exactly the split brain the fencing step prevents. Proxmox VE HA is fine for `single` (with shared storage).

## Layout `k3s`

Three server VMs with static addresses (`addresses` for `k3s-1..3`). There is no cloud load balancer: install the
chart with [`examples/bare-metal`](../bare-metal/README.md) in `kubernetes = "existing"` mode with
`ingress_controller = { install = true, service_type = "NodePort", node_ports = { web = 30080, websecure = 30443 } }`
and forward 80 / 443 from your router or load balancer to the node ports; or install MetalLB (L2) and keep
`service_type = "LoadBalancer"`. Back up the chart's volumes with its backup CronJob (same S3 target).

## Backups

Nightly `trellis-sync-server backup` + `verify` on the ready primary, then `rclone copy --immutable` to the S3 bucket
in `backup`: MinIO, Ceph RGW or Garage on another host or site, or an EU provider's object storage off-site. Turn on
versioning and Object Lock on the bucket, and set `backup_crypt_password` to encrypt before upload unless the
storage encrypts with keys you hold. Proxmox Backup Server snapshots of the VMs (with the guest agent freezing the
file system) are a good second layer for fast restores, not a replacement: restore drills use
`trellis-sync-server restore` (docs/OPERATIONS.md, "Backups").

## Secrets

`secrets_command` is preferred: it runs on the VM before every start and prints the secret environment, for
example from an OpenBao / Vault agent, `sops -d`, or `cat /etc/trellis/secrets.local.env` for a file you copy in
over SSH (`install -m 600`). Nothing secret then reaches the snippet, the cloud-init drive or Terraform state.
Without it, the tokens and keys are written into the user data: the snippet file on the node (readable by node
administrators), the VM's cloud-init drive, and the state.

## State

State holds the user data (with the secret environment unless `secrets_command` is set) and the k3s token. Keep it in
a private backend you run (`backend.tf.example`: MinIO / Ceph S3 with lock files, or PostgreSQL), encrypted and
versioned, and never commit `terraform.tfvars`.

## Checks

`terraform test` (tests/proxmox.tftest.hcl, mock provider): single VM from the downloaded image with the data disk
on `scsi1`, user data from the snippet, static address, firewall DROP policy with only 80 / 443 open, S3 backups and
no SSH passwords; `ha`: different nodes, virtual IP on the primary only, no secret in the snippet with
`secrets_command`, SSH only from admin networks, the promote command fencing the right VM id; `k3s`: three clones of
the template, one per node, joining the first; and refusals for a missing virtual IP and SSH to 0.0.0.0/0.
