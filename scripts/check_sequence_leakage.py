"""Does model B's validation AUC survive a split with no related players?

    python scripts/check_sequence_leakage.py

Some engagements appear under more than one player, usually in rows close to
each other, and the saved random split puts such players on both sides. This
diagnostic retrains the chosen model B on five contiguous row blocks per
class. Training drops every player within GAP rows of the held-out block or
sharing an engagement with it. Only train_fit and validation players are used.
As in the main search, early stopping uses the held-out players.
"""

import hashlib
import json

import numpy as np

from train_sequence_models import GRID, seq, sm

import torch
from sklearn.metrics import roc_auc_score

CONFIG, FOLDS, GAP, SEED = GRID["B"][1], 5, 50, 0


def engagement_hashes(ticks, rows):
    return np.array([[int.from_bytes(hashlib.blake2b(e.tobytes(), digest_size=8).digest(), "little", signed=True)
                      for e in np.asarray(ticks[i])] for i in rows])


def main():
    ticks, stats, splits, y = seq.load_ticks(), seq.load_stats(), seq.load_splits(), seq.labels()
    pool = np.sort(np.concatenate([splits["train_fit"], splits["validation"]]))
    hashes = engagement_hashes(ticks, pool)
    y_pool = y[pool]
    data = torch.empty((len(pool), *ticks.shape[1:]))
    for i in range(0, len(pool), seq.CHUNK):
        data[i:i + seq.CHUNK] = torch.from_numpy(seq.standardise(np.asarray(ticks[pool[i:i + seq.CHUNK]]), stats))
    data = data.cuda()
    blocks = [np.concatenate(parts) for parts in zip(
        *(np.array_split(np.flatnonzero(y_pool == label), FOLDS) for label in (1, 0)))]
    settings = {k: v for k, v in CONFIG.items() if k != "train_set"}
    results = []
    for held in blocks:
        near = np.zeros(len(pool), dtype=bool)
        for label in (1, 0):
            rows = pool[held[y_pool[held] == label]]
            near |= (y_pool == label) & (pool >= rows.min() - GAP) & (pool <= rows.max() + GAP)
        shares = np.isin(hashes, hashes[held]).any(axis=1)
        train = np.flatnonzero(~near & ~shares)
        model, history = sm.train_classifier(sm.AttentionCNN, data, y_pool, train, data[held], y_pool[held],
                                             seed=SEED, **settings)
        auc = float(roc_auc_score(y_pool[held], sm.predict_players(model, data[held])[0]))
        results.append({"train": len(train), "held_out": len(held), "cheaters": int(y_pool[held].sum()),
                        "auc": auc, "epochs": len(history)})
        print(results[-1], flush=True)
        del model
        torch.cuda.empty_cache()
    aucs = [r["auc"] for r in results]
    summary = {"config": CONFIG, "gap": GAP, "seed": SEED, "folds": results,
               "auc_mean": float(np.mean(aucs)), "auc_std": float(np.std(aucs, ddof=1))}
    (seq.SEQ_DIR / "leakage_check.json").write_text(json.dumps(summary, indent=2))
    print(f"mean {summary['auc_mean']:.4f} ± {summary['auc_std']:.4f}")


if __name__ == "__main__":
    main()
