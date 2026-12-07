"""Exercise the installed Dutch engine with the site's TRF layout and scoring."""
import argparse
from pathlib import Path
import subprocess
import tempfile


def verify(engine: Path, count: int, rounds: int):
    points = {i: 0.0 for i in range(1, count + 1)}
    history = {i: "" for i in points}
    opponents = set()
    byes = set()
    with tempfile.TemporaryDirectory(prefix="Swiss test ") as directory:
        trf = Path(directory) / "event.trf"
        for _ in range(rounds):
            lines = [f"XXR {rounds}", "XXC white1", "XXP 1 4"]
            for i, score in points.items():
                name = f"001 {i:4}       player{i}"
                lines.append(f"{name:48}{2000-i:4}{score:32.1f}{history[i]}")
            trf.write_text("\n".join(lines), encoding="ascii")
            result = subprocess.run(
                [engine.resolve(), "--dutch", trf, "-p"], check=True,
                capture_output=True, text=True, timeout=7,
            )
            header, *pairs = result.stdout.splitlines()
            assert int(header) == len(pairs) == (count + 1) // 2
            remaining = set(points)
            for line in pairs:
                red, black = map(int, line.split())
                remaining.remove(red)
                points[red] += 1
                if not black:
                    assert red not in byes
                    byes.add(red)
                    history[red] += " " * 14 + "U" if not history[red] else " " * 9 + "U"
                    continue
                remaining.remove(black)
                pair = tuple(sorted((red, black)))
                assert pair != (1, 4) and pair not in opponents
                opponents.add(pair)
                for player, rival, side, score in [(red, black, "w", 1), (black, red, "b", 0)]:
                    width = 6 if history[player] else 11
                    history[player] += f"{rival:{width}} {side} {score}"
            assert not remaining
        print(f"{count} entrants, {rounds} rounds, {len(opponents)} unique games, {len(byes)} byes")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("engine", type=Path)
    args = parser.parse_args()
    verify(args.engine, 5, 3)
    verify(args.engine, 6, 3)
    verify(args.engine, 250, 7)
