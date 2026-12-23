"""Raw-sequence pipeline: cleaning, splits and scaler leakage checks.

The tick data is not in the repository, so tests that need it are skipped
where it is missing (CI). The rest use synthetic ticks or the saved indices.
"""

import numpy as np
import pytest

from core import sequences as seq

needs_cache = pytest.mark.skipif(not seq.CLEAN_FILE.exists(), reason="cleaned tick cache not built")
needs_splits = pytest.mark.skipif(
    not (seq.BASE_DIR / "data" / "splits" / "y_test.npy").exists(), reason="dataset not present")


def make_ticks(players=6, seed=0):
    return np.random.default_rng(seed).normal(size=(players, 30, 192, 5)).astype(np.float32)


def test_cleaning_forward_fills_and_zero_fills_leading_artifacts():
    raw = make_ticks()
    raw[0, 0, 10:12, 0] = 150.0   # filled from tick 9
    raw[1, 2, 0:3, 1] = -150.0    # nothing before it: becomes 0
    raw[2, 0, 5, 2] = 150.0       # crosshair channel: not an artifact rule
    before = raw.copy()
    cleaned, clipped, zero_filled = seq.clean_ticks(raw)

    assert cleaned.shape == raw.shape and cleaned.dtype == np.float32
    assert np.isfinite(cleaned).all()
    assert np.all(cleaned[0, 0, 10:12, 0] == before[0, 0, 9, 0])
    assert np.all(cleaned[1, 2, 0:3, 1] == 0)
    assert cleaned[2, 0, 5, 2] == 150.0
    assert (clipped, zero_filled) == (5, 3)
    assert np.array_equal(raw, before), "input must not be modified"


def test_stats_use_only_the_given_rows():
    ticks = make_ticks()
    rows = np.array([4, 0, 2])
    stats = seq.fit_channel_stats(ticks, rows)
    changed = ticks.copy()
    changed[[1, 3, 5]] = 1e6
    assert seq.fit_channel_stats(changed, rows) == stats
    scaled = seq.standardise(ticks[rows], stats).reshape(-1, 5)
    assert np.allclose(scaled.mean(axis=0), 0, atol=1e-4) and np.allclose(scaled.std(axis=0), 1, atol=1e-4)


def test_splits_do_not_overlap_and_keep_class_counts():
    splits, y = seq.load_splits(), seq.labels()
    fit, val, test = (set(splits[k].tolist()) for k in ("train_fit", "validation", "test"))
    assert not (fit & val or fit & test or val & test)
    assert fit | val | test == set(range(12000))
    assert set(splits["train_fit_clean"].tolist()) <= fit
    counts = {k: (len(v), int(y[v].sum())) for k, v in splits.items()}
    assert counts == {"train_fit": (7680, 1280), "train_fit_clean": (6809, 744),
                      "validation": (1920, 320), "test": (2400, 400)}


@needs_splits
def test_split_matches_the_existing_test_set():
    splits_dir = seq.BASE_DIR / "data" / "splits"
    splits, y = seq.load_splits(), seq.labels()
    assert np.array_equal(y[splits["test"]], np.load(splits_dir / "y_test.npy"))


@needs_cache
def test_cached_ticks_are_complete_and_stats_come_from_train_fit():
    ticks = seq.load_ticks()
    assert ticks.shape == (12000, 30, 192, 5) and ticks.dtype == np.float32
    assert all(np.isfinite(ticks[i:i + 1000]).all() for i in range(0, 12000, 1000))
    saved = seq.load_stats()
    refit = seq.fit_channel_stats(ticks, seq.load_splits()["train_fit"])
    assert np.allclose(saved["mean"], refit["mean"]) and np.allclose(saved["std"], refit["std"])
