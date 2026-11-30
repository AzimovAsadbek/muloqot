# Post-MVP technical audit · 30 November 2026

The product admits five guests. **Five is the verified text-room capacity. The maximum reliable mobile video-call size is unknown.** The original pilot passed its six API and five browser journeys before the changes. The initial audit used a private copy for relay traffic, packet interruption, accessibility testing, human-recorded speech evaluation and image scans. The deployment check below used temporary test guests on the public pilot.

## Public pilot

On 30 November 2026 the Imkon AI site served the room application over HTTPS, with WebSocket signaling and a dedicated IPv4 TURN relay on UDP and TCP port 3478. Two independent browser sessions created and joined a room by invitation, exchanged a message and received each other's generated audio and video on each transport. After going offline and reopening the room, the guest received a message sent during the interruption. The public API refused synthesis before speech consent. After consent, it returned a WAV file and transcribed a synthetic Uzbek utterance. [Open the pilot](https://imkon.terantrade.uz)

The first public five-person UDP call connected six of twenty directed audio/video paths. Chromium reported TURN error 486 during allocation. The relay reserved up to 1,600,000 bytes/s per allocation from a 16,000,000 bytes/s budget. We reduced the per-allocation reservation to 200,000 bytes/s. The total bandwidth budget and published ports stayed the same.

| Public test with five browser sessions  | Directed paths with advancing audio and decoded video | Lowest video fps | Highest sampled ICE RTT | Chat visible to all |
| --------------------------------------- | ----------------------------------------------------: | ---------------: | ----------------------: | ------------------: |
| Both TURN URLs advertised, UDP selected |                                                 20/20 |               20 |                  368 ms |              4.36 s |
| TCP only                                |                                                 20/20 |               20 |                  351 ms |              1.84 s |

Each media sample lasted six seconds after all paths connected. All five browser sessions shared one computer and access network, and used generated media. Chat timings include browser automation overhead. The short tests establish connectivity on this route. Sustained calls on physical phones, carrier handover, signing comprehension, TURN/TLS on port 443 and native-speaker speech quality remain open. [Field protocol](FIELD_VALIDATION.md)

## Media and interruptions

Each participant sends to and receives from the other participants. At five this means ten peer connections across the room, four outbound audio/video copies per sender, and 20 directed audio/video paths. TURN changes reachability. It does not remove the mesh upload, encoding or decoding costs.

Five independent Linux Chromium 156 processes used generated moving video and audio. Three clients occupied one private Docker subnet and two occupied another. They reached the production HTTPS/WSS gateway and used membership-issued HMAC credentials with coturn 4.6.1. The browser driver checked both ends of each selected ICE pair, increasing received audio packets and decoded video frames. With UDP disabled on the relay, TCP fallback negotiated automatically. The Docker VM had 12 virtual CPUs and 7.75 GiB RAM. The browsers shared that host. These measurements include software encoding and cannot be converted into handset battery life.

Below are the first full room-size sweeps. At each size there were three eight-second windows after connection/warm-up. The video column is the slowest directed stream in any window. The RTT is the maximum of the window p95s for the selected ICE pairs. Chat is keyboard send to observation in every other tab and includes controller overhead. CPU is the largest browser-cgroup window average, where 100% is one logical core. Memory is the largest observed endpoint sample.

| Network profile   | Call size | Minimum video fps | ICE RTT ms | Chat to all ms | Max CPU | Max MiB |
| ----------------- | --------: | ----------------: | ---------: | -------------: | ------: | ------: |
| UDP available     |         2 |              19.6 |          2 |        127–271 |     50% |     374 |
| UDP available     |         3 |              19.9 |          3 |        175–211 |     87% |     404 |
| UDP available     |         4 |              19.6 |          5 |        212–248 |    128% |     469 |
| UDP available     |         5 |              19.3 |         37 |        219–353 |    165% |     482 |
| TCP only          |         2 |              19.8 |          2 |        129–148 |     49% |     376 |
| TCP only          |         3 |              19.9 |          7 |        178–180 |     91% |     399 |
| TCP only          |         4 |              19.5 |          8 |        200–236 |    132% |     472 |
| TCP only          |         5 |              12.4 |        407 |        517–909 |    201% |     486 |
| One shaped uplink |         2 |              19.3 |         87 |        334–352 |     58% |     374 |
| One shaped uplink |         3 |              18.8 |        120 |        375–499 |    118% |     424 |
| One shaped uplink |         4 |              15.8 |        423 |        399–556 |    190% |     471 |
| One shaped uplink |         5 |               9.1 |        392 |        752–790 |    205% |     487 |

