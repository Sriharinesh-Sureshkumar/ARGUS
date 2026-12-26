"""Test the next-tick anomaly detector on CS2 matches it has never seen.

    python scripts/cs2_forecast_study.py dev    # 5-fold comparison on development matches
    python scripts/cs2_forecast_study.py test   # scores the locked half; refuses to run twice
    python scripts/cs2_forecast_study.py flag   # "more unusual than x% of legit players", from saved test scores

Every player is scored on the same number of rifle fights. Versions:
  unchanged  today's weights, compared with legit players of the original data
  new_ref    today's weights, compared with legit CS2 development players
  tuned      weights trained further on legit CS2 development fights, same comparison
Cheaters are never used for training or as a reference. The labels of
development players choose the version's score and learning rate.
Rules: docs/PROJECT_LOG.md, 2026-12-26 (Phase 3, step 1).
"""

import copy
import json
import sys

import numpy as np
import pandas as pd

from build_cs2_dataset import CACHE
from train_forecast_model import CHOSEN, GRID, SEEDS, fm, seq, sm

import torch
from sklearn.metrics import roc_auc_score
from sklearn.neighbors import NearestNeighbors

FIGHTS = 5
START = GRID[CHOSEN]["start"]
RATES = (1e-4, 1e-3)
REFERENCE_PLAYERS = 2000
DEVICE = torch.device("cuda" if torch.cuda.is_available() else "cpu")
DEV_OUT, TEST_OUT = seq.SEQ_DIR / "cs2_dev_results.json", seq.SEQ_DIR / "cs2_test_results.json"


def load_fights(part):
    """Standardised fights of one part: (tensor, meta table)."""
    meta = pd.read_csv(CACHE / "fights_meta.csv")
    keep = np.flatnonzero(meta.part == part)
    with np.load(CACHE / "fights.npz") as saved:
        fights = seq.standardise(saved["fights"][keep], seq.load_stats())
    return torch.from_numpy(fights.astype(np.float32)).to(DEVICE), meta.iloc[keep].reset_index(drop=True)


def equal_players(meta):
    """FIGHTS randomly chosen fights for each player who has enough of them."""
    rng = np.random.default_rng(42)
    rows, table = [], []
    for (match, player), group in meta.groupby(["match", "player"]):
        if len(group) >= FIGHTS:
            chosen = np.sort(rng.choice(group.index, FIGHTS, replace=False))
            rows.append(chosen)
            table.append({"match": match, "player": player, "cheater": bool(group.cheater.iloc[0]),
                          "headshots": meta["head"][chosen].mean()})
    return np.stack(rows), pd.DataFrame(table)


def original_reference():
    """Legit players of the original training data, cut to FIGHTS engagements."""
    rng = np.random.default_rng(42)
    rows = seq.load_splits()["train_fit_clean"]
    rows = np.sort(rng.choice(rows[seq.labels()[rows] == 0], REFERENCE_PLAYERS, replace=False))
    picks = np.stack([rng.choice(30, FIGHTS, replace=False) for _ in rows])
    ticks = seq.load_ticks()
    out = np.stack([np.asarray(ticks[r])[p] for r, p in zip(rows, picks)])
    return torch.from_numpy(seq.standardise(out, seq.load_stats()).astype(np.float32)).to(DEVICE)


def base_model(seed):
    model = fm.NextTick(GRID[CHOSEN]["width"]).to(DEVICE)
    model.load_state_dict(torch.load(seq.SEQ_DIR / f"model_F_seed{seed}.pt", map_location=DEVICE))
    return model


