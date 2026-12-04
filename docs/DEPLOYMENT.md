# Running and operating Imkon AI

## Development

The quick start in the README runs Nginx, the API/static client and the CPU speech worker. Only the gateway binds a host port, on loopback. Use the exact origin in APP_ORIGIN when opening the site. If you select a different PORT, include that port in APP_ORIGIN. Set SPEECH_URL only for a native API process. Compose uses its private service name. A missing model disables ASR while keeping the voice and room available.

## Production configuration

Use a single host with a persistent local encrypted disk. Install Docker Compose v2.24.4 or later for the production overlay. Provide a certificate chain and private key named fullchain.pem and privkey.pem in a private directory outside the checkout. Restrict key access, maintain renewal and reload the gateway after renewal.

Set APP_ORIGIN to the public HTTPS URL, TLS_DIR to the certificate directory and optional HTTPS_PORT and HTTPS_BIND to the listening port and address. Use TURN_URLS for comma-separated reachable authenticated relay URLs (or TURN_URL for one legacy endpoint) and TURN_SECRET with at least 32 random characters from a secret store. Use a dedicated relay identity and a fresh secret per environment. Keep .env and certificate files out of Git. The public client never receives the shared secret. Choose the application, database and relay regions with counsel.

```sh
python3 apps/ai/fetch_model.py
docker compose -f compose.yaml -f compose.production.yaml config --quiet
docker compose -f compose.yaml -f compose.production.yaml up --build -d --wait
```

The overlay replaces the loopback HTTP port with TLS, sets NODE_ENV=production and enables Secure cookies and HSTS. Audio/video is disabled in production if relay configuration is absent. For coturn, adapt [the example](../infrastructure/turnserver.conf.example) for its public address, realm, certificates, listening and relay ports. Restrict relay access to public peers using firewall rules that block private, special-use and operator network destinations. Limit relay bandwidth, monitor allocations and test from two independent networks. Advertise UDP and TCP together, for example `turn:relay.example.org:3478?transport=udp,turn:relay.example.org:3478?transport=tcp`. Add `turns:relay.example.org:443?transport=tcp` only when a dedicated listener and trusted certificate are active there. TURN_URLS takes precedence. The same shared secret must authenticate all advertised endpoints. Validate the selected relay protocol and received frames on each access network. The speech worker and API must remain private behind the gateway.

## Existing HTTPS reverse proxy

On a host that already terminates HTTPS, use `compose.host-proxy.yaml` with the base Compose file. Set `APP_ORIGIN` to the public HTTPS origin. The API listens on host loopback port 4068 (`APP_BIND_PORT` overrides it). The speech worker stays on the private Compose network.

```sh
docker compose -f compose.yaml -f compose.host-proxy.yaml up --build -d --wait
```

Forward the dedicated hostname to this loopback port. The front proxy must replace the forwarded client address using its verified client IP, pass the WebSocket upgrade headers, and disable access logging of room paths. Allow at least 330 KiB for audio requests and 75 seconds of idle time for WebSockets.

## Health and observability

The public pilot uses the host proxy for HTTPS and WebSocket signaling. Media connects directly to the dedicated TURN endpoint over UDP or TCP on 3478, with UDP relay ports 49160–49260. The relay restricts a peer destination to its own media ports because every client uses relay-only ICE. The host's certificate renewal timer covers the site. [Public pilot](https://imkon.terantrade.uz) · [Acceptance results](HARDENING_AUDIT.md#public-pilot)

