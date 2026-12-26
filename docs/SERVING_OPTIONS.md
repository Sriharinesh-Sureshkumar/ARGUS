# Serving options for the next-tick anomaly detector

Status: options only. Nothing here is deployed, and the live app still runs the
11-feature ensemble. Measurements come from
`scripts/measure_forecast_serving.py` and are saved in
`backend/trained_models_seq/forecast_serving.json`.

## The constraint

The backend runs on Render's free service: 512 MB RAM and 0.1 CPU. In the CI
memory test it peaks at 269 MB (`docs/DEPLOYMENT.md`), so about 240 MB is
free. It was 496 MB until the UMAP library was removed on 2026-12-26. PyTorch
is not installed there.

## What was measured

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

## The bigger obstacle is the input

The model is small enough. The app is not ready for it:

- **The app accepts 11 features per player, not raw ticks.** The features
  cannot be turned back into ticks, so existing CSVs cannot be scored.
- **Upload limits are too low.** One player is 5,760 tick rows, above the
  5,000-row limit, and 10 MiB holds about 72 players as CSV.
- **Each player needs 30 engagements of 192 ticks, aligned on a shot at tick
  160**, as in the training data. ARGUS has no tool that cuts these from a match.
- **The explanations and clusters use the 11 features.** The new score would
  need its own, for example which ticks and channels were most surprising.
- **On CS2 it is about as good as headshot share alone** (AUC 0.694 against
  0.719, rifle fights only; `docs/PROJECT_LOG.md`, 2026-12-26).

## Recommendation

**Keep it offline for now (option 4). If it is served later, use NumPy
(option 1).**

1. Add a compact binary upload format for tick windows, with its own limits.
2. Score one player at a time, to stay near 2 MB of extra memory.
3. Re-run the CI memory test with the model included. If it does not fit, run
   the detector as a separate small service rather than removing features.
4. Show it as a ranking for human review, never as a probability or verdict.
