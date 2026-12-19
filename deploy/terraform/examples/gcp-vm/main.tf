# Trellis on Compute Engine: one VM (single) or primary + standby in two zones (ha) running the hardened Compose
# setup, a static IP moved on promote (scripts/promote.sh), no public SSH (IAP TCP forwarding + OS Login only),
# Shielded VMs, CMEK disks, secrets in Secret Manager (write-only) and nightly backups to a CMEK GCS bucket with
# versioning, retention and lifecycle.

data "google_project" "this" {}

data "google_compute_image" "ubuntu" {
  family  = "ubuntu-2404-lts-amd64"
  project = "ubuntu-os-cloud"
}

locals {
  roles         = var.layout == "ha" ? ["primary", "standby"] : ["single"]
  compute_agent = "serviceAccount:service-${data.google_project.this.number}@compute-system.iam.gserviceaccount.com"
}

resource "google_project_service" "apis" {
  for_each           = toset(["compute.googleapis.com", "cloudkms.googleapis.com", "secretmanager.googleapis.com", "iap.googleapis.com"])
  service            = each.value
  disable_on_destroy = false
}

# ---------------------------------------------------------------- CMEK
resource "google_kms_key_ring" "trellis" {
  name       = var.name
  location   = var.region
  depends_on = [google_project_service.apis]
}

resource "google_kms_crypto_key" "trellis" {
  name            = "${var.name}-data"
  key_ring        = google_kms_key_ring.trellis.id
  rotation_period = "7776000s"
  lifecycle {
    prevent_destroy = true
  }
}

data "google_storage_project_service_account" "gcs" {}

resource "google_kms_crypto_key_iam_member" "agents" {
  for_each      = { compute = local.compute_agent, gcs = "serviceAccount:${data.google_storage_project_service_account.gcs.email_address}" }
  crypto_key_id = google_kms_crypto_key.trellis.id
  role          = "roles/cloudkms.cryptoKeyEncrypterDecrypter"
  member        = each.value
}

# ---------------------------------------------------------------- network and firewall (deny by default)
resource "google_compute_network" "this" {
  name                    = var.name
  auto_create_subnetworks = false
  depends_on              = [google_project_service.apis]
}

resource "google_compute_subnetwork" "this" {
  name                     = var.name
  network                  = google_compute_network.this.id
  region                   = var.region
  ip_cidr_range            = var.subnet_cidr
  private_ip_google_access = true
  log_config {
    aggregation_interval = "INTERVAL_5_SEC"
    flow_sampling        = 0.5
    metadata             = "INCLUDE_ALL_METADATA"
  }
}

resource "google_compute_firewall" "https" {
  name          = "${var.name}-allow-https"
  network       = google_compute_network.this.id
  direction     = "INGRESS"
  source_ranges = var.client_cidrs
  target_tags   = ["trellis"]
  allow {
    protocol = "tcp"
    ports    = ["80", "443"]
  }
  allow {
    protocol = "udp"
    ports    = ["443"]
  }
}

# SSH only through Identity-Aware Proxy TCP forwarding (Google's published IAP range), with OS Login.
resource "google_compute_firewall" "iap_ssh" {
  name          = "${var.name}-allow-iap-ssh"
  network       = google_compute_network.this.id
  direction     = "INGRESS"
  source_ranges = ["35.235.240.0/20"]
  target_tags   = ["trellis"]
  allow {
    protocol = "tcp"
    ports    = ["22"]
  }
}

resource "google_compute_firewall" "egress_allow" {
  name               = "${var.name}-allow-egress-web"
  network            = google_compute_network.this.id
  direction          = "EGRESS"
  priority           = 1000
  destination_ranges = ["0.0.0.0/0"]
  target_tags        = ["trellis"]
  allow {
    protocol = "tcp"
    ports    = ["80", "443"]
  }
}

resource "google_compute_firewall" "egress_deny" {
  name               = "${var.name}-deny-egress"
  network            = google_compute_network.this.id
  direction          = "EGRESS"
  priority           = 65000
  destination_ranges = ["0.0.0.0/0"]
  target_tags        = ["trellis"]
  deny {
    protocol = "all"
  }
}

# ---------------------------------------------------------------- secrets (write-only) and VM identity
resource "google_secret_manager_secret" "trellis" {
  secret_id = "${var.name}-sync-server-env"
  replication {
    auto {}
  }
  depends_on = [google_project_service.apis]
}

resource "google_secret_manager_secret_version" "trellis" {
  secret = google_secret_manager_secret.trellis.id
  secret_data_wo = join("\n", compact([
    "TRELLIS_SYNC_TOKENS=${join(",", var.library_tokens)}",
    var.layout == "ha" ? "TRELLIS_SYNC_REPLICA_TOKEN=${var.replica_token}" : "",
  ]))
  secret_data_wo_version = tostring(var.secret_version)
  lifecycle {
    precondition {
      condition     = var.layout != "ha" || length(var.replica_token) >= 32
      error_message = "layout ha needs a replica_token of 32+ characters."
    }
  }
}