The shaped sender had 70 ms egress delay, 15 ms jitter, 1% loss and a 1.5 Mbit/s cap, with both relay transports advertised. It was present at every size. One of 20 directions negotiated TCP at five. A separate five-person shaped trial reached 9.8 fps and 404–726 ms chat delivery. The first harness counted matching transport as part of its success metric. The archived window data distinguishes that metric from measured frame rate. The revised harness counts both permitted relay transports. On a repeat under shared-host contention, every audio/video path advanced, but the slowest stream reached 1.05 fps at four and 0.36 fps at five. Even the two-person repeat took 769–898 ms for chat. In the original two unshaped sweeps, four was the largest size that kept every stream above 15 fps over both transports. That retrospective lab comparison cannot establish a minimum useful frame rate for signing. Twenty advancing streams on an unconstrained host do not establish usable signing on five phones. These short runs establish connectivity through five and deterioration as load rises. They do not justify a field support guarantee at any video-call size. [Window-level evidence](validation/relay-windows.csv) · [Reproduction](../tests/validation/relay/README.md)

A separate two-party trial black-holed one browser’s whole network interface for 38 seconds. The other client removed the lost peer about 20.2 seconds after the interruption marker. The interrupted participant displayed a message sent during the outage and decoded incoming video about 3.1 seconds after link restoration. Its microphone and camera stayed off. The browser regression also checks that an intentional leave stays effective across reconnects. A final two-party check with the patched HTTPS gateway and concurrent speech testing passed both UDP relay directions in all three windows. The slowest stream reached 9.77 fps and chat took 485–1,880 ms under this shared-host load. Media-only failure with healthy signaling can still require manually leaving and rejoining. TURN/TLS on a restrictive public network, carrier NAT, real Wi-Fi handoff, extended calls and physical mobile performance remain open.

## Uzbek speech on human recordings

The deployed recognizer was Vosk small Uzbek 0.22 on CPU. Scoring folds case and apostrophe variants, then divides total word edits by reference words. Calls were sequential against the private worker. The service time begins immediately before the WAV upload and ends after the JSON response. The worker accepts at most ten seconds per file. The normal browser also segments speech at pauses or six seconds. These are separate test paths.

