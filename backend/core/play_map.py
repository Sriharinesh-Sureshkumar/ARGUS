"""Serving-time play-style map, without the umap-learn library.

The map itself is the saved UMAP projection. A new player is placed at the
distance-weighted average position of the closest players the map was fitted
on, which lands very close to UMAP's own transform()
(tests/test_play_map.py) without its memory and compile time.
Points are written by scripts/export_map.py.
"""

from pathlib import Path

import numpy as np
from sklearn.neighbors import NearestNeighbors

MAP_PATH = Path(__file__).resolve().parent.parent / "trained_models_v2" / "runtime_export" / "play_map.npz"
NEIGHBOURS = 15  # same as the fitted UMAP


class PlayMap:
    def __init__(self, latent, position, background):
        self._position = position
        self._index = NearestNeighbors(n_neighbors=NEIGHBOURS).fit(latent)
        self.background = background  # map positions of legit training players

    def place(self, latent) -> np.ndarray:
        """Latent vectors (n, 5) -> map positions (n, 2)."""
        distance, index = self._index.kneighbors(latent)
        weight = 1.0 / (distance + 1e-6)
        weight /= weight.sum(axis=1, keepdims=True)
        return (self._position[index] * weight[..., None]).sum(axis=1)


def load_map(path: Path = MAP_PATH) -> PlayMap:
    with np.load(path) as saved:
        return PlayMap(saved["latent"], saved["position"], saved["background"])


def nearest_rows(latent: np.ndarray, row: int, count: int) -> list[int]:
    """Rows closest to `row` in latent space, nearest first, without itself."""
    distance = np.linalg.norm(latent - latent[row], axis=1)
    distance[row] = np.inf
    return np.argsort(distance, kind="stable")[: min(count, len(latent) - 1)].tolist()
