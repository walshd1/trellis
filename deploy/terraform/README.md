# deploy/terraform

Terraform (or OpenTofu) for running the Trellis sync server on a cloud, a hypervisor or your own servers. Every
example deploys the same two building blocks, so the security baseline does not depend on where you run it:

| Module | What it does |
|---|---|
| [`modules/trellis-vm-cloudinit`](modules/trellis-vm-cloudinit/README.md) | cloud-init for a VM or server running the hardened Docker Compose setup (sync server pinned by digest + Caddy for TLS), roles `single` / `primary` / `standby`, nightly backups with rclone, keys-only SSH, unattended updates; for on-prem targets also ufw and a virtual IP for the HA pair |
| [`modules/trellis-k8s`](modules/trellis-k8s/README.md) | the Helm chart (`deploy/helm/trellis`, modes `single` / `ha` / `cluster`) on any cluster: restricted namespace, write-only Secret, optional Traefik, cert-manager and ClusterIssuer, backup CronJob |
| `modules/k3s-cloudinit` | cloud-init for a k3s server or agent (pinned release, Secrets encrypted at rest, keys-only SSH) where no managed Kubernetes exists |

Nothing here runs by itself in CI against a real account: every module and example has a `terraform test` suite with
mock providers (below).

## Provider matrix

