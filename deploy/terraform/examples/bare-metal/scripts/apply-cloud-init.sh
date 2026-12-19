#!/bin/sh
# apply-cloud-init.sh <user-data> <meta-data> [--reboot]
# Applies a Trellis cloud-config (rendered by this example) to an Ubuntu 24.04 server that is already installed:
# seeds cloud-init's NoCloud datasource with the two files and runs cloud-init once. Used by delivery = "ssh"
# (terraform_data remote-exec) and by hand:  scp out/single/* server: && ssh server sudo sh apply-cloud-init.sh user-data meta-data
#
# The installed network configuration is kept (cloud-init's network stage is disabled). --reboot runs cloud-init at the
# next boot instead of now (the most faithful run; use it if a stage fails when run by hand).
set -eu
[ $# -ge 2 ] || { echo "usage: apply-cloud-init.sh <user-data> <meta-data> [--reboot]" >&2; exit 2; }
ud=$1; md=$2; mode=${3:-now}
[ "$(id -u)" = 0 ] || { echo "apply-cloud-init.sh: run as root (sudo)" >&2; exit 1; }
head -n 1 "$ud" | grep -q '^#cloud-config' || { echo "apply-cloud-init.sh: $ud is not a cloud-config" >&2; exit 1; }

command -v cloud-init >/dev/null 2>&1 || { apt-get update -q && apt-get install -y -q cloud-init; }

seed=/var/lib/cloud/seed/nocloud
install -d -m 0700 "$seed"
install -m 0600 "$ud" "$seed/user-data"
install -m 0600 "$md" "$seed/meta-data"

# The Ubuntu server installer leaves cloud-init disabled after the first boot; read the NoCloud seed above only, and
# never touch the installed netplan configuration.
rm -f /etc/cloud/cloud-init.disabled
printf 'datasource_list: [ NoCloud, None ]\n' > /etc/cloud/cloud.cfg.d/90-trellis-datasource.cfg
printf 'network: {config: disabled}\n' > /etc/cloud/cloud.cfg.d/91-trellis-keep-network.cfg

cloud-init clean --logs
if [ "$mode" = "--reboot" ]; then
  echo "apply-cloud-init.sh: cloud-init runs at the next boot; rebooting"
  systemd-run --on-active=5 --timer-property=AccuracySec=1s systemctl reboot
  exit 0
fi
cloud-init init --local
cloud-init init
cloud-init modules --mode=config
cloud-init modules --mode=final
cloud-init status --long || true
# leave the seed readable by root only; it may hold the secret environment (secrets_command = "")
chmod 0600 "$seed/user-data"
