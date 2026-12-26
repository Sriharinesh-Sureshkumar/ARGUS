"""CS2 conversion on a small made-up match with a known answer."""

import numpy as np
import pandas as pd

from core.cs2_ticks import convert_match, rifle_fights

HIT_TICK = 500


def _match(victim_dies_at=10**9):
    tick = np.arange(1, 801)
    base = {"tick": tick, "Z": 0.0, "pitch": 0.0, "duck_amount": 0.0}
    a = pd.DataFrame({**base, "steamid": "A", "X": 0.0, "Y": 0.0, "yaw": (tick * 0.5 + 170) % 360 - 180,
                      "is_alive": True, "team_num": 2})
    b = pd.DataFrame({**base, "steamid": "B", "X": 0.0, "Y": 100.0, "yaw": 0.0,
                      "is_alive": tick < victim_dies_at, "team_num": 3})
    hurt = {"attacker_steamid": "A", "user_steamid": "B", "hitgroup": "head", "weapon": "ak47"}
    events = {
        "player_hurt": [{**hurt, "tick": t} for t in (HIT_TICK, HIT_TICK + 100)],
        "weapon_fire": [{"user_steamid": "A", "weapon": "weapon_ak47", "tick": t} for t in (HIT_TICK - 7, HIT_TICK)],
        "cheaters": [{"steamid": "A"}],
    }
    return pd.concat([a, b]), events


def test_channels_have_the_expected_values():
    fights, meta, dropped = convert_match(*_match())
    assert fights.shape == (1, 192, 5) and dropped == {}  # the second hit is the same fight
    assert meta == [{"player": "A", "cheater": True, "tick": HIT_TICK, "head": True}]
    window = fights[0]
    assert np.allclose(window[:, 0], 1.0, atol=1e-4)  # 0.5 degrees per tick, wrap at 180 included
    assert np.allclose(window[:, 1], 0) and np.allclose(window[:, 3], 0)
    yaw = (HIT_TICK * 0.5 + 170) % 360 - 180
    assert np.isclose(window[160, 2], (90 - yaw + 180) % 360 - 180, atol=1e-3)
    assert np.flatnonzero(window[:, 4]).tolist() == [157, 160]


def test_fights_with_a_dead_victim_or_other_weapons_are_dropped():
    fights, _, dropped = convert_match(*_match(victim_dies_at=HIT_TICK - 10))
    assert len(fights) == 0 and dropped == {"not both alive before the hit": 1}
    assert len(convert_match(*_match(victim_dies_at=HIT_TICK))[0]) == 1
    _, events = _match()
    for hit in events["player_hurt"]:
        hit["weapon"] = "awp"
    assert rifle_fights(events) == []
