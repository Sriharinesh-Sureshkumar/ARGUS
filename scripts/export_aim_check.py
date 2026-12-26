"""Write the files the "Aim check" endpoint serves.

    python scripts/export_aim_check.py

Packs the frozen next-tick detector (unchanged version of
scripts/cs2_forecast_study.py), its original legit reference, and the scores
of the 350 legit CS2 development players used for "more unusual than x%".
Also saves PyTorch scores of the example match for the tests. Needs torch and
the local caches. Nothing is trained and no test match is read.
"""

import json
from pathlib import Path

import numpy as np

from cs2_forecast_study import (
    DEVICE, FIGHTS, START, all_scores, base_model, equal_players, fm, load_fights, original_reference, seq,
)

import torch

from core import aim_check

EXAMPLE = Path(__file__).resolve().parent.parent / "frontend" / "public" / "example_match.npz"
EXPECTED = Path(__file__).resolve().parent.parent / "backend" / "tests" / "fixtures" / "aim_check_expected.json"


def main():
    seed = json.loads((seq.SEQ_DIR / "forecast_frozen.json").read_text())["primary"]
    assert (FIGHTS, START) == (aim_check.FIGHTS, aim_check.START)
    model, reference, stats = base_model(seed), original_reference(), seq.load_stats()
    fit = fm.player_surprise(model, reference, stats, START)[0].reshape(len(reference), -1)
    mean, std = fit.mean(0), fit.std(0) + 1e-6
    pca = fm.PCA(20, whiten=True, random_state=seed).fit((fit - mean) / std)

    fights, meta = load_fights("development")
    rows, table = equal_players(meta)
    legit = np.flatnonzero(~table.cheater)
    players = fights[torch.as_tensor(rows[legit], device=DEVICE)]
    scores = all_scores(model, reference, players, seed)["profile_distance_all"]
    np.savez_compressed(
        aim_check.PACK_PATH, mean=mean, std=std, pca_mean=pca.mean_, components=pca.components_,
        variance=pca.explained_variance_, legit_scores=np.sort(scores),
        legit_headshots=np.sort(table.headshots.to_numpy()[legit]),
        **{k: v.cpu().numpy() for k, v in model.state_dict().items()})
    print(f"seed {seed}, {len(legit)} legit calibration players, {aim_check.PACK_PATH.stat().st_size / 1024:.0f} KB")

    with np.load(EXAMPLE) as example:
        names = [n for n in np.unique(example["player"]) if (example["player"] == n).sum() >= FIGHTS]
        first = np.stack([example["fights"][example["player"] == n][:FIGHTS] for n in names])
    ticks = torch.from_numpy(seq.standardise(first, stats).astype(np.float32)).to(DEVICE)
    expected = all_scores(model, reference, ticks, seed)["profile_distance_all"]
    EXPECTED.write_text(json.dumps(dict(zip(map(str, names), map(float, expected))), indent=1))
    print("example match:", len(names), "players scored for the tests")


if __name__ == "__main__":
    main()
