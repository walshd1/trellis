#!/bin/sh
# promote.sh <project> <service-ip-id> <standby-egress-ip-id> <standby-nic-id> <primary-server-id>   (stackit CLI)
# Fail over a STACKIT HA pair: stop the old primary (if you confirm), free the standby's network interface from its
# egress IP, attach the service IP to it, then run /usr/local/sbin/trellis-promote on the standby (server console).
set -eu
project=$1; service_ip=$2; egress_ip=$3; standby_nic=$4; primary=$5
printf 'Stop the old primary %s to prevent split brain? [y/N] ' "$primary"
read -r answer
[ "$answer" = "y" ] && stackit server stop "$primary" --project-id "$project" --assume-yes
stackit public-ip disassociate "$service_ip" --project-id "$project" --assume-yes || true
stackit public-ip disassociate "$egress_ip" --project-id "$project" --assume-yes
stackit public-ip update "$service_ip" --project-id "$project" --network-interface-id "$standby_nic" --assume-yes
echo "Service IP now on the standby. Promote it: sudo /usr/local/sbin/trellis-promote"
