# ARGUS

[![CI](https://github.com/Sriharinesh-Sureshkumar/ARGUS/actions/workflows/ci.yml/badge.svg)](https://github.com/Sriharinesh-Sureshkumar/ARGUS/actions/workflows/ci.yml)

**A**nomaly **R**ecognition and **G**ame **B**ehaviour **U**nderstanding **S**ystem — upload a CSV of per-player aim and firing features and get back a ranked, explainable suspicion triage list for human review, not a verdict.

**Live demo: [argus-gamma-puce.vercel.app](https://argus-gamma-puce.vercel.app)**

**[Watch the 79-second demo video](https://argus-gamma-puce.vercel.app/demo.mp4)**

## Table of contents

- [Overview](#overview)
- [Demo](#demo)
- [Screenshots](#screenshots)
- [How it works](#how-it-works)
- [Results](#results)
- [What I learned](#what-i-learned)
- [Limitations and future work](#limitations-and-future-work)
- [Run locally](#run-locally)
- [Check your own match](#check-your-own-match)
- [Tests and CI](#tests-and-ci)
- [Deployment](#deployment)
- [Repository layout](#repository-layout)
- [Documentation](#documentation)
- [Datasets and credits](#datasets-and-credits)
- [Author](#author)

## Overview

ARGUS takes a CSV of per-player aim/firing-behaviour features (the models were trained on CS:GO-era data) and scores every player with a **suspicion score** between 0 and 1, then ranks them. Each player's rank can be opened for a **SHAP-based plain-language explanation** of why their score is what it is, and players are grouped into three behavioural **archetype clusters**, visualised on a 2-D UMAP map. Past uploads are kept in **History**, with delete.

**Who it's for**: someone reviewing a batch of players (an admin, an analyst) who wants a prioritised list of "who to look at first," with evidence attached to each entry — not an automated decision-maker.

**What ARGUS is NOT**:

- **Not a verdict.** It produces a suspicion score and a rank for human review. Nothing in its output is proof that a player cheated.
- **Not an automated-ban system.** There is no enforcement action anywhere in this codebase.
- **Not a single-match analyser.** The main score uses aggregate features across a fixed window of 30 engagements per player. Only the separate Aim check page looks at single fights.
- **Not a `.dem` upload service.** The site takes a pre-computed feature CSV, or a converted tick file for Aim check. A script converts CS2 recordings for Aim check on your own computer: see [Check your own match](#check-your-own-match).

The main score comes from an ensemble of two anomaly detectors on 11 features per player. A second detector, which learns normal play from raw ticks, runs on its own **Aim check** page: it takes per-tick rifle fights (`.npz`), says how unusual each player's aim is compared with 350 legit CS2 players, and shows which moments of which fights caused it. On CS2 it is about as good as headshot share alone, so the page shows both: see [Results](#results).

This is a demo deployment. History resets whenever the backend restarts or goes to sleep. The free backend host sleeps after 15 idle minutes, and waking it takes 3 to 4 minutes (193 s and 207.5 s when timed); the site shows a notice while it does. The 124 demo rows (`sample_data/demo_players.csv`) were sampled from the project's own dataset, and 96 of them are training rows, so scores on them demonstrate the app working, not model performance — see [Results](#results).

## Demo

[![ARGUS demo: the home page, the demo file, the ranked list, one player's reasons, the play-style map, Aim check with its fight timeline, History and the light theme](docs/media/demo.gif)](https://argus-gamma-puce.vercel.app/demo.mp4)

The [video](https://argus-gamma-puce.vercel.app/demo.mp4) is a captioned walkthrough without sound. It was
recorded on a local copy of the site with `sample_data/demo_players.csv` and the
built-in Aim check example. The live site looks the same but can be slower: its
free backend sleeps when idle, so your first visit can wait 3 to 4 minutes.

## Screenshots

![Home: the headline, two buttons and an example of the ranked list with one player's reasons](docs/screenshots/home.png)

Home — what ARGUS does, with a small example made from its real output for the demo file.

![Results: the ranked list on the left and the chosen player's stats and reasons on the right](docs/screenshots/results.png)

Results — the ranked list, with search, sorting and a CSV download. Choosing a player shows their stats and why they rank there.

![Aim check: players ranked by how unusual their aim is, and a timeline of one player's fights](docs/screenshots/aim-check.png)

Aim check — how unusual each player's aim is compared with legit players, and which moments of which fights caused it. The example match is from [CS2CD](https://arxiv.org/abs/2508.06348) (CC BY 4.0, converted).

| | |
|---|---|
| ![Upload](docs/screenshots/upload.png) Upload — choose or drop a CSV, or try the demo file | ![Loading](docs/screenshots/processing.png) Loading — a placeholder until the list is ready |
| ![Player page](docs/screenshots/player-detail.png) Player page — similar players, reasons, map position and how the score was made | ![Clusters](docs/screenshots/clusters.png) Clusters — three play styles on a UMAP map, with legit training players as small dots |
| ![History](docs/screenshots/history.png) History — past uploads with a short summary of each | ![Delete dialog](docs/screenshots/delete-dialog.png) Deleting an analysis asks first |
| ![Error message](docs/screenshots/error-panel.png) A broken file gets a plain message and how to fix it | ![Light theme](docs/screenshots/light-theme.png) Settings has a light theme, larger text and an animation switch |
| ![Rifles](docs/screenshots/rifles.png) Aim check counts rifle fights only, and shows which rifles | |

The Sign in pages are a preview of how accounts could look: ARGUS has no accounts,
and nothing typed there is read, sent or saved.

## How it works

### System architecture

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

### Data and features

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

The source data is a pre-processed Kaggle dataset of CS:GO-era per-tick aim telemetry: `cheaters.npy` (2,000 players) and `legit.npy` (10,000 players), each with 30 engagements of up to 192 ticks. Each player's 30 engagements are aggregated into 11 features (max/min for "peak"-style features, mean for the rest):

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

### Training and scoring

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

### API

All endpoints are under `/api/v1`:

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

Request flow, database schema and error codes:
[engineering notes](docs/ENGINEERING_NOTES.md#request-flow).

## Results

Every number with its source is in the [model card](docs/MODEL_CARD.md).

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

### Main score: 11 features (CSV upload)

- **Deployed ensemble: AUC-ROC 0.6035.** Its settings were tuned on the test set,
  so this may be optimistic.
- **Tuned properly on a validation split: 0.587** (0.557–0.616), no better than
  Isolation Forest alone. The live app still runs the earlier version.
- **At the default threshold, precision is 0.209**: about 4 of 5 flagged players
  are not cheaters. That is why ARGUS ranks players instead of accusing them.
- **`min_cv_pitch` dominates the explanations.** The closest vertical approach to
  the target matters roughly 9–15x more than the next feature.

Thresholds, confidence intervals and supervised comparisons: model card, sections
4.1 and 4.2.

## What I learned

Most of what I learned came from checking my own results, not from building
models.

- **If a score suddenly looks great, I look for the mistake first.** After I
  cleaned the labels, my reference model's AUC jumped to 0.88. I had also removed
  the hardest players from the test set. Once I fixed that, it was 0.67. A jump
  like that is a reason to check, not to celebrate.
- **One good run proves nothing.** My first autoencoder scored 0.600, so I kept
  it. When I trained it with five seeds, the average was 0.582. I had just been
  lucky, and I replaced it with a typical one.
- **How I looked at the data mattered more than which model I used.** Averaging
  each player into 11 numbers got my anomaly detectors to about 0.59 at best.
  Reading the aim tick by tick got me to 0.70. The signal was there, and I had
  been averaging it away.
- **I should always compare with something simple.** On CS2, just counting
  headshots scored 0.719 and my detector scored 0.694. It isn't the result
  I hoped for, but the app shows both, because people should know.
- **A weak model can still be useful if I'm honest about it.** Four out of five
  players it flagged weren't cheaters. So I stopped flagging players and made it
  a ranked list that a person reviews.
- **Read the documentation before rejecting something.** I dropped the CS2CD
  dataset early because I thought it had no cheat labels. It did. I came back to
  it later, and it became the first test of my detector on real CS2 matches.
- **"It works on my laptop" isn't finished.** A fresh clone crashed on a missing
  package. Then my backend went down when its billing account closed, and the free
  host I moved to has only 512 MB. I had to replace PyTorch and UMAP in the
  server with small NumPy code to make it fit.

More problems and fixes: [engineering notes](docs/ENGINEERING_NOTES.md#problems-faced-and-how-they-were-solved).

## Limitations and future work

- **Low AUC means the deployed score is a weak signal.** 0.60 AUC-ROC is above chance but far from a strong classifier; at the default threshold, 4 of 5 flagged players are false positives.
- **Out-of-range inputs can saturate near 1.0.** Scoring uses a sigmoid with fixed constants (computed on the test split); inputs far outside that range can still push toward a ceiling score without that implying certainty.
- **The bundled demo scores are not evidence of anything.** `sample_data/demo_players.csv` was sampled from the project's own dataset: 96 of its 124 rows are training rows.
- **Archetype cluster separation is small** (0.073 average-score spread on the 124 demo players) — archetypes describe playing style, not suspicion level. They are regions of one continuous range, not natural groups: silhouette 0.327 on validation players, against 0.318 for random data of the same shape.
- **Label dilution.** A cheater's label applies uniformly across all 30 of a player's engagements even though the cheat behaviour is unlikely active in all of them — unresolved; engagement-level modelling was tested as a fix and failed outright.
- **Missing behavioural signal.** The dataset only captures 5 aim/firing channels — no wallhack-relevant signal (e.g. rotation toward not-yet-visible enemies) and no movement/positioning data.
- **Trained on CS:GO-era data.** Only the next-tick detector was also tested on CS2: AUC 0.694 (0.642–0.747) on 471 players from 99 matches, rifle fights only. Headshot share alone reached 0.719 there, and the difference is within the margin of error. Many of those cheaters are blatant ([log](docs/PROJECT_LOG.md), 2026-12-26). The main score has not been tested on CS2.
- **Cheats can adapt.** Published work on GAN-based aimbots shows that cheats can be built to stay hidden from automatic and manual checks. That applies to any behaviour-based detector, including this one.
- **Upload limits**: `.csv` only, 10 MiB, 5,000 rows per upload, both overridable via `ARGUS_MAX_UPLOAD_BYTES`/`ARGUS_MAX_ROWS`. Aim check: `.npz` only, 10 MiB, 2,000 fights, 100 players.
- **Aim check covers rifles only and needs 5 fights per player.** With more, it draws 5 with a fixed seed, because the comparison with legit players holds only for that number.
- **SQLite history is not persistent in the live deployment** — it is wiped on every container restart, redeploy, or sleep.

**Future work, not implemented:**

- **Combining Aim check with headshot share.** On development matches adding the two ranks gave AUC 0.752, but this has not been confirmed on new matches, so the app only shows them side by side.
- **The 11 features from `.dem` files ("Path B").** `scripts/convert_demo.py` reads recordings for Aim check only; the main CSV score still needs a pre-processed dataset.
- **A richer, larger labelled dataset (recommended direction)** — one that includes wallhack-relevant signals, movement/positioning data, and ideally per-engagement cheat-activity labels rather than per-player labels applied uniformly. This targets information the current dataset does not contain.
- **Video-based computer vision (considered, not recommended)** — extracting aim/timing telemetry from gameplay video via OpenCV was considered and rejected: Counter-Strike is a first-person 3D game, and reconstructing precise aim angles from 2D video frames is a much harder, largely unsolved problem — and unnecessary, since `.dem` files already provide this exact data as structured, ground-truth telemetry.

## Run locally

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

**Try it**: press **Try the demo file** on the Home or Upload page, or drop in [`sample_data/demo_players.csv`](sample_data/demo_players.csv) yourself (124 rows — see the caveat in [Overview](#overview) and `sample_data/README.md`). On the Aim check page, press **Try an example match**.

Training-only tooling (notebooks, retraining, `scripts/export_runtime_artifacts.py`) additionally needs `uv sync --extra train`.

## Check your own match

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

## Tests and CI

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

## Deployment

The frontend is deployed on Vercel and the backend runs on Render's free web service; both are free. Steps, CORS configuration and measured limits are in [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md).

## Repository layout

```
ARGUS/
├── backend/
│   ├── api/                    # FastAPI routes, Pydantic schemas, error shaping
│   ├── core/                   # serving: inference, ae_numpy, clustering, explainer, features, config
│   │                           # training only: model, sequences, seq_models, forecast_model
│   ├── db/                     # SQLAlchemy models, session, CRUD
│   ├── trained_models/         # committed model weights + the SHAP background artifact
│   ├── trained_models_v2/      # validation-tuned 11-feature models (not deployed)
│   ├── trained_models_seq/     # raw-tick models and their results (one is served by Aim check)
│   ├── data/                   # dataset, features and splits (gitignored, not in the repo)
│   ├── notebooks/              # research notebooks 01-16
│   └── tests/
├── frontend/
│   ├── src/
│   │   ├── pages/              # one file per route
│   │   ├── components/         # shared + page-scoped components
│   │   ├── api/                # backend client functions
│   │   ├── lib/                # helpers (settings, dates, SHAP text, cluster styling) and saved example data
│   │   ├── assets/             # pictures, each folder with a README on where they come from
│   │   └── styles/             # tokens.css -- the only place colours are defined
│   └── public/                 # demo files and the demo video
├── sample_data/                # demo_players.csv + its README
├── scripts/                    # training, single-run test evaluation, checks, exports, CI memory test
├── deploy/render/              # Dockerfile + requirements.txt for the Render backend
└── docs/
    ├── MODEL_CARD.md           # training data, results, limits
    ├── ENGINEERING_NOTES.md    # decisions, problems, tools, work log
    ├── DEPLOYMENT.md           # deployment steps and measurements
    ├── SERVING_OPTIONS.md      # how Aim check is served
    ├── CALIBRATION_PROPOSAL.md
    ├── PROJECT_LOG.md          # full history
    ├── media/                  # demo GIF and result charts
    └── screenshots/
```

## Documentation

- [Model card](docs/MODEL_CARD.md) — what the models were trained on, how they perform, and where not to trust them.
- [Engineering notes](docs/ENGINEERING_NOTES.md) — design decisions, tools, problems and work log.
- [Deployment](docs/DEPLOYMENT.md) — how to deploy the backend and frontend.
- [Serving the next-tick detector](docs/SERVING_OPTIONS.md) — how Aim check runs, and what was measured.
- [Calibration proposal](docs/CALIBRATION_PROPOSAL.md) — why the suspicion score is not a probability.
- [Project log](docs/PROJECT_LOG.md) — the full history.

## Datasets and credits

Training data: a pre-processed Kaggle dataset of CS:GO-era per-tick aim telemetry (see the dataset's own page for licensing — not recorded in this repo).

A second dataset, **CS2CD** (Hugging Face), was evaluated and excluded during initial scoping — see [Problems faced](docs/ENGINEERING_NOTES.md#problems-faced-and-how-they-were-solved). It is now used as an external test of the next-tick detector. Recordings are read with [demoparser2](https://github.com/LaihoE/demoparser) (MIT). CS2CD is licensed [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/); [paper](https://arxiv.org/abs/2508.06348). The example match (`frontend/public/example_match.npz`) is CS2CD match 25, reduced to its rifle fights and converted to this project's format, without the cheater labels.

The scenes and characters on the site are original pictures made with Canva's AI image tool, and the rifles were drawn in code. No Valve artwork is used, and ARGUS is not affiliated with Valve. The font is Sofia Sans Semi Condensed (OFL 1.1).

## Author

I built this project myself. I wrote the specifications for each phase, made every product and architecture decision (the dataset, the feature set, the model choices, the ranked-triage reframing, the deployment path), and reviewed and tested each step myself — including catching several of the bugs described in [Problems faced](docs/ENGINEERING_NOTES.md#problems-faced-and-how-they-were-solved) before they went further. All git commits in this repository were made by me.
