import json
import subprocess

from inventory import HERE, ROOT, WORK, read_inventory


def run(work, lines):
    request = WORK / (work + ".in")
    result = WORK / (work + ".jsonl")
    with request.open("w", encoding="utf8") as f:
        for pid, fen, line in lines:
            print(json.dumps({"id": pid, "fen": fen, "line": line}), file=f)
    java = next((ROOT / ".runtime/jdk-21").glob("*/bin/java.exe"))
    subprocess.run(
        [
            str(java),
            "-Xmx768m",
            "-XX:ActiveProcessorCount=2",
            "--class-path",
            str(ROOT / "target/universal/stage/lib/*"),
            str(HERE / "Trace.java"),
            str(request),
            str(result),
        ],
        check=True,
    )
    return result


if __name__ == "__main__":
    rows = read_inventory()
    run(
        "main",
        (
            (pid, r["fen"], r["line"].split())
            for pid, r in sorted(
                rows.items(), key=lambda it: len(it[1]["line"].split())
            )
            if len(r["playback"]["solutions"]) <= 40 and len(r["line"].split()) <= 20
        ),
    )
