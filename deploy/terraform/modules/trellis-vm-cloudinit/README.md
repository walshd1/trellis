# Module `trellis-vm-cloudinit`

Renders the cloud-init document (`output.user_data`) of a VM that runs the hardened Trellis Compose setup. Every VM
example uses it. No provider; Ubuntu 24.04 LTS is the tested base image.

What the VM gets:

- **Compose project** in `/opt/trellis`: the sync server pinned **by digest** (tags are refused) and Caddy for TLS, with the
  same hardening as `server/docker-compose.yml` (read-only root, tmpfs, no capabilities, no privilege gain, limits,
  init, health check, 30 s stop grace, rotated logs). Data in `/var/lib/trellis/data` (`0700`, uid 1000), optionally on
  a separate disk (`data_device`, ext4, mounted `noexec,nosuid,nodev`).
- **Roles**: `single`, or an HA pair on two VMs: `primary` and `standby`. The standby replicates from
  `https://<domain>` (TLS, through the address that points at the primary) and is promoted by hand with
  `/usr/local/sbin/trellis-promote` after the public address moved (each example documents its move script).
  Until then the standby's Caddy cannot get an ACME certificate for the domain; it does after the move.
- **systemd** `trellis.service`: writes `/etc/trellis/secrets.env` (`0600`) with `/usr/local/sbin/trellis-secrets`, then
  `docker compose up -d --wait`.
- **Secrets**: `secrets_command` (preferred) runs at every start and prints the env file, for example from AWS Secrets
  Manager, Google Secret Manager or Azure Key Vault using the VM's identity, so secrets are never in user data or
  Terraform state. `secrets_env` is the fallback for targets without a secret manager: it lands in user data and state.
- **Backups**: `trellis-backup.timer` (nightly, randomised 30 min, persistent) runs `trellis-sync-server backup` +
  `verify` on the ready primary only and copies the result with `rclone` to object storage (`s3`, `gcs`, `azureblob`,
  `swift`), authenticating with the VM identity or `RCLONE_CONFIG_BACKUP_*` lines in the secret env; `encrypt = true`
  adds an rclone crypt layer (`RCLONE_CONFIG_BACKUPCRYPT_PASSWORD`, rclone-obscured).
- **On-prem extras** (targets without a provider firewall or a cloud API that moves addresses: Proxmox VE, XCP-ng,
  vSphere, bare metal): `host_firewall` turns on ufw (inbound denied except 443/tcp, 443/udp and 80/tcp from
  `client_cidrs`, SSH from `admin_cidrs`, metrics from `metrics_cidrs`; Docker publishes only Caddy's ports and the
  metrics bind address past it). `virtual_ip` installs `/usr/local/sbin/trellis-vip up|down|boot|status` and
  `trellis-vip.service` on both halves of an HA pair: the primary (`active = true`) takes the address at first
  boot; `up` refuses while another host answers for it (ARP duplicate address detection); at boot only the last
  owner takes it again, and only if nobody else holds it. `examples/bare-metal/scripts/promote.sh` moves it.
- **SSH**: password login and root login off, no keys unless `ssh_authorized_keys` is set (use the target's session
  manager instead). **Unattended security updates** on.

Tests: `terraform test` in this directory.