resource "google_service_account" "vm" {
  account_id   = "${var.name}-vm"
  display_name = "Trellis sync server VM"
}

resource "google_secret_manager_secret_iam_member" "vm" {
  secret_id = google_secret_manager_secret.trellis.id
  role      = "roles/secretmanager.secretAccessor"
  member    = "serviceAccount:${google_service_account.vm.email}"
}

resource "google_project_iam_member" "vm_logs" {
  for_each = toset(["roles/logging.logWriter", "roles/monitoring.metricWriter"])
  project  = var.project_id
  role     = each.value
  member   = "serviceAccount:${google_service_account.vm.email}"
}

# ---------------------------------------------------------------- backups: GCS with CMEK, versioning, retention
resource "google_storage_bucket" "backups" {
  name                        = "${var.project_id}-${var.name}-backups"
  location                    = var.region
  uniform_bucket_level_access = true
  public_access_prevention    = "enforced"
  versioning {
    enabled = true
  }
  encryption {
    default_kms_key_name = google_kms_crypto_key.trellis.id
  }
  retention_policy {
    retention_period = var.backup_retention_days * 86400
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

resource "google_storage_bucket_iam_member" "vm" {
  for_each = toset(["roles/storage.objectCreator", "roles/storage.objectViewer"])
  bucket   = google_storage_bucket.backups.name
  role     = each.value
  member   = "serviceAccount:${google_service_account.vm.email}"
}

# ---------------------------------------------------------------- disks and VMs
resource "google_compute_disk" "data" {
  for_each = toset(local.roles)
  name     = "${var.name}-${each.key}-data"
  zone     = var.zones[index(local.roles, each.key)]
  type     = "pd-balanced"
  size     = var.data_disk_gb
  disk_encryption_key {
    kms_key_self_link = google_kms_crypto_key.trellis.id
  }
  depends_on = [google_kms_crypto_key_iam_member.agents]
}

module "cloudinit" {
  source   = "../../modules/trellis-vm-cloudinit"
  for_each = toset(local.roles)

  role            = each.key
  domain          = var.domain
  image           = var.image
  acme_email      = var.acme_email
  data_device     = "/dev/disk/by-id/google-trellis-data"
  secrets_command = "gcloud secrets versions access latest --project ${var.project_id} --secret ${google_secret_manager_secret.trellis.secret_id}"
  backup = {
    remote_type = "gcs"
    bucket      = google_storage_bucket.backups.name
    options     = { bucket_policy_only = "true" }
  }
}

resource "google_compute_address" "trellis" {
  name   = var.name
  region = var.region
}

resource "google_compute_instance" "trellis" {
  for_each     = toset(local.roles)
  name         = "${var.name}-${each.key}"
  zone         = var.zones[index(local.roles, each.key)]
  machine_type = var.machine_type
  tags         = ["trellis"]

  boot_disk {
    kms_key_self_link = google_kms_crypto_key.trellis.id
    initialize_params {
      image = data.google_compute_image.ubuntu.self_link
      size  = 20
      type  = "pd-balanced"
    }
  }

  attached_disk {
    source            = google_compute_disk.data[each.key].id
    device_name       = "trellis-data"
    kms_key_self_link = google_kms_crypto_key.trellis.id
  }

  network_interface {
    subnetwork = google_compute_subnetwork.this.id
    # only the active server holds the static IP; the standby has no external address
    dynamic "access_config" {
      for_each = each.key == local.roles[0] ? [1] : []
      content {
        nat_ip = google_compute_address.trellis.address
      }
    }
  }

  metadata = {
    user-data              = module.cloudinit[each.key].user_data
    enable-oslogin         = "TRUE"
    block-project-ssh-keys = "true"
    serial-port-enable     = "false"
  }

  service_account {
    email  = google_service_account.vm.email
    scopes = ["cloud-platform"]
  }

  shielded_instance_config {
    enable_secure_boot          = true
    enable_vtpm                 = true
    enable_integrity_monitoring = true
  }

  lifecycle {
    # promote.sh moves the static IP; the image family moves on
    ignore_changes = [network_interface[0].access_config, boot_disk[0].initialize_params[0].image, metadata["user-data"]]
  }
}

resource "google_dns_record_set" "trellis" {
  count        = var.dns_zone == "" ? 0 : 1
  managed_zone = var.dns_zone
  name         = "${var.domain}."
  type         = "A"
  ttl          = 60
  rrdatas      = [google_compute_address.trellis.address]
}
