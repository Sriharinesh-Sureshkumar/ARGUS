# ARGUS Model Card

This document describes the model(s) deployed in ARGUS: what they were
trained on, how they were built, how well they perform, and where they
should not be trusted. Every fact below is cited to a file in this
repository. Where a fact could not be found in the repo, it is listed
in Section 8 rather than guessed.

## 1. Model overview

ARGUS's deployed detector is an **ensemble of an Isolation Forest and a
PyTorch autoencoder**, both trained in an unsupervised, legit-only
("novelty detection") fashion on 11 per-player aim/firing-behaviour
features (source: `docs/PROJECT_LOG.md`, Phase 2.1; `backend/core/model.py`).

A second anomaly detector, on raw ticks, is served separately on the Aim check
page; see Section 4.5.

- **Isolation Forest** (`sklearn.ensemble.IsolationForest`): fit only on
  legit-labelled training rows; scores a player by how easily an
  isolation tree separates them from that legit population (source:
  `backend/core/model.py`, `train_isolation_forest()`).
- **PyTorch autoencoder**: an 11→8→5→8→11 reconstruction network,
  trained only on legit-labelled rows; reconstruction error on a new
  player is the anomaly signal (source: `backend/core/model.py`,
  `Autoencoder`; `docs/PROJECT_LOG.md`, Phase 2.1).
- **Ensemble**: each model's raw score is passed through a **fixed
  sigmoid normalisation** (constants not recomputed per upload; Section 3),
  then combined as a weighted average,
  `ensemble_score = 0.3 * if_score + 0.7 * ae_score`
  (source: `backend/trained_models/scoring_config.json`,
  `ensemble_weight_if: 0.3`; `backend/core/inference.py`).
- **K-Means (k=3)** on the autoencoder's 5-dimensional latent space
  groups players into 3 behavioural archetypes (source:
  `docs/PROJECT_LOG.md`, Phase 3.4; `backend/core/clustering.py`).
- **UMAP** projects that same latent space to 2D for the Clusters-page
  scatter plot — display only, not part of scoring (source:
  `docs/PROJECT_LOG.md`, Phase 3.4; `backend/core/clustering.py`).
- **SHAP (`KernelExplainer`)** explains an individual player's
  `ensemble_score` in terms of the 11 input features, computed lazily
  on first view of a player and cached thereafter (source:
  `backend/core/explainer.py`; `docs/PROJECT_LOG.md`, Phase 3.1 and
  4.1.5).

