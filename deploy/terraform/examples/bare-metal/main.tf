# Trellis on your own servers, no cloud provider:
#   kubernetes = "none"      the hardened Compose setup (modules/trellis-vm-cloudinit) rendered as cloud-init files per
#                            server, optionally applied over SSH (layout single, or ha with a virtual IP);
#   kubernetes = "k3s"       k3s server cloud-configs (modules/k3s-cloudinit) for existing servers, the same way;
#   kubernetes = "existing"  the Helm chart (modules/trellis-k8s) on a cluster you already run.

locals {
  compose  = var.kubernetes == "none"
  k3s      = var.kubernetes == "k3s"
  roles    = local.compose ? (var.layout == "single" ? ["single"] : ["primary", "standby"]) : []
  k3s_keys = local.k3s ? sort([for k in keys(var.hosts) : k if can(regex("^k3s-[0-9]+$", k))]) : []
  # every server that gets a cloud-config, with its rendered user data
  servers = merge(
    { for r in local.roles : r => { address = try(var.hosts[r].address, ""), kind = "compose" } },
    { for k in local.k3s_keys : k => { address = var.hosts[k].address, kind = "k3s" } }
  )
  user_data = { for k, s in local.servers : k => s.kind == "compose" ? module.cloudinit[k].user_data : module.k3s[k].user_data }
  meta_data = { for k, s in local.servers : k => "instance-id: ${var.name}-${k}\nlocal-hostname: ${var.name}-${k}\n" }

  secrets_env = var.secrets_command != "" ? null : join("\n", compact([
    "TRELLIS_SYNC_TOKENS=${join(",", var.library_tokens)}",
    var.layout == "ha" ? "TRELLIS_SYNC_REPLICA_TOKEN=${var.replica_token}" : "",
  ]))
  k3s_first = length(local.k3s_keys) > 0 ? var.hosts[local.k3s_keys[0]].address : ""
}

# ---------------------------------------------------------------- kubernetes = none: Compose servers
module "cloudinit" {
  source   = "../../modules/trellis-vm-cloudinit"
  for_each = toset(local.roles)

  role                = each.key
  domain              = var.domain
  image               = var.image
  tls_mode            = var.tls_mode
  acme_email          = var.acme_email
  ssh_authorized_keys = var.ssh_public_keys
  data_device         = var.data_device
  install_packages    = var.install_packages
  host_firewall       = var.host_firewall ? { client_cidrs = var.client_cidrs, admin_cidrs = var.admin_cidrs } : null
  virtual_ip          = var.layout == "ha" && var.virtual_ip != "" ? { address = var.virtual_ip, interface = var.interface, active = each.key == "primary" } : null
  secrets_command     = var.secrets_command
  secrets_env         = local.secrets_env
  backup = var.backup == null ? null : {
    remote_type = "s3"
    bucket      = var.backup.bucket
    encrypt     = var.backup.encrypt
    options = merge(
      { provider = var.backup.provider, endpoint = var.backup.endpoint, env_auth = "false", acl = "private" },
      var.backup.region != "" ? { region = var.backup.region } : {}
    )
  }
}

# ---------------------------------------------------------------- kubernetes = k3s: k3s servers
module "k3s" {
  source   = "../../modules/k3s-cloudinit"
  for_each = toset(local.k3s_keys)

  role                = "server"
  k3s_version         = var.k3s_version
  token               = var.k3s_token
  server_url          = each.key == local.k3s_keys[0] ? "" : "https://${local.k3s_first}:6443"
  private_interface   = var.k3s_private_interface
  tls_san             = [var.hosts[each.key].address]
  ssh_authorized_keys = var.ssh_public_keys
}

# ---------------------------------------------------------------- rendered files (both delivery modes)
# user-data may hold secrets (k3s token; library tokens when secrets_command is empty): 0600 in a 0700 directory.
resource "local_sensitive_file" "user_data" {
  for_each             = local.servers
  filename             = "${var.output_dir}/${each.key}/user-data"
  content              = local.user_data[each.key]
  file_permission      = "0600"
  directory_permission = "0700"

  lifecycle {
    precondition {
      condition     = !local.compose || (contains(keys(var.hosts), each.key) || var.delivery == "files")
      error_message = "delivery = ssh needs an address in hosts for every role (single, or primary and standby)."
    }
    precondition {
      condition     = !local.compose || (var.image != "" && (var.secrets_command != "" || length(var.library_tokens) > 0))
      error_message = "kubernetes = none needs image, and secrets_command or library_tokens."
    }
    precondition {
      condition     = !local.compose || var.layout != "ha" || var.virtual_ip != ""
      error_message = "layout ha needs virtual_ip."
    }
    precondition {
      condition     = !local.k3s || length(var.k3s_token) >= 32
      error_message = "kubernetes = k3s needs a k3s_token of 32+ characters."
    }
  }
}

