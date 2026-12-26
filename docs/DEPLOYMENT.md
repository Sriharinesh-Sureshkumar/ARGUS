# Deploying ARGUS

- **Frontend (Vercel)**: https://argus-gamma-puce.vercel.app
- **Backend (Render, free web service)**: https://argus-1bql.onrender.com

Nothing in this repo creates accounts or services; a person does the
steps below. CI only builds and tests the image.

## Backend: Render

The image is `deploy/render/Dockerfile`, built from the repo root. It has
no PyTorch: the API runs the autoencoder in NumPy.

1. Sign up at https://render.com and connect the GitHub repo. No card was
   documented as required for free services; if Render asks, stop and
   decide whether to continue.
2. **New > Web Service**, pick this repo, then set:
   - Language: **Docker**
   - Branch: `main` (the live service was created from `build`; change it in
     its Settings if it should follow `main`)
   - Dockerfile Path: `./deploy/render/Dockerfile` (Root Directory empty)
   - Instance type: **Free**
   - Health Check Path: `/api/v1/health`
   - Environment variable: `CORS_ORIGINS` =
     `https://argus-gamma-puce.vercel.app` (no trailing slash, never `*`)
3. Deploy, then check `https://<service>.onrender.com/api/v1/health`.

## Frontend: Vercel

1. Project Settings > Environment Variables: set `VITE_API_BASE_URL` to
   `https://<service>.onrender.com/api/v1`.
2. Redeploy. The value is baked in at build time.

## Limits and measurements

Render's free service: 512 MB RAM, 0.1 CPU, sleeps after 15 idle
minutes, 750 instance hours a month, temporary filesystem
(https://render.com/docs/free).

Measured by the CI `render-image` job
(`scripts/render_gate.py`), a Docker container capped at 512 MB and
0.1 CPU on a GitHub runner. These are not measurements of Render itself.
"Before" is 2026-12-22; "now" is the two runs of 2026-12-26 (`build`, then
`main`) with the Aim check page, and without the UMAP library.

| Step | Before | Now |
|---|---|---|
| Startup until healthy | 240 s | 14.1 s and 24.4 s |
| Upload, 8 players | 0.6 s | 0.4 s and 0.6 s |
| Upload, 124 players | 1.2 s | 0.5 s and 0.9 s |
| First player view (SHAP) | 25.4 s | 16.4 s and 24.7 s |
| Aim check, example match, 10 players | not built | 0.2 s and 0.3 s |
| Peak memory, of 512 MB | 496 MB | 268 MB in both |

### On the live service

Measured on 2026-12-23 and 24 from one machine against
https://argus-1bql.onrender.com. Request times are for an instance that
was already awake; the wake from sleep was timed twice. Except for Aim check
(2026-12-26), all of this is from before the UMAP library was removed; waking
has not been timed again since.

| Step | Result |
|---|---|
| Wake from sleep (first health request) | 193 s and 207.5 s |
| Health, awake | 200 in 0.8 s |
| Upload, 8 players | 0.7 s |
| Upload, 124 players | 1.4 s |
| First player view (SHAP) | 20.2 s, then 9.2 s for another player |
| Same player again (cached) | 0.4 s |
| Clusters, History | 0.3 s each |
| Aim check, example match, 10 players | 0.63 to 0.65 s (3 requests) |

- **Waking takes several minutes**: Render's spin-up plus the app's own
  startup. The frontend shows a notice meanwhile.
- **Memory.** About 240 MB is free in the CI test. Check its result after any
  dependency or model change.
- **History is not persistent.** It is wiped on sleep and redeploy.

## Previous deployment: Google Cloud Run

Not serving since December 2026: the project's billing account was
closed. These steps are kept for reference.

### Prerequisites

- A Google Cloud project with billing enabled (a billing account must
  be **linked** to the project before any build will succeed — see
  Troubleshooting).
- `gcloud` CLI installed and authenticated (`gcloud auth login`,
  `gcloud config set project <project-id>`).
- A Vercel account with this GitHub repo accessible to it.
- `uv` (to run `scripts/build_space.py` locally before deploying).

### Backend: Google Cloud Run

1. Stage the files the container needs (nothing else — no
   `backend/data/`, no notebooks, no tests, no `argus.db`, no dev
   tooling):
   ```bash
   uv run python scripts/build_space.py
   ```
   This writes `build/space/` and prints its total size plus any file
   over 10 MB (none, as of the last run — see `docs/PROJECT_LOG.md`,
   Phase 5.3/5.4). `build/space/` is what `gcloud run deploy --source`
   builds from in step 4.

2. Enable the required APIs on the project (one-time per project):
   ```bash
   gcloud services enable run.googleapis.com \
     cloudbuild.googleapis.com \
     artifactregistry.googleapis.com
   ```

3. **One-time IAM grant for a new project.** `gcloud run deploy
   --source` builds the image via Cloud Build, which runs as the
   project's default compute service account
   (`<project-number>-compute@developer.gserviceaccount.com`). On a
   fresh project this account does **not** have the roles it needs,
   and the build fails with `PERMISSION_DENIED` rather than an IAM
   error that names the missing role. Grant these four roles once:
   ```bash
   PROJECT_NUMBER=$(gcloud projects describe <project-id> --format='value(projectNumber)')
   SA="${PROJECT_NUMBER}-compute@developer.gserviceaccount.com"

   gcloud projects add-iam-policy-binding <project-id> \
     --member="serviceAccount:${SA}" --role="roles/cloudbuild.builds.builder"
   gcloud projects add-iam-policy-binding <project-id> \
     --member="serviceAccount:${SA}" --role="roles/storage.objectAdmin"
   gcloud projects add-iam-policy-binding <project-id> \
     --member="serviceAccount:${SA}" --role="roles/artifactregistry.writer"
   gcloud projects add-iam-policy-binding <project-id> \
     --member="serviceAccount:${SA}" --role="roles/logging.logWriter"
   ```

4. Deploy, building the image from the staged source directory:
   ```bash
   gcloud run deploy argus-api \
     --source build/space \
     --region us-central1 \
     --allow-unauthenticated \
     --port 7860 \
     --memory 2Gi \
     --cpu 1 \
     --min-instances 0 \
     --max-instances 1 \
     --timeout 300
   ```
   This prints the service URL on success, e.g.
   `https://argus-api-885858341360.us-central1.run.app`. Note it — the
   frontend build needs it.

5. Set `CORS_ORIGINS` to the exact Vercel origin (scheme + host, **no
   trailing slash**, **never `*`**) once the Vercel URL exists (step
   2 below). This can be set on first deploy or updated after:
   ```bash
   gcloud run services update argus-api \
     --region us-central1 \
     --update-env-vars CORS_ORIGINS=https://argus-gamma-puce.vercel.app
   ```
   No `ARGUS_DB_PATH` override is needed —
   the Dockerfile already sets it to `/data/argus.db`, a writable path
   inside the container's own (ephemeral) filesystem.

6. Smoke test from your own machine:
   ```bash
   curl https://argus-api-885858341360.us-central1.run.app/api/v1/health
   ```
   Expect `{"status":"ok","models_loaded":true,"db_connected":true,...}`.
   The first request after the service has scaled to zero will be slow
   (cold start, ~15-30s) — this is expected, not a hang.

### Frontend: Vercel

1. In Vercel: **Add New… → Project** → import this GitHub repo.
2. **Root Directory**: set it to `frontend` (the repo root is not a
   Vite project itself).
3. Framework preset should auto-detect **Vite**; leave the build
   command (`npm run build`) and output directory (`dist`) as
   detected.
4. **Environment Variables** (Project Settings → Environment
   Variables, before the first build): add
   `VITE_API_BASE_URL` = `https://argus-api-885858341360.us-central1.run.app/api/v1`
   (the Cloud Run URL from step 1.4, with the `/api/v1` suffix — this
   is a **build-time** value, baked into the static bundle by `vite
   build`; changing it later requires a rebuild, not just a restart).
5. Deploy. `frontend/vercel.json` (committed) adds the SPA rewrite
   every route needs — without it, refreshing or deep-linking to e.g.
   `/results/3` would 404 instead of loading the React app and letting
   `react-router-dom`'s `BrowserRouter` handle the route client-side.
6. Redeploy if you changed `VITE_API_BASE_URL` after the first deploy
   (Vercel's dashboard → Deployments → "Redeploy", NOT just a page
   refresh — the env var is only read at build time).
7. Confirm the Cloud Run service's `CORS_ORIGINS` (step 1.5) matches
   this Vercel URL exactly, then re-run the smoke test below.

### Smoke test (passed 2026-10-13)

Opened the Vercel URL and walked the full flow end to end: upload a
CSV, Results page renders, open a player's detail (SHAP explanation
loads), view the Clusters page, check History (the just-created
analysis appears), delete it from History. All steps passed with no
browser console CORS errors.

