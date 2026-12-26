"""The API places players on the saved map without umap-learn. These tests
compare it with UMAP's own transform() and keep umap out of serving."""

import subprocess
import sys
from pathlib import Path

import joblib
import numpy as np
import pandas as pd

from core.clustering import cluster_and_embed, load_clustering_artifacts
from core.features import FEATURE_ORDER

BACKEND_DIR = Path(__file__).resolve().parent.parent
SAMPLE_CSV = BACKEND_DIR.parent / "sample_data" / "demo_players.csv"


def test_positions_are_close_to_umap_and_groups_are_unchanged():
    artifacts = load_clustering_artifacts()
    features = pd.read_csv(SAMPLE_CSV)
    latent = artifacts["autoencoder"].encode(artifacts["scaler"].transform(features[FEATURE_ORDER].values))
    reference = joblib.load(BACKEND_DIR / "trained_models" / "umap_model.pkl")
    # The demo rows are among the players the map was fitted on, so shift
    # them: a lookup that only finds itself would prove nothing.
    moved = latent + np.random.default_rng(0).normal(0, 0.1, latent.shape).astype(np.float32)
    gap = np.linalg.norm(artifacts["play_map"].place(moved) - reference.transform(moved), axis=1)
    spread = np.linalg.norm(reference.embedding_.std(axis=0))
    assert np.median(gap) < 0.05 * spread
    assert np.quantile(gap, 0.95) < 0.15 * spread

    result = cluster_and_embed(features)
    assert np.array_equal(result["cluster_id"], artifacts["kmeans"].predict(latent))


def test_api_does_not_import_umap():
    code = "import sys; import main; from core.clustering import load_clustering_artifacts as f; f(); sys.exit('umap' in sys.modules)"
    result = subprocess.run([sys.executable, "-c", code], cwd=BACKEND_DIR, capture_output=True, text=True)
    assert result.returncode == 0, result.stderr


def _upload(client, content):
    return client.post("/api/v1/analyze", files={"file": ("p.csv", content, "text/csv")}).json()


def test_reference_background(client):
    points = client.get("/api/v1/clusters/reference").json()["points"]
    assert len(points) == 1000
    assert np.isfinite(points).all()


def test_similar_players_ranks_a_near_copy_first(client, players_csv_path):
    features = pd.read_csv(players_csv_path)
    copy = features.iloc[[0]].copy()
    copy["player_id"] = "near-copy"
    copy["mean_yaw_delta"] *= 1.001
    analysis = _upload(client, pd.concat([features, copy]).to_csv(index=False).encode())
    target = str(features["player_id"].iloc[0])
    body = client.get(f"/api/v1/player/{target}/similar?analysis_id={analysis['analysis_id']}").json()
    ids = [p["player_id"] for p in body["players"]]
    assert ids[0] == "near-copy" and target not in ids and len(ids) == 5
    scores = {p["player_id"]: p["ensemble_score"] for p in analysis["players"]}
    assert all(p["ensemble_score"] == scores[p["player_id"]] for p in body["players"])


def test_similar_players_with_one_player_and_unknown_ids(client, players_csv_path):
    one = pd.read_csv(players_csv_path).head(1)
    analysis_id = _upload(client, one.to_csv(index=False).encode())["analysis_id"]
    player = one["player_id"].iloc[0]
    assert client.get(f"/api/v1/player/{player}/similar?analysis_id={analysis_id}").json()["players"] == []
    missing = client.get(f"/api/v1/player/nobody/similar?analysis_id={analysis_id}")
    assert (missing.status_code, missing.json()["detail"]["code"]) == (404, "player_not_found")
    gone = client.get(f"/api/v1/player/{player}/similar?analysis_id=999999")
    assert (gone.status_code, gone.json()["detail"]["code"]) == (404, "analysis_not_found")
