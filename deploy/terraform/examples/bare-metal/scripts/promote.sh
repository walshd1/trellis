#!/bin/sh
# promote.sh: fail over an on-prem HA pair (bare metal, Proxmox VE, XCP-ng, vSphere) that shares a virtual IP managed by
# /usr/local/sbin/trellis-vip (modules/trellis-vm-cloudinit, virtual_ip). Runs on your workstation with SSH access.
#
#   promote.sh --standby trellis-admin@192.0.2.11 [--old trellis-admin@192.0.2.10] [--fence '<command>'] [--yes]
#
#   --standby  SSH target of the standby to promote (sudo without password: cloud-init's admin user has it)
#   --old      SSH target of the old primary: if it still answers, the VIP is released and the service stopped there
#   --fence    a command that powers the old primary off through the hypervisor (preferred over --old: works when the
#              VM hangs), e.g. ssh root@pve qm stop 101 | xo-cli vm.stop id=<uuid> force=true |
#              govc vm.power -off -force /dc/vm/trellis-primary. Each example's `terraform output promote_command`
#              prints the right one.
#   --yes      do not ask before fencing
#
# Order (docs/OPERATIONS.md, "Promote runbook"): cut the old primary off, take the VIP on the standby (duplicate address
# detection refuses while the old one still answers for it), then promote.
set -eu

standby=""; old=""; fence=""; yes=0
while [ $# -gt 0 ]; do
  case "$1" in
    --standby) standby=$2; shift 2 ;;
    --old) old=$2; shift 2 ;;
    --fence) fence=$2; shift 2 ;;
    --yes) yes=1; shift ;;
    -h|--help) sed -n '2,20p' "$0"; exit 0 ;;
    *) echo "promote.sh: unknown argument $1" >&2; exit 2 ;;
  esac
done
[ -n "$standby" ] || { echo "promote.sh: --standby is required" >&2; exit 2; }

confirm() {
  [ "$yes" = 1 ] && return 0
  printf '%s [y/N] ' "$1"
  read -r answer
  [ "$answer" = "y" ]
}

ssh_opts="-o BatchMode=yes -o ConnectTimeout=10"

if [ -n "$fence" ]; then
  if confirm "Fence the old primary with: $fence ?"; then
    sh -c "$fence"
  else
    echo "promote.sh: not fenced; aborting (split brain protection)" >&2
    exit 1
  fi
elif [ -n "$old" ]; then
  # shellcheck disable=SC2086
  if ssh $ssh_opts "$old" 'sudo /usr/local/sbin/trellis-vip down; sudo systemctl stop trellis.service'; then
    echo "old primary $old released the VIP and stopped"
  else
    echo "old primary $old does not answer over SSH."
    confirm "Is it powered off or cut off from the network?" || { echo "promote.sh: aborting" >&2; exit 1; }
  fi
else
  confirm "No --old or --fence given. Is the old primary powered off or cut off?" || { echo "promote.sh: aborting" >&2; exit 1; }
fi

# shellcheck disable=SC2086
ssh $ssh_opts "$standby" 'sudo /usr/local/sbin/trellis-vip up && sudo /usr/local/sbin/trellis-promote'
echo "Promoted $standby; it now holds the VIP. Check: curl -fsS https://<domain>/ready"
echo "Later: rebuild the old primary as the new standby (README, \"Failover\"); its files are kept aside."
