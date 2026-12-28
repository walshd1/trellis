# Trellis on GKE: a private regional cluster (private nodes, authorised control-plane networks), Dataplane V2 for
# NetworkPolicies, Workload Identity, CMEK for Kubernetes Secrets, node boot disks, pd-balanced volumes and the backup
# bucket, a least-privilege node service account, the chart behind the Google Cloud load balancer with a
# Google-managed certificate, optional Cloud DNS, nightly backups to GCS (CMEK, versioning, retention, lifecycle).

data "google_project" "this" {}

locals {
  project_number = data.google_project.this.number
  gke_agent      = "serviceAccount:service-${local.project_number}@container-engine-robot.iam.gserviceaccount.com"
  compute_agent  = "serviceAccount:service-${local.project_number}@compute-system.iam.gserviceaccount.com"
}

resource "google_project_service" "apis" {
  for_each           = toset(["container.googleapis.com", "cloudkms.googleapis.com", "compute.googleapis.com", "dns.googleapis.com", "iamcredentials.googleapis.com"])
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
  rotation_period = "7776000s" # 90 days
  purpose         = "ENCRYPT_DECRYPT"
  lifecycle {
    prevent_destroy = true
  }
}

data "google_storage_project_service_account" "gcs" {}

resource "google_kms_crypto_key_iam_member" "agents" {
  for_each = {
    gke     = local.gke_agent
    compute = local.compute_agent
    gcs     = "serviceAccount:${data.google_storage_project_service_account.gcs.email_address}"
  }
  crypto_key_id = google_kms_crypto_key.trellis.id
  role          = "roles/cloudkms.cryptoKeyEncrypterDecrypter"
  member        = each.value
}

# ---------------------------------------------------------------- network: private nodes, Cloud NAT for egress
resource "google_compute_network" "this" {
  name                    = var.name
  auto_create_subnetworks = false
  depends_on              = [google_project_service.apis]
}

resource "google_compute_subnetwork" "nodes" {
  name                     = "${var.name}-nodes"
  network                  = google_compute_network.this.id
  region                   = var.region
  ip_cidr_range            = var.subnet_cidr
  private_ip_google_access = true
  secondary_ip_range {
    range_name    = "pods"
    ip_cidr_range = var.pods_cidr
  }
  secondary_ip_range {
    range_name    = "services"
    ip_cidr_range = var.services_cidr
  }
  log_config {
    aggregation_interval = "INTERVAL_5_SEC"
    flow_sampling        = 0.5
    metadata             = "INCLUDE_ALL_METADATA"
  }
}

resource "google_compute_router" "this" {
  name    = var.name
  network = google_compute_network.this.id
  region  = var.region
}

resource "google_compute_router_nat" "this" {
  name                               = var.name
  router                             = google_compute_router.this.name
  region                             = var.region
  nat_ip_allocate_option             = "AUTO_ONLY"
  source_subnetwork_ip_ranges_to_nat = "ALL_SUBNETWORKS_ALL_IP_RANGES"
  log_config {
    enable = true
    filter = "ERRORS_ONLY"
  }
}

# Google Cloud load balancer health checks reach the pods (container-native load balancing); nothing else comes in.
resource "google_compute_firewall" "lb_health" {
  name          = "${var.name}-allow-lb-health"
  network       = google_compute_network.this.id
  direction     = "INGRESS"
  source_ranges = ["35.191.0.0/16", "130.211.0.0/22"]
  allow {
    protocol = "tcp"
    ports    = ["8787"]
  }
}

# ---------------------------------------------------------------- least-privilege node identity
resource "google_service_account" "nodes" {
  account_id   = "${var.name}-nodes"
  display_name = "Trellis GKE nodes"
}

resource "google_project_iam_member" "nodes" {
  for_each = toset(["roles/logging.logWriter", "roles/monitoring.metricWriter", "roles/monitoring.viewer", "roles/stackdriver.resourceMetadata.writer", "roles/artifactregistry.reader"])
  project  = var.project_id
  role     = each.value
  member   = "serviceAccount:${google_service_account.nodes.email}"
}

# ---------------------------------------------------------------- cluster
resource "google_container_cluster" "this" {
  name                        = var.name
  location                    = var.region
  network                     = google_compute_network.this.id
  subnetwork                  = google_compute_subnetwork.nodes.id
  initial_node_count          = 0 # no default pool; nodes come from google_container_node_pool.default
  deletion_protection         = var.deletion_protection
  datapath_provider           = "ADVANCED_DATAPATH" # Dataplane V2 enforces NetworkPolicies
  enable_shielded_nodes       = true
  enable_intranode_visibility = true

  release_channel {
    channel = "REGULAR"
  }

  ip_allocation_policy {
    cluster_secondary_range_name  = "pods"
    services_secondary_range_name = "services"
  }

  private_cluster_config {
    enable_private_nodes    = true
    enable_private_endpoint = false
    master_ipv4_cidr_block  = var.master_cidr
  }

  master_authorized_networks_config {
    dynamic "cidr_blocks" {
      for_each = var.master_authorized_cidrs
      content {
        display_name = cidr_blocks.key
        cidr_block   = cidr_blocks.value
      }
    }
  }

  workload_identity_config {
    workload_pool = "${var.project_id}.svc.id.goog"
  }

  database_encryption {
    state    = "ENCRYPTED"
    key_name = google_kms_crypto_key.trellis.id
  }

  addons_config {
    http_load_balancing {
      disabled = false
    }
    gce_persistent_disk_csi_driver_config {
      enabled = true
    }
  }

  logging_config {
    enable_components = ["SYSTEM_COMPONENTS", "WORKLOADS"]
  }

  depends_on = [google_kms_crypto_key_iam_member.agents, google_project_service.apis]
}

resource "google_container_node_pool" "default" {
  name     = "default"
  cluster  = google_container_cluster.this.id
  location = var.region

  autoscaling {
    min_node_count = var.nodes_per_zone.min
    max_node_count = var.nodes_per_zone.max
  }

  management {
    auto_repair  = true
    auto_upgrade = true
  }

  node_config {
    machine_type      = var.machine_type
    disk_type         = "pd-balanced"
    disk_size_gb      = 50
    boot_disk_kms_key = google_kms_crypto_key.trellis.id
    image_type        = "COS_CONTAINERD"
    service_account   = google_service_account.nodes.email
    oauth_scopes      = ["https://www.googleapis.com/auth/cloud-platform"]
    metadata          = { disable-legacy-endpoints = "true" }

    shielded_instance_config {
      enable_secure_boot          = true
      enable_integrity_monitoring = true
    }
    workload_metadata_config {
      mode = "GKE_METADATA"
    }
  }
}
