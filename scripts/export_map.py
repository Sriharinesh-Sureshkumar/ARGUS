"""Convert trained_models/umap_model.pkl to the .npz the API serves.

Saves the players the map was fitted on (autoencoder latent space), their
saved map positions, and a fixed sample of legit training players for the
background. Nothing is fitted and nothing under trained_models/ is modified.
Needs the dataset (backend/data/) for the labels.

Run from the repo root:
    uv run python scripts/export_map.py
"""

import sys
from pathlib import Path

import joblib
import numpy as np

BACKEND_DIR = Path(__file__).resolve().parent.parent / "backend"
sys.path.insert(0, str(BACKEND_DIR))

from core.ae_numpy import load_autoencoder  # noqa: E402
from core.play_map import MAP_PATH  # noqa: E402

BACKGROUND_PLAYERS = 1000


def main() -> None:
    model = joblib.load(BACKEND_DIR / "trained_models" / "umap_model.pkl")
    latent = np.asarray(model._raw_data, dtype=np.float32)
    position = np.asarray(model.embedding_, dtype=np.float32)

    # The map was fitted on cleaned training rows, then test rows
    # (notebooks/08). Check that order before trusting the labels.
    splits = BACKEND_DIR / "data" / "splits"
    X, y = np.load(splits / "X_train_cleaned.npy"), np.load(splits / "y_train_cleaned.npy")
    scaler = joblib.load(BACKEND_DIR / "trained_models" / "scaler.pkl")
    assert np.allclose(load_autoencoder().encode(scaler.transform(X)), latent[: len(X)], atol=1e-4)

    legit = np.flatnonzero(y == 0)
    background = np.sort(np.random.default_rng(42).choice(legit, BACKGROUND_PLAYERS, replace=False))
    np.savez_compressed(MAP_PATH, latent=latent, position=position, background=position[background])
    print(f"Wrote {len(latent)} players and {len(background)} background points to {MAP_PATH}"
          f" ({MAP_PATH.stat().st_size / 1024:.0f} KB)")


if __name__ == "__main__":
    main()
