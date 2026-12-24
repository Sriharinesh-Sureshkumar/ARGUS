"""Two checks on the next-tick anomaly detector, from saved scores only.

    python scripts/check_forecast_results.py

1. Review budget: cheaters among the top k test players (k = 100 is the
   headline fixed in notebook 15). Reads the saved test scores.
2. Shot timing, on validation: how much of the AUC is left when players are
   only compared with players who have a similar off-rhythm share of shots
   (the share defined in notebook 13). Selects nothing.
"""

import json
import sys
from pathlib import Path

import numpy as np
from scipy.stats import spearmanr
from sklearn.metrics import roc_auc_score

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "backend"))
from core import sequences as seq

BUDGETS = (25, 50, 100, 200, 400)
SEEDS = range(5)
RUNS = seq.SEQ_DIR / "cache" / "runs"


def hits(y, score, k):
    return int(y[np.argsort(-score, kind="stable")[:k]].sum())


def triage():
    frozen = json.loads((seq.SEQ_DIR / "forecast_frozen.json").read_text())
    with np.load(seq.SEQ_DIR / "test_scores_forecast.npz") as saved:
        scores = {k: saved[k] for k in saved.files}
    y = scores["y"]
    rng = np.random.default_rng(42)
    positive, negative = np.flatnonzero(y == 1), np.flatnonzero(y == 0)
    resamples = [np.concatenate([rng.choice(positive, len(positive)), rng.choice(negative, len(negative))])
                 for _ in range(2000)]
    report = {}
    for name in ("primary", "secondary"):
        best = scores[f"{name}_{frozen[name]}"]
        report[name] = {str(k): {
            "cheaters_found": hits(y, best, k),
            "ci95": [float(v) for v in np.percentile([hits(y[i], best[i], k) for i in resamples], [2.5, 97.5])],
        } for k in BUDGETS}
        seeds = [hits(y, scores[f"{name}_{s}"], 100) for s in SEEDS]
        report[name]["100"] |= {"seed_mean": float(np.mean(seeds)), "seed_std": float(np.std(seeds, ddof=1))}
        found = report[name]["100"]["cheaters_found"]
        tpr, fpr = found / len(positive), (100 - found) / len(negative)
        report[name]["precision_at_100_if_1pct_cheat"] = 0.01 * tpr / (0.01 * tpr + 0.99 * fpr)
    return report


def shot_timing():
    ticks, rows = seq.load_ticks(), seq.load_splits()["validation"]
    y = seq.labels()[rows]
    firing = np.stack([np.asarray(ticks[i, :, :, 4]) > 0 for i in rows])
    late = firing[:, :, [155, 158, 164, 167]].sum(axis=(1, 2))
    on_time = firing[:, :, [154, 157, 163, 166]].sum(axis=(1, 2))
    share = late / np.maximum(late + on_time, 1)
    bins = np.digitize(share, np.unique(np.quantile(share, [0.2, 0.4, 0.6, 0.8])))

    def within_bins(score):
        groups = [bins == b for b in np.unique(bins)]
        pairs = [(y[g] == 1).sum() * (y[g] == 0).sum() for g in groups]
        return np.average([roc_auc_score(y[g], score[g]) for g in groups], weights=pairs)

    runs = {"primary": ("F_02_seed{}", "profile_distance_all"), "secondary": ("F_02_seed{}", "profile_distance_aim"),
            "B": ("B_01_seed{}", "logit")}
    scores = {n: [np.load(RUNS / f"{f.format(s)}.npz")[key] for s in SEEDS] for n, (f, key) in runs.items()}
    scores["off-rhythm share alone"] = [share]
    return {name: {"auc": float(np.mean([roc_auc_score(y, s) for s in each])),
                   "auc_similar_timing": float(np.mean([within_bins(s) for s in each])),
                   "spearman_with_share": float(np.mean([spearmanr(s, share)[0] for s in each]))}
            for name, each in scores.items()}


if __name__ == "__main__":
    result = {"test_review_budget": triage(), "validation_shot_timing": shot_timing()}
    (seq.SEQ_DIR / "forecast_checks.json").write_text(json.dumps(result, indent=2))
    print(json.dumps(result, indent=1))
