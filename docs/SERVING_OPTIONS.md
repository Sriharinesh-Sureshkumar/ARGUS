# Serving the next-tick anomaly detector

Status: built on 2026-12-26 as the Aim check page, with option 1 below. The
11-feature ensemble is unchanged. The prototype measurements come from
`scripts/measure_forecast_serving.py` and are saved in
`backend/trained_models_seq/forecast_serving.json`.

## The constraint

The backend runs on Render's free service: 512 MB RAM and 0.1 CPU. In the CI
memory test it peaks at 268 MB (`docs/DEPLOYMENT.md`), so about 240 MB is
free. It was 496 MB until the UMAP library was removed on 2026-12-26. PyTorch
is not installed there.

## What was measured first

A NumPy version of the detector, one thread, on the development laptop
(Windows). It loads no PyTorch.

| Measurement | Result |
|---|---|
| Model file (network, reference profile and PCA) | 214 KB |
| Match with PyTorch, 200 validation players | same ranking; scores within 0.04% |
| One player (30 engagements) | 7.3 ms median, 10.3 ms at the 95th percentile |
| 100 players, 10 at a time | 1.0 s |
| Extra working memory, 1 player at a time | 2.3 MB |
| Extra working memory, 10 players at a time | 22.8 MB |
| Tick data for one player, as CSV | 142 KB (34 KB gzipped) |

Times cover scoring only, not upload or CSV parsing. They were not measured on
Render. If time grew in proportion to its 0.1 CPU, 100 players would take
roughly 10 seconds; that is an estimate.

## Options

| Option | For | Against |
|---|---|---|
| 1. NumPy version | No new dependency; small file; verified against PyTorch | We maintain about 30 lines of model code by hand |
| 2. ONNX Runtime | Standard format; probably faster | A new dependency. **Not measured**: it is not installed in this project |
| 3. PyTorch on a larger host | No second implementation | Needs a paid host; the project is meant to stay free |
| 4. Keep it offline | No risk to the live app | The live app keeps the weaker model |

## What was built

- `backend/core/aim_check.py`: the detector in NumPy, one player at a time. Its
  file, `trained_models_v2/runtime_export/aim_check.npz` (215 KB), is written by
  `scripts/export_aim_check.py`.
- `POST /api/v1/aim-check`: a `.npz` upload with its own limits (10 MiB, 2,000
  fights, 100 players). Each array's header is checked before it is read, and
  pickled data is refused. Nothing is stored.
- The page: players ranked by how unusual their aim is, headshot share beside
  it, and for each of 5 fights the part of the score each moment added and the
  crosshair path with shots.
- Scores agree with PyTorch within 0.1% on the 10 players of the example match
  (`backend/tests/test_aim_check.py`).

| Measurement, laptop | Result |
|---|---|
| Example match, 10 players, whole request | 0.04 s |
| 100 players, 1,658 fights, whole request | 0.24 s |
| Server memory: before, after, highest | 283, 289, 303 MB |

In the CI memory test (512 MB, 0.1 CPU) the example match takes 0.2 to 0.3 s and
the peak for the whole test is 268 MB. On the live Render service the example
match takes about 0.65 s including the network. 100 players were not tried there.

## What is still missing

- **The server does not read `.dem` files.** They are too large for the free host
  (60 to 438 MB for the three tried). `scripts/convert_demo.py` converts them on the
  user's computer. It was checked on three recordings.
- **5 rifle fights per player.** The comparison with legit players was
  calibrated for exactly that number.
- **On CS2 it is about as good as headshot share alone** (AUC 0.694 against
  0.719; `docs/PROJECT_LOG.md`, 2026-12-26).
