#!/bin/sh
# Promote this standby to primary (docs/OPERATIONS.md "Promote runbook"). FIRST make sure the old primary is down or
# cut off (stop it, or move the floating / elastic / reserved IP here with the target's script), then run this.
set -eu
cd /opt/trellis
docker compose exec -T trellis /usr/local/bin/node /app/src/server.js promote --data /data
echo "promoted; move the public address to this VM if not done yet, then rebuild the old primary as the new standby"
