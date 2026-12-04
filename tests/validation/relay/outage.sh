#!/bin/sh
# Only the private lab service p5 is shaped. Supply an absolute, private env-file path.
set -eu
envfile=${1:?path to lab env file}
log=${2:?new private result file}
compose() { docker compose --env-file "$envfile" -f tests/validation/relay/compose.yaml "$@"; }
repair() { compose exec -T p5 tc qdisc del dev eth0 root; }
trap 'repair >/dev/null 2>&1 || true' EXIT
compose run --rm -T -e LAB_SHAPED_FIRST=1 -e LAB_SIZES=2 -e LAB_OUTAGE=1 runner >"$log" &
runner=$!
for i in $(seq 1 75); do
  if grep -q '"interrupt"' "$log"; then break; fi
  if ! kill -0 "$runner" 2>/dev/null; then wait "$runner"; exit 1; fi
  sleep 1
done
grep -q '"interrupt"' "$log"
compose exec -T p5 tc qdisc replace dev eth0 root netem loss 100%
sleep 38
node -e "console.log(JSON.stringify({phase:'link_restoring', at:Date.now()}))"
repair
node -e "console.log(JSON.stringify({phase:'link_restored', at:Date.now()}))"
wait "$runner"
cat "$log"
