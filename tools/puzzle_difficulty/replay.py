"""Narrow, offline adapters for the shared Standard Xiangqi move generator."""

from __future__ import annotations

import json
import os
import shutil
import subprocess
import tempfile
from collections.abc import Iterable, Iterator, Mapping
from pathlib import Path
from typing import Any

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
DEFAULT_JOBS = min(4, os.cpu_count() or 1)
Puzzle = Mapping[str, Any]


def _line(value: Any) -> list[str]:
    if isinstance(value, str):
        value = value.split()
    if (
        not isinstance(value, (list, tuple))
        or not value
        or not all(
            isinstance(move, str) and move and not any(c.isspace() for c in move)
            for move in value
        )
    ):
        raise ValueError("Expected a nonempty line of Xiangqi moves")
    return list(value)


def position(puzzle: Puzzle) -> dict:
    """Whitelist only board and moves. The solver goes first after any setup."""
    fen = puzzle.get("fen")
    if not isinstance(fen, str):
        raise TypeError("Missing FEN")
    if ("solution" in puzzle) == ("solutions" in puzzle):
        raise ValueError("Supply exactly one of solution or solutions")
    lines = [puzzle["solution"]] if "solution" in puzzle else puzzle["solutions"]
    if not isinstance(lines, (list, tuple)) or not lines:
        raise ValueError("Expected a nonempty array of solutions")
    result = {
        "fen": " ".join(fen.split()),
        "solutions": [_line(line) for line in lines],
    }
    if "setup" in puzzle:
        setup = _line(puzzle["setup"])
        if len(setup) != 1:
            raise ValueError("Expected a single setup move")
        result["setup"] = setup[0]
    return result


def inventory(data: list | dict) -> Iterator[dict]:
    """Adapt an exported puzzle-inventory.json or its array of puzzle documents."""
    rows = data.get("puzzles") if isinstance(data, dict) else data
    if not isinstance(rows, list):
        raise TypeError("Missing inventory puzzle list")
    for row in rows:
        if row["retired"]:
            continue
        setup, *primary = _line(row["line"])
        solutions = row["playback"]["solutions"]
        if not solutions or primary != _line(solutions[0]):
            raise ValueError(f"{row['_id']} has inconsistent playback and main line")
        yield {
            "id": row["_id"],
            "fen": row["fen"],
            "setup": setup,
            "solutions": solutions,
        }


def _java() -> str:
    local = next((ROOT / ".runtime/jdk-21").glob("*/bin/java.exe"), None)
    java = str(local) if local else shutil.which("java")
    if not java:
        raise RuntimeError(
            "Java 21 required. Install the repository JDK or put java on PATH."
        )
    return java


def replay(
    puzzles: Iterable[Puzzle], jobs: int = DEFAULT_JOBS
) -> Iterator[tuple[str, dict]]:
    """One JVM per batch. Keep input IDs in Python, outside the scoring path."""
    if jobs < 1:
        raise ValueError("jobs must be positive")
    lib = ROOT / "target/universal/stage/lib"
    if not any(lib.glob("org.lichess.xiangqi-*.jar")):
        raise RuntimeError(
            "Missing staged Xiangqi rules. Run the site's sbt stage first."
        )
    with tempfile.TemporaryDirectory(prefix="xiangqi-difficulty-") as scratch:
        request = Path(scratch) / "positions.jsonl"
        ids = []
        seen = set()
        with request.open("w", encoding="utf-8") as stream:
            for index, row in enumerate(puzzles, 1):
                if not isinstance(row, Mapping):
                    raise TypeError(f"Puzzle {index} must be an object")
                key = str(row.get("id", index))
                if not key or key in seen:
                    raise ValueError(f"Empty or duplicate id at puzzle {index}")
                seen.add(key)
                ids.append(key)
                try:
                    data = position(row)
                except (ValueError, TypeError) as error:
                    raise ValueError(f"Puzzle {index} ({key}) - {error}") from error
                stream.write(json.dumps(data, separators=(",", ":")) + "\n")
        if not ids:
            raise ValueError("No puzzles supplied")

        cmd = [
            _java(),
            "-Xmx768m",
            f"-XX:ActiveProcessorCount={jobs}",
            f"-Djava.util.concurrent.ForkJoinPool.common.parallelism={max(1, jobs - 1)}",
            "--class-path",
            str(lib / "*"),
            str(HERE / "Trace.java"),
            str(request),
        ]
        # Drain stdout concurrently with the native rules. A file for stderr avoids a
        # deadlock and preserves diagnostics even if compilation fails before row 1.
        with (
            tempfile.TemporaryFile() as errors,
            subprocess.Popen(
                cmd, stdout=subprocess.PIPE, stderr=errors, encoding="utf-8"
            ) as process,
        ):
            try:
                count = 0
                for line in process.stdout:
                    yield ids[count], json.loads(line)
                    count += 1
                if process.wait():
                    errors.seek(0)
                    raise RuntimeError(
                        errors.read().decode("utf-8", errors="replace").strip()
                    )
                if count != len(ids):
                    raise RuntimeError(
                        f"Expected {len(ids)} native replays, received {count}"
                    )
            finally:
                if process.poll() is None:
                    process.kill()
