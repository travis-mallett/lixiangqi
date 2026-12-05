import gzip
import json
import re
import zipfile

import numpy as np

from engine import (ARCHIVE, ARCHIVE_SHA, ENGINE, ENGINE_SHA, ORIGINAL, ORIGINAL_SHA, OUT,
                    WORK, Engine, digest, save, tensor, write_model)


def main():
    for path in (WORK, OUT):
        path.mkdir(parents=True, exist_ok=True)
    assert digest(ARCHIVE.read_bytes()) == ARCHIVE_SHA
    assert digest(ENGINE.read_bytes()) == ENGINE_SHA
    with zipfile.ZipFile(ARCHIVE) as archive:
        member, = [name for name in archive.namelist() if name.endswith("/resource/engine/b10c384nbt.bin.gz")]
        packed = archive.read(member)
    assert digest(packed) == ORIGINAL_SHA
    if ORIGINAL.exists():
        assert ORIGINAL.read_bytes() == packed
    else:
        ORIGINAL.write_bytes(packed)
    raw = gzip.decompress(packed)
    copy = WORK / "roundtrip.bin.gz"
    assert write_model(copy, tensor(raw, "linear_valuehead", (112, 3)),
                       tensor(raw, "bias_valuehead", (3,))) == digest(raw)
    assert gzip.decompress(copy.read_bytes()) == raw
    probes = [([], None), ([], "a1"), (["a1b1"], None), (["a1b1", "a9b9"], "a3"),
              (["a3a4", "g7g6", "a4a5", "g6g5"], None),
              (["g3g4", "a7a6", "g4f4", "a6b6"], "f4")]
    outputs = []
    for model in (ORIGINAL, copy):
        with Engine(model) as engine:
            batch = []
            for history, origin in probes:
                engine.position(history)
                if origin:
                    engine.cmd(f"play {'BW'[len(history) % 2]} {origin}")
                batch.append(engine.raw())
            outputs.append(batch)
    assert outputs[0] == outputs[1]
    report = dict(archive_sha256=ARCHIVE_SHA, archive_member=member, model_sha256=ORIGINAL_SHA,
                  model_bytes=len(packed), payload_sha256=digest(raw), payload_bytes=len(raw),
                  roundtrip_sha256=digest(copy.read_bytes()), engine_sha256=ENGINE_SHA, probes=probes,
                  tolerance=1e-6, max_reported_difference=0, outputs=outputs[0],
                  blocks=raw.count(b"\nnested_bottleneck_block\n"),
                  activations=sorted(set(s.decode() for s in re.findall(rb"ACTIVATION_[A-Z]+", raw))))
    save(OUT / "verification.json", report)
    print(json.dumps({k: v for k, v in report.items() if k not in ("outputs", "probes")}, indent=2))


if __name__ == "__main__":
    main()
