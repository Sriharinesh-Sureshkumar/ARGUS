"""CS2CD matches -> the tick format of core/sequences.py (offline only).

A fight is a rifle's first hit on an opponent after more than 2 seconds
without hitting them. It becomes 192 samples of 5 channels, 32 per second
(every second CS2 tick), with the hit at sample 160. Dataset: CS2CD,
CC BY 4.0, https://arxiv.org/abs/2508.06348
"""

import re
from collections import defaultdict

import numpy as np

from core.sequences import clean_ticks

COLUMNS = ("tick", "steamid", "X", "Y", "Z", "pitch", "yaw", "duck_amount", "is_alive", "team_num")
NOT_GUN = re.compile("knife|grenade|flashbang|molotov|decoy|taser|bayonet|c4|inferno|world|planted")
RIFLE = re.compile("ak47|m4a1|galil|famas|aug|sg55")
SAMPLES, HIT, STEP = 192, 160, 2
NEW_FIGHT_AFTER = 128  # ticks
EYE_CROUCH_DROP = 18.0  # units; standing eye height cancels out
CONTEXT = 97  # first sample the detector can see: 128 minus its 31 ticks of history


def rifle_fights(events):
    """[(attacker, victim, tick, first hit was a headshot)], warm-up excluded."""
    start = max((e["tick"] for e in events.get("begin_new_match", [])), default=0)
    last, fights = {}, []
    for hit in sorted(events["player_hurt"], key=lambda e: e["tick"]):
        attacker, victim = hit.get("attacker_steamid"), hit["user_steamid"]
        if hit["tick"] < start or not attacker or attacker == victim or NOT_GUN.search(hit["weapon"]):
            continue
        if hit["tick"] - last.get((attacker, victim), -10**9) > NEW_FIGHT_AFTER and RIFLE.search(hit["weapon"]):
            fights.append((attacker, victim, hit["tick"], hit["hitgroup"] == "head"))
        last[attacker, victim] = hit["tick"]
    return fights


def _wrap(degrees):
    return (degrees + 180) % 360 - 180


def _tracks(ticks):
    """Per player: every column on a gapless tick grid; positions freeze at death."""
    first, last = ticks["tick"].min(), ticks["tick"].max()
    tracks = {}
    for player, rows in ticks.groupby("steamid"):
        rows = rows.drop_duplicates("tick").set_index("tick").reindex(range(first, last + 1))
        alive = rows["is_alive"].ffill().fillna(False).to_numpy(bool)
        moving = rows.drop(columns=["steamid", "is_alive"]).astype(float)
        moving[~alive] = np.nan
        moving = moving.ffill()
        tracks[player] = {**{c: moving[c].to_numpy() for c in moving}, "alive": alive}
    return first, tracks


def convert_match(ticks, events):
    """Return (windows: fights x 192 x 5, meta: list of dicts, dropped: reason -> count)."""
    first, tracks = _tracks(ticks)
    size = len(next(iter(tracks.values()))["alive"])
    fired = defaultdict(lambda: np.zeros(size, bool))
    for shot in events["weapon_fire"]:
        if not NOT_GUN.search(shot["weapon"]) and 0 <= shot["tick"] - first < size:
            fired[shot["user_steamid"]][shot["tick"] - first] = True
    cheaters = {c["steamid"] for c in events["cheaters"]}

    windows, meta, dropped = [], [], defaultdict(int)
    for attacker, victim, tick, head in rifle_fights(events):
        index = tick - first + STEP * np.arange(-HIT - 1, SAMPLES - HIT)
        if attacker not in tracks or victim not in tracks or index[0] < 1 or index[-1] >= size:
            dropped["outside recording"] += 1
            continue
        a, v = ({k: x[index] for k, x in tracks[p].items()} for p in (attacker, victim))
        if a["team_num"][HIT + 1] == v["team_num"][HIT + 1]:
            dropped["same team"] += 1
            continue
        # The victim may die on the hit tick itself, so check the sample before.
        if not (a["alive"][CONTEXT:HIT + 2].all() and v["alive"][CONTEXT:HIT + 1].all()):
            dropped["not both alive before the hit"] += 1
            continue
        dx, dy = v["X"] - a["X"], v["Y"] - a["Y"]
        dz = (v["Z"] - EYE_CROUCH_DROP * v["duck_amount"]) - (a["Z"] - EYE_CROUCH_DROP * a["duck_amount"])
        to_yaw, to_pitch = np.degrees(np.arctan2(dy, dx)), -np.degrees(np.arctan2(dz, np.hypot(dx, dy)))
        shots = fired[attacker]
        window = np.stack([
            _wrap(np.diff(a["yaw"])),
            np.diff(a["pitch"]),
            _wrap(to_yaw - a["yaw"])[1:],
            (to_pitch - a["pitch"])[1:],
            (shots[index] | shots[index - 1])[1:],
        ], axis=-1)
        if np.isnan(window[CONTEXT:]).any():
            dropped["missing values"] += 1
            continue
        windows.append(np.nan_to_num(window))
        meta.append({"player": attacker, "cheater": attacker in cheaters, "tick": tick, "head": head})
    if not windows:
        return np.empty((0, SAMPLES, 5), np.float32), meta, dict(dropped)
    return clean_ticks(np.stack(windows))[0], meta, dict(dropped)
