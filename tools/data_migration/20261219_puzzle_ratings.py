"""Writer-gated puzzle rating replay. See 20261219_puzzle_ratings.md."""

import argparse
import collections
import datetime as dt
import hashlib
import json
import sqlite3
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
MARKER = "puzzle_ratings_2470_v1"


def check(condition, message):
    if not condition:
        raise ValueError(message)


def fingerprint(puzzle):
    # Only identity and the inputs to the estimator. No rating or game result.
    inputs = [puzzle[k] for k in ("fen", "line", "playback")]
    return hashlib.sha256(json.dumps(inputs, sort_keys=True).encode()).hexdigest()


def seed(elo):
    check(0 <= elo <= 3000, "Out-of-range estimator output")
    return round(2470 * (elo / 3000) ** 1.25)


def prepare(catalog, output):
    from tools.puzzle_difficulty.estimate import estimate_many
    from tools.puzzle_difficulty.replay import inventory

    cache = {}
    version = hashlib.sha256()
    source = ROOT.parent / "puzzle_difficulty"
    jars = sorted(
        (ROOT.parents[1] / "target/universal/stage/lib").glob(
            "org.lichess.xiangqi-*.jar"
        )
    )
    check(len(jars) == 1, "Expected one staged Xiangqi rules jar")
    for file in [
        Path(__file__),
        *jars,
        source / "Trace.java",
        *sorted(source.glob("*.py")),
    ]:
        version.update(file.read_bytes())
    cache_path = catalog.parent / ("seed-cache-" + version.hexdigest() + ".json")
    if cache_path.exists():
        cache = json.loads(cache_path.read_text())
    pending = []
    rows = {}
    with sqlite3.connect(catalog.resolve().as_uri() + "?mode=ro", uri=True) as db:
        for (doc,) in db.execute("SELECT document FROM catalog_puzzles ORDER BY id"):
            puzzle = json.loads(doc)
            if puzzle["retired"] and not puzzle.get("playback"):
                continue
            key = puzzle["_id"]
            digest = fingerprint(puzzle)
            if key in cache and cache[key][0] == digest:
                rows[key] = cache[key]
            else:
                rows[key] = [digest, None]
                pending.append(dict(puzzle, retired=False))
    if pending:
        for result in estimate_many(inventory(pending)):
            rows[result.id][1] = seed(result.elo)
    check(
        rows and all(0 <= v <= 2470 for _, v in rows.values()), "Invalid seed manifest"
    )
    data = json.dumps(rows, sort_keys=True, separators=(",", ":"))
    output.write_text(data, encoding="utf8")
    tmp = cache_path.with_suffix(".tmp")
    tmp.write_text(data, encoding="utf8")
    tmp.replace(cache_path)
    print(f"Prepared {len(rows)} seeds, recalculated {len(pending)}")


def stamp(date):
    return int(date.replace(tzinfo=dt.timezone.utc).timestamp() * 1000 + 0.5)


def history_day(created, date):
    return str((date.date() - created.date()).days)


