"""Bounded validation-only search for the sequence models (Phase 2).

    python scripts/train_sequence_models.py A|B|C          # full search, resumable
    python scripts/train_sequence_models.py A|B|C --time   # one timing run

Every config is run with seeds 0-4. Results, checkpoints and validation
scores go to backend/trained_models_seq/cache/runs/ (not committed);
notebooks/13_sequence_models.ipynb summarises them. Test rows are never
loaded here.
"""

import json
import sys
import time
from itertools import product
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "backend"))

import numpy as np

from core import seq_models as sm  # sets CUBLAS_WORKSPACE_CONFIG before CUDA starts
from core import sequences as seq

import torch
from sklearn.metrics import roc_auc_score

SEEDS = (0, 1, 2, 3, 4)
RUNS = seq.SEQ_DIR / "cache" / "runs"

SUPERVISED = list(product((1e-3, 3e-4), ("clean", "full")))
GRID = {
    "A": [dict(width=w, bottleneck=b, lr=1e-3) for w, b in product((16, 32), (8, 32, 64))],
    "B": [dict(width=w, lr=lr, dropout=0.3, train_set=t) for w, (lr, t) in product((24, 48), SUPERVISED)],
    "C": [dict(width=w, lr=lr, dropout=0.3, train_set=t) for w, (lr, t) in product((32, 64), SUPERVISED)],
}
assert all(len(configs) <= 12 for configs in GRID.values())


def load_data():
    """train_fit and validation ticks on the device; positions refer to train_fit."""
    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
    ticks, stats, splits, y = seq.load_ticks(), seq.load_stats(), seq.load_splits(), seq.labels()
    fit, val = np.sort(splits["train_fit"]), splits["validation"]
    clean = np.flatnonzero(np.isin(fit, splits["train_fit_clean"]))

    def to_device(rows):
        out = torch.empty((len(rows), *ticks.shape[1:]), device=device)
        for i in range(0, len(rows), seq.CHUNK):
            out[i:i + seq.CHUNK] = torch.from_numpy(seq.standardise(np.asarray(ticks[rows[i:i + seq.CHUNK]]), stats))
        return out

    return {"fit": to_device(fit), "y_fit": y[fit], "val": to_device(val), "y_val": y[val],
            "rows": {"clean": clean, "full": np.arange(len(fit)), "legit": clean[y[fit][clean] == 0]}}


def run(kind, config, seed, data, **limits):
    """Train once; return (model, result dict, validation scores by name)."""
    started = time.perf_counter()
    if kind == "A":
        model, history = sm.train_autoencoder(data["fit"], data["rows"]["legit"], data["val"],
                                              seed=seed, **config, **limits)
        errors = sm.engagement_errors(model, data["val"])
        scores = {f"top{k}": sm.top_k_scores(errors, k) for k in sm.TOP_K}
    else:
        settings = {k: v for k, v in config.items() if k != "train_set"}
        model, history = sm.train_classifier(
            sm.AttentionCNN if kind == "B" else sm.AttentionGRU, data["fit"], data["y_fit"],
            data["rows"][config["train_set"]], data["val"], data["y_val"], seed=seed, **settings, **limits)
        logits, weights = sm.predict_players(model, data["val"])
        scores = {"logit": logits, "attention": weights}
    aucs = {k: float(roc_auc_score(data["y_val"], v)) for k, v in scores.items() if v.ndim == 1}
    return model, {"model": kind, "config": config, "seed": seed, "parameters": sm.count_parameters(model),
                   "val_auc": aucs, "epochs": len(history), "seconds": round(time.perf_counter() - started, 1),
                   "history": history}, scores


def main():
    kind = sys.argv[1]
    data = load_data()
    if "--time" in sys.argv:
        for config in (GRID[kind][0], GRID[kind][-1]):
            _, result, _ = run(kind, config, 0, data, max_epochs=3)
            peak = torch.cuda.max_memory_allocated() / 1024**3
            print(kind, config, f"{result['parameters']} parameters, {result['seconds'] / 3:.1f} s/epoch, "
                  f"peak GPU {peak:.2f} GB", flush=True)
        return
    RUNS.mkdir(parents=True, exist_ok=True)
    extra = [(int(sys.argv[2]), int(sys.argv[3]))] if len(sys.argv) == 4 else None  # one config index and seed
    for number, seed in extra or product(range(len(GRID[kind])), SEEDS):
        name = f"{kind}_{number:02d}_seed{seed}"
        if (RUNS / f"{name}.json").exists():
            continue
        model, result, scores = run(kind, GRID[kind][number], seed, data)
        torch.save(model.state_dict(), RUNS / f"{name}.pt")
        np.savez(RUNS / f"{name}.npz", **scores)
        (RUNS / f"{name}.json").write_text(json.dumps(result))  # written last: marks the run complete
        print(name, result["config"], {k: round(v, 4) for k, v in result["val_auc"].items()},
              f"{result['epochs']} epochs {result['seconds']} s", flush=True)
        del model
        torch.cuda.empty_cache()


if __name__ == "__main__":
    main()
