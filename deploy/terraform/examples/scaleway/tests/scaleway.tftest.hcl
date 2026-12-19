# terraform test with mock providers: no Scaleway project and no cluster are contacted.
mock_provider "scaleway" {
  mock_data "scaleway_account_project" {
    defaults = { id = "abcdefab-cdef-abcd-efab-cdefabcdefab" }
  }
  mock_resource "scaleway_vpc_private_network" {
    defaults = { id = "fr-par/a1a1a1a1-b2b2-c3c3-d4d4-e5e5e5e5e5e5" }
  }
  mock_resource "scaleway_vpc_public_gateway" {
    defaults = { id = "fr-par-2/b1b1b1b1-b2b2-c3c3-d4d4-e5e5e5e5e5e5" }
  }
  mock_resource "scaleway_vpc_gateway_network" {
    defaults = { id = "fr-par-2/c1c1c1c1-b2b2-c3c3-d4d4-e5e5e5e5e5e5" }
  }
  mock_resource "scaleway_iam_application" {
    defaults = { id = "d1d1d1d1-b2b2-c3c3-d4d4-e5e5e5e5e5e5" }
  }
  mock_resource "scaleway_instance_security_group" {
    defaults = { id = "fr-par-2/e1e1e1e1-b2b2-c3c3-d4d4-e5e5e5e5e5e5" }
  }
  mock_resource "scaleway_object_bucket" {
    defaults = { id = "fr-par/trellis-backups-fr-par" }
  }
  mock_resource "scaleway_k8s_cluster" {
    defaults = {
      id         = "fr-par/11111111-2222-3333-4444-555555555555"
      kubeconfig = [{ host = "https://abc.api.k8s.fr-par.scw.cloud:6443", token = "mock", cluster_ca_certificate = "ZmFrZQ==", config_file = "" }]
    }
  }
  mock_resource "scaleway_block_volume" {
    defaults = { id = "fr-par-2/66666666-7777-8888-9999-000000000000" }
  }
  mock_resource "scaleway_instance_ip" {
    defaults = { id = "fr-par-2/aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee", address = "203.0.113.50" }
  }
  mock_resource "scaleway_instance_server" {
    defaults = { id = "fr-par-2/12121212-3434-5656-7878-909090909090" }
  }
  mock_resource "scaleway_iam_api_key" {
    defaults = { access_key = "SCWFAKEACCESSKEY0000", secret_key = "fake-secret" }
  }
  mock_resource "scaleway_key_manager_key" {
    defaults = { id = "fr-par/99999999-8888-7777-6666-555555555555" }
  }
}
mock_provider "kubernetes" {}
mock_provider "helm" {}

variables {
  domain         = "sync.example.com"
  acme_email     = "ops@example.com"
  image_digest   = "sha256:7777777777777777777777777777777777777777777777777777777777777777"
  operator_cidrs = ["203.0.113.0/24"]
  library_tokens = ["fake-library-token-000000000"]
  metrics_token  = "fake-metrics-token-0000"
  replica_token  = "fake-replica-token-0000000000000000000"
}

run "kapsule_private_pool" {
  command = apply

  assert {
    condition     = scaleway_k8s_pool.this[0].public_ip_disabled && scaleway_k8s_cluster.this[0].private_network_id == scaleway_vpc_private_network.this.id
    error_message = "nodes have no public IPs and sit on the private network"
  }
  assert {
    condition     = one(scaleway_vpc_gateway_network.this.ipam_config).push_default_route && !scaleway_vpc_public_gateway.this.bastion_enabled
    error_message = "egress through the gateway, no bastion by default"
  }
  assert {
    condition     = anytrue([for r in scaleway_k8s_acl.this[0].acl_rules : r.ip == "203.0.113.0/24"])
    error_message = "the API is limited to the operator networks"
  }
  assert {
    condition     = scaleway_object_bucket.backups.object_lock_enabled && one(scaleway_object_bucket.backups.versioning).enabled && one(one(scaleway_object_bucket_lock_configuration.backups.rule).default_retention).mode == "COMPLIANCE"
    error_message = "versioned bucket with a COMPLIANCE lock"
  }
  assert {
    condition     = one(one(scaleway_object_bucket_server_side_encryption_configuration.backups.rule).apply_server_side_encryption_by_default).kms_master_key_id == scaleway_key_manager_key.this.id
    error_message = "backups encrypted with the Key Manager key"
  }
  assert {
    condition     = !contains(one(scaleway_iam_policy.backup.rule).permission_set_names, "ObjectStorageFullAccess")
    error_message = "the backup application has object read / write only"
  }
  assert {
    condition     = module.trellis[0].values.mode == "ha" && module.trellis[0].values.ingress.className == "traefik"
    error_message = "chart in mode ha behind Traefik"
  }
}

run "ha_instances" {
  command   = apply
  state_key = "ha"
  variables {
    layout = "ha"
  }
  assert {
    condition     = scaleway_instance_security_group.vm[0].inbound_default_policy == "drop" && alltrue([for r in scaleway_instance_security_group.vm[0].inbound_rule : contains([80, 443], r.port)])
    error_message = "inbound dropped except 80 / 443"
  }
  assert {
    condition     = scaleway_instance_server.vm["primary"].ip_id == scaleway_instance_ip.trellis[0].id && scaleway_instance_server.vm["standby"].ip_id == null
    error_message = "the flexible IP starts on the primary"
  }
  assert {
    condition     = strcontains(scaleway_instance_server.vm["primary"].user_data["cloud-init"], "scsi-0SCW_sbs_volume-66666666-7777-8888-9999-000000000000")
    error_message = "the data volume is mounted"
  }
  assert {
    condition     = module.cloudinit["standby"].environment.TRELLIS_SYNC_ROLE == "standby" && length(module.trellis) == 0
    error_message = "standby role; no chart"
  }
}

run "kapsule_needs_operator_networks" {
  command = plan
  variables {
    operator_cidrs = []
  }
  expect_failures = [scaleway_k8s_cluster.this[0]]
}
