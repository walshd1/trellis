# terraform test with a mock hcloud provider.
mock_provider "hcloud" {
  mock_resource "hcloud_volume" {
    defaults = { id = "100001" }
  }
  mock_resource "hcloud_floating_ip" {
    defaults = { id = "200001", ip_address = "203.0.113.20" }
  }
  mock_resource "hcloud_load_balancer" {
    defaults = { id = "300001", ipv4 = "203.0.113.30" }
  }
  mock_resource "hcloud_network" {
    defaults = { id = "400001" }
  }
  mock_resource "hcloud_server" {
    defaults = { id = "500001", ipv4_address = "203.0.113.40" }
  }
  mock_resource "hcloud_firewall" {
    defaults = { id = "600001" }
  }
  mock_resource "hcloud_placement_group" {
    defaults = { id = "700001" }
  }
}

variables {
  domain            = "sync.example.com"
  image             = "ghcr.io/walshd1/trellis-sync-server@sha256:8888888888888888888888888888888888888888888888888888888888888888"
  backup            = { bucket = "trellis-backups" }
  backup_access_key = "fake-access"
  backup_secret_key = "fake-secret"
  library_tokens    = ["fake-library-token-000000000"]
}

run "single_server" {
  command = apply

  assert {
    condition     = alltrue([for r in hcloud_firewall.this.rule : contains(["80", "443"], r.port)])
    error_message = "only 80 and 443 are open by default (no SSH)"
  }
  assert {
    condition     = one(hcloud_server.vm["single"].network).ip == "10.50.1.10"
    error_message = "the server sits on the private network"
  }
  assert {
    condition     = module.cloudinit["single"].summary.ssh_password_auth == false && module.cloudinit["single"].summary.backup_remote == "backup:trellis-backups/trellis"
    error_message = "no SSH passwords; backups to Object Storage"
  }
  assert {
    condition     = strcontains(hcloud_server.vm["single"].user_data, "scsi-0HC_Volume_100001")
    error_message = "the data volume is mounted"
  }
  assert {
    condition     = hcloud_server.vm["single"].delete_protection && hcloud_volume.data["single"].delete_protection
    error_message = "server and volume protected from deletion"
  }
}

run "ha_pair_with_floating_ip" {
  command   = apply
  state_key = "ha"
  variables {
    layout                = "ha"
    replica_token         = "fake-replica-token-0000000000000000000"
    backup_crypt_password = "fake-obscured"
  }
  assert {
    condition     = tostring(hcloud_floating_ip_assignment.trellis[0].server_id) == hcloud_server.vm["primary"].id
    error_message = "floating IP starts on the primary"
  }
  assert {
    condition     = module.cloudinit["standby"].environment.TRELLIS_SYNC_ROLE == "standby" && module.cloudinit["primary"].summary.backup_remote == "backupcrypt:"
    error_message = "standby role; encrypted backups"
  }
}

run "k3s_cluster" {
  command   = apply
  state_key = "k3s"
  variables {
    layout      = "k3s"
    k3s_token   = "fake-k3s-join-token-00000000000000000"
    admin_cidrs = ["203.0.113.10/32"]
  }
  assert {
    condition     = length(hcloud_server.k3s) == 3 && length(hcloud_server.vm) == 0
    error_message = "three k3s servers, no Compose servers"
  }
  assert {
    condition     = hcloud_load_balancer_service.k3s["443"].destination_port == 30443 && hcloud_load_balancer_service.k3s["443"].protocol == "tcp"
    error_message = "TCP pass-through to Traefik's TLS node port"
  }
  assert {
    condition     = anytrue([for r in hcloud_firewall.this.rule : r.port == "22" && r.source_ips == toset(["203.0.113.10/32"])])
    error_message = "SSH only from the admin networks"
  }
}

run "refuses_ssh_to_the_world" {
  command = plan
  variables {
    admin_cidrs = ["0.0.0.0/0"]
  }
  expect_failures = [var.admin_cidrs]
}
