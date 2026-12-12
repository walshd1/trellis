#!/bin/sh
# promote.sh <datacenter> <public-lan> <service-ip> <standby-server> <standby-nic> <primary-server>   (ionosctl)
# Fail over an IONOS HA pair: stop the old primary (if you confirm), make the standby's NIC the active one for the
# failover IP, then run /usr/local/sbin/trellis-promote on the standby (remote console).
set -eu
dc=$1; lan=$2; ip=$3; standby=$4; nic=$5; primary=$6
printf 'Stop the old primary %s to prevent split brain? [y/N] ' "$primary"
read -r answer
[ "$answer" = "y" ] && ionosctl server stop --datacenter-id "$dc" --server-id "$primary" --wait-for-request
ionosctl ipfailover remove --datacenter-id "$dc" --lan-id "$lan" --ip "$ip" --force --wait-for-request || true
ionosctl ipfailover add --datacenter-id "$dc" --lan-id "$lan" --server-id "$standby" --nic-id "$nic" --ip "$ip" --wait-for-request
echo "Failover IP now on the standby. Promote it: sudo /usr/local/sbin/trellis-promote"
