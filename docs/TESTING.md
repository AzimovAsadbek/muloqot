# Verification

The initial release passed six API/database tests, two audio-validation tests and five Chromium journeys with the real speech worker enabled. A five-person room exchanged a message and closed for all five browsers. A separate TLS smoke check verified the production gateway, secure cookie attributes, speech discovery and WSS revocation. This evidence covers local integration and synthetic inputs. Field evaluation is tracked in [the release limitations](KNOWN_LIMITATIONS.md).

## Local checks

```sh
npm ci --ignore-scripts
npm run format:check
npm run lint
npm run build
npm test
npx playwright install chromium
npm run test:e2e
```

The API suite creates in-memory databases and one disposable on-disk migration fixture. It exercises missing consent, origin checks, session expiry, independent preferences, conflicting seat requests, invitation replacement, owner-only removal, author-only editing, idempotent sends, bounded history, erasure, closed sockets and repeated migrations. The WebSocket test binds a random loopback port.

Playwright starts the built client and API on loopback port 18642 with a fresh in-memory store. Browser contexts represent independent guests. The suite checks live chat, editing, erasure, personal text size, moderation, QR generation, two-peer WebRTC video, keyboard focus, 320 CSS-pixel reflow and axe WCAG rules. Chrome can be selected with PLAYWRIGHT_CHANNEL=chrome when a system installation is available.

## Speech checks

From the repository root, install the model and build the worker, then start a disposable loopback worker. These commands use synthetic speech and temporary test identities.

```sh
python3 apps/ai/fetch_model.py
docker build -t muloqot-speech:verify apps/ai
docker run --rm -v "$PWD/apps/ai/test_service.py:/srv/ai/test_service.py:ro" muloqot-speech:verify python -m unittest -v test_service
docker run -d --rm --name muloqot-speech-check -p 127.0.0.1:18641:8000 -v "$PWD/models:/models:ro" muloqot-speech:verify
python3 apps/ai/evaluate.py --url http://127.0.0.1:18641 --smoke
TEST_SPEECH_URL=http://127.0.0.1:18641 npm run test:e2e
docker stop muloqot-speech-check
```

The browser speech test supplies synthesized Uzbek to a test microphone. The browser runs its own AudioWorklet and the request traverses the consent-checked API to the real worker. Low-confidence text must be reviewed before publication. Without TEST_SPEECH_URL the provider-dependent test is skipped. CI has a separate job that installs the model and runs it. Format and lint Python using ruff 0.17.6.

For an approved real evaluation, put a JSONL manifest under the ignored data directory, with one audio path relative to the manifest and one reference transcript per row. Each file must be a single 16 kHz mono PCM16 utterance up to ten seconds. Run `python3 apps/ai/evaluate.py --manifest data/evaluation/manifest.jsonl --url http://127.0.0.1:18641`. The utility emits aggregate WER, p50 and p95 service time. Record dataset consent, speaker splits, conditions and denominators separately. Never check a participant's recording or manifest into source control.

## Manual acceptance

On separate phones, scan an invitation, decline camera permission and continue using AAC. Then consent to captions, correct a misrecognition, disconnect and reconnect, remove a participant and verify they lose access. Check focus order, adjustable text, visible status, full-frame signing and a real screen reader in Uzbek. Verify production TURN from cellular and Wi-Fi networks. These field checks require actual devices and participants.
