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

Playwright starts the built client and API on loopback port 18642 with a fresh in-memory store. Browser contexts represent independent guests. The portrait-camera test starts its own API on a random loopback port so earlier journeys cannot consume its request budget. The suite checks live chat, editing, erasure, personal text size, moderation, QR generation, two-peer WebRTC video, keyboard focus, 320 CSS-pixel reflow and axe WCAG rules. Chrome can be selected with PLAYWRIGHT_CHANNEL=chrome when a system installation is available.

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

The browser speech test supplies synthesized Uzbek to the shipped capture worklet on an offline Web Audio sample clock. This lets a headless runner process the audio without a physical output device. The request traverses the consent-checked API to the real worker. A second independent browser must see zero words until the author approves the reviewed version.

For an approved real evaluation, put a JSONL manifest under the ignored data directory, with one audio path relative to the manifest and one reference transcript per row. Each file must be a single 16 kHz mono PCM16 utterance up to ten seconds. Run `python3 apps/ai/evaluate.py --manifest data/evaluation/manifest.jsonl --url http://127.0.0.1:18641`. The utility emits aggregate WER, p50 and p95 service time. Record dataset consent, speaker splits, conditions and denominators separately. Never check a participant's recording or manifest into source control.

## Manual acceptance

On separate phones, scan an invitation, decline camera permission and continue using AAC. Then consent to captions, correct a misrecognition, disconnect and reconnect, remove a participant and verify they lose access. Check focus order, adjustable text, visible status, full-frame signing and a real screen reader in Uzbek. Verify production TURN from cellular and Wi-Fi networks. These field checks require actual devices and participants.

## Post-MVP validation

The hardening run passed ten API/database tests, eleven Chromium journeys with the real worker enabled, two audio-validation tests and two speech-scoring tests. A separate smoke test verified the patched gateway’s trusted TLS, production cookie, authenticated WebSocket sync, and socket revocation on room closure.

The [technical audit](HARDENING_AUDIT.md) records the baseline, measurements and open field work. The isolated [relay and Orca lab](../tests/validation/relay/README.md) verifies TURN/UDP and TCP fallback, peer counts, media progression, CPU, memory, shaping, outages and emitted assistive-technology speech. Run it separately from the ordinary test suite. The browser suite adds delayed sends, queued snapshots, multi-tab microphone withdrawal, receive-only reconnect, keyboard caption retries, and a mobile-emulated portrait camera with visible corner markers.

### Reproduce the recorded-speech and listening checks

Use private, temporary storage for the downloaded data and outputs. The running speech worker must be reachable over loopback. The selection and listening scripts use optional evaluation-only Python packages. The tested host used Python 3.12, pyarrow 18.1.0, soundfile 0.14.0, scipy 1.15.3 and onnxruntime 1.20.1. The application and CI builds do not download these corpora.

1. Obtain both USC test parquet files from the pinned CC BY 4.0 distribution and the single Common Voice 17 Uzbek test parquet from the pinned CC0 distribution linked in the audit. Supply the original test shards and a new output directory to each selector.
2. Run each generated manifest against the private worker. Only aggregate metrics are printed. For UI timing, set LAB_CAPTION_MANIFEST to the USC manifest and TEST_SPEECH_URL to that same worker. The Playwright server is disposable and loopback-only.
3. For the listening panel, fetch only the named ONNX graph and uz-frontend.mjs from the pinned model revision. The script uses Node for the text front end and ONNX Runtime on CPU. It places eight prompts per voice under blinded filenames with a separate facilitator key. Keep the key away from listeners. [Ovoz revision](https://huggingface.co/ali10x/ovoz-tts-v1/tree/6db443b3c1984bcdf5a8f026af08c02c19206851) · [Listening tasks](FIELD_VALIDATION.md)

```sh
python tests/validation/usc_sample.py "$lab/usc" "$lab/usc-0.parquet" "$lab/usc-1.parquet"
python tests/validation/cv_accents.py "$lab/cv17-test.parquet" "$lab/cv"
python apps/ai/evaluate.py --url http://127.0.0.1:18641 --manifest "$lab/usc/manifest.jsonl"
for group in "$lab"/cv/*; do
  python apps/ai/evaluate.py --url http://127.0.0.1:18641 --manifest "$group/manifest.jsonl"
done
TEST_SPEECH_URL=http://127.0.0.1:18641 LAB_CAPTION_MANIFEST="$lab/usc/manifest.jsonl" npm run test:e2e -- --grep 'field-recording caption timing'
python tests/validation/voice_panel.py "$lab/voice-model" "$lab/listening" --worker http://127.0.0.1:18641
python -m unittest discover -s apps/ai -p test_evaluate.py
```

The standard CI workflow runs the scorer’s regression tests. The licensed human recordings and blinded audio remain outside Git. The synthetic smoke check remains an integration test.

## Sign research and playback

Use Python 3.11 and the isolated dependencies and commands in the [pipeline guide](DATASET_PIPELINE.md). Run `python -m unittest discover -s research/signs` for corpus integrity, rights, grouped splits, timestamps, missing landmark tracks, private streaming windows and synthetic decoder fixtures. Real foreign measurements and synthetic controls have distinct denominators. The application tests cover exact-match normalization, membership, edits, ambiguous aliases, missing rights, withdrawal and a changed media digest. Playwright covers mode selection, visible research status and use without capture. [Evaluation report](MODEL_EVALUATION_REPORT.md)

Run the protocol tests with `npm test`. Run `TEST_SPEECH_URL=http://127.0.0.1:18641 EXTRA_BROWSERS=1 npm run test:e2e` with the private worker and installed Playwright Chromium, Firefox and WebKit engines. The suite covers shared-device privacy, missing acknowledgement, scoped revocation, a silent reconnect baseline, first-focus contrast and message-bound playback. [Field protocol](FIELD_VALIDATION.md) · [Acceptance record](audit/V23_RELEASE.md)

Run `node tests/validation/shared_timing.ts http://127.0.0.1:3000` against a built loopback preview. In each of three desktop engines, it measures 30 displays online and 30 after disconnecting the loaded page. The timer starts at the click event and samples the visible heading after two animation frames. This provides a reproducible rendering measurement for a phone-sized viewport. Use physical phones to measure the experience with the real keyboard, display and assistive technology. [Shared-device timing](../tests/validation/shared_timing.ts)

To time 100 actual submissions and recipient DOM updates in two independent browser profiles, run `LAB_DELIVERY=1 npm run test:e2e -- --grep "100 confirmed"`. The harness records the sender click and receiver rendering on the test host clock. The optional full run uses `LAB_DELIVERY=1 EXTRA_BROWSERS=1 TEST_SPEECH_URL=http://127.0.0.1:18641 npm run test:e2e`. [Manual acceptance in Uzbek](audit/FOYDALANUVCHI_QABULI.md)

Run `LAB_RECOVERY=1 npm run test:e2e -- --grep 'an interrupted member catches up' --repeat-each=30` for thirty independent local reconnections. Each trial has its own room service, database and two browser profiles. The test records the controller-observed time from restoring the browser network to the missed approved message, incoming picture and the returning participant’s explicitly re-enabled camera reaching the other guest. The Docker relay harness measures a separate, 38-second full network outage with timestamps on the receiving browser. [Network lab](../tests/validation/relay/README.md)
