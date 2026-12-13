# terraform test with a mock Google provider.
mock_provider "google" {
  # the mocked values are given at plan time, so the runs plan only: an apply would need a teardown, and the KMS key's
  # prevent_destroy (main.tf) refuses it
  override_during = plan
  mock_data "google_project" {
    defaults = { number = "123456789012" }
  }
  mock_data "google_compute_image" {
    defaults = { self_link = "https://www.googleapis.com/compute/v1/projects/ubuntu-os-cloud/global/images/ubuntu-2404-noble-amd64-v20261101" }
  }
  mock_resource "google_kms_crypto_key" {
    defaults = { id = "projects/p/locations/europe-west3/keyRings/trellis/cryptoKeys/trellis-data" }
  }
  mock_resource "google_compute_address" {
    defaults = { address = "203.0.113.10" }
  }
}

variables {
  project_id     = "p"
  domain         = "sync.example.com"
  image          = "ghcr.io/walshd1/trellis-sync-server@sha256:5555555555555555555555555555555555555555555555555555555555555555"
  library_tokens = ["fake-library-token-000000000"]
  # ephemeral variables left at their defaults are given here, or terraform test refuses the apply runs
  replica_token = ""
}

run "single_vm" {
  command = plan

  assert {
    condition     = one(google_compute_instance.trellis["single"].shielded_instance_config).enable_secure_boot
    error_message = "Shielded VM with secure boot"
  }
  assert {
    condition     = google_compute_instance.trellis["single"].metadata["enable-oslogin"] == "TRUE" && google_compute_instance.trellis["single"].metadata["block-project-ssh-keys"] == "true"
    error_message = "OS Login on, project SSH keys blocked"
  }
  assert {
    condition     = google_compute_firewall.iap_ssh.source_ranges == toset(["35.235.240.0/20"])
    error_message = "SSH only from the IAP range"
  }
  assert {
    condition     = alltrue([for a in google_compute_firewall.https.allow : alltrue([for p in a.ports : contains(["80", "443"], p)])])
    error_message = "public firewall opens only 80 and 443"
  }
  assert {
    condition     = one(google_compute_firewall.egress_deny.deny).protocol == "all" && google_compute_firewall.egress_deny.priority > google_compute_firewall.egress_allow.priority
    error_message = "egress denied by default"
  }
  assert {
    condition     = one(google_compute_disk.data["single"].disk_encryption_key).kms_key_self_link == google_kms_crypto_key.trellis.id && one(google_compute_instance.trellis["single"].boot_disk).kms_key_self_link == google_kms_crypto_key.trellis.id
    error_message = "boot and data disks with CMEK"
  }
  assert {
    condition     = one(google_storage_bucket.backups.versioning).enabled && one(google_storage_bucket.backups.encryption).default_kms_key_name == google_kms_crypto_key.trellis.id
    error_message = "backups: versioning + CMEK"
  }
  assert {
    condition     = !strcontains(google_compute_instance.trellis["single"].metadata["user-data"], "fake-library-token") && module.cloudinit["single"].summary.secrets_from == "command"
    error_message = "tokens must come from Secret Manager, not user data"
  }
}

run "ha_pair" {
  command = plan
  variables {
    layout        = "ha"
    replica_token = "fake-replica-token-0000000000000000000"
  }
  assert {
    condition     = google_compute_instance.trellis["primary"].zone != google_compute_instance.trellis["standby"].zone
    error_message = "primary and standby in different zones"
  }
  assert {
    condition     = length(one(google_compute_instance.trellis["standby"].network_interface).access_config) == 0
    error_message = "the standby has no external address until promoted"
  }
}

run "ha_refuses_a_short_replica_token" {
  command = plan
  variables {
    layout        = "ha"
    replica_token = "short"
  }
  expect_failures = [google_secret_manager_secret_version.trellis]
}
