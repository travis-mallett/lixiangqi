#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-or-later
"""Bind independent evidence to exact played positions, retaining unknown cases."""

import argparse
from collections import Counter
import json
from pathlib import Path
import re

from defenses import check
from forecast import identity, read_cases, MOVE


def unique(records):
    seen = {}
    for item in records:
        if item["id"] in seen:
            raise ValueError("duplicate " + item["id"])
        seen[item["id"]] = item
    return seen


def site(moves):
    return " ".join(re.sub(r"\d", lambda m: str(int(m[0]) + 1), move) for move in moves)


def tab(path):
    with path.open(encoding="utf-8-sig") as f:
        for line in f:
            yield line.rstrip("\r\n").split("\t")


class Evidence:
    def __init__(self, cases):
        self.cases = unique(cases)
        self.results = {}
        for k, c in self.cases.items():
            if not 1 <= c["remaining"] <= 48:
                raise ValueError("unsupported horizon at " + k)
            self.results[k] = dict(id=k, hash=identity(c), remaining=c["remaining"], status="unknown",
                                   lower=1, upper=None, defenses={}, evidence=[])

    def add(self, k, status, source, defense=None, distance=None, minimum=False):
        record = self.results[k]
        c = self.cases[k]
        if status not in ("win", "loss") or record["status"] not in ("unknown", status):
            raise ValueError("contradictory labels at " + k)
        if status == "win":
            if not distance or distance < record["lower"] or distance > record["remaining"]:
                raise ValueError("invalid mate length at " + k)
            record["upper"] = min(record["upper"] or distance, distance)
            if minimum:
                if distance != record["upper"]:
                    raise ValueError("inconsistent minimum at " + k)
                record["lower"] = distance
        else:
            if not defense or not MOVE.fullmatch(defense) or (
                    "legal" in c and site([defense]) not in c["legal"]):
                raise ValueError("illegal witness at " + k)
            if record["defenses"].get(defense, -1) > 0:
                raise ValueError("contradictory response at " + k)
            record["defenses"][defense] = 0
            record["lower"] = record["remaining"] + 1
        record["status"] = status
        if source not in record["evidence"]:
            record["evidence"].append(source)

    def responses(self, path):
        probes = unique(read_cases(path))
        if probes.keys() != self.cases.keys():
            raise ValueError("incomplete response pass")
        for k, r in probes.items():
            check(self.cases[k], r, True)
            for d, value in r["defenses"].items():
                if value == 0:
                    self.add(k, "loss", "responses", d)
                elif value > 0:
                    data = self.results[k]["defenses"]
                    if data.get(d) == 0:
                        raise ValueError("conflicting outcome after " + k + " " + d)
                    data[d] = min(value, data.get(d, value))
            if r["status"] == "win":
                self.add(k, "win", "responses", distance=max(r["defenses"].values()))

    def exhaustive(self, inputs, path):
        source = unique(read_cases(inputs))
        for k, r in unique(read_cases(path)).items():
            if k not in self.cases:
                continue
            c = self.cases[k]
            if identity(source[k]) != identity(c):
                raise ValueError("minimax input mismatch at " + k)
            if "shorter" in r:
                raise ValueError("changed allowance at " + k)
            pv = r["pv"]
            status = r["status"]
            if "survived" in r:
                h, move = r["survived"], r["witness"]
                if (type(h) is not int or not 0 <= h <= c["remaining"]
                        or (move != "" if h == 0 else not MOVE.fullmatch(move))
                        or (h and "legal" in c and site([move]) not in c["legal"])
                        or (status == "unknown" and h == c["remaining"])
                        or (status == "loss" and (h != c["remaining"] or pv != [move]))
                        or (status == "win" and len(pv) != 2 * (h + 1))):
                    raise ValueError("invalid survival bound at " + k)
                result = self.results[k]
                if result["upper"] is not None and result["upper"] <= h:
                    raise ValueError("inconsistent survival bound at " + k)
                result["lower"] = max(result["lower"], h + 1)
            if status == "loss" and len(pv) == 1:
                self.add(k, status, "minimax", pv[0])
            elif status == "win" and pv and not len(pv) % 2:
                self.add(k, status, "minimax", distance=len(pv) // 2, minimum=True)
            elif status != "unknown" or pv:
                raise ValueError("bad minimax result at " + k)

    def distances(self, path):
        # The offline Bellman audit must have checked all legal boards on
        # both turns before using this file. Zero encodes infinite distance.
        probes = unique(read_cases(path))
        if probes.keys() != self.cases.keys():
            raise ValueError("incomplete distance pass")
        for k, row in probes.items():
            c = self.cases[k]
            replies, ranks = row["replies"], row["distances"]
            if (identity(row) != identity(c) or not 0 < replies or len(ranks) > replies
                    or ("legal" in c and replies != len(c["legal"]))):
                raise ValueError("incompatible rank table input at " + k)
            covered = len(ranks) == replies
            for d, n in ranks.items():
                if (not MOVE.fullmatch(d) or type(n) is not int or not 0 <= n < 256
                        or ("legal" in c and site([d]) not in c["legal"])):
                    raise ValueError("bad distance at " + k)
                if n == 0 or n > c["remaining"]:
                    covered = False
                    self.add(k, "loss", "distances", d)
                else:
                    data = self.results[k]["defenses"]
                    if data.get(d, n) < n:
                        raise ValueError("conflicting distance at " + k + " " + d)
                    data[d] = n
            if covered:
                self.add(k, "win", "distances", distance=max(ranks.values()), minimum=True)

    def strategies(self, strategy):
        # Each emitted row is checked by PlaybackVerifier with all legal
        # defenses. A reference search reporting a mate is not evidence.
        checks = strategy.with_suffix(".checked.tsv")
        for line, checked in zip(tab(strategy), tab(checks), strict=True):
            self.checked_strategy(line, checked)

    @staticmethod
    def validate_strategy(line, checked):
        k, fen, prefix, r, d, size, trace = line
        if (checked[:3] != [k, d, size] or len(checked) != 5 or int(checked[4]) < 1
                or not 0 < int(d) <= int(r) <= 48 or int(size) <= 0
                or not re.fullmatch(r"([a-i]\d[a-i]\d)+", trace)):
            raise ValueError("unchecked or invalid strategy at " + k)

    def checked_strategy(self, line, checked, strict=False):
        self.validate_strategy(line, checked)
        k, fen, prefix, r, d, size, trace = line
        c = self.cases.get(k)
        # Historical comparison files also cover other submissions.
        if (c and fen == c["fen"] and prefix == site(c["moves"])
                and (int(r) == c["remaining"] or (not strict and 0 < int(r) < c["remaining"]))):
            # A strategy verified against every reply under a *shorter*
            # clock also fits. This direction never transfers an escape.
            source = "strategy" if int(r) == c["remaining"] else "shorter-strategy"
            self.add(k, "win", source, distance=int(d))
        elif strict:
            raise ValueError("wrong strategy input at " + k)

    def audit(self, base, counter=False):
        """Consume referee evidence from verify/check_attacks.py, including the root replay."""
        submitted = tab(Path(str(base) + ".java.tsv"))
        verified = tab(Path(str(base) + ".checked.tsv"))
        paired = zip(submitted, verified, strict=True)
        results = unique(read_cases(Path(str(base) + ".evidence.jsonl")))
        for k, result in results.items():
            c = self.cases[k]
            line, checked = next(paired)
            moves = result["moves"]
            if (counter != result.get("counter", False) or result["hash"] != identity(result)
                    or (moves[:-1] != c["moves"] if counter else identity(result) != identity(c))
                    or result["fen"] != c["fen"]
                    or line != [k, c["fen"], site(moves), str(result["remaining"]), ""] or len(checked) != 4
                    or checked[0] != k or checked[3] != "0" or not checked[2]
                    or (not counter and "legal" in c and sorted(c["legal"]) != sorted(checked[2].split()))):
                raise ValueError("wrong audit input at " + k)
            if result["status"] == "unknown":
                continue
            if result["status"] != "win":
                raise ValueError("an attack audit cannot establish an escape")
            line, checked = next(paired)
            if (line[:4] != [k, c["fen"], site(moves), str(result["remaining"])]
                    or int(line[4]) != result["upper"] or int(line[5]) != result["boards"]):
                raise ValueError("different audited strategy at " + k)
            if counter:
                # Winning after the specified reply precludes a forced
                # attack against that reply at *any* finite allowance.
                self.validate_strategy(line, checked)
                self.add(k, "loss", "countermate", moves[-1])
            else:
                self.checked_strategy(line, checked, strict=True)
        if next(paired, None) is not None:
            raise ValueError("unexpected attack strategy after last result")

    def escapes(self, path):
        for r in read_cases(path):
            k = r["id"]
            if identity(r) != identity(self.cases[k]):
                raise ValueError("escape identity mismatch at " + k)
            if r["defense"]:
                if r["proposal"] and r["defense"] != r["proposal"]:
                    raise ValueError("wrong proposed response at " + k)
                self.add(k, "loss", "survival", r["defense"])

    def cycles(self, source):
        # A checking reply that forces terminal victory or indefinite
        # repetition survives any finite allowance in unrestricted play.
        seen = set()
        for line, checked in zip(tab(source), tab(source.with_suffix(".checked.tsv")), strict=True):
            k, fen, prefix, tag = line
            c = self.cases[k]
            if (k in seen or tag != "cycle" or checked[0] != k or len(checked) != 3
                    or fen != c["fen"] or prefix != site(c["moves"])):
                raise ValueError("unmatched cycle at " + k)
            seen.add(k)
            if checked[2] != "?":
                move = re.sub(r"\d+", lambda m: str(int(m[0]) - 1), checked[2])
                self.add(k, "loss", "cycle", move)

    def certificates(self, folder):
        files = [folder / name for name in ("cases.tsv", "certificates.tsv", "checked.tsv")]
        for (k, fen, moves, r, d), cert, checked in zip(*map(tab, files), strict=True):
            c = self.cases[k]
            roots = [c]
            if isinstance(c.get("source"), dict):
                roots.append(c["source"])
            if (not any(fen == x["fen"] and moves == " ".join(x["moves"]) for x in roots)
                    or int(r) != c["remaining"] or cert[0] != k or len(cert) != 4 or len(checked) != 8
                    or checked[0] != k or checked[2:4] != [d, r]):
                raise ValueError("wrong defense certificate at " + k)
            if checked[1] == "unknown" and cert[1] == "unknown":
                continue
            if checked[1] != "proved" or not cert[3].startswith(d) or int(checked[4]) < 1:
                raise ValueError("unchecked defense at " + k)
            self.add(k, "loss", "replay", d)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--corpus", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--responses", type=Path, action="append", default=[])
    parser.add_argument("--distances", type=Path, action="append", default=[])
    parser.add_argument("--exhaustive", type=Path, nargs=2, action="append", default=[])
    parser.add_argument("--strategies", type=Path, action="append", default=[])
    parser.add_argument("--audit", type=Path, action="append", default=[])
    parser.add_argument("--counter", type=Path, action="append", default=[])
    parser.add_argument("--escapes", type=Path, action="append", default=[])
    parser.add_argument("--cycles", type=Path, action="append", default=[])
    parser.add_argument("--certificates", type=Path, action="append", default=[])
    a = parser.parse_args()
    evidence = Evidence(read_cases(a.corpus))
    for file in a.responses:
        evidence.responses(file)
    for file in a.distances:
        evidence.distances(file)
    for source, path in a.exhaustive:
        evidence.exhaustive(source, path)
    for file in a.strategies:
        evidence.strategies(file)
    for file in a.audit:
        evidence.audit(file)
    for file in a.counter:
        evidence.audit(file, counter=True)
    for file in a.escapes:
        evidence.escapes(file)
    for file in a.cycles:
        evidence.cycles(file)
    for folder in a.certificates:
        evidence.certificates(folder)
    print(Counter(r["status"] for r in evidence.results.values()))
    with a.output.open("x", encoding="utf-8", newline="\n") as out:
        for r in evidence.results.values():
            print(json.dumps(r, separators=(",", ":")), file=out)


if __name__ == "__main__":
    main()
