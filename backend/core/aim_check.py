"""Next-tick anomaly detector served in NumPy (no PyTorch).

The same calculation as core/forecast_model.py, for one player's fights. A
fight is 192 samples of the 5 channels in core/sequences.py. The score is a
sum over every fight, moment and channel, so contributions() can say exactly
which moments produced it. Weights, the legit reference and the calibration
scores are written by scripts/export_aim_check.py.
"""

from pathlib import Path

import numpy as np

from core.sequences import clean_ticks

PACK_PATH = Path(__file__).resolve().parent.parent / "trained_models_v2" / "runtime_export" / "aim_check.npz"
FIGHTS = 5  # the detector was tested and calibrated on exactly this many
SAMPLES, CHANNELS, HIT = 192, 5, 160
START, DILATIONS = 128, (1, 2, 4, 8)
FIRST = START - 1 - 2 * sum(DILATIONS)  # earliest sample that can affect START

_pack = None


def load_pack(path: Path = PACK_PATH) -> dict:
    global _pack
    if _pack is None:
        with np.load(path) as saved:
            _pack = {name: saved[name] for name in saved.files}
    return _pack


def _conv(x, weight, bias, dilation=1):
    """Causal Conv1d on (batch, samples, channels), zero-padded on the left."""
    out = x @ weight[:, :, -1].T + bias
    for back in range(1, weight.shape[2]):
        out[:, back * dilation:] += x[:, :-back * dilation] @ weight[:, :, -1 - back].T
    return out


def surprise(fights, w):
    """Cleaned fights (n, 192, 5) -> surprise per sample from START (n, 64, 5)."""
    raw = fights[:, FIRST:].astype(np.float32)
    fire = (raw[..., 4:] > 0.5).astype(np.float32)
    change = np.zeros_like(raw[..., 2:4])
    change[:, 1:] = (raw[:, 1:, 2:4] - raw[:, :-1, 2:4] + 180) % 360 - 180
    x = np.concatenate([np.arcsinh(10 * raw[..., :4]), fire], axis=-1)
    target = np.concatenate([np.arcsinh(10 * raw[..., :2]), np.arcsinh(10 * change)], axis=-1)
    x = np.concatenate([np.zeros_like(x[:, :1]), x[:, :-1]], axis=1)
    h = _conv(x, w["first.weight"], w["first.bias"])
    for i, dilation in enumerate(DILATIONS):
        h += np.maximum(_conv(h, w[f"layers.{i}.weight"], w[f"layers.{i}.bias"], dilation), 0)
    skip = START - FIRST
    out, target, fire = _conv(h, w["head.weight"], w["head.bias"])[:, skip:], target[:, skip:], fire[:, skip:]
    log_scale = np.clip(out[..., 4:8], -3, 4)
    aim = np.abs(target - out[..., :4]) * np.exp(-log_scale) + log_scale
    shot = np.logaddexp(0, out[..., 8:]) - fire * out[..., 8:]
    return np.concatenate([aim, shot], axis=-1)


def contributions(fights, w):
    """What each fight and moment adds to the score (n, 64). Sums to the score."""
    errors = surprise(clean_ticks(fights)[0], w).reshape(len(fights), -1).astype(np.float64)
    z = (errors - w["mean"]) / w["std"] - w["pca_mean"]
    pull = (z.mean(axis=0) @ w["components"].T / w["variance"]) @ w["components"]
    return (z * pull / len(fights)).reshape(len(fights), -1, CHANNELS).sum(axis=-1)


def share_of_legit_below(score, w) -> float:
    """Percent of legit players this score exceeds, counting the player itself
    (a conformal p-value), so it never reaches 100."""
    legit = w["legit_scores"]
    return 100 * (1 - (1 + np.sum(legit >= score)) / (len(legit) + 1))
