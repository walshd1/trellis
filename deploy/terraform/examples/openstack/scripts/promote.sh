#!/bin/sh
# promote.sh <floating-ip> <standby-port-id> <primary-server-id>   (openstack CLI, OS_CLOUD or OS_* set)
# Fail over an OpenStack HA pair: stop the old primary (if you confirm), move the floating IP to the standby's port,
# then run /usr/local/sbin/trellis-promote on the standby (console, or SSH when admin_cidrs allow it).
set -eu
fip=$1; port=$2; primary=$3
printf 'Stop the old primary %s to prevent split brain? [y/N] ' "$primary"
read -r answer
[ "$answer" = "y" ] && openstack server stop "$primary"
openstack floating ip set --port "$port" "$fip"
echo "Floating IP $fip now on the standby. Promote it: sudo /usr/local/sbin/trellis-promote"
