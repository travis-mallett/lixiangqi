"""Offline initial Elo estimation for a single puzzle or a local export."""

from __future__ import annotations

import argparse
import csv
import json
import shutil
import sys
import tempfile
from dataclasses import asdict
from pathlib import Path

from .estimate import estimate_many
from .replay import DEFAULT_JOBS, inventory


def arguments():
    parser = argparse.ArgumentParser(description=__doc__)
    source = parser.add_mutually_exclusive_group(required=True)
    source.add_argument(
        "--fen", help="Standard Xiangqi FEN, solver to move unless --setup is given"
    )
    source.add_argument("--input", type=Path, help="JSON Lines, one position per line")
    source.add_argument(
        "--inventory", type=Path, help="Exported LiXiangQi puzzle inventory JSON"
    )
    parser.add_argument("--setup", help="One opponent move to play before scoring")
    parser.add_argument(
        "--solution",
        action="append",
        help="Space-separated moves (a1 to i10). Repeat for alternatives.",
    )
    parser.add_argument(
        "--jobs",
        type=int,
        default=DEFAULT_JOBS,
        help="Native replay workers (default up to four)",
    )
    details = parser.add_mutually_exclusive_group()
    details.add_argument(
        "--explain",
        action="store_true",
        help="Write JSON Lines with per-decision evidence",
    )
    details.add_argument(
        "--review",
        action="store_true",
        help="Write a diagnostic CSV with one row per puzzle",
    )
    parser.add_argument(
        "--output", type=Path, help="Create a new file. Defaults to standard output."
    )
    args = parser.parse_args()
    if args.fen is not None and not args.solution:
        parser.error("--fen requires --solution")
    if args.fen is None and (args.solution or args.setup is not None):
        parser.error("--solution and --setup are only for --fen")
    if args.output and args.output.exists():
        parser.error(f"Output already exists at {args.output}")
    return args


def rows(args):
    if args.fen is not None:
        row = {"fen": args.fen, "solutions": args.solution}
        if args.setup is not None:
            row["setup"] = args.setup
        yield row
    elif args.input:
        with args.input.open(encoding="utf-8-sig") as stream:
            for line in stream:
                if line.strip():
                    yield json.loads(line)
    else:
        yield from inventory(json.loads(args.inventory.read_bytes()))


def review(result):
    assessment = result.assessment
    first = assessment.turns[0]
    return {
        "id": result.id,
        "estimatedElo": result.elo,
        "solverMoves": len(assessment.turns),
        "finish": "terminal" if assessment.terminal else "open",
        "paths": assessment.paths,
        "legalFirst": first.legal,
        "acceptedFirst": first.accepted,
        "competingChecks": first.competing_checks,
        "profitableCaptures": first.profitable_captures,
        "firstMove": first.move,
        "givesCheck": first.check,
        "fromCheck": first.in_check,
        "discovered": first.discovered,
        "firstCapture": first.captured,
        "firstReplies": first.replies,
        "firstAlternative": first.strongest_alternative,
        "forced": sum(t.weight == 0 for t in assessment.turns),
        "quietChoices": sum(
            t.weight > 0 and not t.check and not t.captured for t in assessment.turns
        ),
        **{k: round(v, 4) for k, v in assessment.components._asdict().items()},
    }


def run(args, stream):
    writer = csv.writer(stream, lineterminator="\n")
    if not args.explain and not args.review and args.fen is None:
        writer.writerow(["id", "estimatedElo"])
    for index, result in enumerate(estimate_many(rows(args), jobs=args.jobs)):
        if args.explain:
            report = {
                "id": result.id,
                "estimatedElo": result.elo,
                **asdict(result.assessment),
            }
            report["components"] = result.assessment.components._asdict()
            print(json.dumps(report, separators=(",", ":")), file=stream)
        elif args.review:
            data = review(result)
            if index == 0:
                writer.writerow(data.keys())
            writer.writerow(data.values())
        elif args.fen is not None:
            print(result.elo, file=stream)
        else:
            writer.writerow([result.id, result.elo])


def main():
    args = arguments()
    try:
        # A bad late row must not leave a valid-looking partial ratings file.
        with tempfile.SpooledTemporaryFile(
            mode="w+", encoding="utf-8", newline="", max_size=4 << 20
        ) as stream:
            run(args, stream)
            stream.seek(0)
            if args.output:
                with args.output.open("x", encoding="utf-8", newline="") as output:
                    shutil.copyfileobj(stream, output)
            else:
                shutil.copyfileobj(stream, sys.stdout)
    except (ValueError, KeyError, TypeError, OSError, RuntimeError) as error:
        sys.exit(f"Cannot estimate puzzle difficulty. {error}")


if __name__ == "__main__":
    main()
