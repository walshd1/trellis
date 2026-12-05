#!/bin/sh
# promote.sh <region> <eip-allocation-id> <standby-instance-id>
# Fail over an aws-vm HA pair (docs/OPERATIONS.md "Promote runbook"):
#   1. you have made sure the old primary is down, or you stop it now (step 1 below asks);
#   2. the Elastic IP moves to the standby (--allow-reassociation takes it from the old primary);
#   3. the standby is promoted through SSM Run Command (no SSH).
# Afterwards rebuild the old primary as the new standby (docs/OPERATIONS.md), or swap the roles in Terraform.
set -eu
region=$1; alloc=$2; standby=$3

old=$(aws ec2 describe-addresses --region "$region" --allocation-ids "$alloc" --query 'Addresses[0].InstanceId' --output text)
if [ "$old" != "None" ] && [ "$old" != "$standby" ]; then
  printf 'Stop the current primary %s now to prevent split brain? [y/N] ' "$old"
  read -r answer
  if [ "$answer" = "y" ]; then
    aws ec2 stop-instances --region "$region" --instance-ids "$old" >/dev/null
    aws ec2 wait instance-stopped --region "$region" --instance-ids "$old"
  fi
fi

aws ec2 associate-address --region "$region" --allocation-id "$alloc" --instance-id "$standby" --allow-reassociation >/dev/null
echo "Elastic IP now on $standby"

cmd=$(aws ssm send-command --region "$region" --instance-ids "$standby" --document-name AWS-RunShellScript \
  --parameters 'commands=["/usr/local/sbin/trellis-promote"]' --query 'Command.CommandId' --output text)
aws ssm wait command-executed --region "$region" --command-id "$cmd" --instance-id "$standby"
aws ssm get-command-invocation --region "$region" --command-id "$cmd" --instance-id "$standby" --query 'StandardOutputContent' --output text
