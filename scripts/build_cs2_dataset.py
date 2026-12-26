"""Download the needed CS2CD columns and convert the rifle fights.

    python scripts/build_cs2_dataset.py split      # once: choose matches, lock the split
    python scripts/build_cs2_dataset.py download   # 10 of 225 columns, about 2 GB, resumable
    python scripts/build_cs2_dataset.py convert    # writes fights.npz and fights_meta.csv
    python scripts/build_cs2_dataset.py pack 2 out.npz   # one match as an "Aim check" upload, without labels

Needs the event files and listing.json in trained_models_seq/cache/cs2cd/
(gitignored) and pyarrow, which is not a project dependency.
"""

import io
import json
import sys
import time
import urllib.request
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np
import pandas as pd

BACKEND_DIR = Path(__file__).resolve().parent.parent / "backend"
sys.path.insert(0, str(BACKEND_DIR))

from core.cs2_ticks import COLUMNS, convert_match, rifle_fights  # noqa: E402

CACHE = BACKEND_DIR / "trained_models_seq" / "cache" / "cs2cd"
SPLIT = BACKEND_DIR / "trained_models_seq" / "cs2_split.json"
URL = ("https://huggingface.co/datasets/CS2CD/CS2CD.Counter-Strike_2_Cheat_Detection"
       "/resolve/main/with_cheater_present/{}.parquet")
PILOT_MATCH = 0
MIN_FIGHTS = 3


def load_events(match):
    return json.loads((CACHE / "events" / f"{match}.json").read_text(encoding="utf-8"))


def make_split():
    """Half of the matches for development, half locked for one test."""
    if SPLIT.exists():
        raise SystemExit(f"{SPLIT} exists; the split is never redrawn")
    matches = []
    for path in (CACHE / "events").glob("*.json"):
        match = int(path.stem)
        fights = Counter(f[0] for f in rifle_fights(load_events(match)))
        if match != PILOT_MATCH and max(fights.values(), default=0) >= MIN_FIGHTS:
            matches.append(match)
    order = np.random.default_rng(42).permutation(sorted(matches)).tolist()
    half = len(order) // 2
    SPLIT.write_text(json.dumps({"seed": 42, "development": sorted(order[half:]), "test": sorted(order[:half])}))
    print(len(order), "matches:", len(order) - half, "development,", half, "test")


class RemoteFile(io.RawIOBase):
    """Read-only file over HTTP ranges, enough for a parquet reader."""

    def __init__(self, url):
        request = urllib.request.Request(url, headers={"User-Agent": "curl", "Range": "bytes=0-0"})
        with urllib.request.urlopen(request, timeout=90) as response:
            self.url, self.size = response.url, int(response.headers["Content-Range"].split("/")[1])
        self.position = self.received = 0

    def readable(self):
        return True

    def seekable(self):
        return True

    def tell(self):
        return self.position

    def seek(self, offset, whence=0):
        self.position = offset + (0, self.position, self.size)[whence]
        return self.position

    def read(self, count=-1):
        end = self.size if count < 0 else min(self.size, self.position + count)
        if end <= self.position:
            return b""
        request = urllib.request.Request(
            self.url, headers={"User-Agent": "curl", "Range": f"bytes={self.position}-{end - 1}"})
        with urllib.request.urlopen(request, timeout=180) as response:
            data = response.read()
        assert len(data) == end - self.position
        self.position, self.received = end, self.received + len(data)
        return data


def fetch(match):
    import pyarrow.parquet as pq

    target = CACHE / "ticks" / f"{match}.parquet"
    if target.exists():
        return 0
    for attempt in range(5):
        try:
            remote = RemoteFile(URL.format(match))
            table = pq.ParquetFile(remote).read(columns=list(COLUMNS), use_threads=False)
            assert set(table.column_names) == set(COLUMNS)
            partial = target.with_suffix(".part")
            pq.write_table(table, partial, compression="zstd")
            partial.replace(target)
            return remote.received
        except Exception as error:  # network errors are retried, then reported
            problem = error
            time.sleep(5 * (attempt + 1))
    print(f"match {match} failed: {type(problem).__name__}: {problem}", flush=True)
    return 0


def download():
    split = json.loads(SPLIT.read_text())
    matches = sorted(split["development"] + split["test"])
    (CACHE / "ticks").mkdir(exist_ok=True)
    received = 0
    with ThreadPoolExecutor(4) as pool:
        for done, size in enumerate(pool.map(fetch, matches), 1):
            received += size
            if done % 20 == 0 or done == len(matches):
                print(f"{done}/{len(matches)} matches, {received / 1e9:.2f} GB", flush=True)


def load_match(match):
    import pyarrow.parquet as pq

    table = pq.read_table(CACHE / "ticks" / f"{match}.parquet", columns=list(COLUMNS))
    ticks = pd.DataFrame({
        c: table[c].to_pylist() if c == "steamid" else table[c].to_numpy() for c in table.column_names})
    return convert_match(ticks, load_events(match))


def pack():
    fights, meta, _ = load_match(int(sys.argv[2]))
    np.savez_compressed(sys.argv[3], fights=fights, player=np.array([m["player"] for m in meta]),
                        tick=np.array([m["tick"] for m in meta], np.int32), headshot=np.array([m["head"] for m in meta]))
    print(len(fights), "fights,", Path(sys.argv[3]).stat().st_size // 1024, "KB")


def convert():
    split = json.loads(SPLIT.read_text())
    windows, meta, dropped = [], [], Counter()
    for part in ("development", "test"):
        for match in split[part]:
            fights, rows, lost = load_match(match)
            windows.append(fights)
            meta += [{"part": part, "match": match, **row} for row in rows]
            dropped.update(lost)
    windows, meta = np.concatenate(windows), pd.DataFrame(meta)
    assert len(windows) == len(meta) and np.isfinite(windows).all()
    np.savez_compressed(CACHE / "fights.npz", fights=windows)
    meta.to_csv(CACHE / "fights_meta.csv", index=False)
    print(windows.shape, "dropped", dict(dropped))
    print(meta.groupby(["part", "cheater"]).agg(fights=("match", "size"), matches=("match", "nunique")))


if __name__ == "__main__":
    {"split": make_split, "download": download, "convert": convert, "pack": pack}[sys.argv[1]]()
