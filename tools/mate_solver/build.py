# SPDX-License-Identifier: GPL-3.0-or-later
"""Build the offline proof-search module from the shipped move generator."""
import argparse
import hashlib
import os
from pathlib import Path
import subprocess
import sys
import tarfile

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
OUT = ROOT / ".tools/mate-solver"
SDK = ROOT / ".tools/emsdk"
BUNDLE = ROOT / "public/pikafish-web/pikafish-source.tar.gz"
SHA256 = "102c7df59ef68321a88f4b8ed0f48bd602ec5a1ea2f0d9acd9ad85ea5c25be64"


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--emxx", help="External Emscripten compiler (defaults to local SDK)")
    args = parser.parse_args()
    if hashlib.sha256(BUNDLE.read_bytes()).hexdigest() != SHA256:
        raise RuntimeError("Unexpected Pikafish release. Review move generation before updating the pin.")
    OUT.mkdir(exist_ok=True, parents=True)
    with tarfile.open(BUNDLE) as archive:
        archive.extractall(OUT, members=[m for m in archive if m.name.startswith("Pikafish/src/")],
                           filter="data")
    env = os.environ.copy()
    if args.emxx:
        compiler = [args.emxx]
    else:
        env["EM_CONFIG"] = str(SDK / ".emscripten")
        env["EMSDK_PYTHON"] = sys.executable
        compiler = [sys.executable, str(SDK / "upstream/emscripten/em++.py")]
    flags = [
        "-O3", "-flto", "-std=c++17", "-pthread", "-DNDEBUG", "-DIS_64BIT",
        "-msimd128", "-msse4.1", "-DUSE_POPCNT", "-DNO_PREFETCH", "-I.",
        "-sSTRICT", "-sENVIRONMENT=web,worker,node", "-sMODULARIZE", "-sEXPORT_ES6",
        "-sEXPORTED_FUNCTIONS=_solve", "-sEXPORTED_RUNTIME_METHODS=ccall",
        "-sPTHREAD_POOL_SIZE=Module.poolSize||0", "-sPTHREAD_POOL_SIZE_STRICT=2",
        "-sSTACK_SIZE=1MB", "-sDEFAULT_PTHREAD_STACK_SIZE=1MB",
        "-sINITIAL_MEMORY=128MB", "-sALLOW_MEMORY_GROWTH", "-Wno-pthreads-mem-growth",
        "--no-entry", "-o", str(OUT / "mate.js"),
    ]
    sources = ["attacks.cpp", "bitboard.cpp", "position.cpp", "movegen.cpp",
               "nnue/features/half_ka_v2_hm.cpp", str(HERE / "solve.cpp")]
    subprocess.run([*compiler, *flags, *sources], cwd=OUT / "Pikafish/src", env=env, check=True)
    (OUT / "package.json").write_text('{"type":"module"}\n', encoding="utf-8")


if __name__ == "__main__":
    main()
