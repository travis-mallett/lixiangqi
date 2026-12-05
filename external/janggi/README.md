# Janggi referee

LiXiangQi uses the tournament Janggi variant from the same Fairy-Stockfish source as
[PyChess](https://github.com/pychess/pychess-variants/tree/02c1eddcfec214c43533cb1b0ffb895107a7e50c).
PyChess pins pyffish 0.0.91. Its move generator, Korean notation, check detection,
repetition, bikjang and material counting run in process through a small JNI adapter.
The database keeps the starting formation and the full move history. The third FEN
field identifies Janggi inside LiXiangQi. At the engine boundary it becomes a dash.

To reproduce the bundled x86-64 Windows and Linux libraries, download the
[pyffish source distribution](https://files.pythonhosted.org/packages/6b/8a/a859fdcab80d556aca5747871929f3aa5af3b9d48a2e13601f0983e05354/pyffish-0.0.91.tar.gz).
Run `build.py` once for each target with Zig 0.14.1 and JDK 21 as described in its
module docstring. It verifies the archive digest and writes the libraries to the
xiangqi module's resources. Upstream source and adapter are GPL-3.0-or-later.
Search uses the separately bundled Fairy-Stockfish WASM and the same level budgets
as Manchu+. Piece credits accompany the SVGs in `public/images/janggi`.
