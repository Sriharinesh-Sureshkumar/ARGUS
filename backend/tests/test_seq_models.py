"""Temporal models: shapes, attention, size balance and training loops (synthetic data, CPU)."""

import numpy as np
import pytest
import torch

from core import seq_models as sm


def make_ticks(players, seed=0):
    generator = torch.Generator().manual_seed(seed)
    return torch.randn(players, 30, 192, 5, generator=generator)


def test_autoencoder_keeps_shape_and_top_k_is_ordered():
    ticks = make_ticks(3)
    errors = sm.engagement_errors(sm.ConvAutoencoder(8, 4), ticks)
    assert errors.shape == (3, 30)
    scores = [sm.top_k_scores(errors, k) for k in sm.TOP_K]
    assert np.allclose(scores[0], errors.max(axis=1)) and np.allclose(scores[-1], errors.mean(axis=1))
    assert all(np.all(a >= b) for a, b in zip(scores, scores[1:]))


@pytest.mark.parametrize("model_class", [sm.AttentionCNN, sm.AttentionGRU])
def test_classifier_outputs_one_logit_and_normalised_attention(model_class):
    logits, weights = sm.predict_players(model_class(8, 0.0), make_ticks(4))
    assert logits.shape == (4,) and weights.shape == (4, 30)
    assert np.allclose(weights.sum(axis=1), 1, atol=1e-5) and (weights >= 0).all()


def test_cnn_and_gru_sizes_are_within_a_factor_of_two():
    for cnn_width, gru_width in ((24, 32), (48, 64)):
        cnn, gru = (sm.count_parameters(m) for m in (sm.AttentionCNN(cnn_width), sm.AttentionGRU(gru_width)))
        assert 0.5 <= cnn / gru <= 2


def test_autoencoder_training_ignores_rows_outside_the_fit_set():
    ticks, val = make_ticks(6), make_ticks(2, seed=1)
    settings = dict(width=4, bottleneck=4, lr=1e-3, seed=0, batch=64, max_epochs=2)
    model, history = sm.train_autoencoder(ticks, [0, 2, 4], val, **settings)
    ticks[[1, 3, 5]] = 1e3
    again, _ = sm.train_autoencoder(ticks, [0, 2, 4], val, **settings)
    assert history[-1]["train_loss"] < history[0]["train_loss"]
    assert all(torch.equal(a, b) for a, b in zip(model.state_dict().values(), again.state_dict().values()))


def test_classifier_training_learns_a_planted_signal():
    ticks, labels = make_ticks(48), np.arange(48) % 2
    ticks[labels == 1, :5, 100:140, 0] += 4.0
    model, history = sm.train_classifier(
        sm.AttentionCNN, ticks, labels, np.arange(32), ticks[32:], labels[32:],
        width=8, dropout=0.0, lr=5e-3, seed=0, batch=8, max_epochs=12)
    assert max(h["val_auc"] for h in history) > 0.9
