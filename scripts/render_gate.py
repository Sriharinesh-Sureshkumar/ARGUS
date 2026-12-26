"""Run the API image under Render's free-tier limits and exercise it.

Used by the render-image job in CI. Needs Docker and an already built
image; standard library only.

    python scripts/render_gate.py <image>
"""

import json
import subprocess
import sys
import time
import urllib.request
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent
NAME = "argus-gate"
BASE = "http://localhost:10000/api/v1"
STARTUP_LIMIT_S = 900
REPORT: list[str] = []


def report(line: str) -> None:
    print(line, flush=True)
    REPORT.append(line.strip())


def docker(*args: str) -> str:
    return subprocess.run(["docker", *args], capture_output=True, text=True, check=True).stdout.strip()


def call(path: str, data: bytes | None = None, headers: dict | None = None):
    started = time.perf_counter()
    request = urllib.request.Request(BASE + path, data=data, headers=headers or {})
    with urllib.request.urlopen(request, timeout=600) as response:
        body = json.load(response)
    report(f"  {path.split('?')[0]:32s} {time.perf_counter() - started:7.1f} s")
    return body


def upload(csv_path: Path, path: str = "/analyze"):
    boundary = "argus-gate-boundary"
    data = (
        f"--{boundary}\r\nContent-Disposition: form-data; name=\"file\"; "
        f"filename=\"{csv_path.name}\"\r\nContent-Type: text/csv\r\n\r\n"
    ).encode() + csv_path.read_bytes() + f"\r\n--{boundary}--\r\n".encode()
    return call(path, data, {"Content-Type": f"multipart/form-data; boundary={boundary}"})


def memory_report() -> None:
    peak = int(docker("exec", NAME, "cat", "/sys/fs/cgroup/memory.peak"))
    stat = dict(line.split() for line in docker("exec", NAME, "cat", "/sys/fs/cgroup/memory.stat").splitlines())
    report(f"  memory: peak {peak / 2**20:.0f} MB, process memory now {int(stat['anon']) / 2**20:.0f} MB, limit 512 MB")


def wait_for_health() -> float:
    started = time.perf_counter()
    while time.perf_counter() - started < STARTUP_LIMIT_S:
        if docker("inspect", "-f", "{{.State.Running}}", NAME) != "true":
            raise SystemExit("container stopped during startup")
        try:
            with urllib.request.urlopen(BASE + "/health", timeout=5) as response:
                if json.load(response)["status"] == "ok":
                    return time.perf_counter() - started
        except OSError:
            pass
        time.sleep(2)
    raise SystemExit(f"not healthy after {STARTUP_LIMIT_S} s")


def run_checks() -> None:
    report(f"  startup until healthy {wait_for_health():.1f} s")
    memory_report()

    analysis = upload(REPO_ROOT / "backend" / "tests" / "fixtures" / "test_8_players.csv")
    players = analysis["players"]
    assert len(players) == 8, len(players)
    assert all(0.0 <= p["ensemble_score"] <= 1.0 for p in players)

    analysis_id = analysis["analysis_id"]
    for player in players[:3]:
        detail = call(f"/player/{player['player_id']}?analysis_id={analysis_id}")
        assert len(detail["shap_values"]) == 11

    assert len(call(f"/clusters?analysis_id={analysis_id}")["players"]) == 8
    call("/history")
    upload(REPO_ROOT / "sample_data" / "demo_players.csv")
    checked = upload(REPO_ROOT / "frontend" / "public" / "example_match.npz", "/aim-check")
    assert all(p["more_unusual_than"] is not None for p in checked["players"])
    memory_report()


def main() -> None:
    image = sys.argv[1]
    docker("run", "-d", "--name", NAME, "--memory=512m", "--memory-swap=512m", "--cpus=0.1",
           "-p", "10000:10000", image)
    try:
        run_checks()
        report("RESULT: passed")
    except BaseException as error:
        report(f"RESULT: failed: {type(error).__name__}: {error}")
        raise
    finally:
        report("out-of-memory killed: " + docker("inspect", "-f", "{{.State.OOMKilled}}", NAME))
        logs = subprocess.run(["docker", "logs", "--tail", "40", NAME], capture_output=True, text=True)
        print(logs.stdout + logs.stderr)
        # A run annotation is readable without signing in; the job log is not.
        print("::notice title=Render gate::" + "%0A".join(REPORT), flush=True)


if __name__ == "__main__":
    main()
