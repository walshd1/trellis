# CMEK StorageClass, global address + Google-managed certificate, the chart behind the Google Cloud load balancer,
# backups to GCS through Workload Identity, optional Cloud DNS.

resource "kubernetes_storage_class_v1" "pd_balanced_cmek" {
  metadata {
    name = "pd-balanced-cmek"
  }
  storage_provisioner    = "pd.csi.storage.gke.io"
  reclaim_policy         = "Retain"
  volume_binding_mode    = "WaitForFirstConsumer"
  allow_volume_expansion = true
  parameters = {
    "type"                      = "pd-balanced"
    "disk-encryption-kms-key"   = google_kms_crypto_key.trellis.id
    "csi.storage.k8s.io/fstype" = "ext4"
  }
  depends_on = [google_container_node_pool.default]
}

resource "google_compute_global_address" "trellis" {
  name = var.name
}

resource "google_compute_managed_ssl_certificate" "trellis" {
  name = var.name
  managed {
    domains = [var.domain]
  }
}

# ---------------------------------------------------------------- backups: GCS with CMEK, versioning, retention
resource "google_storage_bucket" "backups" {
  name                        = "${var.project_id}-${var.name}-backups"
  location                    = var.region
  uniform_bucket_level_access = true
  public_access_prevention    = "enforced"
  force_destroy               = false

  versioning {
    enabled = true
  }
  encryption {
    default_kms_key_name = google_kms_crypto_key.trellis.id
  }
  retention_policy {
    retention_period = var.backup_retention_days * 86400
    is_locked        = false
  }
  lifecycle_rule {
    condition {
      age = var.backup_retention_days + 60
    }
    action {
      type = "Delete"
    }
  }
  lifecycle_rule {
    condition {
      days_since_noncurrent_time = var.backup_retention_days
    }
    action {
      type = "Delete"
    }
  }
  depends_on = [google_kms_crypto_key_iam_member.agents]
}

resource "google_service_account" "backup" {
  account_id   = "${var.name}-backup"
  display_name = "Trellis backups (Workload Identity)"
}

resource "google_storage_bucket_iam_member" "backup" {
  for_each = toset(["roles/storage.objectCreator", "roles/storage.objectViewer"])
  bucket   = google_storage_bucket.backups.name
  role     = each.value
  member   = "serviceAccount:${google_service_account.backup.email}"
}

resource "google_service_account_iam_member" "backup_wi" {
  service_account_id = google_service_account.backup.name
  role               = "roles/iam.workloadIdentityUser"
  member             = "serviceAccount:${var.project_id}.svc.id.goog[trellis/trellis-backup]"
}

module "trellis" {
  source = "../../modules/trellis-k8s"

  mode          = var.mode
  public_host   = var.domain
  image_digest  = var.image_digest
  storage_class = kubernetes_storage_class_v1.pd_balanced_cmek.metadata[0].name
  cluster_nodes = var.cluster_nodes

  library_tokens  = var.library_tokens
  metrics_token   = var.metrics_token
  replica_token   = var.replica_token
  node_token      = var.node_token
  secret_revision = var.secret_revision

  # TLS ends at the Google Cloud load balancer (Google-managed certificate); plain HTTP is refused. An SSL policy and
  # a longer backend timeout for live-update streams need FrontendConfig / BackendConfig objects (README).
  ingress = {
    class_name = "gce"
    annotations = {
      "kubernetes.io/ingress.global-static-ip-name" = google_compute_global_address.trellis.name
      "ingress.gcp.kubernetes.io/pre-shared-cert"   = google_compute_managed_ssl_certificate.trellis.name
      "kubernetes.io/ingress.allow-http"            = "false"
    }
  }

  backup = {
    enabled                     = true
    remote_type                 = "gcs"
    bucket                      = google_storage_bucket.backups.name
    options                     = { bucket_policy_only = "true", project_number = tostring(local.project_number) }
    service_account_annotations = { "iam.gke.io/gcp-service-account" = google_service_account.backup.email }
  }

  depends_on = [google_container_node_pool.default]
}

resource "google_dns_record_set" "trellis" {
  count        = var.dns_zone == "" ? 0 : 1
  managed_zone = var.dns_zone
  name         = "${var.domain}."
  type         = "A"
  ttl          = 300
  rrdatas      = [google_compute_global_address.trellis.address]
}
