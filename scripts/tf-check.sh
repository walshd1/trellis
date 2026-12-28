#!/usr/bin/env bash
# tf-check.sh: validate the Terraform modules and examples in deploy/terraform (package o-tf).
#
#   scripts/tf-check.sh                 fmt + init + validate + test for every module and example
#   scripts/tf-check.sh aws-eks hetzner only these (module or example directory names)
#   TF_CHECKOV=1 scripts/tf-check.sh    also run checkov (pip install checkov) with deploy/terraform/.checkov.yaml
#
# Providers come from the registry, or from a local mirror when TF_CLI_CONFIG_FILE points at a CLI config with a
# provider_installation block (deploy/terraform/README.md, "Offline validation"). No backend is initialised, nothing is
# planned against a real account: `terraform test` runs with mock providers. Lock files written by init are removed
# again so a mirror's hashes never land in the repository.
set -euo pipefail

root=$(cd "$(dirname "$0")/.." && pwd)
tf=${TERRAFORM:-terraform}
base="$root/deploy/terraform"
fail=0
results=()

dirs=()
if [ $# -gt 0 ]; then
  for name in "$@"; do
    if [ -d "$base/modules/$name" ]; then dirs+=("$base/modules/$name"); else dirs+=("$base/examples/$name"); fi
  done
else
  for d in "$base"/modules/* "$base"/examples/*; do dirs+=("$d"); done
fi

echo "== terraform fmt -check -recursive"
if "$tf" fmt -check -recursive -diff -no-color "$base"; then results+=("fmt PASS"); else results+=("fmt FAIL"); fail=1; fi

for d in "${dirs[@]}"; do
  name=${d#"$base"/}
  echo "== $name"
  had_lock=0
  [ -f "$d/.terraform.lock.hcl" ] && had_lock=1
  step() {
    local label=$1; shift
    if (cd "$d" && "$@"); then results+=("$name $label PASS"); return 0; fi
    results+=("$name $label FAIL"); fail=1; return 1
  }
  if step init "$tf" init -backend=false -input=false -no-color >/dev/null; then
    step validate "$tf" validate -no-color || true
    if [ -d "$d/tests" ]; then step test "$tf" test -no-color || true; fi
  fi
  if [ "$had_lock" = 0 ]; then rm -f "$d/.terraform.lock.hcl"; fi
  if [ "${TF_KEEP_DOT_TERRAFORM:-0}" != 1 ]; then rm -rf "$d/.terraform"; fi
done

if [ "${TF_CHECKOV:-0}" = 1 ]; then
  echo "== checkov"
  if checkov --config-file "$base/.checkov.yaml" -d "$base" --quiet --compact; then results+=("checkov PASS"); else results+=("checkov FAIL"); fail=1; fi
fi

echo
printf '%s\n' "${results[@]}"
exit $fail
