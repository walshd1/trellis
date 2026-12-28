# terraform test with mock providers: no OVHcloud project and no cluster are contacted.
mock_provider "ovh" {
  mock_resource "ovh_cloud_network_private_vrack" {
    defaults = { id = "11111111-2222-3333-4444-555555555555" }
  }
  mock_resource "ovh_cloud_project_kube" {
    defaults = {
      kubeconfig_attributes = [{
        host                   = "https://abc.c1.par.k8s.ovh.net"
        cluster_ca_certificate = "ZmFrZQ=="
        client_certificate     = "ZmFrZQ=="
        client_key             = "ZmFrZQ=="
      }]
    }
  }
  mock_resource "ovh_cloud_project_user_s3_credential" {
    defaults = { access_key_id = "fake-access", secret_access_key = "fake-secret" }
  }
}
mock_provider "kubernetes" {}
mock_provider "helm" {}

variables {
  service_name      = "0123456789abcdef0123456789abcdef"
  region            = "EU-WEST-PAR"
  domain            = "sync.example.com"
  acme_email        = "ops@example.com"
  image_digest      = "sha256:5555555555555555555555555555555555555555555555555555555555555555"
  api_allowed_cidrs = ["203.0.113.0/24"]
  library_tokens    = ["fake-library-token-000000000"]
  metrics_token     = "fake-metrics-token-0000"
  replica_token     = "fake-replica-token-0000000000000000000"
  # ephemeral variables left at their defaults are given here, or terraform test refuses the apply runs
  node_token = ""
}

run "private_cluster_with_locked_backups" {
  command = apply

  assert {
    condition     = ovh_cloud_project_kube.this.disable_public_networking && one(ovh_cloud_project_kube.this.private_network_configuration).private_network_routing_as_default
    error_message = "nodes have no public addresses and route through the vRack"
  }
  assert {
    condition     = ovh_cloud_project_kube_iprestrictions.this.ips == toset(["203.0.113.0/24"])
    error_message = "the API is restricted to the operator networks"
  }
  assert {
    condition     = length(ovh_cloud_project_kube_nodepool.this) == 3 && alltrue([for p in ovh_cloud_project_kube_nodepool.this : p.anti_affinity])
    error_message = "one anti-affine node pool per zone"
  }
  assert {
    condition     = ovh_cloud_storage_object_bucket.backups.versioning.status == "ENABLED" && ovh_cloud_storage_object_bucket.backups.object_lock.mode == "COMPLIANCE" && ovh_cloud_storage_object_bucket.backups.encryption.algorithm == "AES256"
    error_message = "backups: versioning, Object Lock (compliance) and encryption"
  }
  assert {
    condition     = !strcontains(ovh_cloud_project_user_s3_policy.backup.policy, "DeleteObject") && strcontains(ovh_cloud_project_user_s3_policy.backup.policy, "arn:aws:s3:::trellis-backups-01234567/*")
    error_message = "the backup user may only write to its bucket"
  }
  assert {
    condition     = module.trellis.values.mode == "ha" && module.trellis.values.ingress.className == "traefik"
    error_message = "chart in mode ha behind Traefik"
  }
  assert {
    condition     = local.s3_endpoint == "https://s3.eu-west-par.io.cloud.ovh.net"
    error_message = "regional S3 endpoint"
  }
}

run "refuses_open_api" {
  command = plan
  variables {
    api_allowed_cidrs = ["0.0.0.0/0"]
  }
  expect_failures = [var.api_allowed_cidrs]
}
