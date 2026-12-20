#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-or-later
"""Build offline references from a local copy of the pinned Pikafish release."""

import argparse
import concurrent.futures
import io
import json
import os
from pathlib import Path
import shutil
import subprocess
import tarfile
import tempfile

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]
ENGINE = ROOT / "scripts/pikafish"


def prepare(repository: Path, work: Path, playback: bool) -> Path:
    commit = json.loads((ENGINE / "release.json").read_text())["commit"]
    raw = subprocess.check_output(["git", "archive", commit, "src"], cwd=repository)
    with tarfile.open(fileobj=io.BytesIO(raw)) as tar:
        tar.extractall(work, filter="data")
    src = work / "src"
    if playback:
        subprocess.run(
            ["git", "apply", ENGINE / "mate/puzzle.patch"],
            env={**os.environ, "GIT_CEILING_DIRECTORIES": str(work.parent)},
            cwd=work, check=True,
        )
        for header in (ENGINE / "mate").glob("*.h"):
            shutil.copyfile(header, src / header.name)
        return src
    position = src / "position.cpp"
    original = position.read_text(encoding="utf-8")
    # Use only the position implementation of the unrestricted repetition
    # test. Stock move generation, evaluation, ordering and pruning stay intact.
    # The full minimax verifier does not call the engine search at all.
    subprocess.run(
        ["git", "apply", "--include=src/position.h", "--include=src/position.cpp",
         ENGINE / "mate/puzzle.patch"],
        env={**os.environ, "GIT_CEILING_DIRECTORIES": str(work.parent)},
        cwd=work, check=True,
    )
    patched = position.read_text(encoding="utf-8")
    start = patched.index("bool Position::puzzle_cycle(")
    end = patched.index("\n}", start) + 2
    anchor = original.index("bool Position::rule_judge(")
    position.write_text(original[:anchor] + patched[start:end] + "\n\n" + original[anchor:],
                        encoding="utf-8")
    search = src / "search.cpp"
    source = search.read_text(encoding="utf-8")
    for indent, statement in (
        ("        ", "return result == VALUE_DRAW ? value_draw(nodes) : result;"),
        ("    ", "return result;"),
    ):
        old = f"if (pos.rule_judge(result, ss->ply))\n{indent}    {statement}"
        if source.count(old) != 1:
            raise ValueError(f"Review the reference rule hook in {search}")
        source = source.replace(old, f"if (pos.puzzle_cycle(ss->ply))\n{indent}    return VALUE_DRAW;")
    search.write_text(source, encoding="utf-8")
    return src


def instrument(search: Path, capture=False):
    source = search.read_text(encoding="utf-8")
    start = "void Search::Worker::start_searching() {"
    best = "                bestMove = move;"
    finish = "    main_manager()->updates.onBestmove(bestmove, ponder);"
    if source.count(start) != 1 or source.count(best) != 2 or source.count(finish) != 1:
        raise ValueError("Review the single-threaded reference tracing points")
    source = source.replace(start, start + """
    if (threads.size() != 1) std::abort();
    Audit::attacker = ~rootPos.side_to_move();
    Audit::choices.clear();""")
    source = source.replace(best, best + """
                Audit::record(pos, ss->ply, move, value);""")
    if capture:
        # Save choices made inside the short check extension as well. The
        # exporter produces proposals. Only independent full replay labels them.
        header = search.parent / "puzzle_search.h"
        code = header.read_text(encoding="utf-8")
        anchor = "if (won && Attack) return true;"
        if code.count(anchor) != 1:
            raise ValueError("review the check extension hook")
        header.write_text(code.replace(anchor, """if (won && Attack) {
            Audit::remember(pos, m, int(line.size()));
            return true;
        }"""), encoding="utf-8")
    else:
        source = source.replace(finish, """
    if (is_loss(rootMoves[0].score))
        Audit::Strategy().emit(rootPos, limits.mate ? limits.mate : 48);
""" + finish)
    search.write_text('#include "Strategy.h"\n' + source, encoding="utf-8")


def instrument_escapes(header: Path):
    code = header.read_text(encoding="utf-8")
    changes = [
        ("namespace Stockfish::Puzzle {",
         "namespace Stockfish { void collectEscape(const Position&, Move, int); }\n"
         "namespace Stockfish::Puzzle {"),
        ("void record(const Position& p, int d, int q, Move m) {",
         "void record(const Position& p, int d, int q, Move m) {\n"
         "        collectEscape(p, m, std::min(d, q));"),
        ("pos.undo_move(defense);\n        return forced;",
         "pos.undo_move(defense);\n"
         "        if (forced) collectEscape(pos, defense, turns);\n"
         "        return forced;"),
    ]
    for anchor, replacement in changes:
        if code.count(anchor) != 1:
            raise ValueError(f"Review escape trace insertion at {anchor!r} in {header}")
        code = code.replace(anchor, replacement)
    header.write_text(code, encoding="utf-8", newline="\n")


