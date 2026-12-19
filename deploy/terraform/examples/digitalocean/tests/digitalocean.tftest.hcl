# terraform test with mock providers: no DigitalOcean account and no cluster are contacted.
mock_provider "digitalocean" {
  mock_resource "digitalocean_kubernetes_cluster" {
    defaults = {
      kube_config = [{ host = "https://abc.k8s.ondigitalocean.com", token = "mock", cluster_ca_certificate = "ZmFrZQ==", client_certificate = "", client_key = "", raw_config = "", expires_at = "" }]
    }
  }
  mock_resource "digitalocean_droplet" {
    defaults = { id = "500001", ipv4_address = "203.0.113.40" }
  }
  mock_resource "digitalocean_reserved_ip" {
    defaults = { ip_address = "203.0.113.20" }
  }
  mock_resource "digitalocean_spaces_key" {
    defaults = { access_key = "fake-access", secret_key = "fake-secret" }
  }
}
mock_provider "kubernetes" {}
mock_provider "helm" {}

variables {
  domain         = "sync.example.com"
  acme_email     = "ops@example.com"
  image_digest   = "sha256:6666666666666666666666666666666666666666666666666666666666666666"
  operator_cidrs = ["203.0.113.0/24"]
  library_tokens = ["fake-library-token-000000000"]
  metrics_token  = "fake-metrics-token-0000"
  replica_token  = "fake-replica-token-0000000000000000000"
}

run "doks_cluster" {
  command = apply

  assert {
    condition     = digitalocean_kubernetes_cluster.this[0].ha && one(digitalocean_kubernetes_cluster.this[0].control_plane_firewall).enabled && tolist(one(digitalocean_kubernetes_cluster.this[0].control_plane_firewall).allowed_addresses) == tolist(["203.0.113.0/24"])
    error_message = "HA control plane behind a firewall limited to the operator networks"
  }
  assert {
    condition     = digitalocean_kubernetes_cluster.this[0].vpc_uuid == digitalocean_vpc.this.id && length(digitalocean_droplet.vm) == 0
    error_message = "cluster in the VPC, no Droplets"
  }
  assert {
    condition     = one(digitalocean_spaces_bucket.backups.versioning).enabled && one(digitalocean_spaces_bucket.backups.lifecycle_rule).enabled && digitalocean_spaces_bucket.backups.acl == "private"
    error_message = "private, versioned bucket with a lifecycle"
  }
  assert {
    condition     = one(digitalocean_spaces_key.backup.grant).bucket == digitalocean_spaces_bucket.backups.name && one(digitalocean_spaces_key.backup.grant).permission == "readwrite"
    error_message = "the Spaces key only reaches the backup bucket"
  }
  assert {
    condition     = module.trellis[0].values.mode == "ha" && module.trellis[0].values.ingress.className == "traefik"
    error_message = "chart in mode ha behind Traefik"
  }
}

run "ha_droplets" {
  command   = apply
  state_key = "ha"
  variables {
    layout = "ha"
  }
  assert {
    condition     = length(digitalocean_droplet.vm) == 2 && alltrue([for d in digitalocean_droplet.vm : d.vpc_uuid == digitalocean_vpc.this.id && !d.droplet_agent])
    error_message = "two Droplets in the VPC"
  }
  assert {
    condition     = !anytrue([for r in digitalocean_firewall.vm[0].inbound_rule : r.port_range == "22"])
    error_message = "no SSH without SSH keys"
  }
  assert {
    condition     = digitalocean_reserved_ip_assignment.trellis[0].droplet_id == 500001
    error_message = "reserved IP starts on the primary"
  }
  assert {
    condition     = module.cloudinit["standby"].environment.TRELLIS_SYNC_ROLE == "standby" && module.cloudinit["primary"].summary.ssh_password_auth == false
    error_message = "standby role, no SSH passwords"
  }
  assert {
    condition     = length(module.trellis) == 0
    error_message = "no chart on the Droplet layouts"
  }
}

run "doks_needs_operator_networks" {
  command = plan
  variables {
    operator_cidrs = []
  }
  expect_failures = [digitalocean_kubernetes_cluster.this[0]]
}

run "refuses_ssh_to_the_world" {
  command = plan
  variables {
    operator_cidrs = ["0.0.0.0/0"]
  }
  expect_failures = [var.operator_cidrs]
}
