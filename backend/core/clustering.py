"""ARGUS Phase 4.1 -- production clustering + UMAP projection.

Ports the pipeline from backend/notebooks/08_clustering.ipynb: scale
raw features -> autoencoder.encode() -> kmeans.predict() ->
position on the saved UMAP map (core/play_map.py) -> map cluster_id to
its archetype name/description via archetype_names.json. Artifacts are loaded ONCE via
load_clustering_artifacts() (idempotent, cached) -- not reloaded per
request.
"""

import json
import time
from pathlib import Path

import joblib
import numpy as np
import pandas as pd

from core.ae_numpy import load_autoencoder
from core.features import FEATURE_ORDER
from core.play_map import load_map, nearest_rows

BASE_DIR = Path(__file__).resolve().parent.parent
MODELS_DIR = BASE_DIR / "trained_models"

_kmeans = None
_play_map = None
_archetype_names = None
_autoencoder = None
_scaler = None


def load_clustering_artifacts() -> dict:
    """Load kmeans.pkl, the play-style map, archetype_names.json, the
    autoencoder (for .encode()), and scaler.pkl. Idempotent -- safe to
    call multiple times, only loads once."""
    global _kmeans, _play_map, _archetype_names, _autoencoder, _scaler

    if _kmeans is None:
        _kmeans = joblib.load(MODELS_DIR / "kmeans.pkl")
        _play_map = load_map()

        with open(MODELS_DIR / "archetype_names.json", encoding="utf-8") as f:
            _archetype_names = json.load(f)

        _autoencoder = load_autoencoder()

        _scaler = joblib.load(MODELS_DIR / "scaler.pkl")

    return {
        "kmeans": _kmeans,
        "play_map": _play_map,
        "archetype_names": _archetype_names,
        "autoencoder": _autoencoder,
        "scaler": _scaler,
    }


def cluster_and_embed(features_df: pd.DataFrame, scaled: bool = False, timings: dict | None = None) -> pd.DataFrame:
    """Assign cluster_id, archetype_name, umap_x, umap_y to each row.

    features_df: DataFrame containing (at least) the 11 FEATURE_ORDER
    columns, raw/unscaled unless scaled=True.
    Returns a COPY of features_df with cluster_id, archetype_name,
    umap_x, umap_y columns added (index preserved).
    timings: optional dict; if given, per-step durations (seconds) are
    written into it under cluster.* keys (Phase 4.1.6 diagnostics).
    """
    if timings is None:
        timings = {}
    artifacts = load_clustering_artifacts()
    kmeans = artifacts["kmeans"]
    play_map = artifacts["play_map"]
    archetype_names = artifacts["archetype_names"]
    autoencoder = artifacts["autoencoder"]
    scaler = artifacts["scaler"]

    X = features_df[FEATURE_ORDER].values
    t = time.perf_counter()
    X_scaled = X if scaled else scaler.transform(X)
    timings["cluster.scaler_transform"] = time.perf_counter() - t

    t = time.perf_counter()
    latent = autoencoder.encode(X_scaled)
    timings["cluster.ae_encode"] = time.perf_counter() - t

    t = time.perf_counter()
    cluster_id = kmeans.predict(latent)
    timings["cluster.kmeans_predict"] = time.perf_counter() - t

    t = time.perf_counter()
    map_position = play_map.place(latent)
    timings["cluster.map_position"] = time.perf_counter() - t

    result = features_df.copy()
    result["cluster_id"] = cluster_id
    result["archetype_name"] = [
        archetype_names.get(str(cid), {}).get("archetype_name", f"Cluster {cid}") for cid in cluster_id
    ]
    result["umap_x"] = map_position[:, 0]
    result["umap_y"] = map_position[:, 1]

    return result


def find_similar(features_df: pd.DataFrame, row: int, count: int) -> list[int]:
    """Rows of features_df that play most like `row`, nearest first, by
    distance in the autoencoder's latent space (the space the map shows)."""
    artifacts = load_clustering_artifacts()
    latent = artifacts["autoencoder"].encode(artifacts["scaler"].transform(features_df[FEATURE_ORDER].values))
    return nearest_rows(latent, row, count)
