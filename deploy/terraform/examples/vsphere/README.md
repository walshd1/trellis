# VMware vSphere

Trellis on vSphere (vCenter 7 / 8) with the [hashicorp/vsphere](https://registry.terraform.io/providers/hashicorp/vsphere)
provider. VMs are cloned from an Ubuntu 24.04 cloud-image template and configured by cloud-init through the VMware
guestinfo datasource (`guestinfo.metadata` carries the host name and network config, `guestinfo.userdata` the
cloud-config).

| Layout | What you get |
|---|---|
| `single` (default) | one VM running the hardened Compose setup (`modules/trellis-vm-cloudinit`) with a separate data disk |
| `ha` | primary + standby kept on different ESXi hosts by a mandatory DRS anti-affinity rule; a virtual IP starts on the primary, `promote.sh` powers the primary off through vCenter and moves the address |

Both: the data disk (`disk1`, unit 1 on the first SCSI controller, `/dev/sdb`; ext4 mounted `noexec,nosuid,nodev`
at `/var/lib/trellis`), optional encryption through a VM storage policy, ufw (inbound denied except 443/tcp,
443/udp and 80/tcp from `client_cidrs`, SSH only from `admin_cidrs`), keys-only SSH, unattended security updates,
open-vm-tools and nightly backups to S3-compatible object storage.

Kubernetes on vSphere: create the cluster with vSphere Kubernetes Service (VKS, formerly Tanzu) or your Cluster API
provider, then install the chart with [`examples/bare-metal`](../bare-metal/README.md) in
`kubernetes = "existing"` mode (`modules/trellis-k8s` works on any conformant cluster; use the vSphere CSI
StorageClass with an encryption policy as `storage_class`).

## Prerequisites

- vCenter 7.0 U3 or newer with DRS (for `ha`), Terraform >= 1.11 or OpenTofu, `govc` for the failover script.
- A dedicated vCenter account with a role limited to the target cluster, datastore, network and folder: virtual
  machine inventory / provisioning (clone, customize) / configuration / interaction (power), datastore allocate
  space, network assign, resource assign to pool, and cluster modify for the anti-affinity rule.
  `export TF_VAR_vsphere_user=... TF_VAR_vsphere_password=...`.
- For encrypted disks: a key provider (native or KMS) and a VM Encryption storage policy (`storage_policy`).
- DNS for `domain`; for `tls_mode = "acme"` ports 80/443 reachable from the internet.

## Template

Import the Ubuntu 24.04 cloud image OVA (`https://cloud-images.ubuntu.com/releases/noble/`, checked against
`SHA256SUMS`), remove its vApp options (otherwise cloud-init reads the OVF environment instead of guestinfo), set
the boot disk to at least `disk_gb`, and convert the VM to a template named as in `template`. `firmware` must match
the template (`bios` for the stock OVA). The NIC is VMXNET3 (`ens192` inside Ubuntu; set `interface` otherwise).
Terraform ignores later template and guestinfo changes, so neither rebuilds a running server.

## Quick start

```sh
cp terraform.tfvars.example terraform.tfvars        # edit: vCenter objects, addresses, domain, image digest
export TF_VAR_vsphere_user=terraform@vsphere.local TF_VAR_vsphere_password=...
export TF_VAR_library_tokens='["<token>"]' TF_VAR_backup_access_key=... TF_VAR_backup_secret_key=...
terraform init && terraform apply
terraform output public_address                     # point the domain's A record here
```

## Failover (layout `ha`)

Set `addresses` for `primary` and `standby`, `virtual_ip` (DNS points here), `admin_cidrs` and `ssh_public_keys`.

```sh
export GOVC_URL=https://vcenter.example.internal GOVC_USERNAME=... GOVC_PASSWORD=...
terraform output promote_command
# ../bare-metal/scripts/promote.sh --standby trellis-admin@192.0.2.12 --fence 'govc vm.power -off -force -dc=dc1 trellis-primary'
```

The script powers the old primary off (fencing; vSphere HA does not restart a VM powered off by a user), takes the
virtual IP on the standby (`trellis-vip up`, refused while the old address still answers) and runs
`trellis-promote`. If the primary's host failed, vSphere HA may restart the old primary elsewhere: it will not take
the address back (`trellis-vip` checks for a duplicate first), and `TRELLIS_SYNC_PEER` makes it fence itself
(docs/OPERATIONS.md, "Fencing and split brain"). Rebuild it later as the new standby.

## Backups

Nightly `trellis-sync-server backup` + `verify` on the ready primary, then `rclone copy --immutable` to the S3 bucket
in `backup` (MinIO, Ceph RGW, an S3-compatible appliance, or an EU provider's object storage off-site) with
versioning and Object Lock on. Set `backup_crypt_password` to encrypt before upload unless the storage encrypts with
keys you hold. VM image backups (Veeam and similar) are a second layer, not a replacement.

## Secrets

`secrets_command` is preferred (an OpenBao / Vault agent, `sops -d`, or `cat /etc/trellis/secrets.local.env` for a
file you copy in). Without it the tokens and keys are in `guestinfo.userdata`, which vCenter administrators and
anyone with the VM's advanced settings can read, and in state.

## State

State holds the guestinfo user data (with the secret environment unless `secrets_command` is set). The vCenter
password is a provider argument and is not stored. Keep the state in a private backend you run
(`backend.tf.example`), encrypted and versioned.

## Checks

`terraform test` (tests/vsphere.tftest.hcl, mock provider): clone from the template, boot disk grown to `disk_gb`,
data disk on unit 1 used as `/dev/sdb`, user data and static network config through guestinfo, ufw and no SSH
passwords, S3 backups; `ha`: mandatory anti-affinity rule over both VMs, the encryption storage policy on every
disk, the virtual IP on the primary only, no secret in guestinfo with `secrets_command`, the govc fence command;
and refusals of the `k3s` layout and SSH to 0.0.0.0/0.
