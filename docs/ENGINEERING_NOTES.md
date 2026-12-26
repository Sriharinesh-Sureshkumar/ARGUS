# Engineering notes

The longer story behind ARGUS: how requests and storage work, why each tool and
design was chosen, what went wrong, and what was done in each phase. The full
history is in [PROJECT_LOG.md](PROJECT_LOG.md); the numbers are in
[MODEL_CARD.md](MODEL_CARD.md).

- [Request flow](#request-flow)
- [Database](#database)
- [Tools and why each was chosen](#tools-and-why-each-was-chosen)
- [Key design decisions](#key-design-decisions)
- [Problems faced and how they were solved](#problems-faced-and-how-they-were-solved)
- [Work log](#work-log)

## Request flow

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

## Database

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
