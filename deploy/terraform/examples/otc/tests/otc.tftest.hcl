# terraform test with mock providers: no Open Telekom Cloud project and no cluster are contacted.
mock_provider "opentelekomcloud" {
  mock_resource "opentelekomcloud_vpc_v1" {
    defaults = { id = "a1000000-0000-4000-8000-0000000000a1" }
  }
  mock_resource "opentelekomcloud_vpc_subnet_v1" {
    defaults = { id = "a2000000-0000-4000-8000-0000000000a2" }
  }
  mock_resource "opentelekomcloud_nat_gateway_v2" {
    defaults = { id = "a3000000-0000-4000-8000-0000000000a3" }
  }
  mock_resource "opentelekomcloud_vpc_eip_v1" {
    defaults = { id = "a4000000-0000-4000-8000-0000000000a4", publicip = { ip_address = "198.51.100.20" } }
  }
  mock_resource "opentelekomcloud_networking_secgroup_v2" {
    defaults = { id = "a5000000-0000-4000-8000-0000000000a5" }
  }
  mock_resource "opentelekomcloud_cce_cluster_v3" {
    defaults = {
      id                   = "b1000000-0000-4000-8000-0000000000b1"
      external             = "https://198.51.100.10:5443"
      internal             = "https://10.100.0.10:5443"
      certificate_clusters = [{ name = "externalCluster", server = "https://198.51.100.10:5443", certificate_authority_data = "ZmFrZQ==" }]
      certificate_users    = [{ name = "user", client_certificate_data = "ZmFrZQ==", client_key_data = "ZmFrZQ==" }]
    }
  }
  mock_resource "opentelekomcloud_identity_user_v3" {
    defaults = { id = "0123456789abcdef0123456789abcdef", domain_id = "fedcba9876543210fedcba9876543210" }
  }
  mock_resource "opentelekomcloud_identity_credential_v3" {
    defaults = { access = "FAKEACCESS", secret = "fake-secret" }
  }
  mock_resource "opentelekomcloud_kms_key_v1" {
    defaults = { id = "11111111-2222-3333-4444-555555555555" }
  }
  mock_resource "opentelekomcloud_ecs_instance_v1" {
    defaults = { id = "b2000000-0000-4000-8000-0000000000b2", nics = { port_id = "66666666-7777-8888-9999-000000000000" } }
  }
}
mock_provider "kubernetes" {}
mock_provider "helm" {}

variables {
  domain         = "sync.example.com"
  acme_email     = "ops@example.com"
  image_digest   = "sha256:abababababababababababababababababababababababababababababababab"
  operator_cidrs = ["203.0.113.0/24"]
  key_pair       = "ops"
  library_tokens = ["fake-library-token-000000000"]
  metrics_token  = "fake-metrics-token-0000"
  replica_token  = "fake-replica-token-0000000000000000000"
}

run "cce_cluster" {
  command = apply

  assert {
    condition     = opentelekomcloud_cce_cluster_v3.this[0].multi_az && opentelekomcloud_cce_cluster_v3.this[0].api_access_trustlist == tolist(["203.0.113.0/24"])
    error_message = "HA masters over zones; API trust list"
  }
  assert {
    condition     = one(opentelekomcloud_cce_node_pool_v3.this[0].root_volume).kms_id == opentelekomcloud_kms_key_v1.this.id && one(opentelekomcloud_cce_node_pool_v3.this[0].data_volumes).kms_id == opentelekomcloud_kms_key_v1.this.id
    error_message = "node disks encrypted with the KMS key"
  }
  assert {
    condition     = kubernetes_storage_class_v1.evs_kms[0].parameters["everest.io/crypt-key-id"] == opentelekomcloud_kms_key_v1.this.id
    error_message = "chart volumes encrypted with the KMS key"
  }
  assert {
    condition     = opentelekomcloud_obs_bucket.backups.versioning && one(opentelekomcloud_obs_bucket.backups.server_side_encryption).kms_key_id == opentelekomcloud_kms_key_v1.this.id && opentelekomcloud_obs_bucket.backups.acl == "private"
    error_message = "private, versioned bucket with SSE-KMS"
  }
  assert {
    condition     = strcontains(opentelekomcloud_obs_bucket_policy.backups.policy, "user/0123456789abcdef0123456789abcdef") && !strcontains(opentelekomcloud_obs_bucket_policy.backups.policy, "DeleteObject")
    error_message = "only the backup user, without delete"
  }
  assert {
    condition     = opentelekomcloud_kms_key_v1.this.rotation_enabled
    error_message = "key rotation on"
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
    layout          = "ha"
    server_image_id = "77777777-8888-9999-aaaa-bbbbbbbbbbbb"
  }
  assert {
    condition     = opentelekomcloud_networking_secgroup_v2.vm[0].delete_default_rules && alltrue([for k, r in opentelekomcloud_networking_secgroup_rule_v2.vm : r.direction == "egress" || contains([80, 443], r.port_range_min)])
    error_message = "default rules removed; only 80 / 443 inbound"
  }
  assert {
    condition     = alltrue([for s in opentelekomcloud_ecs_instance_v1.vm : s.system_disk_kms_id == opentelekomcloud_kms_key_v1.this.id && one(s.data_disks).kms_id == opentelekomcloud_kms_key_v1.this.id])
    error_message = "system and data disks encrypted with the KMS key"
  }
  assert {
    condition     = opentelekomcloud_ecs_instance_v1.vm["primary"].availability_zone != opentelekomcloud_ecs_instance_v1.vm["standby"].availability_zone
    error_message = "zones apart"
  }
  assert {
    condition     = module.cloudinit["standby"].environment.TRELLIS_SYNC_ROLE == "standby" && length(module.trellis) == 0
    error_message = "standby role; no chart"
  }
}

run "api_eip_needs_operator_networks" {
  command = plan
  variables {
    operator_cidrs = []
  }
  expect_failures = [opentelekomcloud_cce_cluster_v3.this[0]]
}
