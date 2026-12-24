"""Bounded validation-only search for the next-tick anomaly detector.

    python scripts/train_forecast_model.py          # full search, resumable
    python scripts/train_forecast_model.py --time

Trains on legit players of the cleaned train_fit. Validation labels are used
only to compare configs. Test rows are never loaded.
"""

import json
import sys
import time
from itertools import product

import numpy as np

from train_sequence_models import RUNS, SEEDS, load_data, seq, sm

import torch
from sklearn.metrics import roc_auc_score

from core import forecast_model as fm

# start: first tick that counts. Every engagement has a shot at tick 160.
GRID = [dict(width=w, start=s, lr=1e-3) for w, s in product((32, 64), (128, 32))]
CHOSEN = 2  # highest mean validation AUC over seeds 0-4; seed 7 is the old pipeline's convention


def main():
    data, stats = load_data(), seq.load_stats()
    legit = data["rows"]["legit"]
    if "--time" in sys.argv:
        for config in (GRID[0], GRID[-1]):
            started = time.perf_counter()
            fm.train_next_tick(data["fit"], legit, data["val"], stats, seed=0, max_epochs=2, **config)
            print(config, f"{(time.perf_counter() - started) / 2:.1f} s/epoch, peak GPU "
                  f"{torch.cuda.max_memory_allocated() / 1024**3:.2f} GB", flush=True)
        return
    for number, seed in [*product(range(len(GRID)), SEEDS), (CHOSEN, 7)]:
        name = f"F_{number:02d}_seed{seed}"
        if (RUNS / f"{name}.json").exists():
            continue
        started, config = time.perf_counter(), GRID[number]
        model, history = fm.train_next_tick(data["fit"], legit, data["val"], stats, seed=seed, **config)
        surprise = [fm.player_surprise(model, t, stats, config["start"])
                    for t in (data["fit"][torch.as_tensor(legit, device=data["fit"].device)], data["val"])]
        scores = fm.anomaly_scores(*surprise, seed)
        aucs = {k: float(roc_auc_score(data["y_val"], v)) for k, v in scores.items()}
        torch.save(model.state_dict(), RUNS / f"{name}.pt")
        np.savez(RUNS / f"{name}.npz", **scores)
        (RUNS / f"{name}.json").write_text(json.dumps(
            {"config": config, "seed": seed, "parameters": sm.count_parameters(model), "val_auc": aucs,
             "epochs": len(history), "history": history}))
        print(name, config, {k: round(v, 3) for k, v in aucs.items()}, len(history), "epochs",
              f"{time.perf_counter() - started:.0f} s", flush=True)
        del model, surprise
        torch.cuda.empty_cache()


if __name__ == "__main__":
    main()
