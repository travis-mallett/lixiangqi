"""Build the in-process referee from the source distribution pinned by PyChess.

python build.py pyffish-0.0.91.tar.gz /path/to/zig /path/to/jdk x86_64-linux-gnu
Supported deployment targets are x86_64-linux-gnu and x86_64-windows-gnu.
The release binaries use Zig 0.14.1. No runtime compiler or Python is needed.
"""
import concurrent.futures
import hashlib
from pathlib import Path
import subprocess
import sys
import tarfile
import tempfile

archive, zig, jdk, target = sys.argv[1:]
base = Path(__file__).resolve().parent
resources = base.parents[1] / "modules/xiangqi/src/main/resources/janggi"
names = {"x86_64-windows-gnu": "janggi.dll", "x86_64-linux-gnu": "libjanggi.so"}
name = names[target]
if hashlib.sha256(Path(archive).read_bytes()).hexdigest() != "2374e345cb0ea8bbd0331df7caa29bba6c04f28dce19823854495b4bb96f4f5e":
    raise ValueError("Unexpected pyffish source archive")
with tempfile.TemporaryDirectory() as temp:
    work = Path(temp)
    with tarfile.open(archive) as package:
        package.extractall(work, filter="data")
    src = work / "pyffish-0.0.91/src"
    # JNI uses these exact-width types on both supported 64-bit ABIs.
    (work / "jni_md.h").write_text(
        '#ifdef _WIN32\n#define JNIEXPORT __declspec(dllexport)\n#else\n'
        '#define JNIEXPORT __attribute__((visibility("default")))\n#endif\n'
        '#define JNIIMPORT\n#define JNICALL\ntypedef int jint;\n'
        'typedef long long jlong;\ntypedef signed char jbyte;\n')
    sources = [p for p in sorted(src.rglob("*.cpp")) if p.name not in {"ffishjs.cpp", "pyffish.cpp", "main.cpp"}]
    sources.append(base / "referee.cpp")
    compiler = [zig, "c++", "-target", target, "-std=c++17", "-O2", "-fPIC", "-Wno-date-time",
                "-DNDEBUG", "-DLARGEBOARDS", "-DALLVARS", "-DPRECOMPUTED_MAGICS",
                "-DNNUE_EMBEDDING_OFF", "-DIS_64BIT", "-I" + str(src),
                "-I" + str(work), "-I" + str(Path(jdk) / "include")]
    def compile_one(source):
        obj = work / (source.stem + ".o")
        subprocess.run([*compiler, "-c", source, "-o", obj], check=True)
        return obj
    with concurrent.futures.ThreadPoolExecutor(max_workers=6) as pool:
        objects = list(pool.map(compile_one, sources))
    resources.mkdir(parents=True, exist_ok=True)
    subprocess.run([zig, "c++", "-target", target, "-shared", "-s", "-o", work / name, *objects], check=True)
    (resources / name).write_bytes((work / name).read_bytes())
