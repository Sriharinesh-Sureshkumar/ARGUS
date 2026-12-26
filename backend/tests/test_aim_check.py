"""POST /aim-check: agreement with PyTorch, the breakdown, and bad files."""

import io
import json
import zipfile
from pathlib import Path

import numpy as np
import pytest

from conftest import FIXTURES_DIR, assert_plain_language
from core import aim_check

EXAMPLE = Path(__file__).resolve().parents[2] / "frontend" / "public" / "example_match.npz"


def _example():
    with np.load(EXAMPLE) as saved:
        return {k: saved[k] for k in saved.files}


def _post(client, data, name="match.npz"):
    if isinstance(data, dict):
        buffer = io.BytesIO()
        np.savez(buffer, **data)
        data = buffer.getvalue()
    return client.post("/api/v1/aim-check", files={"file": (name, data, "application/octet-stream")})


def test_numpy_scores_match_pytorch():
    data, pack = _example(), aim_check.load_pack()
    expected = json.loads((FIXTURES_DIR / "aim_check_expected.json").read_text())
    assert len(expected) == 10
    for player, score in expected.items():
        fights = data["fights"][data["player"] == player][: aim_check.FIGHTS]
        assert aim_check.contributions(fights, pack).sum() == pytest.approx(score, rel=1e-3)


def test_example_match(client):
    body = _post(client, EXAMPLE.read_bytes()).json()
    scores = [p["score"] for p in body["players"]]
    assert len(scores) == 10 and scores == sorted(scores, reverse=True)
    for player in body["players"]:
        assert 0 <= player["more_unusual_than"] < 100
        assert len(player["fights"]) == body["fights_needed"]
        assert sum(f["share"] for f in player["fights"]) == pytest.approx(100, abs=0.5)
        for fight in player["fights"]:
            assert sum(fight["moments"]) == pytest.approx(fight["share"], abs=0.5)
            assert fight["fired"][body["hit_moment"]]


def test_player_with_too_few_fights_is_not_scored(client):
    data = {k: v[:6].copy() for k, v in _example().items()}
    data["player"] = np.array(["many"] * 5 + ["few"])
    players = {p["player_id"]: p for p in _post(client, data).json()["players"]}
    assert players["many"]["more_unusual_than"] is not None
    assert players["few"]["more_unusual_than"] is None and players["few"]["fights"] == []


def _changed(**changes):
    return {**_example(), **changes}


@pytest.mark.parametrize("make", [
    lambda: b"not a zip file",
    lambda: b"",
    lambda: {k: v for k, v in _example().items() if k != "tick"},
    lambda: _changed(fights=_example()["fights"][:, :100]),
    lambda: _changed(fights=np.full_like(_example()["fights"], np.nan)),
    lambda: _changed(fights=_example()["fights"] + 1000),
    lambda: _changed(player=_example()["player"][:-1]),
    lambda: _changed(player=np.array([{"a": 1}] * 168, dtype=object)),
    lambda: _changed(player=np.array([" "] * 168)),
    lambda: _changed(player=np.array(["x" * 65] * 168)),
    lambda: _changed(player=np.array([f"p{i}" for i in range(168)])),
    lambda: {k: v[:0] for k, v in _example().items()},
])
def test_bad_files_are_rejected(client, make):
    response = _post(client, make())
    assert response.status_code == 422
    assert response.json()["detail"]["code"] == "unreadable_tick_file"
    assert_plain_language(response.json()["detail"]["message"])


def test_header_claiming_a_huge_array_is_rejected(client):
    header = io.BytesIO()
    np.lib.format.write_array_header_1_0(header, {"descr": "<f4", "fortran_order": False, "shape": (10**9, 192, 5)})
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w") as archive:
        archive.writestr("fights.npy", header.getvalue())
    assert _post(client, buffer.getvalue()).status_code == 422


def test_wrong_extension_and_oversize(client, monkeypatch):
    assert _post(client, b"x", "match.dem").json()["detail"]["code"] == "wrong_file_type"
    monkeypatch.setattr("api.routes.aim_check.MAX_UPLOAD_BYTES", 10)
    assert _post(client, EXAMPLE.read_bytes()).status_code == 413
