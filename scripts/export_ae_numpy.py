"""Convert trained_models/autoencoder.pt to the .npz the API serves.

Reads the PyTorch checkpoint and writes
trained_models_v2/runtime_export/ae_weights.npz. No training happens and
nothing under trained_models/ is modified.

Run from the repo root:
    uv run python scripts/export_ae_numpy.py
"""

import sys
from pathlib import Path

import numpy as np
import torch

BACKEND_DIR = Path(__file__).resolve().parent.parent / "backend"
sys.path.insert(0, str(BACKEND_DIR))

from core.ae_numpy import WEIGHTS_PATH  # noqa: E402


def main() -> None:
    state = torch.load(BACKEND_DIR / "trained_models" / "autoencoder.pt", map_location="cpu")
    WEIGHTS_PATH.parent.mkdir(parents=True, exist_ok=True)
    np.savez(WEIGHTS_PATH, **{name: tensor.numpy() for name, tensor in state.items()})
    print(f"Wrote {len(state)} arrays to {WEIGHTS_PATH}")


if __name__ == "__main__":
    main()
