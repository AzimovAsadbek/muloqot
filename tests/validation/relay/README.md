# Private relay and screen-reader lab

These services run in a separate Compose project. Its two internal subnets have no published ports. The room uses an in-memory database, the production cookie/origin configuration and the TLS gateway. Browser CDP ports, test metrics and the private-peer TURN allowlist are confined to this lab. The five browser containers use virtual cameras and microphones. Only p5 has NET_ADMIN for traffic shaping. Choose nonconflicting private subnets before starting.

From the repository root, run npm ci with Node 24 and use Docker Compose. Generate a one-day certificate and ephemeral secret outside the repository.

The relay reads its allocation quotas, per-session and aggregate bandwidth limits, and media port range from the operator's example. Run `npm test` to check that these limits can admit the full room. The browser run below verifies selected candidate pairs and media delivery with the same limits.

```sh
lab=$(mktemp -d)
mkdir -m 700 "$lab/tls"
openssl req -x509 -newkey rsa:2048 -nodes -days 1 -subj /CN=room.test \
  -addext subjectAltName=DNS:room.test -keyout "$lab/tls/privkey.pem" -out "$lab/tls/fullchain.pem"
(umask 077
 printf 'LAB_TLS_DIR=%s\n' "$lab/tls"
 printf 'LAB_TURN_SECRET='
 openssl rand -hex 32
) > "$lab/lab.env"
docker build -t muloqot-hardening-app:candidate -f infrastructure/Dockerfile .
docker build -t muloqot-hardening-gateway:candidate infrastructure/nginx
docker build -t muloqot-validation-tools:local tests/validation/relay
mesh() { docker compose --env-file "$lab/lab.env" -f tests/validation/relay/compose.yaml "$@"; }
mesh up -d --wait
mesh run --rm -T runner
LAB_UDP=off mesh up -d --no-deps relay
mesh run --rm -T -e LAB_TRANSPORT=tcp runner
LAB_UDP=on mesh up -d --no-deps relay
mesh exec -T p5 tc qdisc replace dev eth0 root netem delay 70ms 15ms loss 1% rate 1500kbit
mesh run --rm -T -e LAB_SHAPED_FIRST=1 runner
mesh exec -T p5 tc qdisc del dev eth0 root
sh tests/validation/relay/outage.sh "$lab/lab.env" "$lab/outage.log"
```

Each window samples every direction’s selected ICE pair and RTP progression. CPU comes from cgroup v2 usage deltas and memory from memory.current. Browser memory includes its processes and charged cache. The controller times delivery to all other tabs. A mixed UDP/TCP selection is possible when both are advertised. A TCP-only run specifically requires TCP on every selected path. The outage script applies 38 seconds of full loss to one participant. The receiving page timestamps visibility of the missed message and the next rendered remote frame because the test controller also crosses the interrupted link. `link_restoring` and `link_restored` bracket the command that lifts the loss rule. Subtract the earlier timestamp for a conservative upper bound, and the later timestamp for the lower bound (minimum zero). The test checks that both device controls remain off on the recovering participant and both stay on for the stable sender. The host and containers must share a synchronized clock.

The desktop test launches real Orca, Chromium, a virtual display and an audio sink using only the local certificate pin. It sends keyboard events, reads AT-SPI focus and checks Orca’s speech-output trace. This validates emitted announcements. An Uzbek listener must evaluate the actual voice and pronunciation.

```sh
pin=$(openssl x509 -in "$lab/tls/fullchain.pem" -pubkey -noout | openssl pkey -pubin -outform der | openssl dgst -sha256 -binary | openssl base64 -A)
docker run --init --rm --user tester --network muloqot-mesh-lab_east \
  -e LAB_CERT_PIN="$pin" -v "$lab/tls/fullchain.pem:/lab-ca.pem:ro" -v "$PWD/tests/validation/relay:/lab:ro" muloqot-validation-tools:local \
  xvfb-run -a dbus-run-session -- sh /lab/orca.sh
docker run --init --rm --user tester --network muloqot-mesh-lab_east \
  -e LAB_MODE=in-person -e LAB_CERT_PIN="$pin" -v "$lab/tls/fullchain.pem:/lab-ca.pem:ro" \
  -v "$PWD/tests/validation/relay:/lab:ro" muloqot-validation-tools:local \
  xvfb-run -a dbus-run-session -- sh /lab/orca.sh
mesh down
```

Use a private temporary directory and remove it after the session. Run desktop usability checks separately from heavy media benchmarking to avoid starving assistive-technology or test-controller processes.
