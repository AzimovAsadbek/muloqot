# Reproducing the private sign experiments

Use Python 3.11 on a CPU machine. Install research dependencies in a separate virtual environment. Keep the data directory private. Source video, personal information, extracted features and checkpoints are excluded from Git and the application image. The first command retrieves a bounded selection from the authors' archive with precise HTTP ranges and ZIP member CRC checks. It retains each original beside its feature artifact.

```sh
python -m venv .venv
. .venv/bin/activate
python -m pip install -r research/signs/requirements.txt
python research/signs/sample_azsld.py data/sign-research
python research/signs/panel.py data/sign-research extract
python research/signs/panel.py data/sign-research benchmark
python research/signs/landmark_compare.py data/sign-research
python research/signs/panel.py data/sign-research recognize az-diag-01
python research/signs/panel.py data/sign-research render 'Sizin adınız nədir ?'
```

`preprocess.py ROOT ROW.json NEW.npz` checks purpose and original digest before decoding. It reads video presentation timestamps, original container streams and frame indices. A reviewed normalized rectangle gets a 12% margin. With no reviewed region the full frame is retained. Holistic supplies an optional candidate crop when faces, shoulders and both hands are present in sufficient frames. A human must approve that ROI for another extraction. Multiple interpreters, overlays, severe compression and drifting tracks need manual triage. The private archive retains the original spatial resolution.

At 8 sampled frames/s by default, the aligned arrays carry RGB thumbnails (32×32 for the small appearance baseline), normalized coordinates for 33 pose, 468 face and 42 hand points, visibility/presence and source timestamps. Landmarks are normalized within the documented ROI. Pose visibility is a model score. Face and hand masks indicate tracker presence. Missing points use zeros and a separate mask. Quality metadata contains blur variance, crop coverage, part-presence rates, native FPS and audio/subtitle counts. Manually mark cuts, occlusion, compression, wrong signer, camera framing and unintelligibility. Presence or blur alone cannot certify articulation.

For reviewed local material, prepare annotation rows using [annotation fields](ANNOTATION_GUIDE.md) and run `python research/signs/dataset.py ROOT rows.json new-release.json`. A stable digest covers reviewed rows and all input hashes. Outputs use exclusive publication. Keep manifests immutable, withdraw eligibility in the active rights register and rebuild downstream releases as needed. The foreign diagnostic panel uses its own manifest and cannot enter a target release without target-language review.

Run `python research/signs/duplicates.py data/sign-research/features` for possible re-encodes. It compares chronological perceptual fingerprints and returns pairs for a human to inspect. A small distance can come from the same studio. Different angles and edited cuts may escape this check. Combine adjudication with source/session grouping before assigning a split. For larger corpora replace exhaustive pair comparison with a candidate index and validate its recall.

For CPU neural tests install `python -m pip install -r research/signs/requirements-neural.txt` in the same environment (the CI Linux job selects the official CPU wheel index). Run the following commands on private data. The optional checkpoint is a new NPZ containing numeric parameters, training and annotation digests, vocabulary, model identity and source attribution. The decoder uses numeric arrays with pickle disabled.

```sh
python research/signs/neural.py
python research/signs/gloss_benchmark.py data/sign-research --checkpoint data/sign-research/az-ctc-v1.npz
python research/signs/decode.py data/sign-research data/sign-research/az-ctc-v1.npz az-diag-01
```

`python research/signs/align.py data/sign-research` converts the authors' inclusive frame ranges to half-open millisecond intervals using original video PTS, including variable cadence and the final frame duration. An independently reviewed speech interval on the same clock enables a per-sentence onset-lag estimate. Without speech bounds it returns null.

To review both directions without a server, run `python research/signs/review.py data/sign-research data/sign-research/az-ctc-v1.npz` and open the generated review.html inside that private directory. Pick a recording to compare the source prompt, retrieval candidate and real neural gloss output. Enter a full original Azerbaijani sentence to play its corresponding signed recording. Unknown text yields an explicit unavailable result. Keep the player beside its originals on the authorized research machine. `node tests/validation/sign-review.mjs data/sign-research/review.html` verifies local playback and checks for outbound HTTP requests.