def classify(rows, perf, days, archive):
    """Keep frozen decisions, then constrain new legacy rounds by exact counts and dated history."""
    latest = perf.get("la")
    needed = perf.get("nb", 0)
    fixed = set()
    candidates = {}
    for x in rows:
        date = x["d"]
        millis = stamp(date)
        first = x.get("first", {})
        x["win"] = first.get("win", x["w"] and not x.get("f"))
        x["angle"] = x.get("h") or "mix"
        key = hashlib.sha256(f"{x['pid']}:{millis}".encode()).hexdigest()[:24]
        eligible = latest is not None and date <= latest and x["day"] in days
        if millis <= archive["through"]:
            rated, win, angle = archive["exceptions"].get(
                key, [1, x["win"], x["angle"]]
            )
            x.update(win=bool(win), angle=angle)
        elif "rated" in first:
            rated = first["rated"]
        elif first.get("ratingDiff"):
            rated = True
        elif eligible:
            candidates[x["_id"]] = x
            continue
        else:
            rated = False
        if rated:
            check(eligible, "Rated round outside recorded history")
            fixed.add(x["_id"])
    # Every previously recorded day needs a result. The last rated timestamp must match.
    missing = set(days) - {x["day"] for x in rows if x["_id"] in fixed}
    for x in reversed(list(candidates.values())):
        if x["day"] in missing or x["d"] == latest:
            fixed.add(x["_id"])
            missing.discard(x["day"])
    optional = [i for i in candidates if i not in fixed]
    left = needed - len(fixed)
    check(
        not missing and 0 <= left <= len(optional),
        "Cannot reconcile rated count and history",
    )
    # Stable, outcome-independent tie break for genuinely ambiguous legacy rows.
    fixed.update(
        sorted(optional, key=lambda k: hashlib.sha256(k.encode()).digest())[:left]
    )
    for x in rows:
        x["rated"] = x["_id"] in fixed
    check(
        not needed or max((x["d"] for x in rows if x["rated"]), default=None) == latest,
        "Last play mismatch",
    )
    return len(optional) if 0 < left < len(optional) else 0


def read_inputs(db, manifest, archive):
    control = db.puzzle2_publication.find_one({"_id": "control"})
    check(control and not control.get("operation"), "Puzzle publisher must be idle")
    check(
        not db.puzzle2_publication.find_one(
            {"status": {"$in": ["applying", "submitted"]}}
        ),
        "Drain outstanding puzzle publications first",
    )
    puzzles = {}
    for p in db.puzzle2_puzzle.find(
        {}, {"fen": 1, "line": 1, "playback": 1, "retired": 1}
    ):
        key = p["_id"]
        check(
            key in manifest and fingerprint(p) == manifest[key][0],
            f"Missing or changed puzzle {key}",
        )
        check(
            p["playback"]["objective"] in ("mate", "tactic"), "Unknown puzzle objective"
        )
        value = manifest[key][1]
        check(type(value) is int and 0 <= value <= 2470, "Invalid puzzle seed")
        puzzles[key] = p
    check(puzzles, "Empty inventory")
    rows = list(db.puzzle2_round.find().sort([("d", 1), ("_id", 1)]))
    created = {x["_id"]: x["createdAt"] for x in db.user4.find({}, {"createdAt": 1})}
    perfs = {
        x["_id"]: x["puzzle"]
        for x in db.user_perf.find({"puzzle": {"$exists": True}}, {"puzzle": 1})
    }
    history = {
        x["_id"]: x["puzzle"]
        for x in db.history4.find({"puzzle": {"$exists": True}}, {"puzzle": 1})
    }
    users = collections.defaultdict(list)
    for x in rows:
        uid, pid = x["_id"].split(":")
        check(pid in puzzles and uid in created, "Orphan puzzle round")
        x.update(uid=uid, pid=pid, day=history_day(created[uid], x["d"]))
        users[uid].append(x)
    check(
        all(uid in users or not p.get("nb") for uid, p in perfs.items()),
        "Missing player rounds",
    )
    check(
        all(uid in users or not days for uid, days in history.items()),
        "Missing history rounds",
    )
    ambiguous = sum(
        classify(group, perfs.get(uid, {}), history.get(uid, {}), archive)
        for uid, group in users.items()
    )
    print(
        f"{len(rows)} rounds, {sum(x['rated'] for x in rows)} rated, {ambiguous} ambiguous candidates",
        file=sys.stderr,
    )
    lines = []
    for i, x in enumerate(rows):
        pid = x["pid"]
        fields = [
            i,
            hashlib.sha256(x["uid"].encode()).hexdigest(),
            pid,
            puzzles[pid]["playback"]["objective"],
            stamp(x["d"]),
            x["angle"],
            int(x["win"]),
            manifest[pid][1],
            int(x["rated"]),
        ]
        check(
            all(not set("\t\r\n").intersection(str(v)) for v in fields),
            "Invalid replay field",
        )
        lines.append("\t".join(map(str, fields)) + "\n")
    return puzzles, rows, "".join(lines), ambiguous


