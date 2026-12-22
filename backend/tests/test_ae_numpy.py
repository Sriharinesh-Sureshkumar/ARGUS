"""The API serves the autoencoder in NumPy. These tests pin it to the
PyTorch model it was exported from, and keep PyTorch out of serving."""

import subprocess
import sys
from pathlib import Path

import numpy as np
import pandas as pd
import pytest
import torch

from core.ae_numpy import load_autoencoder
from core.features import FEATURE_ORDER
from core.inference import load_models, score_players
from core.model import Autoencoder

BACKEND_DIR = Path(__file__).resolve().parent.parent
SAMPLE_CSV = BACKEND_DIR.parent / "sample_data" / "demo_players.csv"
TOLERANCE = 1e-6


@pytest.fixture(scope="module")
def torch_model():
    model = Autoencoder()
    state = torch.load(BACKEND_DIR / "trained_models" / "autoencoder.pt", map_location="cpu")
    model.load_state_dict(state)
    model.eval()
    return model


@pytest.fixture(scope="module")
def scaled_inputs():
    """Scaled demo rows plus seeded random rows that reach well outside them."""
    scaler = load_models()["scaler"]
    real = scaler.transform(pd.read_csv(SAMPLE_CSV)[FEATURE_ORDER].values)
    random = np.random.RandomState(0).normal(0.0, 3.0, size=(500, len(FEATURE_ORDER)))
    return np.vstack([real, random]).astype(np.float32)


def test_exported_weights_match_checkpoint(torch_model):
    exported = load_autoencoder()._weights
    state = torch_model.state_dict()
    assert set(exported) == set(state)
    for name, tensor in state.items():
        assert np.array_equal(exported[name], tensor.numpy()), name


def test_encode_and_reconstruction_match(torch_model, scaled_inputs):
    numpy_model = load_autoencoder()
    with torch.no_grad():
        inputs = torch.from_numpy(scaled_inputs)
        latent = torch_model.encode(inputs).numpy()
        reconstruction = torch_model(inputs).numpy()

    np.testing.assert_allclose(numpy_model.encode(scaled_inputs), latent, rtol=TOLERANCE, atol=TOLERANCE)
    # Looser: after four float32 layers both libraries drift a few 1e-6
    # from a float64 reference, by about the same amount. The scores
    # built from these values still agree to 1e-6 (test below).
    np.testing.assert_allclose(numpy_model(scaled_inputs), reconstruction, rtol=0, atol=1e-5)


def test_final_scores_match(torch_model):
    """score_players() with the NumPy model vs the PyTorch computation it
    replaced, on the demo rows."""
    models = load_models()
    features = pd.read_csv(SAMPLE_CSV)
    scores = score_players(features, models=models)

    scaled = models["scaler"].transform(features[FEATURE_ORDER].values)
    with torch.no_grad():
        inputs = torch.tensor(scaled, dtype=torch.float32)
        raw = torch.mean((torch_model(inputs) - inputs) ** 2, dim=1).numpy()

    config = models["scoring_config"]
    ae_score = 1.0 / (1.0 + np.exp(-(raw - config["ae_score_median"]) / config["ae_score_scale"]))
    w = config["ensemble_weight_if"]
    ensemble = w * scores["if_score"].values + (1 - w) * ae_score

    np.testing.assert_allclose(scores["ae_score_raw"].values, raw, rtol=TOLERANCE, atol=TOLERANCE)
    np.testing.assert_allclose(scores["ensemble_score"].values, ensemble, rtol=0, atol=TOLERANCE)


def test_api_does_not_import_torch():
    code = "import sys; import main; sys.exit('torch' in sys.modules)"
    result = subprocess.run([sys.executable, "-c", code], cwd=BACKEND_DIR, capture_output=True, text=True)
    assert result.returncode == 0, result.stderr