def fine_tune(model, fights, matches, lr, seed, max_epochs=30, patience=4, batch=128):
    """Continue training on legit fights; stop on legit fights of held-out matches."""
    sm.set_seed(seed)
    stats = seq.load_stats()
    unique = np.random.default_rng(seed).permutation(np.unique(matches))
    held = np.isin(matches, unique[: max(1, len(unique) // 6)])
    train, val = (fights[torch.as_tensor(np.flatnonzero(m), device=DEVICE)] for m in (~held, held))

    def loss_on(x):
        inputs, targets = fm.prepare(x, stats)
        return fm.surprise(model(inputs), targets)[:, START:].mean()

    def held_out_loss():
        model.eval()
        with torch.no_grad():
            return float(loss_on(val))

    optimizer = torch.optim.AdamW(model.parameters(), lr=lr, weight_decay=1e-4)
    history, stale = [held_out_loss()], 0
    best, best_state = history[0], copy.deepcopy(model.state_dict())
    for _ in range(max_epochs):
        model.train()
        for index in torch.randperm(len(train)).to(DEVICE).split(batch):
            optimizer.zero_grad(set_to_none=True)
            loss = loss_on(train[index])
            loss.backward()
            torch.nn.utils.clip_grad_norm_(model.parameters(), 1.0)
            optimizer.step()
        history.append(held_out_loss())
        if history[-1] < best:
            best, best_state, stale = history[-1], copy.deepcopy(model.state_dict()), 0
        else:
            stale += 1
        if stale >= patience:
            break
    model.load_state_dict(best_state)
    return model, history


def all_scores(model, reference, players, seed):
    """The 8 scores of core/forecast_model.py plus distance to near legit players."""
    stats = seq.load_stats()
    ref, new = (fm.player_surprise(model, t, stats, START) for t in (reference, players))
    scores = fm.anomaly_scores(ref, new, seed)
    fit, x = (p[0].reshape(len(p[0]), -1) for p in (ref, new))
    mean, std = fit.mean(0), fit.std(0) + 1e-6
    pca = fm.PCA(20, whiten=True, random_state=seed).fit((fit - mean) / std)
    near = NearestNeighbors(n_neighbors=10).fit(pca.transform((fit - mean) / std))
    scores["neighbour_distance_all"] = near.kneighbors(pca.transform((x - mean) / std))[0][:, -1]
    return scores


def versions(train, train_meta, seed, players, old_reference, rates):
    """Scores of `players` for every version; `train` is development data only."""
    legit = np.flatnonzero(~train_meta.cheater)
    legit_meta = train_meta.iloc[legit].reset_index(drop=True)
    legit_fights = train[torch.as_tensor(legit, device=DEVICE)]
    reference = legit_fights[torch.as_tensor(equal_players(legit_meta)[0], device=DEVICE)]
    base = base_model(seed)
    out = {"unchanged": all_scores(base, old_reference, players, seed),
           "new_ref": all_scores(base, reference, players, seed)}
    for lr in rates:
        model, history = fine_tune(base_model(seed), legit_fights, legit_meta["match"].to_numpy(), lr, seed)
        out[f"tuned_{lr:g}"] = all_scores(model, reference, players, seed)
        print(f"  seed {seed} lr {lr:g}: held-out legit surprise {history[0]:.4f} -> {min(history):.4f}, "
              f"{len(history) - 1} epochs", flush=True)
    return out


def dev():
    fights, meta = load_fights("development")
    rows, table = equal_players(meta)
    players, y, old = fights[torch.as_tensor(rows, device=DEVICE)], table.cheater.to_numpy(), original_reference()
    matches = np.random.default_rng(42).permutation(np.unique(meta["match"]))
    print(len(table), "players,", int(y.sum()), "cheaters; headshot share AUC", round(roc_auc_score(y, table.headshots), 4))
    aucs = {}
    for seed in SEEDS:
        folds = []
        for fold in np.array_split(matches, 5):
            inside, scored = ~meta["match"].isin(fold).to_numpy(), np.flatnonzero(table["match"].isin(fold))
            result = versions(fights[torch.as_tensor(np.flatnonzero(inside), device=DEVICE)],
                              meta[inside].reset_index(drop=True), seed,
                              players[torch.as_tensor(scored, device=DEVICE)], old, RATES)
            for version, scores in result.items():
                for name, value in scores.items():
                    aucs.setdefault((version, name), {}).setdefault(seed, []).append(roc_auc_score(y[scored], value))
    means = {k: [float(np.mean(v[s])) for s in SEEDS] for k, v in aucs.items()}  # mean over folds, per seed
    table_out = [{"version": v, "score": n, "auc": float(np.mean(m)), "std": float(np.std(m, ddof=1))}
                 for (v, n), m in means.items()]
    table_out.sort(key=lambda r: -r["auc"])
    for r in table_out:
        print(f"{r['version']:12s} {r['score']:24s} {r['auc']:.4f} +- {r['std']:.4f}")
    DEV_OUT.write_text(json.dumps({"players": len(table), "cheaters": int(y.sum()), "fights": FIGHTS,
                                   "headshot_auc": float(roc_auc_score(y, table.headshots)),
                                   "chosen": table_out[0], "results": table_out}, indent=2))


def test():
    if TEST_OUT.exists():
        sys.exit(f"{TEST_OUT.name} already exists: the test half has been scored.")
    results = json.loads(DEV_OUT.read_text())["results"]  # best development AUC first
    chosen, tuned = results[0], next(r for r in results if r["version"].startswith("tuned"))
    train, train_meta = load_fights("development")
    fights, meta = load_fights("test")
    assert set(meta["match"]).isdisjoint(train_meta["match"])
    rows, table = equal_players(meta)
    players, y, old = fights[torch.as_tensor(rows, device=DEVICE)], table.cheater.to_numpy(), original_reference()
    rates = [float(tuned["version"].split("_")[1])]
    runs = {seed: versions(train, train_meta, seed, players, old, rates) for seed in SEEDS}
    named = {"chosen": (chosen["version"], chosen["score"]),
             "unchanged_detector": ("unchanged", "profile_distance_all"),  # exactly as documented in the README
             "tuned": (tuned["version"], tuned["score"])}
    scores = {n: np.stack([runs[s][v][k] for s in SEEDS]) for n, (v, k) in named.items()}
    scores["headshot_share"] = np.tile(table.headshots.to_numpy(), (len(SEEDS), 1))

    # Intervals resample whole matches; the AUC in each resample is the seed mean.
    rng, groups = np.random.default_rng(42), [g.to_numpy() for g in table.groupby("match").groups.values()]
    mean_auc = lambda s, i: np.mean([roc_auc_score(y[i], row[i]) for row in s])
    draws = [np.concatenate([groups[g] for g in rng.integers(len(groups), size=len(groups))]) for _ in range(2000)]
    boot = {n: np.array([mean_auc(s, i) for i in draws]) for n, s in scores.items()}
    interval = lambda v: [float(a) for a in np.percentile(v, [2.5, 97.5])]
    report = {"players": len(y), "cheaters": int(y.sum()), "matches": len(groups), "fights": FIGHTS,
              "versions": {n: list(v) for n, v in named.items()}}
    for name, s in scores.items():
        seeds = [float(roc_auc_score(y, row)) for row in s]
        report[name] = {"auc": float(np.mean(seeds)), "std": float(np.std(seeds, ddof=1)), "ci95": interval(boot[name]),
                        "minus_headshot_share": [float(np.mean(seeds) - roc_auc_score(y, table.headshots)),
                                                 *interval(boot[name] - boot["headshot_share"])]}
    TEST_OUT.write_text(json.dumps(report, indent=2))
    np.savez(seq.SEQ_DIR / "cs2_test_scores.npz", y=y, match=table["match"].to_numpy(), **scores)
    print(json.dumps(report, indent=1))


def flag():
    """Conformal check. p = share of legit development players at least this
    unusual. Flagging p <= a should flag about a of new legit players."""
    fights, meta = load_fights("development")
    rows, table = equal_players(meta)
    legit, cheater = np.flatnonzero(~table.cheater), table.cheater.to_numpy()
    players, old = fights[torch.as_tensor(rows, device=DEVICE)], original_reference()
    saved, seeds, combined = np.load(seq.SEQ_DIR / "cs2_test_scores.npz"), [], []
    rank = lambda v: pd.Series(v).rank().to_numpy()
    for seed in SEEDS:
        score = all_scores(base_model(seed), old, players, seed)["profile_distance_all"]
        new = saved["unchanged_detector"][seed]
        p = (1 + (score[legit][None] >= new[:, None]).sum(1)) / (len(legit) + 1)
        seeds.append([[(p[saved["y"] == k] <= a).mean() for k in (0, 1)] for a in (0.05, 0.1, 0.2)])
        combined.append([roc_auc_score(cheater, score), roc_auc_score(cheater, table.headshots),
                         roc_auc_score(cheater, rank(score) + rank(table.headshots)),
                         np.corrcoef(rank(score), rank(table.headshots))[0, 1]])
    result = {"calibration_players": len(legit),
              "flagged": {str(a): {"new_legit": row[0], "cheaters": row[1]}
                          for a, row in zip((0.05, 0.1, 0.2), np.mean(seeds, axis=0).tolist())},
              "development_only": dict(zip(("detector_auc", "headshot_auc", "rank_sum_auc", "rank_correlation"),
                                           np.mean(combined, axis=0).tolist()))}
    (seq.SEQ_DIR / "cs2_flag_check.json").write_text(json.dumps(result, indent=2))
    print(json.dumps(result, indent=1))


if __name__ == "__main__":
    {"dev": dev, "test": test, "flag": flag}[sys.argv[1]]()
