"""scripts/convert_demo.py on made-up parser output (no recording needed)."""

import importlib.util
from pathlib import Path

import numpy as np
import pandas as pd
import pytest

from core.cs2_ticks import convert_match
from test_cs2_ticks import _match

SCRIPT = Path(__file__).resolve().parents[2] / "scripts" / "convert_demo.py"
spec = importlib.util.spec_from_file_location("convert_demo", SCRIPT)
convert_demo = importlib.util.module_from_spec(spec)
spec.loader.exec_module(convert_demo)

IDS = {"A": 76561197960265729, "B": 76561197960265730}


def _parsed(ticks_per_second=64):
    """The known match of test_cs2_ticks.py, as demoparser2 returns it."""
    ticks, events = _match()
    ticks = ticks.assign(name=ticks["steamid"] + "-name", steamid=ticks["steamid"].map(IDS).astype("uint64"),
                         game_time=ticks["tick"] / ticks_per_second)
    bot = ticks[ticks["name"] == "A-name"].assign(steamid=np.uint64(0), name="bot")
    text = {k: str(v) for k, v in IDS.items()}
    frames = {name: pd.DataFrame(events[name]).replace({"user_steamid": text, "attacker_steamid": text})
              for name in ("player_hurt", "weapon_fire")}
    return pd.concat([ticks, bot]), frames


def test_same_fights_as_the_dataset_code():
    ticks, events, names = convert_demo.prepare(*_parsed())
    fights, meta, _ = convert_match(ticks, events)
    assert np.array_equal(fights, convert_match(*_match())[0])
    assert [m["player"] for m in meta] == [str(IDS["A"])]
    assert names == {str(IDS["A"]): "A-name", str(IDS["B"]): "B-name"}


def test_warm_up_is_left_out_without_begin_new_match():
    ticks, events = _parsed()
    events["round_announce_match_start"] = pd.DataFrame({"tick": [700]})
    ticks, events, _ = convert_demo.prepare(ticks, events)
    assert len(convert_match(ticks, events)[0]) == 0


def test_other_tick_rates_are_refused():
    with pytest.raises(ValueError, match="128 ticks per second"):
        convert_demo.prepare(*_parsed(ticks_per_second=128))


def test_labels_are_unique_and_never_steam_ids():
    ids = ["1", "2", "1", "3", "4"]
    names = {"1": "same", "2": "same", "3": "x" * 200, "4": " "}
    assert list(convert_demo.label_players(ids, names, False).values()) == ["Player 1", "Player 2", "Player 3", "Player 4"]
    labels = list(convert_demo.label_players(ids, names, True).values())
    assert labels == ["same", "same (2)", "x" * 58, "Player 4"]
