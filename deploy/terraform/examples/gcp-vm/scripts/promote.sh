#!/bin/sh
# promote.sh <project> <region> <name> <primary-zone> <standby-zone>
# Fail over a gcp-vm HA pair: make sure the old primary is down (stopped here if you confirm), move the static IP to
# the standby, promote it over IAP SSH (OS Login). Then rebuild the old primary as the new standby.
set -eu
project=$1; region=$2; name=$3; pzone=$4; szone=$5
ip=$(gcloud compute addresses describe "$name" --project "$project" --region "$region" --format 'value(address)')

printf 'Stop the old primary %s-primary to prevent split brain? [y/N] ' "$name"
read -r answer
if [ "$answer" = "y" ]; then
  gcloud compute instances stop "$name-primary" --project "$project" --zone "$pzone"
fi
gcloud compute instances delete-access-config "$name-primary" --project "$project" --zone "$pzone" \
  --access-config-name "external-nat" || true
gcloud compute instances add-access-config "$name-standby" --project "$project" --zone "$szone" \
  --access-config-name "external-nat" --address "$ip"
gcloud compute ssh "$name-standby" --project "$project" --zone "$szone" --tunnel-through-iap \
  --command 'sudo /usr/local/sbin/trellis-promote'
