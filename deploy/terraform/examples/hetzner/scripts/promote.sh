#!/bin/sh
# promote.sh <floating-ip-id> <standby-server-name>   (hcloud CLI, HCLOUD_TOKEN set)
# Fail over a Hetzner HA pair: power off the old primary (if you confirm), assign the floating IP to the standby,
# then run /usr/local/sbin/trellis-promote on the standby (Hetzner console, or SSH when admin_cidrs allow it).
set -eu
fip=$1; standby=$2
old=$(hcloud floating-ip describe "$fip" -o format='{{.Server.Name}}' 2>/dev/null || true)
if [ -n "$old" ] && [ "$old" != "$standby" ]; then
  printf 'Power off the old primary %s to prevent split brain? [y/N] ' "$old"
  read -r answer
  [ "$answer" = "y" ] && hcloud server poweroff "$old"
fi
hcloud floating-ip assign "$fip" "$standby"
echo "Floating IP now on $standby. Promote it: sudo /usr/local/sbin/trellis-promote (console or SSH)."
echo "The floating IP must be configured on the standby's interface: cloud-init adds it on first boot of every role (README)."