### Troubleshooting

- **Browser CORS error** (request fails, console shows a CORS
  message, no `access-control-allow-origin` header on the response):
  re-check that `CORS_ORIGINS` on the Cloud Run service is the
  **exact** Vercel origin — scheme (`https://`), host, **no trailing
  slash**, no path. Re-run step 1.5 and redeploy if it was wrong; this
  is a client-side browser rejection, not a server error, so the
  request can otherwise look successful in server logs.
- **`PERMISSION_DENIED` during `gcloud run deploy --source`**: almost
  always the one-time IAM grant (step 1.3) hasn't been applied yet on
  this project. Re-run the four `add-iam-policy-binding` commands.
- **Build/deploy fails with a billing-related error**: the project's
  billing account isn't linked. Link one in the Cloud Console
  (Billing → Link a billing account) before retrying. A small budget
  alert (e.g. $1, alerts only — not a hard spending cap) is worth
  setting up to get notified of unexpected usage.
- **Frontend shows a network error / placeholder URL in requests**:
  `VITE_API_BASE_URL` was left as a placeholder or dummy value, or was
  set after the build instead of before it. It is build-time only —
  fix the value in Vercel's Environment Variables and **redeploy**
  (not just restart).

### Cost and limits of this deployment shape

- **Cloud Run scales to zero** (`--min-instances 0`): no cost while
  idle, but the first request after idle has a cold start of roughly
  **15-30 seconds** while the container starts and the model/UMAP
  warmup runs. This is expected, not a bug.
- **History is not persistent.** SQLite (`/data/argus.db`) lives
  inside the Cloud Run container's own filesystem, which is wiped
  whenever the container restarts, redeploys, or scales to zero and
  back up. Nothing uploaded to the hosted demo should be treated as
  saved.
- **First SHAP call per player is slow.** `GET /player/{id}` computes
  SHAP lazily and caches it — the first view of any given player in a
  given analysis takes a few seconds; every later view of that same
  player is instant (cache hit).
- **This is a demo**, sized at `--memory 2Gi --cpu 1
  --max-instances 1` deliberately — it is not provisioned for real
  concurrent load.
- Hugging Face Docker Spaces were considered first but require a paid
  plan, so they were not used.
