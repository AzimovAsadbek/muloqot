# Continuous signing evaluation · 30 November 2026

There are zero cleared Uzbek target sentence pairs in this release. Uzbek sign-to-text BLEU/ROUGE, semantic accuracy, critical omission rate, hallucination rate, target signer-independent accuracy and native comprehension of generated signs are unmeasured. Published Uzbek ASR measurements concern speech and are recorded separately. [Speech evaluation](HARDENING_AUDIT.md)

The repeat-run outputs and hardware metadata are available as [machine-readable measurements](validation/sign-benchmarks.json).

## Real signed recordings

Sampled four original Cam1 recordings for each of the first three sentence prompts of AzSLD. Nigar Alishzade and Jamaladdin Hasanov describe informed participant consent and distribute version 14222948 under CC BY 4.0. The diagnostic uses Azerbaijani Sign Language and original written Azerbaijani. It contains 12 distinct file hashes, eight recording dates, 17,278,467 video bytes, 1,660 original frames and 38 frame-ranged gloss annotations. No alternate camera angle of a sampled performance was used. The selected annotation JSON exposes a labeler login and gloss intervals. No per-file signer mapping was established from the material examined. A labeler is not a signer. [Release and terms](https://zenodo.org/records/14222948) · [Dataset paper](https://doi.org/10.1016/j.dib.2024.111230)

The decoded H.264 sources were 1280×960 or 640×480 at 30 fps with one audio track and no embedded subtitle stream. Processing used only video. At 8 fps the extractor retained 450 aligned RGB and landmark samples. Full-frame Holistic processing took 30.80 s summed across 12 clips (14.61 sampled frames/s). Face presence was 99.8%, left-hand presence 33.6% and right-hand presence 59.1%. Hands may naturally be at rest or outside a signing interval. There is no manually verified tracking ground truth. None of the clips passed the conservative automatic crop-suggestion gate. A second standalone Hands tracker on the first recording found two hands in 5 of 32 frames, the same count as Holistic; runtime including decode and initialization was 1.39 s. Equal counts do not establish detection accuracy.

Hardware was an Intel Core i9-8950HK Mac on macOS 15.8.3, Python 3.11.18. MediaPipe used its bundled models and TFLite CPU delegate; the macOS runtime also initialized an OpenGL context. No paid GPU or external model endpoint was used.

### Known-sentence retrieval

Each clip was a query once. All recordings from its date and identical source hashes were excluded from its reference set. Vocabulary comprised three known complete sentences. An uncalibrated nearest match was always returned privately for this diagnostic. Random uniform choice over these prompts has expected accuracy 1/3. The four perceptual near-duplicate candidate pairs at the 0.06 screening threshold each occurred within a recording date.

| Representation    | Mean over time, correct/12 | Ordered DTW, correct/12 |
| ----------------- | -------------------------: | ----------------------: |
| RGB appearance    |                          5 |                       7 |
| Landmarks         |                          6 |                       4 |
| RGB and landmarks |                          6 |                       4 |

Fusion DTW took median 30.27 ms and p95 144.48 ms per query over the remaining references in this run. This excludes decoding, extraction, network transport and playback. One recording of the name question retrieved the prompt about the capital of Azerbaijan. Publishing such a candidate would change the entire meaning. Background, missing hands, tiny sample size and unresolved signer overlap prevent generalization to other people or languages.

### Signed rendering and room regression

Exact lookup of the authors' whole Azerbaijani name question returned the corresponding private original video; an unmatched Uzbek sentence returned no match. Two independent room browsers separately exercised the reviewed-video path with generated colour frames. The receiver decoded the 64-pixel test video, the sender edited its message, the old rendering cleared and the unmatched replacement reported unavailable. This measures delivery, correction and abstention behavior. A qualified native signer has yet to evaluate any Uzbek signed rendering.

The application tests also exercise catalog ambiguity, independent reviewer fields, checksum mismatch, withdrawal and room authorization. The technical fixture contains no person or linguistic content. [Reproduction](DATASET_PIPELINE.md) · [Native evaluation protocol](MODEL_EVALUATION.md)

## Alignment and accessibility

The PTS alignment tool mapped all 38 authored inclusive frame ranges to half-open time intervals. Gloss durations ranged from 400 to 2,200 ms, with median 700 ms. None of the 12 recordings supplied a verified paired speech interval to this experiment, so interpreter delay was not estimated.

The full application regression ran 13 API/configuration checks and 13 browser cases with the real local Uzbek speech service enabled. In a separate isolated desktop run, Orca announced the start button, room title, name, consent, connection, composer and a second guest's incoming message after keyboard-only onboarding. This checks emitted screen-reader output. It does not measure native Uzbek comprehension or represent sessions with Deaf signers.

## Real gloss recognition and compute controls

A causal TCN with CTC trained for 160 epochs on five recordings from five dates. Seven recordings from three other dates supplied 21 reference gloss tokens. The five-token training vocabulary was formed solely from the training rows. The model made 18 token edits (85.7% gloss error) and recovered **zero of seven full gloss sequences** exactly. Four-frame incremental decoding agreed with full-sequence greedy decoding for every held-out recording. The saved numeric checkpoint can be replayed locally with its model digest and original timestamps. This experiment does not decode natural Uzbek.

With one PyTorch CPU thread the real training/evaluation section took 1.91 s, and median incremental decoding time per held-out clip was 9.23 ms using precomputed features. Process peak RSS was 229.6 MiB. In a repeat of the DTW experiment the same correct counts were observed, with 15.37 ms median and 22.98 ms p95 for fusion, illustrating sensitivity of these short timings to host load.

A separate synthetic control trained the small TCN to transcribe three ordered procedural motion symbols. It reproduced 40 of 40 held-out synthetic sequences. Maximum prefix difference was zero. Shapes for CPU forward timing were one 32-frame feature stream with 12 channels or an RGB clip at 32×32. Each model had one warm-up and 30 measured forward calls, batch size one, PyTorch 2.2.2 on the same Intel machine. Peak process RSS for the control and comparison together was 273.6 MiB.

| Tiny architecture    | Parameters | Median / p95 CPU forward, ms |
| -------------------- | ---------: | ---------------------------: |
| Causal TCN/CTC       |      4,420 |                0.435 / 1.278 |
| Frame CNN + BiLSTM   |      4,176 |                5.724 / 9.948 |
| RGB 3D CNN           |      1,808 |                1.598 / 2.189 |
| Temporal Transformer |      1,884 |                0.520 / 0.966 |

Only the TCN in this timing table received synthetic training. The other forward passes measure execution cost with random initial weights. None of these timings includes camera capture, real-time alignment, translation into Uzbek, rendering or a user's comprehension. Native real-time dialogue and GPU throughput have no measured result.

The private offline player was also opened in Chromium against the actual licensed recordings. It exposed all twelve selections, decoded and played the real source video, labeled a wrong predicted sentence, cleared the video for unmatched input and made zero HTTP requests. The generated player and original media stay outside Git.
