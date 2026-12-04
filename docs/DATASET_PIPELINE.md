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

### Withdrawing a source after a release

The rights custodian keeps the frozen release and a separate current register of source rows under access control. A time-limited grant uses `rights_until` with a timezone, for example `2027-01-01T00:00:00Z`. Extraction and corpus validation check the deadline. A grant without an expiry field still needs verified consent and a licence for each purpose.

Record the path, SHA-256 and direct input digests of each derivative when it is created. A feature can use the original digest, a checkpoint can use its training feature digests, and an evaluation or review player can use the checkpoint and its separate test inputs. A derivative made from the whole release can use its `dataset_version`. Keep the inventory beside private artifacts.

```json
[
  {
    "path": "features/sample.npz",
    "sha256": "<digest of the feature file>",
    "inputs": ["<digest of its original video>"]
  }
]
```

Run the eligibility check before using a registered release again, including after any change of rights.

```sh
python research/signs/lineage.py ROOT release.json current-rights.json artifacts.json
```

Exit 2 identifies a held release and returns the affected source and derivative digests. Missing grants, changed references and expired permissions hold that source. An unknown parent, changed file or cycle stops the check. Locate each held file using the private inventory, suspend its use and remove any affected catalogue entries. Rebuild with the remaining authorized inputs, review the new release and follow the custodian’s agreed deletion process for copies and backups. The tool covers registered inputs and outputs. Copies held by other parties need confirmation from their custodians. [Withdrawal regression](../research/signs/test_dataset.py)

### Measuring a target-language retrieval baseline

After the custodian freezes reviewed local sentences, extract each segment to `features/<video_id>.npz`. Keep different signers, sessions and duplicate groups in their assigned splits. Use at least two different training sentences. Include both a training-catalogue meaning and an unfamiliar sentence in validation and in test.

```sh
python research/signs/target_benchmark.py ROOT release.json current-rights.json new-report.json
```

The runner checks the original and feature provenance, segment timestamps and present rights before evaluating. Each of RGB, landmarks and their combination uses the same assigned splits and temporal alignment. Validation sets a distance threshold using correct retrievals below the closest erroneous prediction. Ties or a validation set with no usable threshold produce abstention. The test output counts correct accepted sentences, mistaken acceptances, abstentions and mistakes on unknown sentences. It includes signer and sentence denominators, the immutable dataset version and feature digests. Research reports stay in private storage.

The automated fixture exercises these decisions with generated arrays. Local language recognition, time and negation comprehension still require authorized signing data and an independent linguistic evaluation. [Benchmark](../research/signs/target_benchmark.py) · [Verification](../research/signs/test_target_benchmark.py)

Run `python research/signs/duplicates.py data/sign-research/features` for possible re-encodes. It compares chronological perceptual fingerprints and returns pairs for a human to inspect. A small distance can come from the same studio. Different angles and edited cuts may escape this check. Combine adjudication with source/session grouping before assigning a split. For larger corpora replace exhaustive pair comparison with a candidate index and validate its recall.

For CPU neural tests install `python -m pip install -r research/signs/requirements-neural.txt` in the same environment (the CI Linux job selects the official CPU wheel index). Run the following commands on private data. The optional checkpoint is a new NPZ containing numeric parameters, training and annotation digests, vocabulary, model identity and source attribution. The decoder uses numeric arrays with pickle disabled.

```sh
python research/signs/neural.py
python research/signs/gloss_benchmark.py data/sign-research --checkpoint data/sign-research/az-ctc-v1.npz
python research/signs/decode.py data/sign-research data/sign-research/az-ctc-v1.npz az-diag-01
```

`python research/signs/align.py data/sign-research` converts the authors' inclusive frame ranges to half-open millisecond intervals using original video PTS, including variable cadence and the final frame duration. An independently reviewed speech interval on the same clock enables a per-sentence onset-lag estimate. Without speech bounds it returns null.

To review both directions without a server, run `python research/signs/review.py data/sign-research data/sign-research/az-ctc-v1.npz` and open the generated review.html inside that private directory. Pick a recording to compare the source prompt, retrieval candidate and real neural gloss output. Enter a full original Azerbaijani sentence to play its corresponding signed recording. Unknown text yields an explicit unavailable result. Keep the player beside its originals on the authorized research machine. `node tests/validation/sign-review.mjs data/sign-research/review.html` verifies local playback and checks for outbound HTTP requests.
