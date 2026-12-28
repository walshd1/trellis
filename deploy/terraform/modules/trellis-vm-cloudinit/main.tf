# Builds the cloud-config: packages (Docker, rclone, unattended-upgrades), SSH hardening (keys only, no root, no
# passwords), the Compose project in /opt/trellis, a systemd unit that fetches the secrets and starts it, and the
# nightly backup timer. Everything is rendered here so tests can check it without a VM.

locals {
  standby = var.role == "standby"
  base_env = {
    TRELLIS_SYNC_DATA_DIR     = "/data"
    TRELLIS_SYNC_PUBLIC_URL   = "https://${var.domain}"
    TRELLIS_SYNC_TRUST_PROXY  = "1"
    TRELLIS_SHUTDOWN_GRACE_MS = "20000"
  }
  role_env = var.role == "single" ? {} : merge(
    { TRELLIS_SYNC_ROLE = var.role },
    local.standby ? { TRELLIS_SYNC_REPLICA_FROM = coalesce(var.replication_url, "https://${var.domain}") } : {}
  )
  metrics_env = var.metrics == "" ? {} : { TRELLIS_METRICS = "1", TRELLIS_METRICS_ADDR = "0.0.0.0:9464" }
  env         = merge(local.base_env, local.role_env, local.metrics_env, var.extra_env)

  compose = templatefile("${path.module}/templates/compose.yml.tftpl", {
    role        = var.role
    image       = var.image
    caddy_image = var.caddy_image
    env         = local.env
    metrics     = var.metrics
  })
  caddyfile = templatefile("${path.module}/templates/Caddyfile.tftpl", {
    domain     = var.domain
    tls_mode   = var.tls_mode
    acme_email = var.acme_email
  })
  secrets_script = templatefile("${path.module}/templates/trellis-secrets.sh.tftpl", {
    secrets_command = var.secrets_command
  })

  backup_on = var.backup != null
  # rclone remote "backup" authenticates with the VM identity (env_auth / service account / managed identity) unless
  # the secret environment carries RCLONE_CONFIG_BACKUP_* keys; "backupcrypt" optionally encrypts on top.
  rclone_auth = {
    s3        = { env_auth = "true" }
    gcs       = { env_auth = "true", bucket_policy_only = "true" }
    azureblob = { use_msi = "true" }
    swift     = { env_auth = "true" }
  }
  rclone_conf = local.backup_on ? join("\n", concat(
    ["[backup]", "type = ${var.backup.remote_type}"],
    [for k, v in merge(local.rclone_auth[var.backup.remote_type], var.backup.options) : "${k} = ${v}"],
    var.backup.encrypt ? ["", "[backupcrypt]", "type = crypt", "remote = backup:${var.backup.bucket}/${var.backup.prefix}", "filename_encryption = standard"] : [],
    [""]
  )) : ""
  remote_path = local.backup_on ? (var.backup.encrypt ? "backupcrypt:" : "backup:${var.backup.bucket}/${var.backup.prefix}") : ""
  backup_script = local.backup_on ? templatefile("${path.module}/templates/trellis-backup.sh.tftpl", {
    remote_path = local.remote_path
    keep_local  = var.backup.keep_local
  }) : ""

  unit = <<-EOT
    [Unit]
    Description=Trellis sync server (Docker Compose)
    Requires=docker.service
    After=docker.service network-online.target
    Wants=network-online.target

    [Service]
    Type=oneshot
    RemainAfterExit=yes
    WorkingDirectory=/opt/trellis
    ExecStartPre=/usr/local/sbin/trellis-secrets
    ExecStart=/usr/bin/docker compose up -d --wait --wait-timeout 300
    ExecStop=/usr/bin/docker compose down --timeout 30
    TimeoutStartSec=600

    [Install]
    WantedBy=multi-user.target
  EOT

  backup_service = <<-EOT
    [Unit]
    Description=Trellis nightly backup to object storage
    Requires=trellis.service
    After=trellis.service

    [Service]
    Type=oneshot
    ExecStart=/usr/local/sbin/trellis-backup
    Nice=10
    IOSchedulingClass=idle
  EOT

  backup_timer = <<-EOT
    [Unit]
    Description=Nightly Trellis backup

    [Timer]
    OnCalendar=${try(var.backup.schedule, "")}
    RandomizedDelaySec=30m
    Persistent=true

    [Install]
    WantedBy=timers.target
  EOT

  # host firewall (ufw) for targets without a provider firewall; rules are added, existing ones are kept
  fw = var.host_firewall
  firewall_rules = local.fw == null ? [] : tolist(concat(
    ["default deny incoming", "default allow outgoing"],
    flatten([for c in local.fw.client_cidrs : [
      "allow proto tcp from ${c} to any port 443 comment trellis-https",
      "allow proto udp from ${c} to any port 443 comment trellis-http3",
      "allow proto tcp from ${c} to any port 80 comment trellis-acme",
    ]]),
    [for c in local.fw.admin_cidrs : "allow proto tcp from ${c} to any port 22 comment admin-ssh"],
    [for c in local.fw.metrics_cidrs : "allow proto tcp from ${c} to any port 9464 comment trellis-metrics"],
    ["--force enable"]
  ))
  firewall_cmds = [for r in local.firewall_rules : concat(["ufw"], split(" ", r))]

  vip_script = var.virtual_ip == null ? "" : templatefile("${path.module}/templates/trellis-vip.sh.tftpl", {
    address   = var.virtual_ip.address
    ip        = split("/", var.virtual_ip.address)[0]
    interface = var.virtual_ip.interface
  })
  vip_active = try(var.virtual_ip.active, false)
  vip_unit   = <<-EOT
    [Unit]
    Description=Trellis HA virtual IP (re-taken at boot only by its owner, and only if no other host answers for it)
    Wants=network-online.target
    After=network-online.target
    Before=trellis.service

    [Service]
    Type=oneshot
    RemainAfterExit=yes
    ExecStart=/usr/local/sbin/trellis-vip boot

    [Install]
    WantedBy=multi-user.target
  EOT

  sshd_hardening = <<-EOT
    # deploy/terraform trellis-vm-cloudinit: keys only, no root, no passwords
    PasswordAuthentication no
    KbdInteractiveAuthentication no
    PermitRootLogin no
    PermitEmptyPasswords no
    X11Forwarding no
    AllowAgentForwarding no
    MaxAuthTries 3
  EOT

  auto_upgrades = <<-EOT
    APT::Periodic::Update-Package-Lists "1";
    APT::Periodic::Unattended-Upgrade "1";
    APT::Periodic::AutocleanInterval "7";
  EOT

  write_files = concat(
    [
      { path = "/opt/trellis/compose.yml", permissions = "0644", owner = "root:root", content = local.compose },
      { path = "/etc/trellis/Caddyfile", permissions = "0644", owner = "root:root", content = local.caddyfile },
      { path = "/usr/local/sbin/trellis-secrets", permissions = "0700", owner = "root:root", content = local.secrets_script },
      { path = "/usr/local/sbin/trellis-promote", permissions = "0700", owner = "root:root", content = file("${path.module}/templates/trellis-promote.sh") },
      { path = "/etc/systemd/system/trellis.service", permissions = "0644", owner = "root:root", content = local.unit },
      { path = "/etc/ssh/sshd_config.d/10-trellis-hardening.conf", permissions = "0644", owner = "root:root", content = local.sshd_hardening },
      { path = "/etc/apt/apt.conf.d/20auto-upgrades", permissions = "0644", owner = "root:root", content = local.auto_upgrades },
    ],
    var.secrets_command == "" ? [
      { path = "/etc/trellis/secrets.env.inline", permissions = "0600", owner = "root:root", content = var.secrets_env },
    ] : [],
    var.virtual_ip == null ? [] : [
      { path = "/usr/local/sbin/trellis-vip", permissions = "0700", owner = "root:root", content = local.vip_script },
      { path = "/etc/systemd/system/trellis-vip.service", permissions = "0644", owner = "root:root", content = local.vip_unit },
    ],
    local.backup_on ? [
      { path = "/etc/trellis/rclone.conf", permissions = "0600", owner = "root:root", content = local.rclone_conf },
      { path = "/usr/local/sbin/trellis-backup", permissions = "0700", owner = "root:root", content = local.backup_script },
      { path = "/etc/systemd/system/trellis-backup.service", permissions = "0644", owner = "root:root", content = local.backup_service },
      { path = "/etc/systemd/system/trellis-backup.timer", permissions = "0644", owner = "root:root", content = local.backup_timer },
    ] : []
  )

  # extra_runcmd (for example installing a secret-manager CLI) runs before the service first starts
  runcmd = concat(
    [
      ["mkdir", "-p", "/var/lib/trellis/data", "/var/lib/trellis/backups", "/var/lib/trellis/caddy-data", "/var/lib/trellis/caddy-config"],
      ["chown", "1000:1000", "/var/lib/trellis/data", "/var/lib/trellis/backups"],
      ["chmod", "0700", "/var/lib/trellis/data", "/var/lib/trellis/backups", "/etc/trellis"],
      ["systemctl", "restart", "ssh"],
    ],
    local.firewall_cmds,
    local.vip_active ? [["/usr/local/sbin/trellis-vip", "up"]] : [],
    var.virtual_ip == null ? [] : [["systemctl", "enable", "trellis-vip.service"]],
    [for c in var.extra_runcmd : ["sh", "-c", c]],
    [
      ["systemctl", "daemon-reload"],
      ["systemctl", "enable", "--now", "trellis.service"],
    ],
    local.backup_on ? [["systemctl", "enable", "--now", "trellis-backup.timer"]] : []
  )

  cloud_config = merge(
    {
      ssh_pwauth      = false
      disable_root    = true
      timezone        = "UTC"
      package_update  = var.install_packages
      package_upgrade = var.install_packages
      users = [{
        name                = var.admin_user
        groups              = ["sudo"]
        shell               = "/bin/bash"
        sudo                = "ALL=(ALL) NOPASSWD:ALL"
        lock_passwd         = true
        ssh_authorized_keys = var.ssh_authorized_keys
      }]
      write_files = local.write_files
      runcmd      = local.runcmd
    },
    # optional parts: a one-element list when on, empty when off (keeps the object types apart)
    concat([for _ in(var.install_packages ? [1] : []) : {
      packages = concat(
        ["docker.io", "docker-compose-v2", "rclone", "unattended-upgrades", "ca-certificates"],
        var.host_firewall == null ? [] : ["ufw"],
        var.virtual_ip == null ? [] : ["iputils-arping"],
        var.extra_packages
      )
      }],
      [for _ in(var.data_device == "" ? [] : [1]) : {
        # a volume attached after boot starts may appear late: wait up to 5 minutes before disk_setup runs
        bootcmd  = [["sh", "-c", "for i in $(seq 1 60); do [ -e '${var.data_device}' ] && exit 0; sleep 5; done; echo 'trellis: data device missing' >&2"]]
        fs_setup = [{ label = "trellis-data", filesystem = "ext4", device = var.data_device, overwrite = false }]
        mounts   = [["LABEL=trellis-data", "/var/lib/trellis", "ext4", "defaults,nofail,noexec,nosuid,nodev", "0", "2"]]
    }])...
  )
}
