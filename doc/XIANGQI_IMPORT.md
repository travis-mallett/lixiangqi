# Importing Xiangqi games and positions

Paste one game into **Import game** or **Analysis**. Use **Study** to import a file containing several PGN games. For a diagram, paste the FEN into **Board editor** or **Analysis**. The website reads UTF-8, UTF-16 with a byte-order mark, and older GBK or GB18030 text files.

## Examples

These opening pairs all place the red cannon on the central file and develop Black’s horse.

| Source or format                                                                                | Example                                         |
| ----------------------------------------------------------------------------------------------- | ----------------------------------------------- |
| [ElephantChess](https://elephantchess.io/about/faq) algebraic with origin files                 | `1. Che3 Nhg8`                                  |
| Zero-based algebraic                                                                            | `1. Che2 Hg7`                                   |
| [Xiangqi.com](https://www.xiangqi.com/articles/game-notation-import-guidelines)                 | `1. C2=5, H8+7`                                 |
| WXF with periods                                                                                | `1. C2.5 h8+7`                                  |
| Chinese                                                                                         | `炮二平五 馬８進７`                             |
| [ICCS](https://www.xqbase.com/protocol/cchess_move.htm)                                         | `1. H2-E2 H9-G7`                                |
| [Tiantian QQ Chess PGN exporter](https://github.com/gooooloo/qqchess-exporter-chrome-extension) | `1. h2e2 h9g7`                                  |
| LiXiangQi coordinates                                                                           | `1. h3e3 h10g8`                                 |
| Engine position command                                                                         | `position startpos moves h2e2 h9g7`             |
| DhtmlXQ text                                                                                    | `[DhtmlXQ_movelist]77477062[/DhtmlXQ_movelist]` |

A single DhtmlXQ document can include a 32-slot `binit` position, numbered variations and move comments. Paste the text of the record. Share links, screenshots, binary XQF and CBR files require a text export first.

## Resolving ambiguous moves

The importer tests moves against the legal moves at their own position, including inside variations. Ranks must use one convention throughout the game. If two numbering systems fit the first move, the rest of the record can resolve the choice. If both remain legal, add `[Format "PGN-0"]` for ranks 0–9 or `[Format "PGN-1"]` for ranks 1–10 above the moves. ICCS and UCCI specify ranks 0–9.

If two pieces of the same type can reach the target, include the origin file or rank. For example, either cannon can play `Ce3` at the start. Write `Che3` or `Cbe3`. An illegal move rejects the record, including when it occurs in a variation.

## Positions

Standard FEN accepts horses as `N` or `H`, elephants as `B` or `E`, and Red to move as `w` or `r`. Black uses `b`. A placement alone defaults to Red. Omitted counters start at `0 1`. A fullmove number of zero means the first move. Positive fullmove numbers and the side to move are preserved.

The following position is the regular opening with Black to move.

```text
rheakaehr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/9/RHEAKAEHR b
```

The server normalizes imported Standard diagrams before the existing validation step. Diagram editing, strict playability checks and variant rules retain their separate purposes.
