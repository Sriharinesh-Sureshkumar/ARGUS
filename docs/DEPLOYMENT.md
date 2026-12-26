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

1. New project: import the GitHub repo and set **Root Directory** to
   `frontend`. Vercel detects Vite by itself. `frontend/vercel.json` sends
   every route to `index.html`, so refreshing `/results/3` works.
2. Project Settings > Environment Variables: set `VITE_API_BASE_URL` to
   `https://<service>.onrender.com/api/v1`.
3. Redeploy. The value is baked in at build time.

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

## Troubleshooting

- **CORS error in the browser**: `CORS_ORIGINS` on the backend must be the
  exact site address: `https://`, host, no trailing slash, no path.
- **Requests go to the wrong address**: `VITE_API_BASE_URL` was changed after
  the build. Redeploy on Vercel.

## Previous deployment: Google Cloud Run

The backend ran on Cloud Run until December 2026, when the project's billing
account was closed. Its files (`deploy/hf-space/`, `scripts/build_space.py`)
and steps were removed from the repo; they are still in the git history, and
[PROJECT_LOG.md](PROJECT_LOG.md), Phases 5.3 and 5.4, describes them.
