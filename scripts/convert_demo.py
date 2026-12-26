# /// script
# requires-python = ">=3.11"
# dependencies = ["demoparser2==0.42.2", "numpy", "pandas"]
# ///
"""Turn a CS2 recording (.dem) into a file for the Aim check page.

    uv run scripts/convert_demo.py match.dem            # players become "Player 1", ...
    uv run scripts/convert_demo.py match.dem --names    # keep the players' names

Runs on your computer and sends nothing anywhere. Writes match.npz next to the
recording. Steam IDs are never written. demoparser2 is also the parser CS2CD
was made with; the fights are cut by the same code (core/cs2_ticks.py).
"""

import argparse
import sys
from collections import Counter
from pathlib import Path

import numpy as np
import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "backend"))

from core.cs2_ticks import COLUMNS, convert_match  # noqa: E402

FIGHTS_NEEDED, MAX_NAME, TICKS_PER_SECOND = 5, 64, 64


def prepare(ticks, events):
    """demoparser2 output -> the inputs of convert_match, plus Steam ID -> name."""
    ticks = ticks[ticks["steamid"].notna() & (ticks["steamid"].astype(str) != "0")]
    ticks = ticks.assign(steamid=ticks["steamid"].astype(str))
    if ticks.empty:
        raise ValueError("no players were found in the recording")
    clock = ticks.drop_duplicates("tick").sort_values("tick")
    rate = 1 / np.median(np.diff(clock["game_time"]) / np.diff(clock["tick"]))
    if abs(rate - TICKS_PER_SECOND) > 1:
        raise ValueError(f"it has {rate:.0f} ticks per second; only {TICKS_PER_SECOND} is supported")
    names = ticks.drop_duplicates("steamid", keep="last").set_index("steamid")["name"].astype(str).to_dict()

    records = {name: frame.to_dict("records") for name, frame in events.items()}
    # Some servers do not send begin_new_match; without a start, warm-up counts.
    records["begin_new_match"] = records.get("begin_new_match") or records.get("round_announce_match_start", [])
    return ticks[list(COLUMNS)], {"player_hurt": [], "weapon_fire": [], "cheaters": [], **records}, names


def label_players(ids, names, keep_names):
    """Unique labels: numbers in order of first fight, or names cut to size."""
    order = list(dict.fromkeys(ids))
    if not keep_names:
        return {p: f"Player {i}" for i, p in enumerate(order, 1)}
    labels, used = {}, set()
    for i, player in enumerate(order, 1):
        label = names.get(player, "").replace("\0", "").strip()[:MAX_NAME - 6] or f"Player {i}"
        labels[player] = f"{label} ({i})" if label in used else label
        used.add(labels[player])
    return labels


def read_recording(path):
    from demoparser2 import DemoParser

    parser = DemoParser(str(path))
    events = {}
    for name in ("player_hurt", "weapon_fire", "begin_new_match", "round_announce_match_start"):
        frame = parser.parse_event(name)
        if isinstance(frame, pd.DataFrame) and len(frame):
            events[name] = frame
    wanted = [c for c in COLUMNS if c not in ("tick", "steamid")]
    return parser.parse_ticks([*wanted, "game_time"]), events


def main():
    sys.stdout.reconfigure(errors="replace")  # names can hold any character
    options = argparse.ArgumentParser(description="Turn a CS2 .dem recording into an Aim check file.")
    options.add_argument("recording", type=Path)
    options.add_argument("--names", action="store_true", help="keep the players' names in the file")
    options.add_argument("-o", "--output", type=Path, help="default: next to the recording")
    args = options.parse_args()
    output = args.output or args.recording.with_suffix(".npz")
    if not args.recording.is_file():
        raise SystemExit(f"{args.recording} was not found")

    with args.recording.open("rb") as file:
        if file.read(8) != b"PBDEMS2\0":
            raise SystemExit(f"{args.recording.name} is not a CS2 recording (unzip it first; CS:GO files do not work).")

    try:
        ticks, events, names = prepare(*read_recording(args.recording))
    except KeyboardInterrupt:
        raise
    except BaseException as error:  # a crash inside the parser is not an Exception
        raise SystemExit(f"{args.recording.name} could not be read: {error}") from None
    fights, meta, dropped = convert_match(ticks, events)
    if not len(fights):
        raise SystemExit("No usable rifle fights were found, so no file was written.")

    labels = label_players([m["player"] for m in meta], names, args.names)
    np.savez_compressed(
        output, fights=fights, player=np.array([labels[m["player"]] for m in meta]),
        tick=np.array([m["tick"] for m in meta], np.int32), headshot=np.array([m["head"] for m in meta]))

    print(f"{output}: {len(fights)} rifle fights ({sum(dropped.values())} skipped), {output.stat().st_size // 1024} KB")
    for player, count in Counter(m["player"] for m in meta).most_common():
        note = "" if count >= FIGHTS_NEEDED else f"  (too few, {FIGHTS_NEEDED} needed)"
        print(f"  {labels[player]:12s} {names.get(player, '')}: {count} fights{note}")
    print("Upload it at https://argus-gamma-puce.vercel.app/aim-check")


if __name__ == "__main__":
    main()