resource "local_file" "meta_data" {
  for_each             = local.servers
  filename             = "${var.output_dir}/${each.key}/meta-data"
  content              = local.meta_data[each.key]
  file_permission      = "0644"
  directory_permission = "0700"
}

# ---------------------------------------------------------------- delivery = ssh
# The secret environment file goes first, straight from your disk: only its path is in state.
resource "terraform_data" "secrets" {
  for_each         = var.delivery == "ssh" && var.secrets_file != "" ? { for k, s in local.servers : k => s if s.kind == "compose" } : {}
  triggers_replace = [each.value.address]

  connection {
    type  = "ssh"
    host  = each.value.address
    port  = var.ssh_port
    user  = var.ssh_user
    agent = true
  }
  provisioner "file" {
    source      = var.secrets_file
    destination = "/tmp/trellis-secrets.env"
  }
  provisioner "remote-exec" {
    inline = [
      "sudo install -d -m 0700 /etc/trellis",
      "sudo install -m 0600 -o root -g root /tmp/trellis-secrets.env /etc/trellis/secrets.local.env",
      "shred -u /tmp/trellis-secrets.env 2>/dev/null || rm -f /tmp/trellis-secrets.env",
    ]
  }
}

resource "terraform_data" "apply" {
  for_each = var.delivery == "ssh" ? local.servers : {}
  # re-applied when the rendered configuration changes (only its hash is kept)
  triggers_replace = [each.value.address, nonsensitive(sha256(local.user_data[each.key]))]

  connection {
    type  = "ssh"
    host  = each.value.address
    port  = var.ssh_port
    user  = var.ssh_user
    agent = true
  }
  provisioner "file" {
    content     = local.user_data[each.key]
    destination = "/tmp/trellis-user-data"
  }
  provisioner "file" {
    content     = local.meta_data[each.key]
    destination = "/tmp/trellis-meta-data"
  }
  provisioner "file" {
    source      = "${path.module}/scripts/apply-cloud-init.sh"
    destination = "/tmp/trellis-apply-cloud-init.sh"
  }
  provisioner "remote-exec" {
    inline = [
      "sudo sh /tmp/trellis-apply-cloud-init.sh /tmp/trellis-user-data /tmp/trellis-meta-data",
      "rm -f /tmp/trellis-user-data /tmp/trellis-meta-data /tmp/trellis-apply-cloud-init.sh",
    ]
  }

  lifecycle {
    precondition {
      condition     = !var.host_firewall || !local.compose || length(var.admin_cidrs) > 0
      error_message = "delivery = ssh with host_firewall: set admin_cidrs to include your address, or ufw closes SSH behind you."
    }
    precondition {
      condition     = each.value.address != ""
      error_message = "delivery = ssh needs hosts[<role>].address."
    }
  }
  depends_on = [terraform_data.secrets]
}

# ---------------------------------------------------------------- kubernetes = existing: the Helm chart
module "trellis" {
  source = "../../modules/trellis-k8s"
  count  = var.kubernetes == "existing" ? 1 : 0

  mode                   = var.chart_mode
  public_host            = var.domain
  image_digest           = var.image_digest
  storage_class          = var.storage_class
  ingress                = var.ingress
  ingress_controller     = var.ingress_controller
  cert_manager           = var.cert_manager
  cluster_issuer         = var.cluster_issuer
  backup                 = var.chart_backup
  existing_secret        = var.existing_secret
  library_tokens         = var.chart_library_tokens
  metrics_token          = var.chart_metrics_token
  replica_token          = var.chart_replica_token
  node_token             = var.chart_node_token
  secret_revision        = var.secret_revision
  backup_credentials     = var.chart_backup_credentials
  use_backup_credentials = var.use_chart_backup_credentials
}

check "off_site_backup" {
  assert {
    condition     = !local.compose || var.backup != null
    error_message = "No backup target: set backup to S3-compatible object storage on another machine or site (README, \"Backups\")."
  }
}

check "ha_fencing" {
  assert {
    condition     = !local.compose || var.layout != "ha" || var.fence_command != ""
    error_message = "layout ha without fence_command: promote.sh can only stop the old primary over SSH. Prefer an out-of-band power-off (IPMI / Redfish / PDU)."
  }
}
