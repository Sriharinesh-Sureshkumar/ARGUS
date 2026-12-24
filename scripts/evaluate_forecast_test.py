"""Score the frozen next-tick anomaly detector, once.

    python scripts/evaluate_forecast_test.py validation   # dry run, freezes seeds
    python scripts/evaluate_forecast_test.py test         # refuses to run twice

Frozen on validation: config CHOSEN, seeds 0-4 and 7. Primary score: profile
distance on aim and firing surprise; secondary: on aim surprise only.
Confidence intervals use each score's best validation seed among 0-4, and
the bootstrap of notebooks 11 and 14 (2,000 stratified resamples, seed 42).
This detector was designed after the test results of the other models were
known; its settings were chosen on validation only.
"""

import hashlib
import json
import shutil
import sys

import numpy as np

from train_forecast_model import CHOSEN, GRID, RUNS, SEEDS, fm, load_data, seq, sm

import torch
from sklearn.metrics import average_precision_score, roc_auc_score

SCORES = {"primary": "profile_distance_all", "secondary": "profile_distance_aim"}
OUT, FROZEN = seq.SEQ_DIR / "test_scores_forecast.npz", seq.SEQ_DIR / "forecast_frozen.json"


def score_players(data, players):
    stats, config = seq.load_stats(), GRID[CHOSEN]
    legit = data["fit"][torch.as_tensor(data["rows"]["legit"], device=data["fit"].device)]
    result = {}
    for seed in (*SEEDS, 7):
        model = fm.NextTick(config["width"]).to(players.device)
        model.load_state_dict(torch.load(RUNS / f"F_{CHOSEN:02d}_seed{seed}.pt", map_location=players.device))
        scores = fm.anomaly_scores(*(fm.player_surprise(model, t, stats, config["start"]) for t in (legit, players)), seed)
        result |= {f"{name}_{seed}": scores[key] for name, key in SCORES.items()}
    return result


def bootstrap_report(y, scores, frozen, keep):
    y, names = y[keep], ["Isolation Forest", "Autoencoder", "Ensemble", "Logistic Regression", "LightGBM", "Random Forest"]
    new = {name: scores[f"{name}_{frozen[name]}"][keep] for name in SCORES}
    with np.load(seq.SEQ_DIR / "test_scores_seq.npz") as saved:
        best = json.loads((seq.SEQ_DIR / "frozen_seeds.json").read_text())
        others = {n: saved[n][keep] for n in names}
        others |= {n: saved[f"{n}_{best[n]}"][keep] for n in ("IF+A", "B")}
    rng = np.random.default_rng(42)
    positive, negative = np.flatnonzero(y == 1), np.flatnonzero(y == 0)
    resamples = [np.concatenate([rng.choice(positive, len(positive)), rng.choice(negative, len(negative))])
                 for _ in range(2000)]
    interval = lambda v: [float(a) for a in np.percentile(v, [2.5, 97.5])]
    auc = {n: np.array([roc_auc_score(y[i], s[i]) for i in resamples]) for n, s in (new | others).items()}
    report = {"players": len(y), "cheaters": int(y.sum())}
    for name, s in new.items():
        seeds = [roc_auc_score(y, scores[f"{name}_{seed}"][keep]) for seed in SEEDS]
        report[name] = {
            "auc_roc": float(roc_auc_score(y, s)), "auc_roc_ci95": interval(auc[name]),
            "auc_pr": float(average_precision_score(y, s)),
            "auc_pr_ci95": interval([average_precision_score(y[i], s[i]) for i in resamples]),
            "seed_mean": float(np.mean(seeds)), "seed_std": float(np.std(seeds, ddof=1)),
            "seed7": float(roc_auc_score(y, scores[f"{name}_7"][keep])),
            "minus": {n: [float(roc_auc_score(y, s) - roc_auc_score(y, o)), *interval(auc[name] - auc[n])]
                      for n, o in others.items()}}
    return report


def main():
    part = sys.argv[1]
    assert part in ("validation", "test")
    if part == "test" and OUT.exists():
        sys.exit(f"{OUT.name} already exists: the test set has been scored.")
    sm.set_seed(0)  # deterministic kernels, as in training
    data = load_data()
    if part == "validation":
        scores = score_players(data, data["val"])
        for name, key in SCORES.items():
            for seed in (*SEEDS, 7):
                saved = np.load(RUNS / f"F_{CHOSEN:02d}_seed{seed}.npz")[key]
                gap = np.abs(saved / scores[f"{name}_{seed}"] - 1).max()
                assert gap < 1e-4, (name, seed, gap)
        frozen = {n: max(SEEDS, key=lambda s: roc_auc_score(data["y_val"], scores[f"{n}_{s}"])) for n in SCORES}
        FROZEN.write_text(json.dumps({"config": GRID[CHOSEN], "scores": SCORES, **frozen}, indent=2))
        for seed in (*SEEDS, 7):
            shutil.copyfile(RUNS / f"F_{CHOSEN:02d}_seed{seed}.pt", seq.SEQ_DIR / f"model_F_seed{seed}.pt")
        print("dry run reproduces every saved validation score; best seeds", frozen,
              "seed 7 validation AUC", {n: round(roc_auc_score(data["y_val"], scores[f"{n}_7"]), 4) for n in SCORES})
        return

    frozen = json.loads(FROZEN.read_text())
    rows, ticks = seq.load_splits()["test"], seq.load_ticks()
    y = seq.labels()[rows]
    with np.load(seq.SEQ_DIR / "test_scores_seq.npz") as saved:
        assert np.array_equal(saved["rows"], rows) and np.array_equal(saved["y"], y)
    players = torch.from_numpy(seq.standardise(np.asarray(ticks[rows]), seq.load_stats())).to(data["fit"].device)
    scores = score_players(data, players)
    np.savez(OUT, y=y, rows=rows, **scores)
    digest = lambda i: [hashlib.blake2b(e.tobytes(), digest_size=8).digest() for e in np.asarray(ticks[i])]
    seen = {h for i in seq.load_splits()["train_fit"] for h in digest(i)}
    no_copy = np.array([seen.isdisjoint(digest(i)) for i in rows])
    report = {"all": bootstrap_report(y, scores, frozen, np.ones(len(y), bool)),
              "no_copies": bootstrap_report(y, scores, frozen, no_copy)}
    (seq.SEQ_DIR / "test_results_forecast.json").write_text(json.dumps(report, indent=2))
    print(json.dumps(report, indent=1))


if __name__ == "__main__":
    main()