def instrument_clock(src: Path):
    # Uniform speed sensitivity for a warmed single-worker offline UCI.
    # This is deliberately absent from the production patch. Timeouts,
    # helper handoffs and reporting margins all keep their original sizes.
    header = src / "misc.h"
    code = header.read_text(encoding="utf-8")
    clock = """inline TimePoint now() {
    return std::chrono::duration_cast<std::chrono::milliseconds>(
             std::chrono::steady_clock::now().time_since_epoch())
      .count();
}"""
    if code.count(clock) != 1:
        raise ValueError("review the offline time source")
    probe = """inline TimePoint now() {
    static const int speed = [] {
        const auto* text = std::getenv("LXQ_STUDY_SPEED");
        if (!text) return 1000;
        char* end;
        const long n = std::strtol(text, &end, 10);
        if (*end || n <= 0 || n > 1000) std::abort();
        return int(n);
    }();
    return std::chrono::duration_cast<std::chrono::microseconds>(
             std::chrono::steady_clock::now().time_since_epoch())
      .count() / speed;
}"""
    header.write_text("#include <cstdlib>\n" + code.replace(clock, probe), encoding="utf-8")
    main = src / "main.cpp"
    code = main.read_text(encoding="utf-8")
    anchor = "std::cout << engine_info() << std::endl;"
    if code.count(anchor) != 1:
        raise ValueError("review the study banner")
    tag = 'std::cout << "LXQ_STUDY_SPEED " << (std::getenv("LXQ_STUDY_SPEED") ? std::getenv("LXQ_STUDY_SPEED") : "1000") << std::endl;'
    main.write_text(code.replace(anchor, anchor + "\n    " + tag), encoding="utf-8")