def changes(db, manifest, puzzles, rows, results):
    updates = collections.defaultdict(dict)
    history = collections.defaultdict(
        lambda: {"puzzle": {}, "puzzleMate": {}, "puzzleTactic": {}}
    )
    activity = {}

    def initial(r, d):
        return {"r": float(r), "d": float(d), "v": 0.09}

    def empty():
        return {"gl": initial(300, 500), "nb": 0}

    for pid in puzzles:
        updates["puzzle2_puzzle"][pid] = {"glicko": initial(manifest[pid][1], 350)}
    for i, (x, v) in enumerate(zip(rows, results, strict=True)):
        pid, uid = x["pid"], x["uid"]
        puzzle = updates["puzzle2_puzzle"][pid]
        check(x["rated"] == ("overall" in v), "Unexpected rated status")
        check(
            i == v["index"] and int(puzzle["glicko"]["r"]) == v["rating"],
            "Replay order mismatch",
        )
        diff = v["diff"]
        check(
            diff == 0 or (x["rated"] and (diff > 0) == x["win"]),
            "Invalid player change",
        )
        playback = puzzles[pid]["playback"]
        first = dict(
            x.get("first", {}),
            win=x["win"],
            rating=v["rating"],
            ratingDiff=diff,
            shortest=min((len(line) + 1) // 2 for line in playback["solutions"]),
        )
        updates["puzzle2_round"][x["_id"]] = {"first": first}
        overall = updates["user_perf"].setdefault(uid, {"puzzle": empty()})
        split = updates["puzzle2_user_stats"].setdefault(
            uid, {"matePerf": empty(), "tacticPerf": empty()}
        )
        if not x["rated"]:
            continue
        for gl in [v["puzzle"], v["overall"]["gl"], v["split"]["gl"]]:
            check(
                0 <= gl["r"] < 4000 and 0 < gl["d"] < 1000 and 0 < gl["v"] < 0.2,
                "Invalid replay rating",
            )
        puzzle["glicko"] = v["puzzle"]
        prev = int(overall["puzzle"]["gl"]["r"])
        new = int(v["overall"]["gl"]["r"])
        check(
            new - prev == diff and v["overall"]["nb"] == overall["puzzle"]["nb"] + 1,
            "Player mismatch",
        )
        obj = playback["objective"]
        check(
            v["split"]["nb"] == split[obj + "Perf"]["nb"] + 1,
            "Objective count mismatch",
        )
        overall["puzzle"] = dict(v["overall"], la=x["d"])
        split[obj + "Perf"] = dict(v["split"], la=x["d"])
        history[uid]["puzzle"][x["day"]] = new
        history[uid]["puzzle" + obj.capitalize()][x["day"]] = int(v["split"]["gl"]["r"])
        day = (x["d"].date() - dt.date(2010, 1, 1)).days
        activity.setdefault(f"{uid}:{day}", [prev, new])[1] = new
    updates["history4"] = history
    for x in db.activity2.find({"z": {"$exists": True}}, {"_id": 1}):
        if x["_id"] in activity:
            updates["activity2"][x["_id"]] = {"z.r": activity[x["_id"]]}
    for x in db.user_perf.find({"puzzle.nb": 0}, {"_id": 1}):
        updates["user_perf"].setdefault(x["_id"], {"puzzle": empty()})
    return updates


def write_and_check(db, updates):
    from pymongo import UpdateOne

    for name, changeset in updates.items():
        if not changeset:
            continue
        collection = db[name]
        writes = [
            UpdateOne(
                {"_id": key},
                {"$set": value},
                upsert=name in ("history4", "puzzle2_user_stats", "user_perf"),
            )
            for key, value in changeset.items()
        ]
        result = collection.bulk_write(writes, ordered=False)
        check(
            result.matched_count + result.upserted_count == len(writes),
            f"Missing {name} document",
        )
        projection = {field: 1 for fields in changeset.values() for field in fields}
        seen = 0
        for row in collection.find({"_id": {"$in": list(changeset)}}, projection):
            for field, value in changeset[row["_id"]].items():
                actual = row
                for part in field.split("."):
                    actual = actual[part]
                check(actual == value, f"Read-back failed in {name}.{field}")
            seen += 1
        check(seen == len(writes), f"Incomplete read-back in {name}")
        print(name, seen, file=sys.stderr)


def migrate(db, mode, manifest_path, digest=None, stream=None):
    marker = db.schema_migration.find_one({"_id": MARKER})
    if marker and marker["state"] == "complete":
        print("Puzzle rating replay already complete", file=sys.stderr)
        return
    if mode == "finish":
        check(
            marker and marker["state"] == "ratings_verified", "Missing verified replay"
        )
        control = db.puzzle2_publication.find_one({"_id": "control"})
        check(
            control["version"] == "selection-seed2470-v1"
            and not control.get("operation"),
            "Paths not published",
        )
        gen = control["generations"]["mix"]
        ids = [
            pid
            for path in db.puzzle2_path.find(
                {"generation": gen, "_id": {"$regex": "^mix[|]top[|]"}}
            )
            for pid in path["ids"]
        ]
        active = set(db.puzzle2_puzzle.distinct("_id", {"retired": {"$ne": True}}))
        check(len(ids) == len(active) and set(ids) == active, "Path coverage mismatch")
        db.schema_migration.update_one(
            {"_id": MARKER}, {"$set": {"state": "complete", "paths": gen}}
        )
        return
    check(not marker, "Interrupted replay requires recovery from verified backup")
    manifest = json.loads(manifest_path.read_text())
    archive = json.loads((ROOT / "20261219_puzzle_exceptions.json").read_text())
    puzzles, rows, lines, ambiguous = read_inputs(db, manifest, archive)
    if mode == "export":
        sys.stdout.write(lines)
        return
    check(digest == hashlib.sha256(lines.encode()).hexdigest(), "Replay inputs changed")
    results = (json.loads(line[7:]) for line in stream if line.startswith("REPLAY "))
    plan = changes(db, manifest, puzzles, rows, results)
    if mode == "apply":
        db.schema_migration.insert_one(
            {
                "_id": MARKER,
                "state": "applying",
                "input": digest,
                "puzzles": len(puzzles),
                "rounds": len(rows),
                "rated": sum(x["rated"] for x in rows),
                "ambiguous": ambiguous,
                "curve": "2470*(elo/3000)^1.25",
            }
        )
        write_and_check(db, plan)
        db.schema_migration.update_one(
            {"_id": MARKER}, {"$set": {"state": "ratings_verified"}}
        )


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument(
        "mode", choices=("prepare", "export", "check", "apply", "finish")
    )
    parser.add_argument("--catalog", type=Path)
    parser.add_argument("--manifest", type=Path, default=Path("/app/puzzle-seeds.json"))
    parser.add_argument("--digest")
    args = parser.parse_args()
    if args.mode == "prepare":
        prepare(args.catalog, args.manifest)
        return
    from pymongo import MongoClient
    from pymongo.write_concern import WriteConcern

    with MongoClient(
        "mongodb://mongo:27017/?directConnection=true", serverSelectionTimeoutMS=10000
    ) as client:
        db = client.get_database(
            "lichess", write_concern=WriteConcern(w="majority", j=True)
        )
        migrate(db, args.mode, args.manifest, args.digest, sys.stdin)


if __name__ == "__main__":
    main()
