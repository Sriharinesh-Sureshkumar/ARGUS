"""How much of model B's validation AUC comes from aim, and how much from firing?

    python scripts/check_sequence_channels.py

Retrains the chosen model B config with the Firing channel blanked (aim only)
and with the four aim channels blanked (firing only), seeds 0-4. It uses
train_fit and validation only, and selects nothing. The aim-only checkpoints
(seeds 0-4 and 7) are saved for the test evaluation.
"""

import json

import numpy as np
import torch

from train_sequence_models import GRID, RUNS, SEEDS, load_data, run, seq

CONFIG = GRID["B"][1]
BLANKED = {"aim_only": [4], "firing_only": [0, 1, 2, 3]}


def main():
    data = load_data()
    aucs = {}
    for name, channels in BLANKED.items():
        saved = {part: data[part][..., channels].clone() for part in ("fit", "val")}
        for part in saved:
            data[part][..., channels] = 0
        aucs[name] = []
        for seed in (*SEEDS, 7) if name == "aim_only" else SEEDS:
            model, result, scores = run("B", CONFIG, seed, data)
            print(name, seed, result["val_auc"], flush=True)
            if seed in SEEDS:
                aucs[name].append(result["val_auc"]["logit"])
            if name == "aim_only":
                torch.save(model.state_dict(), seq.SEQ_DIR / f"model_B_aim_seed{seed}.pt")
                np.savez(RUNS / f"B_aim_seed{seed}.npz", **scores)
        for part, values in saved.items():
            data[part][..., channels] = values
        print(f"{name}: {np.mean(aucs[name]):.4f} ± {np.std(aucs[name], ddof=1):.4f}", flush=True)
    (seq.SEQ_DIR / "channel_check.json").write_text(
        json.dumps({"config": CONFIG, "seeds": SEEDS, "val_auc": aucs}, indent=2))


if __name__ == "__main__":
    main()