"Managed k8s" means the provider runs the control plane; "VM" means the Compose setup on one server or an HA pair
(primary + warm standby, promoted by hand with the example's `scripts/promote.sh`, docs/OPERATIONS.md). Cost notes
are relative and leave out traffic and storage; check the provider's calculator before you decide.

| Example | Kind | What it creates | Data location / sovereignty | Rough cost |
|---|---|---|---|---|
| [`aws-eks`](examples/aws-eks) | managed k8s | VPC with private nodes, EKS, KMS for Secrets and gp3 volumes, IRSA, ALB + ACM, S3 backups with Object Lock | any AWS region (EU regions; AWS European Sovereign Cloud where offered); US company | highest: control-plane fee + NAT + ALB + nodes |
| [`aws-vm`](examples/aws-vm) | VM | EC2 single / HA pair in two AZs, Elastic IP moved on promote, SSM instead of SSH, Secrets Manager, KMS-encrypted EBS, S3 backups | any AWS region; US company | low to medium: one or two small instances, no NAT needed |
| [`gcp-gke`](examples/gcp-gke) | managed k8s | private regional GKE, Dataplane V2, Workload Identity, CMEK everywhere, Google LB with managed certificate, GCS backups | any Google Cloud region (EU regions; sovereign partner offerings where available); US company | high: regional cluster fee + LB + nodes |
| [`gcp-vm`](examples/gcp-vm) | VM | Compute Engine single / HA pair in two zones, static IP moved on promote, IAP + OS Login only, Shielded VM, CMEK disks, Secret Manager, GCS backups | any region; US company | low to medium |
| [`azure-aks`](examples/azure-aks) | managed k8s | AKS with Entra ID RBAC, workload identity, Cilium, Key Vault KMS for etcd, CMK disks, managed NGINX ingress, Blob backups with immutability | any Azure region (EU Data Boundary); US company | high |
| [`azure-vm`](examples/azure-vm) | VM | Azure VMs single / HA pair in two zones, managed identity, Key Vault secrets, CMK disks, deny-by-default NSG, Trusted Launch, Blob backups | any region; US company | low to medium |
| [`hetzner`](examples/hetzner/README.md) | VM or k3s | servers on a private network, firewall, volumes, floating IP for HA, or three k3s servers behind a load balancer; Object Storage backups | Germany / Finland (EU), also US / Singapore; German company | lowest of the clouds |
| [`ovh`](examples/ovh/README.md) | managed k8s | Managed Kubernetes on a vRack private network, private nodes, Octavia LB, Object Storage backups with Object Lock | France and other EU regions; French company (SecNumCloud only on qualified offerings) | low to medium: the standard plan bills the control plane; plus nodes and LB |
| [`digitalocean`](examples/digitalocean/README.md) | managed k8s or VM | DOKS with HA control plane, or Droplets single / HA with a reserved IP; Spaces backups | Frankfurt / Amsterdam / London and others; US company | low to medium |
| [`scaleway`](examples/scaleway/README.md) | managed k8s or VM | Kapsule on a private network, or instances single / HA with a flexible IP; Key Manager, Object Storage with Object Lock | Paris / Amsterdam / Warsaw (EU); French company | low |
| [`stackit`](examples/stackit/README.md) | managed k8s or VM | SKE over three zones, or servers single / HA with a moving public IP; Object Storage with Object Lock | Germany / Austria (EU); Schwarz group (German) | medium |
| [`ionos`](examples/ionos/README.md) | managed k8s or VM | private Managed Kubernetes, or servers single / HA with IP failover; Object Storage with Object Lock | Germany and other EU data centers; German company (C5) | low to medium |
| [`otc`](examples/otc/README.md) | managed k8s or VM | CCE with multi-AZ masters, or ECS single / HA with an EIP; KMS everywhere, OBS backups | Germany / Netherlands / Switzerland; T-Systems (German) | medium |
| [`openstack`](examples/openstack/README.md) | VM or k3s | any OpenStack / Sovereign Cloud Stack cloud: servers single / HA with a floating IP, or k3s behind Octavia; Swift backups | wherever the cloud runs (SCS providers in the EU, or your own) | depends on the provider |
| [`proxmox`](examples/proxmox/README.md) | VM or k3s | Proxmox VE VMs from the Ubuntu cloud image or a template, snippets for cloud-init, Proxmox VE firewall; single / HA with a virtual IP / three k3s servers | your hardware, your site | hardware and power only (Proxmox VE subscription optional) |
| [`xcp-ng`](examples/xcp-ng/README.md) | VM or k3s | XCP-ng VMs through Xen Orchestra from a cloud-init template, ufw; single / HA with a virtual IP / three k3s servers | your hardware, your site | hardware (XOA / XCP-ng support optional) |
| [`vsphere`](examples/vsphere/README.md) | VM | vSphere VMs from the Ubuntu OVA template via guestinfo cloud-init, optional VM encryption policy, DRS anti-affinity for the HA pair | your data center (or a sovereign VMware-based cloud) | existing vSphere licences |
| [`bare-metal`](examples/bare-metal/README.md) | VM or k8s | no provider: cloud-init files for your servers (applied by hand, seed ISO or over SSH), HA with a virtual IP, k3s on existing servers, or the chart on an existing cluster (Talos, VKS, Gardener, ...) | wherever the servers are | a rented dedicated server or hardware you own |

### How to choose

1. **Start with a VM layout `single`.** One small server carries a few hundred active devices
   (docs/CAPACITY.md); the Compose setup is the simplest thing to operate, back up and restore. Add `ha` (a warm
   standby you promote by hand) when an outage of an hour matters more than the second server's cost.
2. **Managed Kubernetes** only if you already run it, want the chart's `cluster` mode (docs/SCALING-PLAN.md), or
   your platform team requires it. It costs more (control plane, load balancer, NAT) and needs more care.
3. **Data location and jurisdiction**: if the data must stay with an EU-owned provider, pick Hetzner, OVHcloud,
   Scaleway, STACKIT, IONOS, Open Telekom Cloud or an SCS-based OpenStack cloud; for full control, your own hardware
   (Proxmox VE, XCP-ng, vSphere, bare metal). The hyperscaler examples pin EU regions if you set them, but the
   provider stays under US law.
4. **What you already have** usually wins: an existing vSphere or Proxmox VE cluster, or an existing Kubernetes
   cluster (`bare-metal` with `kubernetes = "existing"`), beats introducing a new platform for one service.

Every example has: a README with prerequisites, quick start, failover, backups and state; `terraform.tfvars.example`;
`backend.tf.example`; outputs that name the DNS target and the promote command; and `tests/*.tftest.hcl`. The six
hyperscaler examples describe themselves in the header of their `main.tf` and in their variables.

## State backend

- **Always remote, private and locked.** Copy `backend.tf.example` to `backend.tf` (git-ignored) in the example
  you use: S3 with native lock files (`use_lockfile`) on AWS and on S3-compatible stores (Hetzner, OVHcloud,
  Scaleway, STACKIT, IONOS, OTC, MinIO, Ceph RGW), GCS on Google Cloud, `azurerm` on Azure, PostgreSQL (`pg`) or
  MinIO on premises. One state per environment and example.
- **Encrypt and version the bucket**, give the state its own bucket (not the backup bucket), restrict who can read
  it to the people and pipelines that run Terraform, and turn on versioning so a broken apply can be rolled back.
- OpenTofu users can additionally enable client-side state encryption (`terraform { encryption { ... } }`) with a
  key from their KMS.
- Never commit `*.tfstate`, `terraform.tfvars`, `backend.tf` or plan files; the `.gitignore` here covers them.

## Secrets

The goal is that no secret is in the repository, and as few as possible in Terraform state.

| Where the secret comes from | Used by | In state? |
|---|---|---|
| A secret manager read by the VM's identity at every start (`secrets_command`: Secrets Manager, Secret Manager, Key Vault) | aws-vm, gcp-vm, azure-vm | no (the value is written write-only) |
| Ephemeral, write-only variables into a Kubernetes Secret (`modules/trellis-k8s`) or an `existing_secret` from the External Secrets Operator | every managed-k8s example, `bare-metal` with `existing` | no |
| A command or file on the server (`secrets_command`, e.g. `cat /etc/trellis/secrets.local.env`, an OpenBao / Vault agent, `sops -d`) | proxmox, xcp-ng, vsphere (optional), bare-metal (default; `secrets_file` copied over SSH by path) | no |
| User data / cloud-config (`secrets_env`) | clouds without a secret manager or instance identity (Hetzner, DigitalOcean, ...), on-prem examples without `secrets_command` | **yes**: protect the state and the user data |

- Pass secrets as `TF_VAR_*` environment variables or from a secret manager, never in `terraform.tfvars`.
- Provider credentials (API tokens, vCenter or XO passwords) come from the provider's environment variables or a
  sensitive variable; provider configuration is never written to state.
- Generate tokens with `openssl rand -hex 32`; rotate by changing the secret and bumping `secret_revision` (k8s) or
  restarting `trellis.service` (VMs).
- k3s join tokens, cloud access keys created by an example (backup users) and inline user data do end up in state.
  The examples say so in their "State" section.

## Running the checks

```sh
scripts/tf-check.sh                    # fmt -check, then init (no backend) + validate + test for every module and example
scripts/tf-check.sh proxmox bare-metal # only these
TERRAFORM=tofu scripts/tf-check.sh     # with OpenTofu
TF_CHECKOV=1 scripts/tf-check.sh       # also checkov, if installed
node scripts/test-all.js --only=terraform   # the same as one tier of the full test run (docs/testing.md)
```

`terraform test` runs every example against mock providers (`mock_provider` blocks): no account, no network
calls to a cloud, no credentials. Runs that would execute SSH provisioners only plan.

### Offline validation

`terraform init` needs the providers. Without registry access, point Terraform at a local filesystem mirror:

```hcl
# mirror.tfrc, used with TF_CLI_CONFIG_FILE=$PWD/mirror.tfrc
provider_installation {
  filesystem_mirror {
    path = "/opt/terraform-mirror"   # registry.terraform.io/<namespace>/<type>/<version>/<os>_<arch>/terraform-provider-...
  }
}
```

Fill it with `terraform providers mirror /opt/terraform-mirror` on a machine with access, or with the release zips
(HashiCorp providers from releases.hashicorp.com; others from their GitHub releases, or built from source with
`go install github.com/<org>/terraform-provider-<name>@v<version>`) unpacked as
`<path>/registry.terraform.io/<namespace>/<type>/<version>/linux_amd64/terraform-provider-<type>_v<version>`.

### Lock files

`.terraform.lock.hcl` files are git-ignored and removed again by `tf-check.sh`, so hashes of a local mirror never
land in the repository. For a real deployment, run `terraform init` against the registry once and commit the lock
file in your own copy of the example (`terraform providers lock -platform=linux_amd64 -platform=darwin_arm64` for
several platforms), so later runs refuse providers whose hashes changed.
