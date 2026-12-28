#!/bin/sh
# promote.sh <zone/ip-id> <zone/standby-id> <zone/primary-id>   (scw CLI configured for the project)
# Fail over a Scaleway HA pair: power off the old primary (if you confirm), move the flexible IP to the standby,
# then run /usr/local/sbin/trellis-promote on the standby (serial console, or SSH through the gateway bastion).
set -eu
ip=$1; standby=$2; primary=$3
zone=${ip%%/*}
printf 'Power off the old primary %s to prevent split brain? [y/N] ' "$primary"
read -r answer
[ "$answer" = "y" ] && scw instance server stop "${primary#*/}" zone="$zone" --wait
scw instance ip update "${ip#*/}" server="${standby#*/}" zone="$zone"
echo "Flexible IP now on $standby. Promote it: sudo /usr/local/sbin/trellis-promote"