**Intended use**: triage and ranking of uploaded players for **human
review** — producing a suspicion score (0–1) and rank so an
investigator can prioritise which players to look at first (source:
`README.md`, "Key design decisions"; `docs/PROJECT_LOG.md`, Phase 3.3,
"reframe ARGUS's product behavior from 'binary flag' to 'ranked
suspicion score for human review'").

**Out of scope / not supported**:
- **Automated bans or any automated enforcement action.** The system
  produces a ranked suspicion score for human review, explicitly *not*
  a verdict (source: `README.md`, "What ARGUS is NOT"; `docs/PROJECT_LOG.md`,
  Phase 3.3).
- **Single-match analysis.** The model scores a player from
  aggregate, per-player features computed across a fixed window of 30
  engagements (source: `docs/PROJECT_LOG.md`, Phase 1.1 — "cheaters.npy
  (2000,30,192,5)"); it was not built or evaluated to score one match
  or one engagement in isolation.
- **Raw `.dem` file parsing.** ARGUS consumes a pre-computed feature
  CSV only ("Path A"); parsing raw demo files ("Path B") is
  explicitly out of scope and listed only as possible future work
  (source: `docs/PROJECT_LOG.md`, "Future Work (V2 / V3 ideas)",
  "Alternative near-term extension").

## 2. Training data

- **Source dataset**: "a pre-processed Kaggle dataset of CS:GO-era
  per-tick aim telemetry" (source: `README.md`, "Datasets and credits").
  The dataset's specific name/URL and licence terms are not recorded in
  this repo (see Section 8).
- **A second dataset, CS2CD (HuggingFace), was evaluated and
  rejected** during scoping: the inspection found raw per-tick telemetry
  (~735M rows) and no usable cheat labels (source: `docs/PROJECT_LOG.md`,
  Phase 0). Its dataset card does describe labels: files with at least one
  banned player were labelled by hand (Section 4.5). A check of one match
  on 2026-12-26 found per-player labels, so it is used as an external test of
  the next-tick detector (Section 4.5). Licence: CC BY 4.0.
- **Row counts**: `cheaters.npy` shape `(2000, 30, 192, 5)`, `legit.npy`
  shape `(10000, 30, 192, 5)` — 2,000 cheater players and 10,000 legit
  players, each with 30 engagements of up to 192 ticks across 5 raw
  channels (source: `docs/PROJECT_LOG.md`, Phase 1.1).
- **Class balance**: 16.67% cheater / 83.33% legit at the raw-array
  level (source: `docs/PROJECT_LOG.md`, Phase 1.1), confirmed again at
  the player-feature-table level: `backend/data/features_hybrid.csv`
  has 12,000 rows, 10,000 `label=0` (legit) and 2,000 `label=1`
  (cheater) — the same 16.67%/83.33% split (source: direct inspection
  of `backend/data/features_hybrid.csv`; row-count match confirmed
  against `docs/PROJECT_LOG.md`, Phase 4.2.2b: "12,000 rows, 10,000
  legit / 2,000 cheater, matching X_train.npy + X_test.npy = 9,600 +
  2,400 = 12,000 exactly").
- **11 features** (all computed per-player, aggregated across that
  player's 30 engagements; source: `README.md`, "Data and feature pipeline";
  `backend/core/features.py`, `FEATURE_ORDER`):

  | Feature | Meaning |
  |---|---|
  | `peak_yaw_delta` | Largest single-tick horizontal aim snap, degrees |
  | `peak_pitch_delta` | Largest single-tick vertical aim snap, degrees |
  | `mean_yaw_delta` | Average horizontal aim movement per tick, degrees |
  | `snap_count` | Count of sudden aim snaps during the engagement |
  | `min_cv_yaw` | Closest horizontal approach to the target, degrees |
  | `min_cv_pitch` | Closest vertical approach to the target, degrees |
  | `cv_yaw_std` | Std. dev. of horizontal aim-to-target distance, degrees |
  | `cv_pitch_std` | Std. dev. of vertical aim-to-target distance, degrees |
  | `fire_on_target_rate` | Share of shots fired while aimed within 5° of the target on both yaw and pitch |
  | `yaw_jerk` | Average horizontal jerk (rate of change of aim speed), °/tick² |
  | `engagement_firing_rate` | Share of ticks during the engagement with a shot fired |

  This is the "hybrid" feature set (max/min aggregation for the four
  "peak"-style features, mean aggregation for the other seven),
  finalized in Phase 1.3 after two earlier aggregation schemes (plain
  mean, then max/percentile) were tried and rejected for weaker
  class separation (source: `docs/PROJECT_LOG.md`, Phase 1.2, 1.2.6, 1.3).

- **Label-noise handling (training only)**: `cleanlab.filter.find_label_issues`
  was run on 5-fold cross-validated `RandomForestClassifier`
  (`n_estimators=200`, `class_weight="balanced"`, `random_state=42`)
  predicted probabilities over the full 12,000-row feature table, and
  flagged rows were removed **from the training split only** — the test
  split was left untouched, though its labels influenced which training
  rows were flagged (source: `backend/core/model.py`,
  `get_cleaned_train_test_data()`; `docs/PROJECT_LOG.md`, Phase 1.6/1.6.5).
  1,350 of 12,000 rows (11.25%) were flagged in the original Week-1 run
  (source: `docs/PROJECT_LOG.md`, Phase 1.6). 63% of the flagged issues
  were mislabeled-cheaters-as-legit (source: `docs/PROJECT_LOG.md`,
  Phase 1.6). This cleaning step is **training-only**: `cleanlab` is an
  optional dependency (`pyproject.toml`, `[project.optional-dependencies]
  train`), not installed or imported at backend runtime (source:
  `docs/PROJECT_LOG.md`, Phase 4.3b).
- **Splits**: `train_test_split(..., test_size=0.2, stratify=y_hybrid,
  random_state=42)` over the full 12,000-row hybrid feature table,
  giving 9,600 train / 2,400 test rows (source: `backend/core/model.py`,
  `get_cleaned_train_test_data()`; row counts confirmed in
  `docs/PROJECT_LOG.md`, Phase 4.2.2b). Both Isolation Forest and the
  autoencoder are additionally fit on the **legit-only subset** of the
  (cleaned) training split only — a "novelty detection" fit, not a
  mixed fit (source: `docs/PROJECT_LOG.md`, Phase 1.5, Phase 2.1).
  The autoencoder further splits its legit-only training rows 90/10
  (`train_test_split(..., test_size=0.10, random_state=42)`) into an
  internal train/validation split used only for early stopping
  (source: `backend/notebooks/03_autoencoder.ipynb`).

## 3. Architecture and hyperparameters

**Autoencoder** (source: `backend/core/model.py`, `Autoencoder` class;
`backend/trained_models/autoencoder_config.json`):
- Layers: `11 → 8 (ReLU) → 5 (ReLU, bottleneck) → 8 (ReLU) → 11`
  (encoder: Linear(11,8), ReLU, Linear(8,5), ReLU; decoder: Linear(5,8),
  ReLU, Linear(8,11)).
- `input_dim=11`, `hidden_dim=8`, `bottleneck_dim=5` (source:
  `backend/trained_models/autoencoder_config.json`).
- Serving: the API evaluates the same weights in NumPy, without PyTorch
  (source: `backend/core/ae_numpy.py`; agreement with the PyTorch model
  is checked by `backend/tests/test_ae_numpy.py`).
- Loss: `nn.MSELoss()` (source: `backend/notebooks/03_autoencoder.ipynb`).
- Optimizer: `torch.optim.Adam`, learning rate `1e-3` (source:
  `backend/notebooks/03_autoencoder.ipynb`; confirmed as the tuned/final
  value in `docs/PROJECT_LOG.md`, Phase 2.2).
- Batch size: 128 (source: `backend/notebooks/03_autoencoder.ipynb`).
- Epochs: up to 200 max, early stopping with patience 15 on validation
  loss (90/10 split of legit-only training rows). The specific
  deployed checkpoint (`autoencoder.pt`) is the **seed=7** run from the
  5-seed stability check: 189 epochs before early stopping, final
  `val_loss=0.159707`, `AUC-ROC=0.5786` (source:
  `backend/notebooks/04b_ae_stability_check.ipynb`; `docs/PROJECT_LOG.md`,
  Phase 2.3 — chosen as the run closest to the 5-seed mean AUC of
  0.5819, replacing the Phase 2.2 seed=42 run which was a high outlier).
- Training device/seed control: `torch.manual_seed(seed)` set per run
  (source: `backend/notebooks/04b_ae_stability_check.ipynb`).

**Isolation Forest** (source: `backend/core/model.py`,
`train_isolation_forest()`; `docs/PROJECT_LOG.md`, Phase 2.2):
- `n_estimators=300, max_features=0.5, contamination="auto",
  random_state=42` (the grid-search winner, AUC-ROC 0.5941; source:
  `docs/PROJECT_LOG.md`, Phase 2.2). `train_isolation_forest()` in
  `backend/core/model.py` uses the same values. The backend loads the
  committed `isolation_forest.pkl`, not the script's output.
- Fit only on legit-labelled rows of the cleaned training split
  (novelty detection), unscaled features (source: `docs/PROJECT_LOG.md`,
  Phase 2.2).

**Ensemble** (source: `backend/trained_models/scoring_config.json`;
`backend/core/inference.py`):
- Each model's raw score is normalised with a sigmoid centered on a
  fixed median with `scale = (p99 - p1) / 4` of that model's raw score
  distribution (median and percentiles were computed on the 2,400-row
  test split):
  `normalized = 1 / (1 + exp(-(raw - median) / scale))`.
  - IF: `median=-0.069349`, `scale=0.051194`.
  - AE: `median=0.109938`, `scale=0.466995`.
  (source: `backend/trained_models/scoring_config.json`)
- Ensemble weight: `ensemble_weight_if = 0.3` →
  `ensemble_score = 0.3 * if_score + 0.7 * ae_score` (source: same
  file; `backend/core/inference.py`, `score_players()`).
- Default flag threshold: `flag_threshold = 0.5` (F1-optimal on the
  test set — see Section 4). High-precision alternative:
  `flag_threshold_high_precision_alt = 0.8275` (source:
  `backend/trained_models/scoring_config.json`).

**K-Means** (source: `backend/notebooks/08_clustering.ipynb`;
`docs/PROJECT_LOG.md`, Phase 3.4):
- `KMeans(n_clusters=3, random_state=42, n_init=10)`, fit on the
  autoencoder's 5-dimensional latent space (`encode()` output) over
  all 10,932 available players (cleaned train + test combined — 1,068
  rows short of the full 12,000 due to cleanlab's training-row removal).
  `k=3` was chosen by silhouette score over `k ∈ {3,4,5,6}`: 0.3344
  (best, k=3), 0.2791, 0.2367, 0.2383.

**UMAP** (source: `backend/notebooks/08_clustering.ipynb`):
- `umap.UMAP(n_components=2, random_state=42)` fit on the same
  5-dimensional autoencoder latent space. `n_neighbors`/`min_dist` are
  not set in the notebook, so the library defaults apply: 15 and 0.1, with
  the Euclidean metric (source: read from the saved
  `backend/trained_models/umap_model.pkl`).
- The API does not load `umap-learn`. A new player is placed at the
  distance-weighted average position of the 15 closest players the map was
  fitted on (`backend/core/play_map.py`, points written by
  `scripts/export_map.py`). On the 1,920 validation players this moves a
  point by a median of 0.065 compared with UMAP's own `transform()`, on a map
  whose standard deviation is 4.7 by 2.5. Those players were among the ones
  the map was fitted on. Scores and cluster assignments are not affected.
- The map keeps neighbourhoods (trustworthiness 0.956 on validation players)
  but not distances, and it is a weak guide to cheating: ranking validation
  players by the share of cheaters among their 25 neighbours gives AUC 0.587.
- The three clusters are regions of one continuous cloud. K-Means refitted on
  legit and cheating `train_fit` players has silhouette 0.327 on validation
  players; random Gaussian data with the same covariance gives 0.318
  (`docs/PROJECT_LOG.md`, 2026-12-26).

**SHAP** (source: `backend/core/explainer.py`;
`scripts/export_runtime_artifacts.py`; `docs/PROJECT_LOG.md`, Phase 3.1
and 4.3b):
- `shap.KernelExplainer` wraps the full ensemble scoring function
  (`score_players()` → `ensemble_score`), not either model alone.
- Background dataset: a deterministic 100-row sample,
  `np.random.RandomState(42).choice(...)` over the **legit-only,
  cleanlab-cleaned training rows**, shape confirmed as `(100, 11)`
  (source: `scripts/export_runtime_artifacts.py`; verified directly
  against `backend/trained_models/shap_background.npy`). Precomputed
  once and committed to the repo rather than rebuilt per server start
  (source: `docs/PROJECT_LOG.md`, Phase 4.3b).
- Computed lazily (first `GET /player/{id}` view per player, then
  cached in the database), not during `POST /analyze` (source:
  `docs/PROJECT_LOG.md`, Phase 4.1.5).

## 4. Evaluation

### 4.1 Validation-tuned, test evaluated once (not deployed)

Source: `backend/notebooks/09_validation_split.ipynb`,
`10_confidence_intervals.ipynb`, `11_supervised_baselines.ipynb`; results in
`backend/trained_models_v2/`.

The 9,600 training rows were split 80/20 (stratified, seed 42) into 7,680
fitting rows and 1,920 validation rows. `cleanlab` was run on the fitting
rows only (871 removed), and the unsupervised models were fitted on the
6,065 legit rows that remained. Constants, weight (IF 0.6, was 0.3) and
threshold were chosen on validation.

| Model | AUC-ROC (95% CI) | AUC-PR |
|---|---|---|
| Isolation Forest | 0.5841 (0.5543–0.6137) | 0.2097 |
| Autoencoder (seed 7) | 0.5554 (0.5252–0.5857) | 0.1971 |
| **Ensemble** | **0.5869 (0.5571–0.6158)** | **0.2122** |
| Random Forest (supervised) | 0.6243 (0.5929–0.6531) | 0.2675 |
| Logistic Regression (supervised) | 0.6333 (0.6017–0.6637) | 0.2736 |
| LightGBM (supervised) | 0.6288 (0.5982–0.6575) | 0.2735 |

- The ensemble is **not distinguishable from Isolation Forest alone**
  (difference +0.0028, CI −0.0078 to +0.0128). It is better than the
  autoencoder alone (+0.0315, CI +0.0065 to +0.0569).
- All three supervised models are distinguishably better than the ensemble
  (by 0.037 to 0.046).
- Against the previous ensemble on the same rows the new one is lower by
  0.0166 (CI 0.0054 to 0.0284). That mixes less training data, label
  cleaning that no longer sees test labels, and constants no longer tuned on
  test; the three were not separated.
- At the best-F1 threshold (0.41) the ensemble flags 1,928 of 2,400 players
  with precision 0.1821 (CI 0.1757–0.1881) against a cheater share of
  0.1667, so that threshold is not useful. At 0.5: precision 0.2017
  (0.1883–0.2157), recall 0.6350 (0.5875–0.6800).
- Intervals are 2,000 stratified bootstrap resamples of the test set; they
  do not include variation from retraining.
- The autoencoder depends on its seed: test AUC-ROC 0.5554 to 0.5877 over
  five seeds (mean 0.5736). Seed 7 was fixed in advance and was the weakest.
- The test set is not fresh: the features, Isolation Forest settings,
  autoencoder shape and seed were chosen against it in earlier notebooks.

### 4.2 Previous (test-tuned), deployed

All AUC-ROC numbers below are measured on the **same untouched,
stratified 2,400-row test split** (20% of the 12,000-row hybrid
feature table, `random_state=42`), which was never cleaned or
otherwise modified (source: `backend/core/model.py`,
`get_cleaned_train_test_data()`; `docs/PROJECT_LOG.md`, Phase 1.6.5,
"corrected test: removed flagged rows ONLY from training data;
evaluated on the ORIGINAL, untouched test set").

- **Deployed ensemble AUC-ROC: 0.6033** (Phase 2.3, "Final ensemble AUC
  with corrected weight and model" — IF `n_estimators=300,
  max_features=0.5`, AE seed=7 config, `ensemble_weight_if=0.3`,
  percentile-based normalization). Re-measured at **0.6035** after the
  sigmoid-normalization fix in Phase 3.2 (monotonic transform, "AUC-ROC
  unchanged... difference is noise-level") — this 0.6035 is the number
  for the scoring code actually running in production today (source:
  `docs/PROJECT_LOG.md`, Phase 2.3, Phase 3.2).
- **Supervised reference for the 11 features: AUC 0.6745** (Random Forest,
  cleanlab-cleaned training data, same untouched test set) — a
  **diagnostic-only** model, never deployed; included to show what a
  label-aware model could reach on the same features (source:
  `docs/PROJECT_LOG.md`, "FINAL WEEK 1 OUTCOME"). It is not a
  ceiling for the data: the CNN on raw ticks reaches 0.797 (Section 4.5).
- **Individual deployed-model AUC-ROC** (same test set, Phase 2.3
  final config): Isolation Forest alone 0.5941 (percentile-normalized);
  Autoencoder alone 0.5786 (seed=7, percentile-normalized) (source:
  `docs/PROJECT_LOG.md`, Phase 2.3).
- **No separate validation set was used for this configuration.** Every hyperparameter sweep (the
  Isolation-Forest 3×3 grid and the autoencoder 3×2 grid in Phase 2.2,
  the ensemble-weight sweep in Phase 2.2 and 2.3, and the F1-optimal
  threshold search in Phase 3.2) was evaluated directly against the
  same untouched 2,400-row **test** set described above, not a
  separate held-out validation split (source: `docs/PROJECT_LOG.md`,
  Phase 2.2 — "AUC-ROC decreased monotonically as w increased... Best:
  w=0.3, AUC-ROC 0.5987" measured the same way as every other sweep
  entry in that phase; Phase 3.2 — "Threshold selection on the full
  2400-player test set"). The **only** validation split in
  this configuration is the autoencoder's internal 90/10 split of its
  legit-only **training** rows, used solely for early-stopping during
  AE training (source: `backend/notebooks/03_autoencoder.ipynb`), which
  is separate from, and does not substitute for, a held-out set for
  model/threshold selection. This means the reported AUC and threshold
  numbers may be optimistically biased by repeated evaluation against
  the same test set across many experiments — a methodological caveat,
  not a hidden/undisclosed one, since it is visible directly in the
  notebooks and log.
- **Threshold-performance at the default 0.5 threshold** (full
  2,400-player test set): precision 0.2090, recall 0.6475, F1 0.3160
  (1,239 flagged, 980 false positives) (source:
  `backend/trained_models/scoring_config.json`; `docs/PROJECT_LOG.md`,
  Phase 3.2).
- **High-precision alternative threshold 0.8275**: precision 0.4000,
  recall 0.0700, F1 0.1191 (70 flagged, 42 false positives) (source:
  same).

### 4.3 Review budget (test set, sequence models not deployed)

Source: `backend/notebooks/15_triage_metrics.ipynb`;
`backend/trained_models_seq/triage_metrics.json`. The next-tick rows were added
later, from `scripts/check_forecast_results.py`; they are not in the chart.

If an admin reviews only the `k` highest-scored of the 2,400 test players,
how many are cheaters? Picking at random gives 16.7%. The headline budget,
k = 100, was fixed before these results were computed.

| Model | Top 25 | Top 50 | **Top 100** (95% CI) | Top 200 | Top 400 | Lift at 100 | Cheaters found at 100 |
|---|---|---|---|---|---|---|---|
| **B: CNN with attention** (sequences) | 100% | 94% | 92% (84%–97%) | 80% | 56% | 5.5x | 23.0% of 400 |
| **Next-tick anomaly detector** (sequences) | 92% | 88% | 68% (60%–80%) | 52% | 38% | 4.1x | 17.0% of 400 |
| Next-tick, aim surprise only (sequences) | 88% | 76% | 61% (53%–72%) | 49% | 38% | 3.7x | 15.2% of 400 |
| C: GRU with attention (sequences) | 96% | 90% | 85% (77%–92%) | 67% | 52% | 5.1x | 21.2% of 400 |
| B, aim channels only (sequences) | 92% | 90% | 84% (76%–91%) | 70% | 52% | 5.0x | 21.0% of 400 |
| LightGBM (11 features) | 48% | 44% | 42% (31%–50%) | 36% | 28% | 2.5x | 10.5% of 400 |
| Logistic Regression (11 features) | 44% | 50% | 38% (29%–47%) | 34% | 32% | 2.3x | 9.5% of 400 |
| Random Forest (11 features) | 56% | 42% | 34% (26%–45%) | 33% | 29% | 2.0x | 8.5% of 400 |
| Isolation Forest (11 features) | 28% | 30% | 23% (15%–31%) | 22% | 23% | 1.4x | 5.8% of 400 |
| Ensemble, validation-tuned (11 features) | 40% | 26% | 22% (15%–31%) | 22% | 20% | 1.3x | 5.5% of 400 |
| A: conv autoencoder (sequences) | 28% | 34% | 25% (16%–34%) | 17% | 18% | 1.5x | 6.2% of 400 |
| Isolation Forest + A | 32% | 32% | 22% (14%–30%) | 21% | 18% | 1.3x | 5.5% of 400 |

![Precision at each review budget](media/precision_at_k.png)

- **Shot timing may explain much of the supervised sequence models' lead.** Cheaters'
  shots are more often one tick off the usual 3-tick rhythm, which could come
  from servers, lag, weapons or cheats. On validation, ranking by that share
  alone puts 77 cheaters in the top 100 (B: 90, B on aim only: 80). In B's
  validation top 100, 75 players have an unusually high share.
- **The test set is one-sixth cheaters by construction.** With 1% cheaters and
  the same hit rates, B's 92% would be about 37% and Logistic Regression's 38%
  about 3%.
- The ensemble and Isolation Forest intervals at k = 100 include chance.
- On the 1,852 test players with no copied engagement in training, B's top 100
  contains 90 cheaters, against 20.1 by chance.
- Intervals are 2,000 stratified bootstrap resamples, without retraining
  variation. Over five seeds B's precision at 100 is 0.88 ± 0.04. An interval
  cannot go above 100%, so B's top 25 looks more certain than it is.

### 4.4 Calibration (test set, not served)

Source: `backend/notebooks/16_calibration.ipynb`;
`backend/trained_models_seq/calibration.json`. Platt scaling and isotonic
regression were fitted on validation and evaluated on test.

| Model | Method | Brier (95% CI) | ECE, 10 bins | AUC-ROC |
|---|---|---|---|---|
| Production ensemble | raw score | 0.272 (0.268–0.277) | 0.364 | 0.604 |
| | Platt | 0.137 (0.135–0.138) | 0.003 | 0.604 |
| | isotonic | 0.136 (0.135–0.138) | 0.007 | 0.602 |
| LightGBM | raw score | 0.204 (0.196–0.212) | 0.204 | 0.629 |
| | Platt | 0.134 (0.132–0.136) | 0.008 | 0.629 |
| | isotonic | 0.134 (0.132–0.137) | 0.006 | 0.618 |
| B: CNN with attention | raw score | 0.162 (0.153–0.170) | 0.217 | 0.797 |
| | Platt | 0.096 (0.090–0.103) | 0.024 | 0.797 |
| | isotonic | 0.096 (0.090–0.103) | 0.024 | 0.795 |

Always answering 16.7% gives a Brier score of 0.139.

![Reliability diagrams](media/reliability.png)

- **The suspicion score is not a probability.** Test players scoring 0.9 or
  more on the production ensemble were cheaters 38% of the time (37 players).
- Calibration repairs the scale, not the ranking. The calibrated ensemble is
  only slightly better than always answering 16.7%.
- B's ECE of 0.024 is just above what a perfectly calibrated model would show
  by chance (95th percentile 0.021), so a small error remains.
- Calibration uses cheat labels, including for the unsupervised ensemble, and
  the probabilities hold only where about 16.7% of players cheat.
- The 400 test cheaters are spread over 10 bins, so single bins are noisy.
  Validation was inside the production ensemble's training data and chose B's
  settings.
- Serving is unchanged; see `docs/CALIBRATION_PROPOSAL.md`.

### 4.5 Temporal (sequence) models (next-tick detector served as Aim check)

Sources: `backend/notebooks/12`–`16`, `scripts/train_sequence_models.py`,
`evaluate_sequence_test.py`, `train_forecast_model.py`,
`evaluate_forecast_test.py`, `check_forecast_results.py`; results in
`backend/trained_models_seq/`.

**Question.** Do raw tick sequences (30 engagements × 192 ticks × 5 channels)
hold signal that the 11 aggregated features lose?

**Answer.** Yes. "The ceiling is in the data" is supported only for the 11
aggregated features.

| Model | Trained on cheaters? | Test AUC-ROC (95% CI) | AUC-PR | Cheaters in top 100 |
|---|---|---|---|---|
| Isolation Forest (11 features) | No | 0.584 (0.554–0.614) | 0.210 | 23 |
| Ensemble, validation-tuned (11 features) | No | 0.587 (0.557–0.616) | 0.212 | 22 |
| Conv autoencoder (ticks) | No | 0.543 (0.511–0.573) | 0.192 | 25 |
| Next-tick detector, aim surprise only | No | 0.674 (0.641–0.703) | 0.380 | 61 |
| **Next-tick detector, aim and firing** | **No** | **0.698 (0.669–0.726)** | **0.420** | **68** |
| *Comparison:* Logistic Regression (11 features) | Yes | 0.633 (0.602–0.664) | 0.274 | 38 |
| *Comparison:* CNN with attention (ticks) | Yes | 0.797 (0.769–0.824) | 0.618 | 92 |
| *Comparison:* CNN, aim channels only (ticks) | Yes | 0.789 (0.762–0.815) | 0.551 | 84 |
| *Comparison:* GRU with attention (ticks) | Yes | 0.798 (0.771–0.823) | 0.563 | 85 |

Isolation Forest combined with the conv autoencoder scored 0.582 (0.552–0.611).
Each row is the best validation seed. Test AUC over seeds 0–4: next-tick 0.699 ±
0.002 (aim only 0.667 ± 0.004), conv autoencoder 0.538 ± 0.004, CNN 0.794 ±
0.004, GRU 0.791 ± 0.006. Seed 7: 0.704, 0.669, 0.536, 0.781, 0.799.

**The next-tick detector.** A causal dilated Conv1D network (width 64) is
trained on legitimate players only to predict the next tick's aim movement and
shot. The error on the last 64 ticks of each engagement, averaged over 30
engagements, gives each player a surprise-over-time profile. The score is the
distance from the legitimate profile in 20 whitened principal components.

| Next-tick detector compared with | AUC difference (95% CI) |
|---|---|
| Ensemble (validation-tuned) | +0.111 (+0.073 to +0.148) |
| Isolation Forest | +0.114 (+0.075 to +0.150) |
| Logistic Regression (supervised) | +0.065 (+0.027 to +0.104) |
| LightGBM (supervised) | +0.069 (+0.033 to +0.104) |
| Random Forest (supervised) | +0.074 (+0.037 to +0.110) |
| CNN with attention (supervised) | −0.099 (−0.129 to −0.069) |

Its aim-only score beats the ensemble (+0.087, +0.047 to +0.125), but its lead
over Logistic Regression includes 0 (+0.040, −0.000 to +0.084).

**The supervised CNN and GRU are comparisons only.** They measure how much
signal the ticks hold. ARGUS stays an anomaly detection project.

**Limits of these results**

- **Semi-supervised, not label-free.** Labels selected the legitimate training
  players, helped clean the training set, and chose the version from 32
  combinations (4 settings × 8 scores) on validation.
- **The test set is not fresh.** It was used in earlier feature design, and the
  next-tick detector was designed after other models' test results were known.
  Its settings were frozen on validation and it was scored once.
- **Shot timing.** Cheaters' shots are more often one tick off the usual 3-tick
  rhythm; the cause (server, lag, weapon or cheat) is unknown. Comparing only
  validation players with a similar share of such shots, mean AUC changes:

  | Model | All pairs | Similar timing only |
  |---|---|---|
  | Next-tick detector | 0.693 | 0.667 |
  | Next-tick, aim surprise only | 0.666 | 0.662 |
  | CNN with attention | 0.833 | 0.784 |
  | Share of off-rhythm shots alone | 0.722 | 0.603 |

  The last row is not 0.5 because players in the same group still differ a
  little. Other recording differences between the groups were not ruled out.
- **Copied engagements.** 548 test players share an engagement with the training
  rows. On the other 1,852 the next-tick detector scores 0.694 (0.662–0.726)
  and the CNN 0.792.
- **Label noise.** Some labels are probably wrong, and a cheater's label covers
  all 30 engagements even if the cheat was not always on.
- **Intervals exclude retraining variation**; the seed spread is given above.
- **Trained on CS:GO-era per-tick aim telemetry only.** The next-tick detector
  was tested once on CS2, from the CS2CD dataset: 471 players (134 cheaters) in
  99 matches, 5 rifle fights each, intervals resampling whole matches.
  Unchanged, it reaches AUC 0.694 (0.642–0.747); the version chosen on
  development matches 0.686 (0.636–0.737); trained further on legit CS2 players
  0.680 (0.632–0.731). Headshot share alone reaches 0.719 (0.661–0.773); the
  detector is not distinguishable from it. Sniper fights were left out because
  weapon choice alone separates these cheaters. No other model here was tested
  on CS2 (source: `scripts/cs2_forecast_study.py`,
  `backend/trained_models_seq/cs2_test_results.json`).
- **Share of cheaters.** One in six test players is a cheater. With 1% cheaters
  and the same hit rates, the detector's top 100 would be about 10% cheaters.

**Related research.** Read as abstracts and dataset pages only. ARGUS does not
reproduce these systems, and their results are on other data, so the numbers
cannot be compared.

- **XGuardian** (Zhang, Sun and Qian, USENIX Security 2026,
  [arXiv 2601.18068](https://arxiv.org/abs/2601.18068)): server-side,
  explainable aim-assist detection from pitch and yaw over time, evaluated on
  CS2 and two other games. It motivated using sequences instead of aggregates.
- **AntiCheatPT** (Loo, Luzkov and Burelli, IEEE Conference on Games 2025,
  [arXiv 2508.06348](https://arxiv.org/abs/2508.06348)): a transformer on CS2
  windows, reporting an AUC of 93.36% on its own test set. It released the CS2CD
  dataset, whose card says that only files with at least one banned player were
  labelled by hand, so files marked "no cheater" may contain some. Label noise
  is a problem beyond this dataset.
- **BotScreen** (Choi et al., USENIX Security 2023): aimbot detection on the
  player's own machine. ARGUS works after the fact on recorded data.
- **GAN-Aimbots** (Kanervisto et al., 2022): cheats trained to look human can
  stay hidden from automatic and manual checks. This limits any
  behaviour-based detector, including this one.

**Serving.** The next-tick detector (seed 2, aim and firing, unchanged) runs on
the Aim check page, separately from the ensemble; see `docs/SERVING_OPTIONS.md`.
The page reports "more unusual than x% of legit players", calibrated on 350
legit CS2 development players with 5 rifle fights each. It is not a probability
of cheating. On the CS2 test, 7.5% of new legit players and 32% of cheaters fell
in the most unusual 10%. Each fight and moment shows its exact part of the
score; that explains the score, not whether the player cheated.

## 5. Known limitations

- **Cheats can adapt, and CS2 is untested.** See Section 4.5.

- **Low AUC means the score is a weak signal.** 0.60 AUC-ROC is well
  above chance (0.5) but far from a strong classifier; at the
  F1-optimal threshold, 4 of 5 flagged players are false positives
  (precision 0.209) (source: `docs/PROJECT_LOG.md`, Phase 3.2, 3.3).
  This is the direct basis for ARGUS's product reframing to ranked
  triage rather than binary flagging (source: `docs/PROJECT_LOG.md`,
  Phase 3.3).
- **Out-of-range inputs can saturate near 1.0.** Scoring uses a
  sigmoid with a fixed median and scale (computed on the test split), not
  recomputed per upload; inputs far outside that range push
  toward (but, after the Phase 3.2 fix, no longer exactly reach, except
  at float-precision limits) a ceiling score without that implying
  certainty (source: `docs/PROJECT_LOG.md`,
  Phase 3.2 — one documented edge case where the `ae_score` *component*
  hits exactly 1.0 for 4/2,400 test players due to float32 underflow,
  though this never saturates the final `ensemble_score` since the IF
  weight is never saturated).
- **`demo_players.csv` is not held-out evidence.** Its 124 rows were sampled
  from the full feature table (`features_hybrid.csv`, `pandas.sample(n=124,
  random_state=42)`): 96 are training rows and 28 are test rows — scores on them demonstrate the app working, not
  model performance (source: `sample_data/README.md`; row counts from
  `backend/trained_models_v2/split_indices_v2.npz`; `docs/PROJECT_LOG.md`,
  Phase 4.2.2b, 4.3b).
- **Archetype cluster separation is small.** On the same 124
  demo players, the average `ensemble_score` spread across the
  three archetype clusters was **0.073** (0.584 high cluster − 0.511
  low cluster) — well under the 0.15 threshold the frontend itself
  uses to decide whether to show a "scores are similar across
  clusters" caveat (source: `docs/PROJECT_LOG.md`, Phase 4.2.4b,
  analysis 18). Archetypes describe playing style, not suspicion level
  (source: `docs/PROJECT_LOG.md`, Phase 4.2.4b; frontend copy, same
  entry).
- **Cheater concentration differs modestly by archetype, but most
  players in every cluster are legitimate.** Population cheater rate
  12.1%: cluster 0 ("Average Player") 9.5%, cluster 1 ("Precise,
  Low-Volume Shooter") 16.9%, cluster 2 ("High-Volume, Erratic
  Shooter") 10.0% (source: `backend/trained_models/archetype_names.json`;
  `docs/PROJECT_LOG.md`, Phase 3.4). This is a descriptive statistic
  about the training data, not a validation of the archetype labels
  themselves.
- **Label dilution.** A cheater's label is applied uniformly across
  all 30 of a player's engagements even though the cheat behaviour is
  very unlikely to be active in all of them — a structural limitation
  of the training labels that neither model-tuning nor cleanlab
  cleaning fixes (source: `docs/PROJECT_LOG.md`, "FINAL WEEK 1 OUTCOME",
  "Known, accepted limitation"; Phase 3.3, "root cause").
- **Missing behavioural signal.** The dataset only captures 5
  aim/firing channels; it has no wallhack-relevant signal (e.g.
  rotation toward not-yet-visible enemies) and no movement/positioning
  data (source: `docs/PROJECT_LOG.md`, Phase 3.3, "root cause"; "Future
  Work").
- **Application upload limits**: `.csv` files only, **10 MiB** max,
  **5,000 rows** max per upload, both overridable via
  `ARGUS_MAX_UPLOAD_BYTES` / `ARGUS_MAX_ROWS` env vars (source:
  `backend/core/config.py`; `README.md`, "Limitations and future work"). A measured
  20,000-row upload took 36.7s end-to-end; cost appears to grow faster
  than linearly with row count (unprofiled) (source:
  `docs/PROJECT_LOG.md`, Phase 4.1.9).
- **SQLite storage.** ARGUS stores all analysis/player/SHAP data in a
  single local SQLite file (`sqlite:///./argus.db`) (source:
  `backend/db/session.py`). On a free host with a temporary filesystem,
  all history is lost on every restart, redeploy or sleep (source:
  `docs/DEPLOYMENT.md`).

## 6. Ethical and misuse considerations

- **False positives have real consequences.** At the default
  threshold, roughly 4 in 5 flagged players are false positives
  (Section 4/5) — treating a flag as an accusation would wrongly
  implicate real players. ARGUS's own product framing requires a
  **human reviewer** to look at ranked, explained evidence before any
  action is taken; it does not and should not make that decision
  itself (source: `docs/PROJECT_LOG.md`, Phase 3.3; `README.md`,
  "What ARGUS is NOT").
- **The score is a ranking signal, not proof.** An `ensemble_score`
  close to 1.0 means a player's behaviour is unusual relative to the
  training population under this specific 11-feature model — it is
  not, and is not presented as, evidence that cheating occurred
  (source: `README.md`, "What ARGUS is NOT"; `docs/PROJECT_LOG.md`, Phase 3.3).

## 7. How to reproduce

Exact commands from `README.md`, "Run locally":

```bash
# Backend (from the repo root)
uv sync
uv run uvicorn main:app --reload --app-dir backend
# -> http://localhost:8000, GET /api/v1/health to check

# Frontend (separate terminal, from frontend/)
npm ci
npm run dev
# -> http://localhost:5173
```

Training-only tooling (notebooks, retraining, exporting the SHAP
background artifact) additionally needs the `train` extra:

```bash
uv sync --extra train
uv run python scripts/export_runtime_artifacts.py
```

(source: `README.md`, "Run locally"; `pyproject.toml`,
`[project.optional-dependencies] train`; `scripts/export_runtime_artifacts.py`
docstring)

There is no single pipeline script. The dataset is not in the repo, and the
steps below need it in `backend/data/`:

- **Deployed models**: notebooks `01`–`08`.
- **Validation split, intervals, supervised baselines**: notebooks `09`–`11`.
- **Models on raw ticks**: notebook `12` (data), `scripts/train_sequence_models.py`,
  notebook `13` (selection), `scripts/evaluate_sequence_test.py`, notebooks
  `14`–`16`.
- **Next-tick detector**: `scripts/train_forecast_model.py`,
  `scripts/evaluate_forecast_test.py`, `scripts/check_forecast_results.py`.

Both evaluation scripts refuse to score the test set a second time.
`docs/PROJECT_LOG.md` records what was done in each phase.

## 8. Not recorded in the repo

- The source Kaggle dataset's exact name, URL, version, or license
  terms (`README.md` only says "a pre-processed Kaggle dataset... see
  the dataset's own page for licensing — not recorded in this repo").
- The exact epoch count / training run for the **very first**
  (Phase 2.1) autoencoder checkpoint before Phase 2.2/2.3 retrained
  it — Phase 2.1 only records "59 epochs before early stopping... final
  val_loss: 0.176238 (best val_loss: 0.176135)" for that superseded
  run; it was overwritten and is not the deployed artifact.
  (Not a gap in the currently-deployed model's facts — included for
  completeness since the Phase 2.1 number appears in the log.)
- A dedicated training-pipeline script or diagram covering feature
  engineering end-to-end as one reproducible artifact (the pipeline
  exists only as narrated notebook phases plus `docs/PROJECT_LOG.md`).
- Any quantitative measurement of inference cost or behaviour at the
  full 5,000-row upload limit (the repo has a measured 20,000-row
  data point, 36.7s, and a 5,000-row data point, 3.36s, from Phase
  4.1.9, but no profiled breakdown explaining the apparent
  faster-than-linear-looking cost growth between them).
- Any uptime or load measurement of a hosted deployment. Hosting steps
  and pre-deployment measurements are in `docs/DEPLOYMENT.md`.
- The `umap-learn` version used when the projection was fitted. `uv.lock`
  pins 0.5.12 today; the notebook does not record its own version.
