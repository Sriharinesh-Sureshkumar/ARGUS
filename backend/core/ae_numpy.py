"""Serving-time autoencoder: the same 11 -> 8 -> 5 -> 8 -> 11 network as
core.model.Autoencoder, evaluated in NumPy so the API does not need
PyTorch (which does not fit comfortably in a 512 MB container).

Training still uses the PyTorch class. The weights here are a format
conversion of trained_models/autoencoder.pt, written by
scripts/export_ae_numpy.py; tests/test_ae_numpy.py checks the two agree.
"""

from pathlib import Path

import numpy as np

WEIGHTS_PATH = (
    Path(__file__).resolve().parent.parent / "trained_models_v2" / "runtime_export" / "ae_weights.npz"
)


def _relu(x: np.ndarray) -> np.ndarray:
    return np.maximum(x, 0.0)


class NumpyAutoencoder:
    """Forward pass only. Inputs and outputs are float32 (n, features)."""

    def __init__(self, weights: dict):
        self._weights = {name: np.asarray(value, dtype=np.float32) for name, value in weights.items()}

    def _linear(self, x: np.ndarray, name: str) -> np.ndarray:
        return x @ self._weights[f"{name}.weight"].T + self._weights[f"{name}.bias"]

    def encode(self, x) -> np.ndarray:
        x = np.asarray(x, dtype=np.float32)
        hidden = _relu(self._linear(x, "encoder.0"))
        return _relu(self._linear(hidden, "encoder.2"))

    def __call__(self, x) -> np.ndarray:
        """Reconstruction of x."""
        hidden = _relu(self._linear(self.encode(x), "decoder.0"))
        return self._linear(hidden, "decoder.2")


def load_autoencoder(path: Path = WEIGHTS_PATH) -> NumpyAutoencoder:
    with np.load(path) as weights:
        return NumpyAutoencoder(dict(weights))
