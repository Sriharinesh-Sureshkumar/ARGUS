"""How much of model B's validation AUC comes from aim, and how much from firing?

    python scripts/check_sequence_channels.py

Retrains the chosen model B config with the Firing channel blanked (aim only)
and with the four aim channels blanked (firing only), seeds 0-4. Diagnostic
only: it uses train_fit and validation, and selects nothing.
"""

import json

import numpy as np

from train_sequence_models import GRID, SEEDS, load_data, run, seq

CONFIG = GRID["B"][1]
BLANKED = {"aim_only": [4], "firing_only": [0, 1, 2, 3]}


def main():
    data = load_data()
    aucs = {}
    for name, channels in BLANKED.items():
        saved = {part: data[part][..., channels].clone() for part in ("fit", "val")}
        for part in saved:
            data[part][..., channels] = 0
        aucs[name] = [run("B", CONFIG, seed, data)[1]["val_auc"]["logit"] for seed in SEEDS]
        for part, values in saved.items():
            data[part][..., channels] = values
        print(f"{name}: {np.mean(aucs[name]):.4f} ± {np.std(aucs[name], ddof=1):.4f}", flush=True)
    (seq.SEQ_DIR / "channel_check.json").write_text(
        json.dumps({"config": CONFIG, "seeds": SEEDS, "val_auc": aucs}, indent=2))


if __name__ == "__main__":
    main()
