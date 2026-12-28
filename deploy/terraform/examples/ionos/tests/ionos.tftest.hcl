# terraform test with mock providers: no IONOS contract and no cluster are contacted.
mock_provider "ionoscloud" {
  mock_resource "ionoscloud_datacenter" {
    defaults = { id = "aaaaaaaa-0000-4000-8000-000000000001" }
  }
  mock_resource "ionoscloud_k8s_cluster" {
    defaults = { id = "aaaaaaaa-0000-4000-8000-000000000002" }
  }
  mock_resource "ionoscloud_ipblock" {
    defaults = { ips = ["203.0.113.70", "203.0.113.71", "203.0.113.72"] }
  }
  mock_resource "ionoscloud_lan" {
    defaults = { id = "1" }
  }
  mock_resource "ionoscloud_server" {
    defaults = { id = "aaaaaaaa-0000-4000-8000-000000000003", primary_nic = "11111111-2222-3333-4444-555555555555" }
  }
  mock_data "ionoscloud_k8s_cluster" {
    defaults = { server = "https://k8s.example.ionos.com", ca_crt = "ZmFrZQ==", user_tokens = { "cluster-admin" = "mock" } }
  }
}
mock_provider "kubernetes" {}
mock_provider "helm" {}

variables {
  domain            = "sync.example.com"
  acme_email        = "ops@example.com"
  image_digest      = "sha256:9999999999999999999999999999999999999999999999999999999999999999"
  operator_cidrs    = ["203.0.113.0/24"]
  backup_access_key = "fake-access"
  backup_secret_key = "fake-secret"
  library_tokens    = ["fake-library-token-000000000"]
  metrics_token     = "fake-metrics-token-0000"
  replica_token     = "fake-replica-token-0000000000000000000"
}

run "private_k8s_cluster" {
  command = apply

  assert {
    condition     = !ionoscloud_k8s_cluster.this[0].public && ionoscloud_k8s_cluster.this[0].nat_gateway_ip == "203.0.113.70"
    error_message = "private cluster behind a NAT gateway IP"
  }
  assert {
    condition     = ionoscloud_k8s_cluster.this[0].api_subnet_allow_list == tolist(["203.0.113.0/24"]) && !ionoscloud_lan.nodes[0].public
    error_message = "API limited to operator networks, nodes on a private LAN"
  }
  assert {
    condition     = ionoscloud_s3_bucket_versioning.backups.versioning_configuration.status == "Enabled" && ionoscloud_s3_bucket_object_lock_configuration.backups.rule.default_retention.mode == "COMPLIANCE"
    error_message = "versioned backups with a COMPLIANCE lock"
  }
  assert {
    condition     = ionoscloud_s3_bucket_public_access_block.backups.block_public_policy && ionoscloud_s3_bucket_public_access_block.backups.restrict_public_buckets
    error_message = "public access blocked"
  }
  assert {
    condition     = module.trellis[0].values.mode == "ha" && module.trellis[0].values.ingress.className == "traefik"
    error_message = "chart in mode ha behind Traefik"
  }
}

run "ha_servers" {
  command   = apply
  state_key = "ha"
  variables {
    layout = "ha"
  }
  assert {
    condition     = alltrue([for s in ionoscloud_server.vm : one(s.nic).firewall_active && one(s.nic).firewall_type == "INGRESS" && alltrue([for f in one(s.nic).firewall : contains([80, 443], f.port_range_start)])])
    error_message = "ingress firewall on the public NICs: only 80 / 443"
  }
  assert {
    condition     = ionoscloud_ipfailover.trellis[0].ip == "203.0.113.70" && contains(one(ionoscloud_server.vm["standby"].nic).ips, "203.0.113.70")
    error_message = "the service IP fails over between both NICs"
  }
  assert {
    condition     = ionoscloud_server.vm["primary"].availability_zone != ionoscloud_server.vm["standby"].availability_zone
    error_message = "primary and standby in different zones"
  }
  assert {
    condition     = module.cloudinit["standby"].environment.TRELLIS_SYNC_ROLE == "standby" && length(module.trellis) == 0
    error_message = "standby role; no chart"
  }
}

run "k8s_needs_operator_networks" {
  command = plan
  variables {
    operator_cidrs = []
  }
  expect_failures = [ionoscloud_k8s_cluster.this[0]]
}
