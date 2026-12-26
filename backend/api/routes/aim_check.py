"""POST /api/v1/aim-check -- score per-tick rifle fights.

The upload is a .npz (not CSV: one player's fights are thousands of rows)
with four arrays, one entry per fight:
    fights    float32 (n, 192, 5), channels as in core/sequences.py
    player    text (n,)
    tick      int (n,), where the fight is in the recording
    headshot  bool (n,), whether the first hit was a headshot
scripts/build_cs2_dataset.py `pack` writes one. Nothing is stored: the
response holds everything the page shows.
"""

import logging
import time
import zipfile
from io import BytesIO

import numpy as np
from fastapi import APIRouter, UploadFile

from api.errors import api_error
from api.schemas import AimCheckFight, AimCheckPlayer, AimCheckResponse
from core import aim_check
from core.config import MAX_UPLOAD_BYTES

logger = logging.getLogger(__name__)

router = APIRouter()

MAX_FIGHTS, MAX_PLAYERS, MAX_NAME = 2000, 100, 64
SHAPE = {"fights": (aim_check.SAMPLES, aim_check.CHANNELS), "player": (), "tick": (), "headshot": ()}
KINDS = {"fights": "f", "player": "U", "tick": "iu", "headshot": "b"}
_FIX = "Upload a .npz file made for Aim check, or try the example match."


def _bad(message: str):
    return api_error(422, "unreadable_tick_file", message, _FIX)


def _read_array(archive: zipfile.ZipFile, name: str) -> np.ndarray:
    """Read one array after checking its header. np.load would allocate
    whatever size the header claims, and can be asked to unpickle."""
    with archive.open(f"{name}.npy") as member:
        version = np.lib.format.read_magic(member)
        read_header = {(1, 0): np.lib.format.read_array_header_1_0, (2, 0): np.lib.format.read_array_header_2_0}
        shape, fortran, dtype = read_header[version](member)
        if dtype.kind not in KINDS[name] or fortran or len(shape) == 0 or shape[1:] != SHAPE[name]:
            raise ValueError(f"'{name}' has the wrong type or shape")
        if dtype.itemsize > (4 * MAX_NAME if name == "player" else 8):
            raise ValueError(f"'{name}' has entries that are too long")
        if not 1 <= shape[0] <= MAX_FIGHTS:
            raise ValueError(f"it has {shape[0]} fights; between 1 and {MAX_FIGHTS} are allowed")
        size = int(np.prod(shape)) * dtype.itemsize
        data = member.read(size)
        if len(data) != size:
            raise ValueError(f"'{name}' is cut short")
        return np.frombuffer(data, dtype).reshape(shape)


def _read_upload(file: UploadFile) -> dict[str, np.ndarray]:
    name = file.filename or ""
    if not name.lower().endswith(".npz"):
        raise api_error(422, "wrong_file_type", f"'{name or '(no filename)'}' is not a .npz file.", _FIX)
    raw = file.file.read(MAX_UPLOAD_BYTES + 1)
    if len(raw) > MAX_UPLOAD_BYTES:
        raise api_error(413, "file_too_large", f"'{name}' is larger than the {MAX_UPLOAD_BYTES / 2**20:g} MB limit.",
                        "Upload fewer matches at a time.")
    try:
        with zipfile.ZipFile(BytesIO(raw)) as archive:
            data = {key: _read_array(archive, key) for key in SHAPE}
    except KeyError as error:
        raise _bad(f"'{name}' is missing part of the data: it needs fights, player, tick and headshot.") from error
    except ValueError as error:
        logger.info("[aim-check] rejected %r: %s", name, error)
        raise _bad(f"'{name}' cannot be used: {error}.") from error
    except Exception as error:  # damaged archives fail in many ways
        logger.info("[aim-check] unreadable %r: %s", name, error)
        raise _bad(f"'{name}' is damaged or is not a .npz file.") from error

    if len({len(a) for a in data.values()}) != 1:
        raise _bad(f"'{name}' has parts of different lengths.")
    if not np.isfinite(data["fights"]).all() or np.abs(data["fights"]).max() > 360:
        raise _bad(f"'{name}' contains missing values or angles beyond 360 degrees.")
    if not all(p.strip() for p in data["player"].tolist()):
        raise _bad(f"'{name}' has fights without a player name.")
    players = len(np.unique(data["player"]))
    if players > MAX_PLAYERS:
        raise _bad(f"'{name}' has {players} players; the limit is {MAX_PLAYERS}.")
    return data


def _check_player(name: str, rows: np.ndarray, data: dict, pack: dict) -> AimCheckPlayer:
    result = AimCheckPlayer(player_id=name, fights_in_file=len(rows))
    if len(rows) < aim_check.FIGHTS:
        return result
    # Always the same number of fights, chosen at random but repeatably: the
    # comparison with legit players only holds for that number.
    rows = np.sort(np.random.default_rng(42).choice(rows, aim_check.FIGHTS, replace=False))
    fights = data["fights"][rows].astype(np.float32)
    parts = aim_check.contributions(fights, pack)
    score = float(parts.sum())
    result.more_unusual_than = round(aim_check.share_of_legit_below(score, pack), 1)
    result.score = score
    result.headshot_share = float(data["headshot"][rows].mean())
    seen = fights[:, aim_check.START:]
    result.fights = [
        AimCheckFight(
            tick=int(data["tick"][row]),
            headshot=bool(data["headshot"][row]),
            share=round(100 * float(part.sum()) / score, 1),
            moments=(100 * part / score).round(2).tolist(),
            # Crosshair position seen from the opponent: right and up are positive.
            across=path[:, 2].round(2).tolist(),
            up=path[:, 3].round(2).tolist(),
            fired=(path[:, 4] > 0.5).tolist(),
        )
        for row, part, path in zip(rows, parts, seen)
    ]
    result.fights.sort(key=lambda f: -f.share)
    return result


@router.post("/aim-check", response_model=AimCheckResponse)
def check_aim(file: UploadFile):  # not async: scoring runs in a worker thread
    started = time.perf_counter()
    data = _read_upload(file)
    pack = aim_check.load_pack()
    players = [
        _check_player(str(name), np.flatnonzero(data["player"] == name), data, pack) for name in np.unique(data["player"])
    ]
    players.sort(key=lambda p: (p.score is None, -(p.score or 0), p.player_id))
    logger.info("[aim-check] %d players in %.2fs", len(players), time.perf_counter() - started)
    return AimCheckResponse(
        filename=file.filename,
        fights_needed=aim_check.FIGHTS,
        hit_moment=aim_check.HIT - aim_check.START,
        moments_per_second=32,
        legit_players=len(pack["legit_scores"]),
        legit_headshot_share=float(np.median(pack["legit_headshots"])),
        players=players,
    )
