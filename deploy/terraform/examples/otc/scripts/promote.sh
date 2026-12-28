#!/bin/sh
# promote.sh <eip-id> <standby-port-id> <primary-server-id>   (openstack CLI with OTC credentials, OS_* set)
# Fail over an OTC HA pair: stop the old primary (if you confirm), move the EIP to the standby's port, then run
# /usr/local/sbin/trellis-promote on the standby (remote login through the console).
set -eu
eip=$1; port=$2; primary=$3
printf 'Stop the old primary %s to prevent split brain? [y/N] ' "$primary"
read -r answer
[ "$answer" = "y" ] && openstack server stop "$primary"
openstack floating ip unset --port "$eip" || true
openstack floating ip set --port "$port" "$eip"
echo "EIP now on the standby. Promote it: sudo /usr/local/sbin/trellis-promote"
