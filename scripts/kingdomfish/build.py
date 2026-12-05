"""Build the website module from its verified standalone KingdomFish source."""

import argparse
import subprocess
from pathlib import Path

REVISION = "7c7e2a4ba3b0e4a72afc238c4cdc8a5b8db1b5da"
SOURCES = ("position", "rules", "evaluation", "search", "protocol", "wasm")

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("checkout", type=Path)
parser.add_argument("--compiler", nargs="+", default=["em++"])
args = parser.parse_args()
source = args.checkout.resolve()
git = ["git", "-C", str(source)]
head = subprocess.check_output([*git, "rev-parse", "HEAD"], text=True).strip()
dirty = subprocess.check_output([*git, "status", "--porcelain", "--", "include", "src"])
if head != REVISION or dirty:
    raise SystemExit(f"Build from clean KingdomFish sources at {REVISION}")

out = Path(__file__).resolve().parents[2] / "public/three-kingdoms-engine"
subprocess.run(
    [
        *args.compiler,
        "-std=c++20",
        "-O3",
        "-I" + str(source / "include"),
        *(source / "src" / f"{name}.cpp" for name in SOURCES),
        "-sMODULARIZE=1",
        "-sEXPORT_ES6=1",
        "-sDISABLE_EXCEPTION_CATCHING=0",
        "-sALLOW_MEMORY_GROWTH=1",
        "-sINITIAL_MEMORY=8388608",
        "-sSTACK_SIZE=2097152",
        "-sENVIRONMENT=worker,node",
        "-sNO_EXIT_RUNTIME=1",
        "-sEXPORTED_RUNTIME_METHODS=['ccall']",
        "-o",
        out / "kingdomfish.js",
    ],
    check=True,
)
