import numpy as np
import torch

from core import forecast_model as fm

STATS = {"mean": [0.0] * 5, "std": [1.0] * 5}


def make_ticks(players, seed=0):
    ticks = torch.randn(players, 30, 192, 5, generator=torch.Generator().manual_seed(seed))
    ticks[..., 4] = (ticks[..., 4] > 1.5).float()
    return ticks


def test_prediction_never_sees_the_current_or_later_ticks():
    model = fm.NextTick(8).eval()
    inputs, _ = fm.prepare(make_ticks(1)[0], STATS)
    changed = inputs.clone()
    changed[:, 100:] += 5
    before, after = model(inputs), model(changed)
    assert torch.allclose(before[:, :101], after[:, :101], atol=1e-6)
    assert not torch.allclose(before[:, 101:], after[:, 101:], atol=1e-3)


def test_training_ignores_players_outside_the_legit_rows():
    ticks, val = make_ticks(6), make_ticks(2, seed=1)
    settings = dict(width=4, start=128, lr=1e-3, seed=0, batch=64, max_epochs=2)
    first, _ = fm.train_next_tick(ticks, [0, 2, 4], val, STATS, **settings)
    ticks[[1, 3, 5]] = 99.0
    second, _ = fm.train_next_tick(ticks, [0, 2, 4], val, STATS, **settings)
    assert all(torch.equal(a, b) for a, b in zip(first.state_dict().values(), second.state_dict().values()))


def test_every_score_is_finite_with_one_value_per_player():
    model = fm.NextTick(4)
    legit, players = (fm.player_surprise(model, make_ticks(n, n), STATS, 128) for n in (40, 5))
    for score in fm.anomaly_scores(legit, players, 0).values():
        assert score.shape == (5,) and np.isfinite(score).all()