**USC.** Of 3,837 test utterances, 3,803 met the PCM, duration and reference requirements. The 200 eligible IDs with the smallest SHA-256 hashes yielded 826.1 seconds of real speech and 1,393 reference words. The candidate produced **203 word edits, 14.57% WER**. Service p50/p95 was **0.72/1.30 s**. Of 200 utterances, 109 differed from the reference, 92 triggered private review, one was empty, and 35 of 107 automatic publications differed. The original image scored 206 edits on the same sample. This small difference does not demonstrate an ASR quality improvement. Vosk publishes USC results for this model. This is a corpus benchmark with unknown training overlap. The archive fields provide no verified per-recording accent. [Musaev et al., USC at ISSAI and TUIT](https://issai.nu.edu.kz/uzbek-asr/) · [CC BY 4.0 test distribution, pinned revision](https://huggingface.co/datasets/murodbek/uzbek-speech-corpus/tree/257f7e46f0a92d81ba00f22659ec93213a3b5f7e) · [Vosk model list](https://alphacephei.com/vosk/models)

**Common Voice 17 Uzbek.** From the 12,348-row CC0 test split, the evaluator used explicit self-described labels, merged spelling/script variants for the same region, excluded mixed labels, and selected up to 24 eligible clips per group with one turn per contributor per round. It resampled to mono 16 kHz and scored the supplied sentence. Most rows had no accent label. These small samples describe these recordings, and cannot rank accents or estimate disparities. [Pinned Uzbek distribution](https://huggingface.co/datasets/yakhyo/mozilla-common-voice-uzbek/tree/09f89fbf98a7d73a394ae80921950966a5569c1c) · [Selection and resampling](../tests/validation/cv_accents.py)

| Self-description     | Clips | Contributors | Word edits / words |    WER |
| -------------------- | ----: | -----------: | -----------------: | -----: |
| Mingbuloq            |    24 |            1 |           24 / 161 | 14.91% |
| Namangan             |    24 |            1 |           18 / 142 | 12.68% |
| Northern Uzbek       |    24 |            1 |           29 / 159 | 18.24% |
| Qashqadaryo / Qarshi |     4 |            1 |             0 / 21 |  0.00% |
| Toshkent             |     4 |            2 |             2 / 36 |  5.56% |
| Xorazm               |     3 |            2 |             3 / 19 | 15.79% |

**Caption latency.** Twelve short USC clips without internal long pauses were fed through the Chromium microphone worklet, API, real worker and room UI. The clock started at the end of the last above-threshold audio block and ended at DOM display on the same machine. In the first run the first private draft or local shared caption took **2.52 s p50 / 5.54 s p95**. Seven automatic results reached the other browser in **2.22 / 5.54 s** and five results required review. A repeat of the original fixture timed out before submitting a clip. The corrected fixture waits for microphone readiness and uses a silent real-time output device. During concurrent relay testing all 12 recordings then completed, with local **3.94 s p50 / 11.96 s p95**. Nine automatic results reached the recipient in **6.22 / 11.97 s** and three required review. These short runs used different host loads and fixture timing. Neither included human review time. Real phone processing and network time can differ. No speaker edited a caption in these benchmarks, so **human correction rate is unmeasured**. [Timing harness](../tests/validation/caption_timing.ts) · [Chromium real-time silent output](https://developer.chrome.com/blog/audiocontext-setsinkid)

**TTS.** Both the pilot eSpeak NG voice and Apache-2.0 Ovoz v1 rendered all eight shared Uzbek prompts locally, including times, decimal values and negation. Median rendering time was 41 ms for the eSpeak worker over loopback and 100 ms for single-thread Ovoz ONNX on the host, after model loading and text preprocessing. These timings use different runtimes. They establish feasibility. The Ovoz author documents number and decimal handling gaps. Navoiy uses a larger zero-shot architecture and a reference voice, which adds compute and voice-rights requirements. Azure also lists Uzbek voices and would introduce external text processing. Only eSpeak and Ovoz were rendered in this audit. No native listener scores exist. The production voice stays unchanged pending the blinded comparison. [Ovoz model and limitations](https://huggingface.co/ali10x/ovoz-tts-v1) · [Navoiy model](https://huggingface.co/aisha-org/navoiy-tts) · [Azure language support](https://learn.microsoft.com/en-us/azure/ai-services/speech-service/language-support?tabs=tts)

## Accessibility and fixes

Keyboard tests cover focus entering and leaving dialogs, composing while a previous send is pending, private caption review, correction after a lost acknowledgement, and returning focus after publication. An interrupted sender retains the next draft. Snapshot refreshes coalesce during a burst. The portrait camera fixture sends four corner markers through WebRTC. The receiver checks all four decoded corners, full-frame CSS, enlarged captions, portrait/landscape reflow and axe checks on a populated mobile-emulated room. A populated-room test exposed incorrect list semantics that the original empty-room test missed.

Orca 48.1 with headed Chromium, AT-SPI and keyboard input on a Linux virtual desktop exposed author-only announcements. After the change, Orca emitted “Sinovchi. Xabar yetib keldi” when a second guest sent the message while focus stayed in the recipient’s composer. The message list remains available for navigation. Uzbek pronunciation, physical touch use and comprehension by a Deaf signer need participant sessions. [Accessibility checks](ACCESSIBILITY.md) · [Supervised field protocol](FIELD_VALIDATION.md)

## Prioritized issues

| Priority | Issue                                                                             | Status and next evidence                                                                                                                                                |
| -------- | --------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P1       | Consent withdrawal, room removal during speech, and visibility of expired authors | Fixed and covered by automated lifecycle tests. [Security findings](SECURITY_FINDINGS.md)                                                                               |
| P1       | Five-device mobile media reliability and signing quality                          | Open. Five-party TCP and shaped video slowed. Repeat on carriers and physical devices with signers before setting a field maximum or changing mesh architecture.        |
| P1       | Wrong automatic captions and multi-second tail latency                            | Open. 35 automatically shared USC results differed from reference. Measure real corrections, names, numbers and noise with speakers before tuning the review threshold. |
| P1       | Screen-reader announcement, microphone shutdown, media recovery, and draft loss   | Implemented. Browser tests cover these paths. Native VoiceOver, TalkBack, low-end handset and supervised usability sessions remain open.                                |
| P1       | Remaining high speech-container advisories                                        | Open. No fixed versions listed by the scanned Debian release. Track advisories and deployment-specific applicability. [Security findings](SECURITY_FINDINGS.md)         |
| P2       | Native-speaker TTS comprehension and potential replacement                        | Open. A reproducible blinded two-voice panel is ready. Score listener transcripts and number accuracy.                                                                  |
| P2       | TURN/TLS on public restrictive networks, media-only failures and backup deletion  | Open. These need deployment-specific network and operator checks. [Release limitations](KNOWN_LIMITATIONS.md)                                                           |