def log_iterations(src: Path):
    search = src / "search.cpp"
    code = search.read_text(encoding="utf-8")
    gate = "&& (!limits.puzzleTurns || now() >= nextProgress))"
    if code.count(gate) != 1:
        raise ValueError("review the progress throttle")
    search.write_text(code.replace(gate, ")"), encoding="utf-8")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--repo", type=Path, required=True, help="Local upstream Pikafish Git repository")
    parser.add_argument("--compiler", default="clang++")
    parser.add_argument("--avx2", action="store_true", help="For x86-64-v3 CPUs with BMI2")
    parser.add_argument("--certificates", action="store_true",
                        help="Also build an escape policy writer and independent checker")
    parser.add_argument("--fortress", action="store_true",
                        help="Build the offline invariant generator and independent closure checker")
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--strategies", action="store_true",
                      help="Also export a single-worker reference that reports complete strategies")
    mode.add_argument("--moves", type=Path,
                      help="Build the playback move checker only and run it on a referee TSV")
    mode.add_argument("--playback", action="store_true",
                      help="Build the native production UCI and single-worker proof probes")
    mode.add_argument("--clock-probe", action="store_true",
                      help="Offline one-worker time sensitivity study only")
    mode.add_argument("--trajectory", action="store_true",
                      help="Build the iteration logger and objective-specific strategy exporter")
    parser.add_argument("--jobs", type=int, choices=range(1, 17), default=3)
    parser.add_argument("--output", type=Path, default=ROOT / ".tools/mate-quality/reference-bin")
    args = parser.parse_args()
    dest = args.output.resolve()
    dest.mkdir(parents=True, exist_ok=True)
    cc = str(Path(args.compiler).resolve()) if Path(args.compiler).is_file() else args.compiler
    flags = ["-std=c++17", "-include", "iterator", "-O3", "-DNDEBUG", "-DIS_64BIT",
             "-DZSTD_DISABLE_ASM", "-pthread", "-I.", "-I" + str(HERE)]
    if args.avx2:
        flags += ["-march=x86-64-v3", "-DUSE_POPCNT", "-DUSE_SSE2", "-DUSE_SSSE3",
                  "-DUSE_SSE41", "-DUSE_AVX2", "-DUSE_PEXT"]
    if os.name == "nt":
        flags += ["-static", "-Wno-unused-command-line-argument"]
    offline = args.clock_probe or args.trajectory
    if (args.certificates or args.fortress) and (args.moves or args.playback or offline):
        parser.error("Build independent references separately from playback probes")

    def build(tmp, playback):
        src = prepare(args.repo.resolve(), Path(tmp), playback)
        if args.clock_probe:
            instrument_clock(src)
        if args.trajectory:
            log_iterations(src)
        if playback and args.certificates:
            instrument_escapes(src / "puzzle_solver.h")
        files = sorted(p for p in src.rglob("*.cpp")
                       if "universal" not in p.parts and p.name != "main.cpp")

        def compile_file(path: Path) -> Path:
            obj = Path(tmp) / ("-".join(path.relative_to(src).parts) + ".o")
            print("Compiling", path.name, flush=True)
            subprocess.run([cc, *flags, "-c", path, "-o", obj], cwd=src, check=True)
            return obj

        with concurrent.futures.ThreadPoolExecutor(args.jobs) as pool:
            objects = list(pool.map(compile_file, files))
        link = ["-Wl,--stack,16777216"] if os.name == "nt" else []
        if offline:
            name = "clock" if args.clock_probe else "trajectory"
            exe = dest / (name + (".exe" if os.name == "nt" else ""))
            subprocess.run([cc, *flags, *objects, src / "main.cpp", *link, "-o", exe], cwd=src, check=True)
            print("Built", exe, flush=True)
            if args.trajectory:
                search = src / "search.cpp"
                instrument(search, capture=True)
                objects[files.index(search)] = compile_file(search)
                exe = dest / ("capture.exe" if os.name == "nt" else "capture")
                subprocess.run([cc, *flags, *objects, HERE / "Capture.cpp", *link, "-o", exe],
                               cwd=src, check=True)
                print("Built", exe, flush=True)
            return
        if args.playback:
            for name, entry in [("playback", src / "main.cpp"), ("proof-probe", HERE / "SingleProof.cpp")]:
                exe = dest / (name + (".exe" if os.name == "nt" else ""))
                subprocess.run([cc, *flags, *objects, entry, *link, "-o", exe], cwd=src, check=True)
                print("Built", exe, flush=True)
            return
        if args.certificates:
            name = "escape-export" if playback else "escape-check"
            defines = ["-DLXQ_EXPORT_POLICY"] if playback else []
            exe = dest / (name + (".exe" if os.name == "nt" else ""))
            subprocess.run([cc, *flags, *defines, *objects, HERE / "EscapeCertificate.cpp",
                            *link, "-o", exe], cwd=src, check=True)
            print("Built", exe, flush=True)
            if playback:
                return
        if args.moves:
            for name, entry in [("moves", "MoveChecks.cpp"), ("last-turn", "LastTurnChecks.cpp")]:
                exe = dest / (name + (".exe" if os.name == "nt" else ""))
                subprocess.run([cc, *flags, *objects, HERE / entry, *link, "-o", exe],
                               cwd=src, check=True)
                subprocess.run([exe, args.moves], check=True)
            return
        for name, entry in [("control", src / "main.cpp"), ("full", HERE / "ShortMate.cpp"),
                            ("escape", HERE / "Escape.cpp"),
                            ("defenses", HERE / "DefenseReference.cpp"),
                            ("defense-features", HERE / "DefenseFeatures.cpp")]:
            exe = dest / (name + (".exe" if os.name == "nt" else ""))
            subprocess.run([cc, *flags, *objects, entry, *link, "-o", exe], cwd=src, check=True)
            print("Built", exe, flush=True)

        if args.fortress:
            for name, entry, inputs in [("fortress", "Fortress.cpp", []),
                                        ("fortress-verifier", "FortressVerifier.cpp", objects),
                                        ("distance-verifier", "DistanceVerifier.cpp", objects),
                                        ("distance-lookup", "DistanceLookup.cpp", objects),
                                        ("distance-pairs", "DistancePairs.cpp", objects)]:
                exe = dest / (name + (".exe" if os.name == "nt" else ""))
                subprocess.run([cc, *flags, "-I" + str(ENGINE / "mate"), *inputs, HERE / entry,
                                *link, "-o", exe], cwd=src, check=True)
                print("Built", exe, flush=True)

        if args.strategies:
            exe = dest / ("strategy-check.exe" if os.name == "nt" else "strategy-check")
            subprocess.run([cc, *flags, *objects, HERE / "StrategyVerifier.cpp", *link, "-o", exe],
                           cwd=src, check=True)
            print("Built", exe, flush=True)
            search = src / "search.cpp"
            instrument(search)
            instrumented = compile_file(search)
            assert instrumented == objects[files.index(search)]
            exe = dest / ("strategy.exe" if os.name == "nt" else "strategy")
            subprocess.run([cc, *flags, *objects, src / "main.cpp", *link, "-o", exe],
                           cwd=src, check=True)
            print("Built", exe, flush=True)

        # Only after linking both independent references, check the compact
        # tables of the production engine against the direct generators.
        subprocess.run(
            ["git", "apply", "--include=src/attacks.h", "--include=src/attacks.cpp",
             ENGINE / "mate/puzzle.patch"],
            env={**os.environ, "GIT_CEILING_DIRECTORIES": str(dest)},
            cwd=tmp, check=True,
        )
        probe = Path(tmp) / ("check-attacks.exe" if os.name == "nt" else "check-attacks")
        subprocess.run([cc, *flags, HERE / "AttackTables.cpp", src / "attacks.cpp", "-o", probe],
                       cwd=src, check=True)
        subprocess.run([probe], check=True)


    with tempfile.TemporaryDirectory(dir=dest) as tmp:
        build(tmp, bool(args.moves or args.playback or offline))
    if args.certificates:
        with tempfile.TemporaryDirectory(dir=dest) as tmp:
            build(tmp, True)


if __name__ == "__main__":
    main()
