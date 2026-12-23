"""Raw tick sequences for the temporal models (training only, never served).

Row i of the cleaned array is row i of data/features_hybrid.csv: the 2,000
cheaters first, then the 10,000 legit players, as concatenated in
notebooks/02_feature_engineering.ipynb. Splits are the ones saved by
notebooks/09_validation_split.ipynb; nothing is re-split here.
"""

import json
from pathlib import Path

import numpy as np

BASE_DIR = Path(__file__).resolve().parent.parent
RAW_FILES = (BASE_DIR / "data" / "cheaters" / "cheaters.npy", BASE_DIR / "data" / "legit" / "legit.npy")
SPLIT_FILE = BASE_DIR / "trained_models_v2" / "split_indices_v2.npz"
SEQ_DIR = BASE_DIR / "trained_models_seq"
CLEAN_FILE = SEQ_DIR / "cache" / "ticks_clean.npy"  # gitignored, ~1.4 GB
STATS_FILE = SEQ_DIR / "channel_stats.json"

CHANNELS = ("AttackerDeltaYaw", "AttackerDeltaPitch", "CrosshairToVictimYaw", "CrosshairToVictimPitch", "Firing")
N_CHEATERS, N_LEGIT = 2000, 10000
ARTIFACT_THRESHOLD = 100.0
CHUNK = 500  # players processed at a time


def forward_fill_axis(arr, axis):
    """Forward-fill NaNs along `axis` (same code as notebooks/02, cell 1)."""
    mask = np.isnan(arr)
    idx_shape = [1] * arr.ndim
    idx_shape[axis] = arr.shape[axis]
    idx = np.arange(arr.shape[axis]).reshape(idx_shape)
    idx = np.broadcast_to(idx, arr.shape).copy()
    idx[mask] = 0
    idx = np.maximum.accumulate(idx, axis=axis)
    return np.take_along_axis(arr, idx, axis=axis)


def clean_ticks(ticks):
    """Return (cleaned copy, number clipped, number zero-filled).

    Same rule as notebooks/02: a yaw or pitch delta above 100 degrees in one
    tick is an artifact, set to NaN and forward-filled within its engagement.
    One addition: an engagement that starts with an artifact has nothing to
    fill from, so those leading ticks become 0 (no movement).
    """
    out = np.array(ticks, dtype=np.float32)
    clipped = zero_filled = 0
    for channel in (0, 1):
        values = out[..., channel]
        artifact = np.abs(values) > ARTIFACT_THRESHOLD
        clipped += int(artifact.sum())
        values[artifact] = np.nan
        values = forward_fill_axis(values, axis=-1)
        leading = np.isnan(values)
        zero_filled += int(leading.sum())
        values[leading] = 0.0
        out[..., channel] = values
    return out, clipped, zero_filled


def build_clean_cache():
    """Clean the raw tensors chunk by chunk into CLEAN_FILE."""
    CLEAN_FILE.parent.mkdir(parents=True, exist_ok=True)
    raw = [np.load(path, mmap_mode="r") for path in RAW_FILES]
    assert [len(r) for r in raw] == [N_CHEATERS, N_LEGIT]
    total = np.lib.format.open_memmap(
        CLEAN_FILE, mode="w+", dtype=np.float32, shape=(N_CHEATERS + N_LEGIT, *raw[0].shape[1:]))
    row = clipped = zero_filled = 0
    for part in raw:
        for start in range(0, len(part), CHUNK):
            cleaned, c, z = clean_ticks(part[start:start + CHUNK])
            total[row:row + len(cleaned)] = cleaned
            row, clipped, zero_filled = row + len(cleaned), clipped + c, zero_filled + z
    total.flush()
    return {"players": row, "clipped": clipped, "zero_filled": zero_filled}


def load_ticks():
    """Read-only memmap (players, 30 engagements, 192 ticks, 5 channels)."""
    return np.load(CLEAN_FILE, mmap_mode="r")


def labels():
    """1 = cheater, 0 = legit, in row order."""
    return np.concatenate([np.ones(N_CHEATERS, dtype=np.int64), np.zeros(N_LEGIT, dtype=np.int64)])


def load_splits():
    """Row indices: train_fit, train_fit_clean (after cleanlab), validation, test."""
    with np.load(SPLIT_FILE) as saved:
        return {name: saved[name] for name in ("train_fit", "train_fit_clean", "validation", "test")}


def fit_channel_stats(ticks, rows):
    """Per-channel mean and std over the ticks of `rows` only."""
    rows = np.sort(rows)
    count, total, squares = 0, np.zeros(ticks.shape[-1]), np.zeros(ticks.shape[-1])
    for start in range(0, len(rows), CHUNK):
        block = np.asarray(ticks[rows[start:start + CHUNK]], dtype=np.float64).reshape(-1, ticks.shape[-1])
        count += len(block)
        total += block.sum(axis=0)
        squares += np.square(block).sum(axis=0)
    mean = total / count
    return {"mean": mean.tolist(), "std": np.sqrt(squares / count - mean**2).tolist()}


def standardise(ticks, stats):
    return (ticks - np.float32(stats["mean"])) / np.float32(stats["std"])


def save_stats(stats):
    SEQ_DIR.mkdir(parents=True, exist_ok=True)
    STATS_FILE.write_text(json.dumps({"channels": CHANNELS, "fitted_on": "train_fit", **stats}, indent=2))


def load_stats():
    return json.loads(STATS_FILE.read_text())
