# terraform test with a mock provider: no OpenStack cloud is contacted.
mock_provider "openstack" {
  mock_data "openstack_networking_network_v2" {
    defaults = { id = "e0000000-0000-4000-8000-0000000000e0" }
  }
  mock_resource "openstack_blockstorage_volume_v3" {
    defaults = { id = "c0000000-1111-4222-8333-444444444444" }
  }
  mock_resource "openstack_networking_floatingip_v2" {
    defaults = { address = "198.51.100.30" }
  }
  mock_resource "openstack_identity_application_credential_v3" {
    defaults = { id = "appcred00000000", secret = "fake-secret" }
  }
}

variables {
  auth_url       = "https://keystone.example-scs.cloud:5000/v3"
  domain         = "sync.example.com"
  image          = "ghcr.io/walshd1/trellis-sync-server@sha256:cdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcd"
  volume_type    = "LUKS"
  library_tokens = ["fake-library-token-000000000"]
}

run "single_server" {
  command = apply

  assert {
    condition     = openstack_networking_secgroup_v2.this.delete_default_rules && alltrue([for k, r in openstack_networking_secgroup_rule_v2.this : r.direction == "egress" || r.remote_group_id != null || contains([80, 443], r.port_range_min)])
    error_message = "default rules removed; only 80 / 443 from outside"
  }
  assert {
    condition     = openstack_blockstorage_volume_v3.data["single"].volume_type == "LUKS" && strcontains(openstack_compute_instance_v2.vm["single"].user_data, "virtio-c0000000-1111-4222-8")
    error_message = "encrypted volume type, mounted by its virtio id"
  }
  assert {
    condition     = openstack_objectstorage_container_v1.backups.versioning
    error_message = "versioned backup container"
  }
  assert {
    condition     = alltrue([for r in openstack_identity_application_credential_v3.backup.access_rules : r.service == "object-store" && strcontains(r.path, "/trellis-backups") && r.method != "DELETE"])
    error_message = "the backup credential only reaches the container, without delete"
  }
  assert {
    condition     = module.cloudinit["single"].summary.backup_remote == "backup:trellis-backups/trellis" && module.cloudinit["single"].summary.ssh_password_auth == false
    error_message = "Swift backups; no SSH passwords"
  }
}

run "ha_pair" {
  command   = apply
  state_key = "ha"
  variables {
    layout        = "ha"
    replica_token = "fake-replica-token-0000000000000000000"
  }
  assert {
    condition     = openstack_networking_floatingip_associate_v2.trellis[0].port_id == openstack_networking_port_v2.server["primary"].id
    error_message = "floating IP starts on the primary"
  }
  assert {
    condition     = contains(openstack_compute_servergroup_v2.this.policies, "soft-anti-affinity")
    error_message = "servers spread over hosts"
  }
  assert {
    condition     = module.cloudinit["standby"].environment.TRELLIS_SYNC_ROLE == "standby"
    error_message = "standby role"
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
    condition     = length(openstack_compute_instance_v2.k3s) == 3 && length(openstack_lb_member_v2.k3s) == 6
    error_message = "three k3s servers behind both listeners"
  }
  assert {
    condition     = openstack_lb_listener_v2.k3s["443"].protocol == "TCP" && openstack_lb_member_v2.k3s["443-k3s-1"].protocol_port == 30443
    error_message = "TCP pass-through to Traefik's TLS node port"
  }
  assert {
    condition     = openstack_networking_secgroup_rule_v2.this["in-ssh-203.0.113.10/32"].port_range_min == 22 && openstack_networking_secgroup_rule_v2.this["in-k3s-websecure"].remote_ip_prefix == "10.110.0.0/24"
    error_message = "SSH only from admin networks; node ports only from the subnet (Octavia)"
  }
}

run "refuses_ssh_to_the_world" {
  command = plan
  variables {
    admin_cidrs = ["0.0.0.0/0"]
  }
  expect_failures = [var.admin_cidrs]
}
