# terraform test with mock providers: no project and no cluster are contacted.
mock_provider "google" {
  # the mocked values are given at plan time, so the runs plan only: an apply would need a teardown, and the KMS key's
  # prevent_destroy (main.tf) refuses it
  override_during = plan
  mock_data "google_project" {
    defaults = { number = "123456789012" }
  }
  mock_data "google_client_config" {
    defaults = { access_token = "mock" }
  }
  mock_resource "google_container_cluster" {
    defaults = {
      endpoint    = "10.0.0.2"
      master_auth = [{ cluster_ca_certificate = "ZmFrZQ==" }]
    }
  }
  mock_resource "google_kms_crypto_key" {
    defaults = { id = "projects/p/locations/europe-west3/keyRings/trellis/cryptoKeys/trellis-data" }
  }
  mock_resource "google_service_account" {
    defaults = { email = "trellis-backup@p.iam.gserviceaccount.com", name = "projects/p/serviceAccounts/trellis-backup@p.iam.gserviceaccount.com" }
  }
}
mock_provider "kubernetes" {}
mock_provider "helm" {}

variables {
  project_id              = "p"
  domain                  = "sync.example.com"
  image_digest            = "sha256:4444444444444444444444444444444444444444444444444444444444444444"
  master_authorized_cidrs = { office = "203.0.113.0/24" }
  library_tokens          = ["fake-library-token-000000000"]
  metrics_token           = "fake-metrics-token-0000"
  replica_token           = "fake-replica-token-0000000000000000000"
  # ephemeral variables left at their defaults are given here, or terraform test refuses the apply runs
  node_token = ""
}

run "private_regional_cluster_with_cmek" {
  command = plan

  assert {
    condition     = one(google_container_cluster.this.private_cluster_config).enable_private_nodes
    error_message = "nodes must be private"
  }
  assert {
    condition     = one(google_container_cluster.this.database_encryption).state == "ENCRYPTED" && one(google_container_cluster.this.database_encryption).key_name == google_kms_crypto_key.trellis.id
    error_message = "Secrets must be encrypted with the CMEK key"
  }
  assert {
    condition     = one(google_container_cluster.this.workload_identity_config).workload_pool == "p.svc.id.goog"
    error_message = "Workload Identity must be on"
  }
  assert {
    condition     = google_container_cluster.this.datapath_provider == "ADVANCED_DATAPATH"
    error_message = "Dataplane V2 must enforce NetworkPolicies"
  }
  assert {
    condition     = one(google_container_node_pool.default.node_config).boot_disk_kms_key == google_kms_crypto_key.trellis.id && one(one(google_container_node_pool.default.node_config).workload_metadata_config).mode == "GKE_METADATA"
    error_message = "node disks with CMEK, metadata server in GKE mode"
  }
  assert {
    condition     = kubernetes_storage_class_v1.pd_balanced_cmek.parameters["disk-encryption-kms-key"] == google_kms_crypto_key.trellis.id && kubernetes_storage_class_v1.pd_balanced_cmek.parameters["type"] == "pd-balanced"
    error_message = "pd-balanced StorageClass with CMEK"
  }
  assert {
    condition     = one(google_storage_bucket.backups.encryption).default_kms_key_name == google_kms_crypto_key.trellis.id && one(google_storage_bucket.backups.versioning).enabled && google_storage_bucket.backups.public_access_prevention == "enforced"
    error_message = "backup bucket: CMEK, versioning, no public access"
  }
  assert {
    condition     = module.trellis.values.ingress.className == "gce" && module.trellis.values.ingress.annotations["kubernetes.io/ingress.allow-http"] == "false"
    error_message = "Google Cloud load balancer with HTTPS only"
  }
  assert {
    condition     = module.trellis.values.mode == "ha" && module.trellis.values.node.persistence.storageClass == "pd-balanced-cmek"
    error_message = "chart mode and StorageClass"
  }
  assert {
    condition     = google_service_account_iam_member.backup_wi.member == "serviceAccount:p.svc.id.goog[trellis/trellis-backup]"
    error_message = "backup identity bound to the backup service account only"
  }
}

run "refuses_an_open_control_plane" {
  command = plan
  variables {
    master_authorized_cidrs = { all = "0.0.0.0/0" }
  }
  expect_failures = [var.master_authorized_cidrs]
}
