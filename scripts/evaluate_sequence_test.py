"""Score the frozen sequence models, once.

    python scripts/evaluate_sequence_test.py validation   # dry run
    python scripts/evaluate_sequence_test.py test         # refuses to run twice

Frozen before any test score existed: the checkpoints in trained_models_seq/
(seeds 0-4 and 7), the settings in selection.json, and the best seed per model
(highest validation AUC among seeds 0-4), which the confidence intervals use.
The dry run checks that this code reproduces the validation scores saved at
training time. The 11-feature scores are the saved ones; Logistic Regression
and LightGBM were not saved, so they are refitted as in notebook 11 and must
match its published test AUC.
"""

import json
import sys

import joblib
import lightgbm as lgb
import numpy as np
import pandas as pd

from train_sequence_models import RUNS, SEEDS, seq, sm

import torch
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import roc_auc_score
from sklearn.preprocessing import StandardScaler

from core.features import FEATURE_ORDER

V2 = seq.BASE_DIR / "trained_models_v2"
OUT = seq.SEQ_DIR / "test_scores_seq.npz"
ALL_SEEDS = (*SEEDS, 7)


def squash(raw, median, scale):
    return 1 / (1 + np.exp(-(raw - median) / scale))


def build(kind, chosen):
    if kind == "A":
        config = chosen["A"]["config"]
        return sm.ConvAutoencoder(config["width"], config["bottleneck"])
    config = chosen["B" if kind == "B_aim" else kind]["config"]
    return (sm.AttentionGRU if kind == "C" else sm.AttentionCNN)(config["width"], config["dropout"])


def main():
    part = sys.argv[1]
    assert part in ("validation", "test")
    if part == "test" and OUT.exists():
        sys.exit(f"{OUT.name} already exists: the test set has been scored.")
    sm.set_seed(0)  # deterministic kernels, as in training
    chosen = json.loads((seq.SEQ_DIR / "selection.json").read_text())
    splits, y = seq.load_splits(), seq.labels()
    rows, fit = splits[part], splits["train_fit_clean"]
    device = "cuda" if torch.cuda.is_available() else "cpu"
    data = torch.from_numpy(seq.standardise(np.asarray(seq.load_ticks()[rows]), seq.load_stats())).to(device)
    aim = data.clone()
    aim[..., 4] = 0

    X = pd.read_csv(seq.BASE_DIR / "data" / "features_hybrid.csv")[FEATURE_ORDER]
    v2 = json.loads((V2 / "scoring_config_v2.json").read_text())
    if_raw = -joblib.load(V2 / "isolation_forest_v2.pkl").decision_function(X.iloc[rows].values)
    if_score = squash(if_raw, v2["if_score_median"], v2["if_score_scale"])

    scores = {"y": y[rows], "rows": rows}
    for kind in ("A", "B", "C", "B_aim"):
        for seed in ALL_SEEDS:
            model = build(kind, chosen).to(device)
            model.load_state_dict(torch.load(seq.SEQ_DIR / f"model_{kind}_seed{seed}.pt", map_location=device))
            if kind == "A":
                raw = sm.top_k_scores(sm.engagement_errors(model, data), int(chosen["A"]["score"][3:]))
                constants = chosen["IF+A"]["a_constants"][str(seed)]
                weight = chosen["IF+A"]["weight_if"]
                scores[f"IF+A_{seed}"] = weight * if_score + (1 - weight) * squash(raw, **constants)
            else:
                raw = sm.predict_players(model, aim if kind == "B_aim" else data)[0]
            scores[f"{kind}_{seed}"] = raw

    scaler = StandardScaler().fit(X.iloc[fit])
    lr = LogisticRegression(C=0.1, class_weight="balanced", max_iter=5000, random_state=42)
    scores["Logistic Regression"] = lr.fit(scaler.transform(X.iloc[fit]), y[fit]).predict_proba(
        scaler.transform(X.iloc[rows]))[:, 1]
    gbm = lgb.LGBMClassifier(num_leaves=7, learning_rate=0.02, n_estimators=300, min_child_samples=100,
                             class_weight="balanced", random_state=42, deterministic=True, force_row_wise=True,
                             verbosity=-1)
    scores["LightGBM"] = gbm.fit(X.iloc[fit], y[fit]).predict_proba(X.iloc[rows])[:, 1]
    published = json.loads((V2 / "model_comparison_v2.json").read_text())

    if part == "validation":
        for kind in ("A", "B", "C", "B_aim"):
            for seed in ALL_SEEDS:
                name = "B_aim" if kind == "B_aim" else f"{kind}_{chosen[kind]['config_index']:02d}"
                saved = np.load(RUNS / f"{name}_seed{seed}.npz")[chosen["A"]["score"] if kind == "A" else "logit"]
                gap = np.abs(saved - scores[f"{kind}_{seed}"]).max()
                assert gap < 1e-4, (kind, seed, gap)
        ensemble = [roc_auc_score(y[rows], scores[f"IF+A_{s}"]) for s in SEEDS]
        assert abs(np.mean(ensemble) - chosen["IF+A"]["val_auc_mean"]) < 1e-6
        for name, key in (("Logistic Regression", "logistic_regression"), ("LightGBM", "lightgbm")):
            assert abs(roc_auc_score(y[rows], scores[name]) - published[key]["validation_auc_roc"]) < 1e-9
        aim_auc = {s: roc_auc_score(y[rows], scores[f"B_aim_{s}"]) for s in SEEDS}
        best = {k: chosen[k]["best_seed"] for k in ("A", "B", "C")}
        best["IF+A"], best["B_aim"] = best["A"], int(max(aim_auc, key=aim_auc.get))
        (seq.SEQ_DIR / "frozen_seeds.json").write_text(json.dumps(best, indent=2))
        print("dry run reproduces every saved validation score; best seeds:", best)
        return

    saved = np.load(V2 / "test_scores_v2.npz")
    assert np.array_equal(saved["y"], y[rows]) and np.abs(saved["if_new"] - if_score).max() < 1e-9
    scores |= {"Isolation Forest": saved["if_new"], "Autoencoder": saved["ae_new"], "Ensemble": saved["ensemble_new"],
               "Random Forest": np.load(V2 / "rf_test_scores_v2.npz")["rf"]}
    for name, row in published["table"].items():
        assert abs(roc_auc_score(y[rows], scores[name]) - row["auc_roc"]) < 1e-9, name
    np.savez(OUT, **scores)
    print("test set scored once;", len(scores) - 2, "score vectors saved to", OUT.name)


if __name__ == "__main__":
    main()
