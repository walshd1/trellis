# terraform test with mock providers: no STACKIT project and no cluster are contacted.
mock_provider "stackit" {
  mock_resource "stackit_ske_kubeconfig" {
    defaults = {
      kube_config = "apiVersion: v1\nkind: Config\nclusters:\n- name: trellis\n  cluster:\n    server: https://api.trellis.example.ske.eu01.stackit.cloud\n    certificate-authority-data: ZmFrZQ==\nusers:\n- name: trellis\n  user:\n    client-certificate-data: ZmFrZQ==\n    client-key-data: ZmFrZQ==\n"
    }
  }
  mock_resource "stackit_objectstorage_credentials_group" {
    defaults = { credentials_group_id = "10000000-0000-4000-8000-000000000001" }
  }
  mock_resource "stackit_objectstorage_credential" {
    defaults = { access_key = "fake-access", secret_access_key = "fake-secret" }
  }
  mock_resource "stackit_network" {
    defaults = { network_id = "20000000-0000-4000-8000-000000000002" }
  }
  mock_resource "stackit_security_group" {
    defaults = { security_group_id = "30000000-0000-4000-8000-000000000003" }
  }
  mock_resource "stackit_network_interface" {
    defaults = { network_interface_id = "40000000-0000-4000-8000-000000000004" }
  }
  mock_resource "stackit_volume" {
    defaults = { volume_id = "50000000-0000-4000-8000-000000000005" }
  }
  mock_resource "stackit_server" {
    defaults = { server_id = "60000000-0000-4000-8000-000000000006" }
  }
  mock_resource "stackit_public_ip" {
    defaults = { public_ip_id = "70000000-0000-4000-8000-000000000007", ip = "203.0.113.60" }
  }
  mock_resource "stackit_kms_keyring" {
    defaults = { keyring_id = "80000000-0000-4000-8000-000000000008" }
  }
  mock_resource "stackit_kms_key" {
    defaults = { key_id = "90000000-0000-4000-8000-000000000009" }
  }
}
mock_provider "kubernetes" {}
mock_provider "helm" {}

variables {
  project_id     = "00000000-1111-4222-8333-444444444444"
  domain         = "sync.example.com"
  acme_email     = "ops@example.com"
  image_digest   = "sha256:8888888888888888888888888888888888888888888888888888888888888888"
  operator_cidrs = ["203.0.113.0/24"]
  library_tokens = ["fake-library-token-000000000"]
  metrics_token  = "fake-metrics-token-0000"
  replica_token  = "fake-replica-token-0000000000000000000"
}

run "ske_cluster" {
  command = apply

  assert {
    condition     = stackit_ske_cluster.this[0].extensions.acl.enabled && stackit_ske_cluster.this[0].extensions.acl.allowed_cidrs == tolist(["203.0.113.0/24"])
    error_message = "the API is limited to the operator networks"
  }
  assert {
    condition     = stackit_objectstorage_bucket.backups.object_lock && stackit_objectstorage_default_retention.backups.mode == "COMPLIANCE" && stackit_objectstorage_default_retention.backups.days == 30
    error_message = "backups locked in COMPLIANCE mode"
  }
  assert {
    condition     = module.trellis[0].values.mode == "ha" && module.trellis[0].values.ingress.className == "traefik"
    error_message = "chart in mode ha behind Traefik"
  }
  assert {
    condition     = length(stackit_server.vm) == 0
    error_message = "no servers on the ske layout"
  }
}

run "ha_servers_with_cmk" {
  command   = apply
  state_key = "ha"
  variables {
    layout                     = "ha"
    server_image_id            = "a0000000-0000-4000-8000-00000000000a"
    volume_kms_service_account = "volumes@sa.stackit.cloud"
  }
  assert {
    condition     = alltrue([for r in stackit_security_group_rule.in : contains([80, 443], r.port_range.min) && r.direction == "ingress"]) && !contains([for r in stackit_security_group_rule.in : r.port_range.min], 22)
    error_message = "only 80 / 443 inbound, no SSH"
  }
  assert {
    condition     = alltrue([for v in stackit_volume.data : v.encryption_parameters.kek_key_id == stackit_kms_key.data[0].key_id])
    error_message = "data volumes encrypted with the KMS key"
  }
  assert {
    condition     = stackit_public_ip.trellis[0].network_interface_id == stackit_network_interface.vm["primary"].network_interface_id
    error_message = "the service IP starts on the primary"
  }
  assert {
    condition     = stackit_server.vm["primary"].availability_zone != stackit_server.vm["standby"].availability_zone
    error_message = "primary and standby in different zones"
  }
  assert {
    condition     = module.cloudinit["standby"].environment.TRELLIS_SYNC_ROLE == "standby" && module.cloudinit["primary"].summary.ssh_password_auth == false
    error_message = "standby role, no SSH passwords"
  }
}

run "ske_needs_operator_networks" {
  command = plan
  variables {
    operator_cidrs = []
  }
  expect_failures = [stackit_ske_cluster.this[0]]
}
