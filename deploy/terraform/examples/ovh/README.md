# OVHcloud: Managed Kubernetes

Trellis on OVHcloud Managed Kubernetes (MKS, standard plan), all in one apply:

| Piece | What this example does |
|---|---|
| Network | vRack private network and subnet, a managed gateway for outbound traffic only |
| Cluster | `disable_public_networking`: nodes have no public addresses; API reachable only from `api_allowed_cidrs` |
| Nodes | one anti-affine, autoscaled node pool per zone (3-AZ region by default) |
| Entry point | Traefik behind an Octavia load balancer (the only public address), TLS from Let's Encrypt via cert-manager |
| Chart | `modules/trellis-k8s` in mode `single`, `ha` or `cluster`; secrets written write-only |
| Backups | Object Storage bucket with versioning, Object Lock (COMPLIANCE, `backup_retention_days`), SSE, lifecycle; a dedicated user whose policy only reaches that bucket, without delete |

## Quick start

```sh
cp terraform.tfvars.example terraform.tfvars        # edit: project id, domain, digest, operator networks
cp backend.tf.example backend.tf                    # optional: remote state
export OVH_ENDPOINT=ovh-eu OVH_CLIENT_ID=... OVH_CLIENT_SECRET=...
export TF_VAR_library_tokens='["<token>"]' TF_VAR_metrics_token=... TF_VAR_replica_token="$(openssl rand -hex 32)"
terraform init && terraform apply
terraform output dns_hint                           # point the domain at the load balancer address
```

The OVHcloud account needs a vRack with this Public Cloud project attached. Use an OAuth2 service account with an
IAM policy limited to the project (`publicCloudProject:apiovh:*` on that project only) rather than account-wide
application keys.

## Instances instead of Kubernetes

Public Cloud is OpenStack: for the Compose setup on instances (single or HA pair with a floating IP), apply
[`examples/openstack`](../openstack/README.md) with the project's OpenStack credentials (Horizon, "Users & Roles",
download the `openrc`), `external_network = "Ext-Net"` and an OVHcloud flavor and image. It uses the same
cloud-init module as every VM example.

## Encryption and keys

- Block storage behind the `csi-cinder-high-speed` StorageClass and Object Storage SSE (AES256) use keys managed by
  OVHcloud. MKS has no customer-managed key option for volumes today; encrypt backups client-side if you need key
  custody (the sync server's data is end-to-end encrypted by the clients anyway, see docs/SECURITY-MODEL.md).
- OVHcloud KMS (OKMS) can hold your own keys for other services; check whether your region offers it for Object
  Storage before relying on it.

## SecNumCloud

OVHcloud has SecNumCloud-qualified offerings (for example Hosted Private Cloud powered by VMware, in French data
centres), separate from the standard Public Cloud regions used here. If you need SecNumCloud, the standard MKS
regions do not give it: deploy on the qualified offering (VMware or bare metal: see `examples/vsphere` or
`examples/bare-metal`) and check the provider's current qualification scope. OVHcloud is a French company: the US
CLOUD Act does not apply to it directly (docs/DEPLOYMENT.md, "Sovereignty").

## State

State holds: the cluster's admin kubeconfig (client certificate and key), the backup user's S3 secret key, and the
non-secret configuration. Library, metrics, replica and node tokens are ephemeral and written write-only to the
cluster: they never reach state. Keep the state bucket private, versioned and encrypted, and rotate the S3 key
(`terraform apply -replace=ovh_cloud_project_user_s3_credential.backup`) if the state leaks.

## Checks

`terraform test` (tests/ovh.tftest.hcl, mock providers) asserts: no public node networking and vRack routing, API IP
restrictions, one anti-affine pool per zone, bucket versioning + COMPLIANCE lock + encryption, the backup user's
policy without delete, the chart mode and ingress class, and that an API open to 0.0.0.0/0 is refused.