Keep the allocation, port and bandwidth limits aligned when changing relay configuration. coturn reserves bandwidth per allocation. With both transports available, the pilot allows 80 reservations of 200,000 bytes/s from a 16,000,000 bytes/s total. Verify five guests exchanging media in both directions before advertising a different operating limit. [Operator example](../infrastructure/turnserver.conf.example) · [Capacity decision](DECISION_LOG.md#adr-004--size-turn-reservations-for-the-five-person-room)

GET /healthz verifies the application and SQLite read path. GET /api/v1/capabilities reports both speech engines and media configuration. The worker’s /health is private. Monitor readiness, container restarts, free disk, CPU, memory, 429/5xx counts and speech-route duration. The API writes structured route-level logs without payloads or credentials. Keep operational logs short-lived and access-controlled. Capture-to-caption delay and conversation completion require separate, consented pilot measurements.

## Pilot service measurements

The operator can run the following read once per minute from the chosen observation site. The probe accepts an HTTPS origin or loopback HTTP and emits a timestamp, HTTP status, a health boolean and elapsed milliseconds. A failed read still emits a sample and exits 2. Keep the JSON lines and application logs access-controlled.

```sh
python3 tests/validation/pilot_slo.py sample https://pilot.example.invalid >> health.jsonl
python3 tests/validation/pilot_slo.py report --samples health.jsonl --logs app.jsonl --start 2026-12-05T00:00:00Z
```

The default window is seven days or 10,080 scheduled minutes. Missing minutes count against availability. Multiple checks in a minute produce one result, and a failure in that minute wins. The API denominator includes successful requests and server errors. Client errors and throttling have separate counts. Each authorized worker operation reports its type, elapsed time and one outcome. Invalid audio is excluded from the eligible worker denominator. Empty ASR responses count as responses and have a separate counter. A null result means the window contained no eligible evidence. The command exits 2 for a measured target miss. Operators must inspect missing evidence before promoting a mode. Message delivery and human comprehension have separate tests. [Probe and summarizer](../tests/validation/pilot_slo.py)

With the one-device voice pilot enabled, `IN_PERSON_ASR=0` closes its microphone grant and `IN_PERSON_TTS=0` closes its read-aloud grant. Global `SPEECH_ASR` and `SPEECH_TTS` remain upper limits. These settings take effect when the app restarts. Check `inPersonTranscription` and `inPersonSynthesis` in the capabilities response. Pure shared-device text reads neither capabilities nor session data.

## Updates, retention and recovery

Build and verify a candidate image before a maintenance window. Finish or let active rooms expire before draining the single instance. On startup the API applies new SQL migrations in transactions. Review schema compatibility before rolling back binaries. Pin the tested image digests in the operator deployment and retain the previous compatible image. Re-run health, guest join, audio and revocation smoke checks after each update.

Published source, dependency locks, the model checksum and separately protected runtime settings are the recovery materials. Back up operator configuration and secrets encrypted with independent access and periodically rehearse restoring them. Exclude temporary conversations, raw media and the SQLite volume from long-term backups. The named volume survives a routine restart. Loss of the disk ends its temporary conversations. Restore configuration onto a clean volume, let migrations recreate the schema, verify speech and invite participants to create new rooms. If a future contract requires transcript backups, document its lawful basis, deletion process and retention before enabling it.

No public infrastructure, DNS entries, external accounts or paid speech services are provisioned by these commands.

## Optional approved signed sentences

No sign worker is required to run the room. To provision reviewed playback, mount a private read-only directory into the app and set SIGN_CATALOG_DIR to its container path in an operator override. Leave it unset on the public pilot until a qualified local reviewer and rights custodian approve the assets. The catalog is re-read on requests so that removing entries takes effect without restarting the pilot. A missing or invalid catalog leaves the ordinary room available.

The directory contains catalog.json and short MP4 files up to 16 MiB each. The top-level fields are version, language (sgn-UZ-x-pilot) and entries. Each entry contains id, utterances (complete strings), file (plain basename), sha256, consentRef, displayLicenseRef, annotator, nativeReviewer and status (approved or withdrawn). Use IDs in place of personal names and keep the underlying evidence private. Replace catalog.json atomically after verifying the clip digest and an independent review. Mount only material explicitly approved for display. Use a private offline worker for RGB, landmarks and benchmarks. [Rights audit](DATASET_LICENSE_AUDIT.md)

For private source checkouts the final application image explicitly grants the non-root process read/traverse permission on public application code. The data volume is the only writable persistent path. CI builds from a Git archive with mode mask 0077 and starts the real application as the image user with no host network access. [Image regression](../tests/validation/private-image.sh)

## Protocol 2 candidate

Set SOURCE_REVISION to the verified source commit when building the application, gateway and speech images. Record each platform and digest before promotion. Compare /api/v1/capabilities sourceRevision and messageProtocol to the promoted manifest. A blank sourceRevision identifies an unlabelled local build. Use a fresh build for OS security updates and scan the resulting images, including the actual deployment architecture.

Independent controls are SPEECH_ASR=0, SPEECH_TTS=0 and IN_PERSON_SPEECH=0. The shared-phone voice surface defaults off in production. Recreating the application with both speech scopes off keeps rooms, invitations and approved text usable. The same protocol-2 executable with voice disabled is the first rollback path. The pre-review executable is unsuitable as a service fallback. A migrated volume also has a database barrier against its automatic subtitle inserts. Preserve schema 002 during rollback. After a disk loss start on an empty volume, check that the former guest is absent and that two fresh guests can exchange text. The isolated integration suite exercises both recovery paths using disposable content. [Release evidence](audit/V23_RELEASE.md)
