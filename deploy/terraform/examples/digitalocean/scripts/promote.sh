#!/bin/sh
# promote.sh <reserved-ip> <standby-droplet-id>   (doctl, DIGITALOCEAN_ACCESS_TOKEN set)
# Fail over a DigitalOcean HA pair: power off the old primary (if you confirm), assign the reserved IP to the
# standby, then run /usr/local/sbin/trellis-promote on the standby (Recovery Console, or SSH when allowed).
set -eu
ip=$1; standby=$2
old=$(doctl compute reserved-ip get "$ip" --format DropletID --no-header 2>/dev/null || true)
if [ -n "$old" ] && [ "$old" != "$standby" ]; then
  printf 'Power off the old primary (droplet %s) to prevent split brain? [y/N] ' "$old"
  read -r answer
  [ "$answer" = "y" ] && doctl compute droplet-action power-off "$old" --wait
fi
doctl compute reserved-ip-action assign "$ip" "$standby"
echo "Reserved IP now on droplet $standby. Promote it: sudo /usr/local/sbin/trellis-promote"
