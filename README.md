# ARGUS

[![CI](https://github.com/Sriharinesh-Sureshkumar/ARGUS/actions/workflows/ci.yml/badge.svg)](https://github.com/Sriharinesh-Sureshkumar/ARGUS/actions/workflows/ci.yml)

**A**nomaly **R**ecognition and **G**ame **B**ehaviour **U**nderstanding **S**ystem — upload a CSV of per-player aim and firing features and get back a ranked, explainable suspicion triage list for human review, not a verdict.

**Live demo: [argus-gamma-puce.vercel.app](https://argus-gamma-puce.vercel.app)**

## Table of contents

- [Overview](#overview)
- [Demo](#demo)
- [Screenshots](#screenshots)
- [How it works](#how-it-works)
  - [3.1 System architecture](#31-system-architecture)
  - [3.2 Data and feature pipeline](#32-data-and-feature-pipeline)
  - [3.3 Training and scoring](#33-training-and-scoring)
  - [3.4 Request flow](#34-request-flow)
  - [3.5 Database](#35-database)
- [Tools and why each was chosen](#tools-and-why-each-was-chosen)
- [Key design decisions](#key-design-decisions)
- [Results and honest evaluation](#results-and-honest-evaluation)
- [Problems faced and how they were solved](#problems-faced-and-how-they-were-solved)
- [Work log](#work-log)
- [What I learned](#what-i-learned)
- [Author](#author)
- [Limitations and future work](#limitations-and-future-work)
- [Project reference](#project-reference)
  - [Repository layout](#repository-layout)
  - [Run locally](#run-locally)
  - [Check your own match](#check-your-own-match)
  - [Tests and CI](#tests-and-ci)
  - [Deployment](#deployment)
  - [Project docs index](#project-docs-index)
  - [Datasets and credits](#datasets-and-credits)

## Overview

ARGUS takes a CSV of per-player aim/firing-behaviour features (the models were trained on CS:GO-era data) and scores every player with a **suspicion score** between 0 and 1, then ranks them. Each player's rank can be opened for a **SHAP-based plain-language explanation** of why their score is what it is, and players are grouped into three behavioural **archetype clusters**, visualised on a 2-D UMAP map. Past uploads are kept in **History**, with delete.

**Who it's for**: someone reviewing a batch of players (an admin, an analyst) who wants a prioritised list of "who to look at first," with evidence attached to each entry — not an automated decision-maker.

**What ARGUS is NOT**:

- **Not a verdict.** It produces a suspicion score and a rank for human review. Nothing in its output is proof that a player cheated.
- **Not an automated-ban system.** There is no enforcement action anywhere in this codebase.
- **Not a single-match analyser.** The main score uses aggregate features across a fixed window of 30 engagements per player. Only the separate Aim check page looks at single fights.
- **Not a `.dem` upload service.** The site takes a pre-computed feature CSV, or a converted tick file for Aim check. A script converts CS2 recordings for Aim check on your own computer: see [Check your own match](#check-your-own-match).

The main score comes from an ensemble of two anomaly detectors on 11 features per player. A second detector, which learns normal play from raw ticks, runs on its own **Aim check** page: it takes per-tick rifle fights (`.npz`), says how unusual each player's aim is compared with 350 legit CS2 players, and shows which moments of which fights caused it. On CS2 it is about as good as headshot share alone, so the page shows both: see [Results](#results-and-honest-evaluation).

This is a demo deployment. History resets whenever the backend restarts or goes to sleep. The free backend host sleeps after 15 idle minutes, and waking it takes 3 to 4 minutes (193 s and 207.5 s when timed); the site shows a notice while it does. The 124 demo rows (`sample_data/demo_players.csv`) were sampled from the project's own dataset, and 96 of them are training rows, so scores on them demonstrate the app working, not model performance — see [Results and honest evaluation](#results-and-honest-evaluation).

## Demo

![ARGUS demo: upload a CSV, ranked results, one player's explanation, the play-style map, then Aim check with its fight timeline](docs/media/demo.gif)

Captured from the live site, [argus-gamma-puce.vercel.app](https://argus-gamma-puce.vercel.app),
with `sample_data/demo_players.csv` and, for Aim check, the built-in example
match. The backend runs on a free instance that
sleeps when idle, so the first visit can wait 3 to 4 minutes.
Recording plan for a narrated video: [docs/DEMO_SCRIPT.md](docs/DEMO_SCRIPT.md).

## Screenshots

![Aim check: players ranked by how unusual their aim is, and a timeline of one player's fights](docs/screenshots/aim-check.png)

Aim check — how unusual each player's aim is compared with legit players, and which moments of which fights caused it. The example match is from [CS2CD](https://arxiv.org/abs/2508.06348) (CC BY 4.0, converted).

| | |
|---|---|
| ![Upload](docs/screenshots/upload.png) Upload — idle state, drag-and-drop a CSV | ![Processing](docs/screenshots/processing.png) Processing — upload progress and a processing skeleton |
| ![Results](docs/screenshots/results.png) Results — podium plus a searchable, sortable, paginated table | ![Player detail](docs/screenshots/player-detail.png) Player detail — score ring, SHAP explanation, UMAP position |
| ![Clusters](docs/screenshots/clusters.png) Clusters — play-style cards and a UMAP map, with legit training players as background | ![History](docs/screenshots/history.png) History — past analyses, sortable, with delete |
| ![Delete dialog](docs/screenshots/delete-dialog.png) Delete confirmation dialog | ![Error panel](docs/screenshots/error-panel.png) A plain-language error panel |

## How it works

### 3.1 System architecture

```mermaid
flowchart LR
    subgraph Client["Browser"]
        FE["React + Vite frontend<br/>hosted on Vercel"]
    end
    subgraph Server["FastAPI backend, Render free web service"]
        API["API routes<br/>analyze, player, history, clusters, health"]
        IF["Isolation Forest"]
        AE["Autoencoder"]
        SHAP["SHAP KernelExplainer<br/>lazy, cached per player"]
        KM["K-Means plus saved UMAP map"]
    end
    DB[("SQLite, argus.db")]

    FE -- "HTTPS" --> API
    API --> IF
    API --> AE
    API -. "first player view" .-> SHAP
    API --> KM
    API --> DB
```

The browser talks to a FastAPI backend over HTTPS. The backend loads every model artifact once at startup, scores and clusters uploaded players in-process, computes SHAP explanations lazily (only when a player's detail page is first opened, then caches the result), and stores everything in a single SQLite file inside its own container. The frontend is a static site; the backend is a container, built for Render's free web service (see [Deployment](#deployment)).

### 3.2 Data and feature pipeline

```mermaid
flowchart LR
    A["Kaggle CS:GO-era per-tick aim telemetry<br/>cheaters.npy, legit.npy"] --> B["Feature engineering<br/>11 hybrid features per player"]
    B --> C["features_hybrid.csv<br/>12000 rows"]
    C --> D["Stratified train and test split<br/>80 percent and 20 percent"]
    C --> E["cleanlab label issue detection<br/>cross-validated on all rows"]
    D --> F["Cleaned training split<br/>flagged training rows removed"]
    E --> F
    D --> G["StandardScaler fit on training rows"]
    G --> F
    F --> H["Legit-only novelty-fit subset"]
```

The source data is a pre-processed Kaggle dataset of CS:GO-era per-tick aim telemetry: `cheaters.npy` (2,000 players) and `legit.npy` (10,000 players), each with 30 engagements of up to 192 ticks. A second dataset, CS2CD (Hugging Face), was evaluated and rejected during scoping — see [Problems faced](#problems-faced-and-how-they-were-solved). Each player's 30 engagements are aggregated into 11 features (max/min for "peak"-style features, mean for the rest):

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

The resulting 12,000-row feature table (10,000 legit / 2,000 cheater, 16.67%/83.33%) is split 80/20 (stratified, `random_state=42`) into train/test. For the deployed models, `cleanlab`'s label-issue detection used cross-validated predictions over all 12,000 rows, and flagged rows were removed from training only. No test row was removed or changed, but test labels did influence which training rows were dropped. The later validation-tuned models avoid this by running `cleanlab` on their fitting rows only. Both the Isolation Forest and the autoencoder are then fit on the **legit-only** subset of that cleaned training split (a novelty-detection fit, not a mixed one).

### 3.3 Training and scoring

```mermaid
flowchart LR
    A["Isolation Forest<br/>legit-only novelty fit"] --> C["Sigmoid normalisation<br/>fixed median and scale"]
    B["Autoencoder, 11 8 5 8 11<br/>legit-only reconstruction"] --> D["Sigmoid normalisation<br/>fixed median and scale"]
    C --> E["Weighted ensemble<br/>0.3 times IF plus 0.7 times AE"]
    D --> E
    E --> F["ensemble_score and rank"]
    B --> G["Encoder latent space<br/>5 dimensions"]
    G --> H["K-Means, k equals 3<br/>archetype clusters"]
    G --> I["UMAP 2D projection<br/>display only"]
```

An Isolation Forest and an 11→8→5→8→11 PyTorch autoencoder are both trained only on legit-labelled rows. Each model's raw score is passed through a fixed sigmoid (median/scale constants stored in `backend/trained_models/scoring_config.json`, computed on the 2,400-row test split and not recomputed per upload), then combined as `ensemble_score = 0.3 * if_score + 0.7 * ae_score`. Separately, the autoencoder's 5-dimensional latent space feeds a K-Means (k=3) archetype clustering and a UMAP 2-D projection used only for the Clusters page scatter plot — clustering and UMAP play no part in the suspicion score itself.

### 3.4 Request flow

```mermaid
sequenceDiagram
    participant U as Browser
    participant A as Analyze Endpoint
    participant S as Scoring And Clustering
    participant D as SQLite
    participant P as Player Endpoint
    participant X as SHAP Explainer

    U->>A: Upload CSV
    A->>S: Score and cluster every row
    S-->>A: Scores, cluster id, UMAP x and y
    A->>D: Create analysis record
    A-->>U: Results page renders
    U->>P: Open one player
    P->>D: Check cached SHAP rows
    alt Cache miss
        P->>X: Compute explanation
        X-->>P: Eleven SHAP rows
        P->>D: Cache rows
    end
    P-->>U: Player detail with explanation
```

`POST /analyze` validates, scores, clusters, and stores every row in one synchronous request — SHAP is deliberately **not** computed here, since doing so made uploads ~2.5s/player. The first `GET /player/{id}` for a given player computes its 11 SHAP values once (a few seconds locally, 9 to 20 s on the free host) and caches them in the database; every later view of that same player is a cache read. All endpoints are under `/api/v1`:

| Method | Path | Purpose |
|---|---|---|
| GET | `/health` | Model/DB readiness check |
| POST | `/analyze` | Upload a CSV, create an analysis |
| GET | `/history` | List past analyses, newest first |
| GET | `/history/{analysis_id}` | Reload one analysis |
| DELETE | `/history/{analysis_id}` | Delete an analysis and its players/SHAP rows |
| GET | `/player/{player_id}?analysis_id=` | One player's scores plus SHAP explanation |
| GET | `/player/{player_id}/similar?analysis_id=` | The 5 players in the same analysis with the closest behaviour |
| GET | `/clusters?analysis_id=` | Per-archetype summaries plus every player's UMAP point |
| GET | `/clusters/reference` | 1,000 legit training players as map background points |
| POST | `/aim-check` | Upload per-tick rifle fights (`.npz`), get each player's fight timeline; nothing is stored |

Every rejection ARGUS raises itself is a 4xx with a plain-language `{code, message, fix}` body: `wrong_file_type`, `file_too_large`, `unreadable_csv`, `no_rows`, `too_many_rows`, `missing_columns`, `invalid_player_id`, `invalid_values`, `duplicate_player_ids` (`backend/api/routes/analyze.py`), and `unreadable_tick_file` for Aim check. `analysis_not_found`/`player_not_found`/`no_analyses` cover the lookup routes.

### 3.5 Database

```mermaid
erDiagram
    ANALYSES ||--o{ PLAYERS : contains
    PLAYERS ||--o{ SHAP_VALUES : explains
    ANALYSES {
        int id
        datetime created_at
        string csv_filename
        int player_count
        int flagged_count
        float flag_threshold
    }
    PLAYERS {
        int id
        int analysis_id
        string player_id
        int rank
        float ensemble_score
        float if_score
        float ae_score
        bool is_flagged
        int cluster_id
        string archetype_name
    }
    SHAP_VALUES {
        int id
        int player_id_fk
        string feature_name
        float shap_value
        int feature_rank
    }
```

One `Analysis` (one CSV upload) has many `Player` rows (one per uploaded player), and each `Player` has up to 11 `SHAPValue` rows (one per feature, populated lazily). Deleting an `Analysis` cascades through the ORM relationships (`cascade="all, delete-orphan"` on both edges) — verified directly against the database that deleting an analysis leaves zero orphaned `players` or `shap_values` rows.

## Tools and why each was chosen

| Tool | Used for | Why this (not an alternative) | Version |
|---|---|---|---|
| Python + uv | Backend language and dependency/environment management | `uv` is the project's package manager throughout (`uv.lock`, `uv sync`); no comparison against pip/Poetry is recorded | Python ≥3.11; uv 0.11.20 observed in use |
| PyTorch | Autoencoder implementation and training | Project's deep-learning framework; no alternative (e.g. TensorFlow) comparison recorded | torch ≥2.12.0, used for training and tests; the API runs the autoencoder in NumPy |
| scikit-learn | Isolation Forest, StandardScaler, K-Means, and the Random Forest diagnostic reference model | No alternative-toolkit comparison recorded; used for every classical ML component | 1.9.0 (pinned exactly in the deployment container to match the committed model pickles) |
| cleanlab | Detects likely-mislabelled training rows via cross-validated prediction confidence | Chosen specifically to test whether label noise explained the unsupervised AUC ceiling — found a measured +0.017 AUC impact, not the primary cause. Training-only; moved to an optional dependency, not installed at runtime | ≥2.9.0 |
| SHAP | Per-player explanation of `ensemble_score` in terms of the 11 input features | Needed a plain-language, per-feature explanation for human review; cross-checked against a TreeExplainer surrogate for trustworthiness | ≥0.51.0 |
| UMAP (umap-learn) | 2-D projection of the autoencoder's latent space for the Clusters page scatter plot | Added to close a visualisation gap in the original plan; display only, no alternative comparison recorded. The API does not load the library: it places players on the saved map by nearest neighbours (`backend/core/play_map.py`) | ≥0.5.12, offline only |
| FastAPI | Backend web framework serving the REST endpoints | No alternative-framework comparison recorded | ≥0.141.1 |
| SQLAlchemy + SQLite | ORM and storage for analyses/players/SHAP values | SQLite specifically: "single-operator local tool, no concurrent users, no cloud deployment. Supabase adds an external dependency risk" (written before the app was hosted; see [design decision 6](#key-design-decisions)) | SQLAlchemy ≥2.0.54 |
| Pydantic | Request/response schema validation, the standard `{code, message, fix}` error shape | Ships with FastAPI; no separate comparison recorded | bundled with FastAPI |
| React + Vite + Tailwind CSS | Frontend framework, build tool, styling | React: "full visual control for demo day; Streamlit's visual ceiling too low." Vite/Tailwind: scaffolded from the official Vite React template; no alternative comparison recorded for either | react ^19.2.8, vite ^8.3.0, tailwindcss ^4.3.3 |
| axios | HTTP client for every API call except the `/health` check, which uses `fetch()` | Exposes real per-request upload-progress events (`onUploadProgress`); plain `fetch()` has no equivalent for a request body | ^1.20.0 |
| pytest + httpx | Backend test runner | Standard Python testing framework; `httpx` added alongside it because FastAPI's `TestClient` requires it | pytest ≥9.1.1, httpx ≥0.28.1 |
| GitHub Actions | CI: backend pytest, frontend lint and build, and a memory test of the Render image, on every push/PR to `main`/`build` | No alternative CI provider comparison recorded | `.github/workflows/ci.yml` |
| Docker | Container format for the backend | Required by Hugging Face Spaces' Docker SDK option, the original deployment target; Cloud Run reused that build; the Render image (`deploy/render/`) drops PyTorch to fit 512 MB | `python:3.11-slim` base |
| Render | Hosts the backend | Free web service (512 MB, 0.1 CPU). Replaces Google Cloud Run, which stopped serving when the project's billing account was closed | free plan |
| Vercel | Hosts the live frontend static site | No alternative-host comparison recorded; used for static hosting with build-time env vars and SPA rewrite support | — |

## Key design decisions

1. **Novelty fit on legit-only data, not a mixed fit.** Isolation Forest and the autoencoder are trained only on legit-labelled rows. *Why*: a legit-only novelty fit measured AUC 0.5866 versus a mixed fit's 0.5784 at the player level. *Trade-off*: the models never see a cheater example during training, so they can only flag "unusual relative to legit players," not learn what cheating specifically looks like — this mirrors real deployment, where reliable cheat labels don't exist.

2. **Player-level feature aggregation, not engagement-level.** *Why*: engagement-level unsupervised detection scored AUC 0.50–0.53 (near-random) under both a mixed fit and a legit-only novelty fit, showing the problem was granularity, not fitting strategy. *Trade-off*: label dilution — a cheater's label is applied uniformly across all 30 of a player's engagements even though the cheat behaviour is unlikely to be active in all of them; this is a structural, unresolved limitation of the training data.

3. **Fixed-reference sigmoid normalisation, not per-upload recomputation.** *Why*: scores need to be comparable across different uploads, and a fixed reference fixed a prior bug where hard-clipping made true and false positives indistinguishable at the score ceiling. *Trade-off*: inputs far outside the training distribution can still push toward (though, after the fix, rarely exactly reach) a ceiling score without that implying certainty.

4. **Lazy, cached SHAP computation, not eager.** *Why*: eager SHAP on every player during `/analyze` made an 8-player upload take 20.02s (2.50s/player) — unacceptable for realistic batch sizes. *Trade-off*: the first view of each player's detail page is slow (a few seconds locally, 9 to 20 s on the free host); concurrent requests for the same uncached player originally raced and duplicated cache rows, requiring explicit locks to fix (see [Problems faced](#problems-faced-and-how-they-were-solved)).

5. **Ranked triage, not binary flagging.**

   ```mermaid
   flowchart TD
       A["Binary flag at threshold 0.5"] --> B["Precision only 0.209<br/>4 of 5 flagged players are false positives"]
       B --> C["High-precision threshold 0.8275<br/>recall drops to 0.07"]
       C --> D["Neither threshold is safe<br/>for an automated flag"]
       D --> E["Reframed as a ranked suspicion score<br/>for human review"]
   ```

   *Why*: at the F1-optimal threshold, precision was only 0.209; the high-precision alternative only reached 0.40 precision at 0.07 recall. Neither is acceptable for a binary "flagged = accusation" system. *Trade-off*: requires a human reviewer to look at ranked, explained evidence rather than giving a simple automated answer — `is_flagged` is kept only as a secondary indicator.

6. **SQLite, not PostgreSQL/Supabase.** *Why*: "single-operator local tool, no concurrent users, no cloud deployment. Supabase adds an external dependency risk." That was written before the app was hosted online; SQLite was kept for the demo. *Trade-off*: in the live deployment, history lives inside the backend container's own filesystem, so it is wiped on every restart, redeploy, or sleep.

7. **React, not Streamlit.** *Why*: "full visual control for demo day; Streamlit's visual ceiling too low." *Trade-off*: considerably more implementation work — routing, state machines, design tokens, and a full accessibility pass — than a Streamlit app would have needed.

8. **A committed SHAP background artifact, not recomputed at startup.** *Why*: the backend previously loaded 7 training-data files unconditionally at every startup just to build a 100-row SHAP background sample, and a clean clone failed outright because those files are gitignored. *Fix*: a script precomputes the same deterministic sample once and commits an 8.7 KB artifact instead. *Trade-off*: the artifact must be regenerated and recommitted if the training data or cleaning method ever changes.

9. **`cleanlab` as an optional dependency, not a runtime one.** *Why*: it was only used by the training-only data-cleaning path, but was imported at module level, so every backend startup paid for an import that only a bypassable training path used — and it wasn't even declared in the lockfile, so a fresh install couldn't find it at all. *Trade-off*: anyone wanting to retrain or rebuild the cleaned split needs the optional `train` extra installed first.

## Results and honest evaluation

Full detail, every number cited to its source file, is in [`docs/MODEL_CARD.md`](docs/MODEL_CARD.md). Summary:

### Best anomaly detector: predicting the next tick (Aim check page)

ARGUS is an anomaly detection project: its detectors learn from legitimate
players and flag what looks different. The newest one reads raw ticks instead
of 11 summary features. A small causal network learns to predict a legitimate
player's next aim movement and shot; a player is scored by how far their
pattern of surprise over time is from the normal one.

| Model | Trained on cheaters? | Test AUC-ROC (95% CI) | AUC-PR | Cheaters in top 100 |
|---|---|---|---|---|
| Isolation Forest (11 features) | No | 0.584 (0.554–0.614) | 0.210 | 23 |
| Ensemble, validation-tuned (11 features) | No | 0.587 (0.557–0.616) | 0.212 | 22 |
| Conv autoencoder (ticks) | No | 0.543 (0.511–0.573) | 0.192 | 25 |
| Next-tick detector, aim surprise only | No | 0.674 (0.641–0.703) | 0.380 | 61 |
| **Next-tick detector, aim and firing** | **No** | **0.698 (0.669–0.726)** | **0.420** | **68** |
| *Comparison:* Logistic Regression (11 features) | Yes | 0.633 (0.602–0.664) | 0.274 | 38 |
| *Comparison:* CNN with attention (ticks) | Yes | 0.797 (0.769–0.824) | 0.618 | 92 |

2,400 test players, of whom 400 are cheaters; picking 100 at random finds about 17.

- **It beats the previous best anomaly detector**: +0.111 AUC over the ensemble
  (CI +0.073 to +0.148). Over seeds 0–4 its AUC is 0.699 ± 0.002.
- **It also beats the supervised models built on the 11 features**, by +0.065
  (CI +0.027 to +0.104) over Logistic Regression. The aim-only score does not
  clearly beat it (+0.040, CI −0.000 to +0.084).
- **The supervised CNN is a comparison, not the product.** It shows how much
  signal the ticks hold, and it is still 0.099 better (CI 0.069 to 0.129).
- **Earlier conclusion corrected.** "The ceiling is in the data" holds only for
  the 11 aggregated features. Averaging a player's ticks discards signal.
- **Not every tick model helped.** The conv autoencoder scored below Isolation
  Forest (−0.041, CI −0.079 to −0.006).

Read these with care:

- **"Semi-supervised" is the precise term.** No cheater is used in training, but
  labels picked out the legitimate players, and the version was chosen from 32
  combinations on validation labels.
- **The test set is not fresh.** It was used in earlier feature design, and this
  detector was designed after seeing other models' test results. The settings
  were frozen before its single test run.
- **Shot timing.** Cheaters' shots fall off the usual 3-tick rhythm more often,
  for unknown reasons. Among validation players with similar timing the
  detector's AUC goes from 0.693 to 0.667, so little of it is this pattern. For
  the CNN it goes from 0.833 to 0.784. Other recording differences are possible.
- **With 1% cheaters**, the same hit rates would make about 10 of the top 100
  cheaters, not 68.
- Intervals do not include variation from retraining.

Details, related research and limits: [model card, section 4.5](docs/MODEL_CARD.md).
How it is served: [`docs/SERVING_OPTIONS.md`](docs/SERVING_OPTIONS.md).

### 11-feature models: validation-tuned, test evaluated once

The sigmoid constants, ensemble weight (IF 0.6) and threshold were chosen on
a validation split carved from the training rows, then the test set was
scored once. **The live app still runs the previous configuration.**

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
- The test set is not fresh: features and hyperparameters were chosen
  against it in earlier notebooks.

Notebooks `09`–`11` in `backend/notebooks/` produce these numbers.

### Previous (test-tuned), deployed

- **Deployed ensemble AUC-ROC: 0.6033** (later re-measured at 0.6035 after a monotonic normalisation fix — the actually-running production code's number, a noise-level difference from 0.6033).
- **Supervised reference for the 11 features: AUC 0.6745** (a Random Forest trained on the same cleaned features — diagnostic only, never deployed). It is not a ceiling for the data: the CNN on raw ticks reaches 0.797.
- **Individual deployed models**: Isolation Forest alone 0.5941, autoencoder alone 0.5786 (same test set, percentile-normalised).

| Threshold | Precision | Recall | F1 | Flagged | False positives |
|---|---|---|---|---|---|
| 0.50 (default, F1-optimal) | 0.2090 | 0.6475 | 0.3160 | 1,239 | 980 |
| 0.8275 (high-precision alternative) | 0.4000 | 0.0700 | 0.1191 | 70 | 42 |

**No separate validation set was used for this configuration**, in any hyperparameter sweep or the threshold search above — every one was evaluated directly against the same untouched 2,400-row test set. Its only validation split is the autoencoder's internal 90/10 split of its own legit-only training rows, used solely for early stopping. This means the reported numbers may be optimistically biased by repeated evaluation against the same test set — a visible methodological caveat, not a hidden one.

**Archetype cluster separation is small**: on the 124 demo players (96 of them training rows), the average `ensemble_score` spread across the three clusters was 0.073 (0.584 high − 0.511 low) — archetypes describe playing style, not suspicion level.

**SHAP findings**: `min_cv_pitch` (closest vertical approach to the target) dominates feature importance by roughly 9–15x over the next feature, confirmed independently by both `KernelExplainer` and a `TreeExplainer` cross-check. A feature-ablation test found `min_cv_pitch` alone captures 96% of the full model's AUC, but its score correlation with the full 11-feature model is only 0.64 — meaning the other 10 features change *which* players get flagged, not just by how much, so all 11 were kept in production.

## Problems faced and how they were solved

| Problem | What happened | Root cause | Fix | Lesson |
|---|---|---|---|---|
| CS2CD dataset rejected | A second candidate dataset (Hugging Face) was inspected during scoping | The inspection found raw per-tick telemetry (~735M rows) and no usable cheat labels. Its dataset card does describe labels: files with at least one banned player were labelled by hand. A check of one match on 2026-12-26 found the labels: the event file lists the cheaters by player | Used the Kaggle dataset instead | Check a dataset against its own card and paper before rejecting it, and write down exactly what was looked at |
| cleanlab evaluation leakage | Cleaning + a fresh train/test re-split pushed AUC to 0.8820 | The fresh re-split removed the model's hardest cases from the *test* set too, inflating the score artificially | Re-ran with flagged rows removed from training only, test set left untouched → real AUC 0.6745 | A sudden metric jump that breaks a consistent pattern across many prior experiments is a signal to re-check the evaluation, not a result to celebrate |
| Autoencoder lucky seed | A single training run reached AUC 0.6003, picked as the production model | Re-training with 5 different seeds (otherwise identical config) gave a range of 0.5699–0.6003, mean 0.5819 — the adopted run was a high outlier, 1.45 std devs above the mean | Replaced the deployed checkpoint with the seed closest to the 5-seed mean (0.5786) | A single training run's metric can be a lucky draw; check seed variance before trusting it |
| Score saturation | Hard-clipping raw scores to [0,1] made two "flagged" players indistinguishable at a tied score of exactly 1.0 — one was a true cheater, the other legit | The clip function saturated extreme scores to the exact boundary, discarding information about *how* extreme they were | Replaced with a smooth sigmoid transform (fixed median/scale); AUC unchanged (monotonic transform) but scores no longer tie at the ceiling | A score calibration choice can silently destroy the information a human reviewer needs, even with identical AUC |
| UMAP cold-start misdiagnosis | An apparent "~0.73s/player" clustering cost was initially attributed to per-player clustering work | Profiling found it was actually a one-time ~6.5s UMAP/Numba JIT compilation cost on the *first* `transform()` call per server process, not a per-player cost at all | Added a dummy warmup request through the full pipeline at server startup, paying the JIT cost before any real request arrives; real per-request cost dropped to ~0.058s for 8 players. The API no longer uses the UMAP library at all | A plausible-sounding cost attribution can be wrong; profile before optimizing the thing you assumed was slow |
| SHAP thread-safety and duplicate rows | Concurrent requests for different never-cached players crashed with an `IndexError` inside SHAP's internals; concurrent requests for the *same* never-cached player both computed and both wrote, doubling the cached rows | SHAP's `KernelExplainer` mutates shared internal state with no locking of its own; the cache check-then-write sequence had no lock around it either | Added two `threading.Lock`s: one serialising calls into the shared explainer, one around the whole check-cache/compute/write-cache sequence | Concurrency bugs in a "single-admin local tool" can still surface the moment a real browser issues two requests close together (e.g. React StrictMode's double effect-invoke) |
| Engagement-level detection near-random | Scoring each of 360,000 individual engagements independently (instead of aggregating per player) scored AUC 0.50–0.53 under both a mixed fit and a legit-only novelty fit | Unsupervised detection at this granularity flags any statistically unusual engagement, not specifically cheating-related unusualness — real cheat signal gets buried in irrelevant behavioural variance | Rejected; moved to player-level aggregation (adopted architecture) | Finer granularity isn't automatically better for unsupervised anomaly detection — it can dilute the signal you're after |
| Clean-clone failures | A fresh `git clone` + `uv sync` installed cleanly, but the backend crashed on startup with `ModuleNotFoundError: No module named 'cleanlab'`, and after installing it by hand, crashed again with `FileNotFoundError` for a training-data file | `cleanlab` was imported at module level but never declared in `pyproject.toml`/`uv.lock` (silently present only in the development environment); a startup code path unconditionally loaded 7 gitignored training-data files just to build a SHAP background sample | Declared `cleanlab` as an optional `train` dependency and made the import lazy; precomputed and committed the one small SHAP-background artifact the backend actually needs, removing the startup dependency on the large training files entirely | A repo that only works in the environment that built it isn't finished — a clean-clone test catches dependency and data-file gaps nothing else will |
| Hardcoded CORS | A clean-clone verification run on a non-default frontend port failed every page past the upload step with a browser CORS error | `backend/main.py` hardcoded `allow_origins=["http://localhost:5173"]` — any frontend not on exactly that origin was silently rejected by the browser | Added a `CORS_ORIGINS` environment variable (comma-separated, safe localhost default, never `*`), read at startup | A hardcoded default that works in dev can silently break the moment the app runs anywhere else — needed before any real deployment could work at all |
| Accessibility contrast violations | A manual WCAG contrast audit and an automated `axe-core` run both found the same failures independently | The muted-text colour token failed the 4.5:1 text-contrast threshold against several real backgrounds it was actually used on (as low as 3.24:1 against the worst one) | Raised the token's lightness to the minimum value that cleared the *worst* real background it appears on, not just the obvious ones; fixed one component-level text/background mismatch without changing any token value | Check contrast against every background a colour is *actually* used on, not just the three or four most obvious ones |
| Cloud Build IAM failure | `gcloud run deploy --source` failed with a bare `PERMISSION_DENIED` that didn't name a missing role | On a new GCP project, the default Cloud Build service account lacks the IAM roles needed to build and push a container image, and the error doesn't say so | Granted the service account `cloudbuild.builds.builder`, `storage.objectAdmin`, `artifactregistry.writer`, and `logging.logWriter` once per project | A bare `PERMISSION_DENIED` from a managed build service can mean a missing one-time IAM grant, not a code problem |
| Hugging Face Docker Spaces require a paid plan | A backend container was fully built and staged for a Hugging Face Space (Docker SDK), only to discover at Space-creation time that Docker Spaces are a paid feature | Not checked before building the deployment artifact | Dropped Hugging Face as the backend host; reused the identical staged folder and Dockerfile, unchanged, to deploy to Google Cloud Run instead | Confirm a hosting platform's pricing tier for the specific SDK/feature you need *before* building the deployment artifact for it |

## Work log

```mermaid
timeline
    title ARGUS phase-by-phase work log
    Phase 0 and 1 : Dataset scoping and feature engineering : cleanlab evaluation leakage caught
    Phase 2 : Isolation Forest and autoencoder ensemble : 5-seed autoencoder stability check
    Phase 3 : SHAP explainability : score saturation fix : ranked triage reframing
    Phase 4 : FastAPI backend : React frontend : accessibility pass : CORS fix
    Phase 5 : Model card : backend tests and CI : deployment to Cloud Run and Vercel
    Review : Backend moved to Render : validation split and confidence intervals
    Sequence models : Raw-tick models : next-tick anomaly detector
```

| Phase | What was done | Outcome |
|---|---|---|
| 0 | Project scoping, repo structure, dataset selection | React over Streamlit, SQLite over Supabase, CS2CD dataset rejected |
| 1.1–1.3 | EDA, two rejected feature-aggregation schemes, final hybrid feature set | 11-feature hybrid set adopted |
| 1.3.5–1.4.5 | Early-engagement features, LightGBM, engagement-level detection | All three tested and rejected |
| 1.5 | Player-level, legit-only Isolation Forest | Adopted as the real ARGUS architecture |
| 1.6/1.6.5 | cleanlab label-noise check | Caught an evaluation-leakage bug (0.8820 → corrected 0.6745) |
| 1.7 | Four new feature types tested | Rejected, no improvement over the 11-feature set |
| 2.1–2.3 | Isolation Forest + autoencoder ensemble, hyperparameter tuning, 5-seed stability check | Production ensemble finalised (AUC 0.6033), lucky-seed outlier corrected |
| 3.1/3.1.5/3.1.6 | Production scoring function, SHAP integration, SHAP cross-check, feature ablation | `min_cv_pitch` dominance confirmed; all 11 features kept |
| 3.2 | Fixed hard-clip score saturation, established the production threshold | Smooth sigmoid normalisation; 0.50 default threshold |
| 3.3 | Product reframing | Ranked triage adopted instead of binary flagging |
| 3.4 | K-Means + UMAP clustering | Three archetype clusters added |
| 4.1–4.1.9 | FastAPI backend: endpoints, DB models, lazy SHAP, startup warmup, hardened error contract | Backend ready for the frontend |
| 4.2.0–4.2.6 | React frontend built page by page (Upload, Results, Player Detail, Clusters, History), then an accessibility/polish pass | Full UI complete, WCAG contrast and `axe-core` violations fixed |
| 4.3/4.3b | Backend cleanup, clean-clone test | Found and fixed the `cleanlab`/missing-data-file startup failures |
| 4.4 | README, docs, screenshots | First public-facing documentation written |
| 4.5/4.5b | Verification of the pushed branch | Found and fixed hardcoded CORS |
| 5.1 | Model card | `docs/MODEL_CARD.md` written, every fact cited |
| 5.2 | Backend tests + CI | 22 tests (70 now), GitHub Actions workflow |
| 5.3 | Deployment files prepared (Hugging Face Space + Vercel) | Not deployed yet; Docker unavailable locally, verified via a clean venv instead |
| 5.4 | Real deployment | Hugging Face dropped (paid plan required); deployed to Cloud Run + Vercel instead |
| 5.5 | This README rewrite | Reorganised into the structure you're reading now |
| Review 0–2 | Found the Cloud Run backend down (billing account closed) and moved it to Render's free tier | API runs the autoencoder in NumPy instead of PyTorch to fit 512 MB |
| Review 3 | Demo GIF, new screenshots, demo script | Captured from the live site |
| Review 4–6 | Re-tuned on a validation split, confidence intervals, supervised baselines | Validation-tuned ensemble AUC 0.587; the earlier 0.6035 was tuned on the test set |
| Sequence models 0–6 | Autoencoder, CNN and GRU on raw ticks; review-budget and calibration analysis | Unsupervised autoencoder no better; supervised CNN 0.797, used as a comparison |
| Next-tick detector | Predicts normal play from raw ticks, trained on legit players only | Best anomaly detector, AUC 0.698; served on the Aim check page |

<!-- Owner: review and edit these in your own words -->
## What I learned

- **Evaluation hygiene matters more than model choice.** The single highest-value catch in this whole project was a data-leakage bug in my own evaluation setup (the cleanlab re-split), not a modeling improvement — a result that breaks a consistent pattern across many prior experiments deserves suspicion before celebration.
- **A single training run's metric can be a lucky draw.** I only found this because I re-ran the autoencoder with five different seeds; without that check, I would have shipped an outlier and believed it was representative.
- **An honest low number is more useful than a hidden assumption.** A 0.60 AUC model is weak on its own, but knowing exactly how weak — and why — is what let me make the right product call (ranked triage, not binary flagging) instead of overselling a flag I couldn't back up.
- **Production concerns don't wait for production.** Cold starts and thread-safety races both showed up during local development the moment I exercised the app the way a real browser would (React's StrictMode double-invoke, a UMAP JIT warmup), not after deployment.
- **Cross-checking an explanation method against a second one is worth the time.** Confirming SHAP's `min_cv_pitch` dominance with an independent TreeExplainer surrogate turned a "this might be an artifact of the explanation method" worry into a confirmed finding about the data itself.
- **Scoping and deferring work explicitly is a decision, not a gap.** Choosing not to build the raw `.dem` parser (Path B) and documenting it as future work kept the project bounded without pretending the limitation doesn't exist.
- **A repo only works where it's been tested until you test it somewhere else.** A clean-clone test caught both a missing dependency declaration and a hidden data-file requirement that every single run in my own long-lived environment had silently papered over.
- **Deployment has its own lessons, separate from the model.** Checking a hosting platform's pricing tier before building for it, and knowing that a bare `PERMISSION_DENIED` from a managed build service usually means a missing one-time IAM grant, are things I only learned by hitting them.

## Author

I built this project myself. I wrote the specifications for each phase, made every product and architecture decision (the dataset, the feature set, the model choices, the ranked-triage reframing, the deployment path), and reviewed and tested each step myself — including catching several of the bugs described in [Problems faced](#problems-faced-and-how-they-were-solved) before they went further. All git commits in this repository were made by me.

## Limitations and future work

- **Low AUC means the deployed score is a weak signal.** 0.60 AUC-ROC is above chance but far from a strong classifier; at the default threshold, 4 of 5 flagged players are false positives.
- **Out-of-range inputs can saturate near 1.0.** Scoring uses a sigmoid with fixed constants (computed on the test split); inputs far outside that range can still push toward a ceiling score without that implying certainty.
- **The bundled demo scores are not evidence of anything.** `sample_data/demo_players.csv` was sampled from the project's own dataset: 96 of its 124 rows are training rows.
- **Archetype cluster separation is small** (0.073 average-score spread on the 124 demo players) — archetypes describe playing style, not suspicion level. They are regions of one continuous range, not natural groups: silhouette 0.327 on validation players, against 0.318 for random data of the same shape.
- **Label dilution.** A cheater's label applies uniformly across all 30 of a player's engagements even though the cheat behaviour is unlikely active in all of them — unresolved; engagement-level modelling was tested as a fix and failed outright.
- **Missing behavioural signal.** The dataset only captures 5 aim/firing channels — no wallhack-relevant signal (e.g. rotation toward not-yet-visible enemies) and no movement/positioning data.
- **Trained on CS:GO-era data.** Only the next-tick detector was also tested on CS2: AUC 0.694 (0.642–0.747) on 471 players from 99 matches, rifle fights only. Headshot share alone reached 0.719 there, and the difference is within the margin of error. Many of those cheaters are blatant ([log](docs/PROJECT_LOG.md), 2026-12-26). The live app's models have not been tested on CS2.
- **Cheats can adapt.** Published work on GAN-based aimbots shows that cheats can be built to stay hidden from automatic and manual checks. That applies to any behaviour-based detector, including this one.
- **Upload limits**: `.csv` only, 10 MiB, 5,000 rows per upload, both overridable via `ARGUS_MAX_UPLOAD_BYTES`/`ARGUS_MAX_ROWS`. Aim check: `.npz` only, 10 MiB, 2,000 fights, 100 players.
- **Aim check covers rifles only and needs 5 fights per player.** With more, it draws 5 with a fixed seed, because the comparison with legit players holds only for that number.
- **SQLite history is not persistent in the live deployment** — it is wiped on every container restart, redeploy, or sleep.

**Future work, not implemented:**

- **Combining Aim check with headshot share.** On development matches adding the two ranks gave AUC 0.752, but this has not been confirmed on new matches, so the app only shows them side by side.
- **The 11 features from `.dem` files ("Path B").** `scripts/convert_demo.py` reads recordings for Aim check only; the main CSV score still needs a pre-processed dataset.
- **A richer, larger labelled dataset (recommended direction)** — one that includes wallhack-relevant signals, movement/positioning data, and ideally per-engagement cheat-activity labels rather than per-player labels applied uniformly. This targets information the current dataset does not contain.
- **Video-based computer vision (considered, not recommended)** — extracting aim/timing telemetry from gameplay video via OpenCV was considered and rejected: Counter-Strike is a first-person 3D game, and reconstructing precise aim angles from 2D video frames is a much harder, largely unsolved problem — and unnecessary, since `.dem` files already provide this exact data as structured, ground-truth telemetry.

## Project reference

### Repository layout

```
ARGUS/
├── backend/
│   ├── api/             # FastAPI routes, Pydantic schemas, error shaping
│   ├── core/             # serving: inference, ae_numpy, clustering, explainer, features, config
│   │                     # training only: model, sequences, seq_models, forecast_model
│   ├── db/               # SQLAlchemy models, session, CRUD
│   ├── trained_models/   # committed model weights + the SHAP background artifact
│   ├── trained_models_v2/ # validation-tuned 11-feature models (not deployed)
│   ├── trained_models_seq/ # raw-tick models and their results (one is served by Aim check)
│   ├── data/              # dataset, features and splits (gitignored, not in the repo)
│   ├── notebooks/         # research notebooks 01-16
│   └── tests/
├── frontend/
│   ├── src/
│   │   ├── pages/        # one file per route
│   │   ├── components/   # shared + page-scoped components
│   │   ├── api/           # backend client functions
│   │   ├── lib/           # pure helpers (dates, SHAP text parsing, cluster styling)
│   │   └── styles/        # tokens.css -- the only place colours are defined
│   └── public/
├── sample_data/          # demo_players.csv + its README
├── scripts/                # training, single-run test evaluation, checks, exports, CI memory test
├── deploy/render/          # Dockerfile + requirements.txt for the Render backend
├── deploy/hf-space/        # earlier Dockerfile, used for Cloud Run
└── docs/
    ├── MODEL_CARD.md      # the model card
    ├── DEPLOYMENT.md      # exact deployment steps
    ├── PROJECT_LOG.md     # full phase-by-phase decision history
    ├── SERVING_OPTIONS.md, CALIBRATION_PROPOSAL.md, DEMO_SCRIPT.md
    ├── media/             # demo GIF and result charts
    ├── mockups/
    └── screenshots/
```

### Run locally

Requires Python ≥3.11 and [uv](https://docs.astral.sh/uv/), and Node for the frontend.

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

Environment variables (both folders have a committed `.env.example`). Vite reads `frontend/.env.local` by itself. The backend does **not** load `backend/.env` by itself: set the variables in the shell, or add `--env-file backend/.env` to the `uvicorn` command.

| Variable | Where | Default | Purpose |
|---|---|---|---|
| `VITE_API_BASE_URL` | `frontend/.env.local` | `http://localhost:8000/api/v1` | Where the frontend sends API requests (build-time only) |
| `LOG_LEVEL` | shell or `--env-file` | `INFO` | `DEBUG` also logs per-request timing and SHAP cache hit/miss |
| `CORS_ORIGINS` | shell or `--env-file` | `http://localhost:5173,http://127.0.0.1:5173` | Comma-separated origins the API accepts requests from |
| `ARGUS_DB_PATH` | shell or `--env-file` | `./argus.db` | SQLite file path — overridable for a container's writable mount |

**Changing ports**: if the frontend runs anywhere other than `http://localhost:5173`, the backend will reject its requests with a CORS error unless `CORS_ORIGINS` is set to match.

**Try it**: on the Upload page, drop in [`sample_data/demo_players.csv`](sample_data/demo_players.csv) (124 rows — see the caveat in [Overview](#overview) and `sample_data/README.md`). On the Aim check page, press **Try an example match**.

Training-only tooling (notebooks, retraining, `scripts/export_runtime_artifacts.py`) additionally needs `uv sync --extra train`.

### Check your own match

`scripts/convert_demo.py` turns a CS2 recording into a file for the Aim check
page. It runs on your computer and sends nothing anywhere.

1. In CS2, open **Watch → Your Matches** and download a match. Unzip it if it
   is compressed.
2. From the repo root, run:

   ```bash
   uv run scripts/convert_demo.py path/to/match.dem
   ```

   This writes `match.npz` next to the recording. Players are called "Player 1",
   "Player 2" and so on, and the real names are printed only on your screen. Add
   `--names` to keep them in the file. Steam IDs are never written.
3. Upload the `.npz` on the [Aim check page](https://argus-gamma-puce.vercel.app/aim-check).

Only 64-tick CS2 recordings work, and a player needs 5 rifle fights to be
checked, so a short match may give few or no results. It was tested on three
public recordings: two official matchmaking games and one from FACEIT. The two
with enough fights to compare have aim data that resembles CS2CD's. Whether the
scores separate cheaters on converted recordings is untested. Do
not use the result to accuse anyone: at the 90% mark, about 1 in 10 legit
players look just as unusual.

### Tests and CI

Backend tests (`backend/tests/`) hit a real FastAPI `TestClient` against the real committed model artifacts — nothing is mocked — but every database read/write is redirected to a throwaway SQLite file; the real `argus.db` (created in the folder the backend is started from) is never opened. Tests that need the dataset are skipped where it is missing, as in CI.

```bash
uv sync
uv run pytest
```

Frontend checks:

```bash
cd frontend
npm ci
npm run lint
npm run build
```

Both suites run in CI on every push/PR to `main` and `build` (`.github/workflows/ci.yml`). A third job builds the Render image and runs it with 512 MB and 0.1 CPU.

### Deployment

The frontend is deployed on Vercel and the backend runs on Render's free web service; both are free. Steps, CORS configuration and measured limits are in [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md).

### Project docs index

- [`docs/MODEL_CARD.md`](docs/MODEL_CARD.md) — what the model was trained on, how it performs, and where it should not be trusted.
- [`docs/PROJECT_LOG.md`](docs/PROJECT_LOG.md) — the full phase-by-phase decision history this README is built from.
- [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md) — exact steps to deploy the backend and frontend.
- [`docs/SERVING_OPTIONS.md`](docs/SERVING_OPTIONS.md) — how the next-tick detector is served, and what was measured.
- [`docs/CALIBRATION_PROPOSAL.md`](docs/CALIBRATION_PROPOSAL.md) — why the suspicion score is not a probability.
- [`docs/DEMO_SCRIPT.md`](docs/DEMO_SCRIPT.md) — recording plan for a narrated demo video.

### Datasets and credits

Training data: a pre-processed Kaggle dataset of CS:GO-era per-tick aim telemetry (see the dataset's own page for licensing — not recorded in this repo).

A second dataset, **CS2CD** (Hugging Face), was evaluated and excluded during initial scoping — see [Problems faced](#problems-faced-and-how-they-were-solved). It is now used as an external test of the next-tick detector. Recordings are read with [demoparser2](https://github.com/LaihoE/demoparser) (MIT). CS2CD is licensed [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/); [paper](https://arxiv.org/abs/2508.06348). The example match (`frontend/public/example_match.npz`) is CS2CD match 25, reduced to its rifle fights and converted to this project's format, without the cheater labels.
