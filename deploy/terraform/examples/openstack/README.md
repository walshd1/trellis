# OpenStack and Sovereign Cloud Stack

For any OpenStack cloud with Nova, Neutron, Cinder, Octavia and Swift: Sovereign Cloud Stack (SCS) clouds such as
those of the SCS-compatible providers, OVHcloud Public Cloud instances (`external_network = "Ext-Net"`), or your own.

| Layout | What you get |
|---|---|
| `single` (default) | one server running the hardened Compose setup (`modules/trellis-vm-cloudinit`), a Cinder data volume, a floating IP |
| `ha` | primary + standby in a soft-anti-affinity server group; the floating IP starts on the primary, `scripts/promote.sh` moves it |
| `k3s` | three k3s servers (`modules/k3s-cloudinit`) behind an Octavia load balancer: TCP 443 / 80 to Traefik's node ports 30443 / 30080 |

All layouts: a private network and subnet behind a router, fixed private addresses, a security group with the
default rules removed (443/tcp, 443/udp and 80/tcp in; everything between members; all egress; SSH and the k3s API
only from `admin_cidrs`), and backups to a versioned Swift container through an application credential whose
access rules only allow GET / PUT / HEAD on that container.

## Quick start

```sh
cp terraform.tfvars.example terraform.tfvars
export OS_CLOUD=mycloud                             # clouds.yaml entry with an application credential for the project
export TF_VAR_library_tokens='["<token>"]'
terraform init && terraform apply
terraform output public_ip
```

Layout `k3s`: follow `terraform output next_step` and install the chart with
[`examples/bare-metal`](../bare-metal/README.md) in `kubernetes = "existing"` mode with
`ingress_controller = { service_type = "NodePort", node_ports = { web = 30080, websecure = 30443 } }`.

## Kubernetes on SCS

SCS standardises Kubernetes as a service through Cluster API (the SCS "cluster stacks") and Gardener, not through
Terraform resources of the OpenStack provider. Create the cluster with your provider's KaaS (Cluster API
`Cluster` objects or a Gardener `Shoot`), then install the chart with `examples/bare-metal` in
`kubernetes = "existing"` mode: `modules/trellis-k8s` works on any conformant cluster. The `k3s` layout here is the
self-managed alternative.

## Encryption

- Set `volume_type` to an encrypted Cinder type (LUKS with keys in Barbican; on SCS, a type whose description
  carries `[scs:encrypted]`). The default type of many clouds is not encrypted.
- Swift has no server-side encryption or Object Lock in the OpenStack API: set `backup_crypt_password` so rclone
  encrypts backups before upload, and rely on container versioning for overwrites. If the cloud's object storage is
  Ceph RGW with the S3 API and Object Lock, use an S3 remote instead (`modules/trellis-vm-cloudinit` backup options).

## Failover (layout `ha`)

`terraform output promote_command`: the script offers to stop the old primary, moves the floating IP to the standby's
port and tells you to run `sudo /usr/local/sbin/trellis-promote`. Terraform ignores later moves.

## State

State holds: the application credential's secret, the k3s join token, and the user data with the secret environment
(library and replica tokens, the application credential, the crypt password). Use a private, versioned state
backend (`backend.tf.example`) with keys that only reach it.

## Checks

`terraform test` (tests/openstack.tftest.hcl, mock provider): default rules removed and only 80 / 443 from outside,
encrypted volume type mounted by its virtio id, versioned container, a container-only credential without delete,
Swift backups and no SSH passwords; for `ha`: floating IP on the primary, anti-affinity, standby role; for `k3s`:
three servers behind both listeners, TCP pass-through, SSH only from admin networks and node ports only from the
subnet; and that SSH to 0.0.0.0/0 is refused.
