#!/bin/sh
# promote.sh <resource-group> <name>
# Fail over an azure-vm HA pair: stop the old primary (if you confirm), move the public IP to the standby's NIC,
# promote the standby with Run Command. Then rebuild the old primary as the new standby.
set -eu
rg=$1; name=$2

printf 'Stop (deallocate) the old primary %s-primary to prevent split brain? [y/N] ' "$name"
read -r answer
if [ "$answer" = "y" ]; then
  az vm deallocate --resource-group "$rg" --name "$name-primary"
fi
az network nic ip-config update --resource-group "$rg" --nic-name "$name-primary-nic" --name primary --remove publicIpAddress
az network nic ip-config update --resource-group "$rg" --nic-name "$name-standby-nic" --name primary --public-ip-address "$name-ip"
az vm run-command invoke --resource-group "$rg" --name "$name-standby" --command-id RunShellScript \
  --scripts '/usr/local/sbin/trellis-promote'
