"""Size, speed and memory of the next-tick detector without PyTorch.

    python scripts/measure_forecast_serving.py export    # needs torch and the tick cache
    python scripts/measure_forecast_serving.py measure   # NumPy only, one thread

A prototype for docs/SERVING_OPTIONS.md; the API does not use it. `export`
packs the frozen primary model and its reference profile into one file and
saves 200 validation players with their PyTorch scores. `measure` re-scores
them in NumPy and compares.
"""

import gzip
import io
import json
import os
import sys
import time
import tracemalloc
from pathlib import Path

os.environ |= {k: "1" for k in ("OMP_NUM_THREADS", "OPENBLAS_NUM_THREADS", "MKL_NUM_THREADS")}
import numpy as np

SEQ_DIR = Path(__file__).resolve().parent.parent / "backend" / "trained_models_seq"
PACK, SAMPLE = (SEQ_DIR / "cache" / n for n in ("forecast_pack.npz", "forecast_sample.npz"))
START, DILATIONS = 128, (1, 2, 4, 8)
FIRST = START - 1 - 2 * sum(DILATIONS)  # earliest tick that can affect tick START


def export():
    from evaluate_forecast_test import CHOSEN, GRID, RUNS, fm, load_data, seq, sm
    import torch
    from sklearn.decomposition import PCA

    sm.set_seed(0)
    seed = json.loads((SEQ_DIR / "forecast_frozen.json").read_text())["primary"]
    data, stats = load_data(), seq.load_stats()
    model = fm.NextTick(GRID[CHOSEN]["width"]).to(data["val"].device)
    model.load_state_dict(torch.load(RUNS / f"F_{CHOSEN:02d}_seed{seed}.pt"))
    legit = data["fit"][torch.as_tensor(data["rows"]["legit"], device=data["fit"].device)]
    profile = fm.player_surprise(model, legit, stats, START)[0]
    fit = profile.reshape(len(profile), -1)
    mean, std = fit.mean(0), fit.std(0) + 1e-6
    pca = PCA(20, whiten=True, random_state=seed).fit((fit - mean) / std)
    np.savez_compressed(PACK, mean=mean, std=std, pca_mean=pca.mean_, components=pca.components_,
                        variance=pca.explained_variance_, tick_mean=stats["mean"], tick_std=stats["std"],
                        **{k: v.cpu().numpy() for k, v in model.state_dict().items()})
    rows = seq.load_splits()["validation"][:200]
    np.savez(SAMPLE, ticks=np.asarray(seq.load_ticks()[rows]),
             score=np.load(RUNS / f"F_{CHOSEN:02d}_seed{seed}.npz")["profile_distance_all"][:200])


def conv(x, weight, bias, dilation=1):
    """Causal Conv1d on (batch, ticks, channels), zero-padded on the left."""
    out = x @ weight[:, :, -1].T + bias
    for back in range(1, weight.shape[2]):
        out[:, back * dilation:] += x[:, :-back * dilation] @ weight[:, :, -1 - back].T
    return out


def score(players, w):
    """Raw cleaned ticks (players, 30, 192, 5) -> profile distance."""
    raw = players[:, :, FIRST:].reshape(-1, 192 - FIRST, 5).astype(np.float32)
    fire = (raw[..., 4:] > 0.5).astype(np.float32)
    change = np.zeros_like(raw[..., 2:4])
    change[:, 1:] = (raw[:, 1:, 2:4] - raw[:, :-1, 2:4] + 180) % 360 - 180
    x = np.concatenate([np.arcsinh(10 * raw[..., :4]), fire], axis=-1)
    target = np.concatenate([np.arcsinh(10 * raw[..., :2]), np.arcsinh(10 * change)], axis=-1)
    x = np.concatenate([np.zeros_like(x[:, :1]), x[:, :-1]], axis=1)
    h = conv(x, w["first.weight"], w["first.bias"])
    for i, dilation in enumerate(DILATIONS):
        h += np.maximum(conv(h, w[f"layers.{i}.weight"], w[f"layers.{i}.bias"], dilation), 0)
    skip = START - FIRST
    out, target, fire = conv(h, w["head.weight"], w["head.bias"])[:, skip:], target[:, skip:], fire[:, skip:]
    log_scale = np.clip(out[..., 4:8], -3, 4)
    aim = np.abs(target - out[..., :4]) * np.exp(-log_scale) + log_scale
    shot = np.logaddexp(0, out[..., 8:]) - fire * out[..., 8:]
    profile = np.concatenate([aim, shot], axis=-1).reshape(len(players), 30, -1, 5).mean(1).reshape(len(players), -1)
    z = ((profile - w["mean"]) / w["std"] - w["pca_mean"]) @ w["components"].T
    return (z**2 / w["variance"]).sum(1)


def measure():
    with np.load(PACK) as pack, np.load(SAMPLE) as sample:
        w = {k: v.astype(np.float32) for k, v in pack.items()}
        ticks, expected = sample["ticks"], sample["score"]
    batches = [ticks[i:i + 10] for i in range(0, 200, 10)]
    got = np.concatenate([score(b, w) for b in batches])
    single = []
    for player in ticks:
        started = time.perf_counter()
        score(player[None], w)
        single.append(1000 * (time.perf_counter() - started))
    hundred = []
    for _ in range(5):
        started = time.perf_counter()
        for b in batches[:10]:
            score(b, w)
        hundred.append(1000 * (time.perf_counter() - started))
    peak = {}
    for players in (1, 10):
        tracemalloc.start()
        score(ticks[:players], w)
        peak[str(players)] = tracemalloc.get_traced_memory()[1] / 2**20
        tracemalloc.stop()
    text = io.StringIO()
    np.savetxt(text, ticks[:10].reshape(-1, 5), fmt="%.6g", delimiter=",")
    csv = text.getvalue().encode()
    result = {
        "pack_kb": PACK.stat().st_size / 1024, "parameters_kb": sum(v.nbytes for v in w.values()) / 1024,
        "players_compared": len(got), "max_relative_gap_to_torch": float(np.abs(got / expected - 1).max()),
        "one_player_ms": {"median": float(np.median(single)), "p95": float(np.percentile(single, 95))},
        "hundred_players_ms_median": float(np.median(hundred)), "peak_extra_mb_by_batch_size": peak,
        "tick_csv_kb_per_player": len(csv) / 10 / 1024, "tick_csv_gzip_kb_per_player": len(gzip.compress(csv)) / 10 / 1024,
        "rank_correlation_with_torch": float(np.corrcoef(np.argsort(np.argsort(got)), np.argsort(np.argsort(expected)))[0, 1]),
        "torch_imported": "torch" in sys.modules}
    (SEQ_DIR / "forecast_serving.json").write_text(json.dumps(result, indent=2))
    print(json.dumps(result, indent=1))


if __name__ == "__main__":
    {"export": export, "measure": measure}[sys.argv[1]]()
