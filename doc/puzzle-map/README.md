# LiXiangQi Puzzle Map

**150 maps · 2,250 playable steps · 6,750 different puzzles · 13,501 learner moves**

[Open the SQLite course](../../modules/puzzle/curriculum/PuzzleMap.sqlite3) · [Read every puzzle in order](Curriculum.txt) · [Compare the themes](pedagogy.md) · [See the allocation for every map](maps.md) · [Maintain the course](maintenance.md)

The first position is `iyPkO`. The enemy general stands on d9. A red cannon already stands on d7. The learner moves the other cannon from e5 to d5. Now the cannon on d7 is the single screen that lets the one on d5 give check. Moving either cannon in another puzzle may produce exactly the same relationship.

**Maps 1–139** have exactly one published solution each. **Maps 140–150** have exactly two. The alternatives differ at one learner move and both result in checkmate. The final position is `OEWDh`. There is no automatic tip, theme label or move count. The player has to choose a plan. The same order and English copy are intended for all three products. Artwork, rewards and navigation stay outside the course.

## One route for every map

Every map has **15 playable steps of three puzzles**, then a non-playable arrival at position 16. This preserves the [Kids garden route](../../../lixiangqi-mobile-kids/docs/puzzle-map.md) and permits the same design template everywhere. Even the shortest topic fills one or more whole maps with help from previously learned ideas. No path needs a special layout. The longest step asks for 15 learner moves and the shortest asks for three. A player can pause at any puzzle and finish a map over several sessions.

A step is small enough for a demonstration, a second example and a first attempt. Most opening examples stay in uninterrupted groups of three. After the first map, familiar patterns begin appearing within the same step as a new problem. This stops the learner from assuming the next puzzle must be the same kind. Map 2 has nine returns, map 3 has six and map 4 has twelve. A later map can spend more time on review than on its title topic. The pauses between returns are measured in positions and maps. There is no calendar or speed requirement.

| Part | Maps | Puzzles | Design decision |
|---|---:|---:|---|
| Teaching | 106 | 4,770 | 2,608 focused examples and 2,162 returns. Change the approach, the finishing piece or the length in small increments. |
| Comparison | 13 | 585 | Choose among familiar plans. Include some longer guided returns when the supply is unusually thin. |
| Open practice | 20 | 900 | Hide all automatic coaching. Gradually increase depth and broaden the pool to include the rest of the catalogue. |
| Two solutions | 11 | 495 | Review earlier checkmates with a choice of moves. First vary the landing, then the piece, then the moment of choice. |
| Total | 150 | 6,750 | 6,524 checkmates, 16 stalemates and 210 material tactics. |

### Why the opening is this slow

1. **Map 1** uses 45 Double Cannons mates in one. For the first 18, bring the rear cannon onto the general’s file. For the next 18, supply the screen instead. Turn the line sideways for the last nine. The first six solutions have arrows and stars. The next six have only the moving piece marked. Starting with puzzle 13, occasional questions replace marks and gradually disappear.
2. **Map 2** uses 36 Double Cannons mates in two and nine one-move returns. Only 38 different games met the one-solution, same-cannon and quiet-first-move conditions. Thirty-six gives twelve steps’ worth of practice and leaves nine slots for review. Each two-move line starts by moving a cannon without giving check, then uses that same cannon again. This is an important difference from the later chariot lesson. For example, `MXUHj` starts with b2–b6. There are 18 legal replies. After the recorded i4–i5, the second arrow points from b6 to d6. Do not tell the player that i4–i5 was forced.
3. **Map 3** uses 39 White Faced General examples in which a chariot finishes in one, plus six Double Cannons returns. The general controls an empty escape from the other side of the board. In `zNzLP`, c1–f1 checks along the f-file and e3 is forbidden by the general on e9.
4. **Map 4** uses 33 White Faced General positions with one legal block, followed by capture of the blocker by the same chariot. Twelve Double Cannons returns break up that sequence. In `pnZb3`, e6–d6 leaves only b8–d8 and the very same chariot takes on d8.
5. **Maps 5–10** vary the direction, partner and order of moves before asking the learner to tell these patterns apart. **Maps 11–20** spend eight maps on Double Chariots and two on old ideas. The first three-move focus arrives at map 19. The first 810 puzzles therefore ask for at most two learner moves each.

### How the middle stays approachable

The order and its exceptions are set out in the [theme investigation](pedagogy.md). A new relationship usually resets to a one-move example with full help. A long easy sequence does not demonstrate readiness to spot a blocked horse leg in one move. When a lesson adds another turn after its opening support has faded, the first example at that new length gets a fresh demonstration. Where there is a second such example, only its piece is marked.

The schedule favors returns approximately 1, 3, 7, 15, 30 and 60 maps after a lesson. These are preferences. It also balances recent exposure, the number of available positions, the comparison being taught and the length already encountered. Some smaller pools have explicit reservations so early review cannot use up the best later examples. [Map allocation](maps.md) lists the realized assignments. Multi-tag puzzles keep all source tags but count only once. A horse that helps on an early cannon puzzle does not amount to a formal horse lesson.

- **Double Toast** has just 25 available IDs. Fifteen examples in map 45 introduce the repeated capture. Three distinct returns follow on maps 46, 55 and 72.
- **Single Horse Captures the King** is a no-legal-move win. Its first two positions teach that a general can win by taking a mobile defender while the horse stays still. Four later appearances deliberately contrast stalemate with checkmate.
- **Repatriation of the Buddha** uses all six published examples. Three appear on map 110. The fourth, `EOy9u`, takes nine moves. On map 115 the learner follows the first six moves and solves the last three independently. The whole puzzle is unrated. The two examples with alternative final soldier moves are reserved for maps 147 and 150.
- **Moon Scooping** starts at five moves. The two distinct eligible games in the screened pool trace the connection back to White Faced General. Map 112 models `QYlSm`, and map 113 brings the idea back with piece marks for `0mvDn`. Each line stays intact.
- **Material gains** need an introduction before mixed practice. Maps 114–118 teach double attacks and exchanges. Map 119 asks the player to distinguish a win of material from a win of the game.

### How a board earns its place

A tag is just the first filter. For each lesson, [the plan](../../tools/puzzle_map/plan.py) sets the allowed length, the number of examples and the movement pattern where the inventory supports one. In the fourth lesson, a line of two chariot moves only qualifies when the second departs from the first move’s destination, the first check has exactly one legal reply and the last capture lands on that reply’s destination. An identical piece letter alone cannot prove the same chariot moved twice.

The selection process reserves the rarest qualifying groups first, then favors short, readable lines with fewer competing motifs. Within a group it measures the number of pieces and legal first moves, changes of attacker, quiet turns, starting in check, possible replies, accepted alternatives and captures. These are ordering aids. A check that leaves only one reply usually makes less work for the learner than a quiet move that allows twenty. Capturing can simplify the board but also requires the learner to imagine a replacement on the destination. The [inventory analysis](../../tools/puzzle_map/inventory.py) makes these preferences inspectable. No measured beginner success probability is implied.

The production inventory has 31,963 active IDs. Of these, 30,922 have at most ten learner moves on the main line and at most 40 published lines. The course selects from those, keeps all published alternatives for every choice and never divides a game into several counted puzzles. Choosing 45 slots on every map allows long sections on common patterns without turning a shortage of rare examples into a quota for long, difficult lines. Double Chariots receives 246 new examples, 329 single-solution recalls and 29 two-solution reviews. Double Toast receives 15 new examples and three recalls.

### Transition to open play

Maps 120–139 have no automatic marks, teaching copy or post-solve explanation. The first six draw mates from the main themes. Map 126 opens the mate selection to the wider catalogue. Material puzzles become less frequent, from five per early map to one per late map, close to the inventory’s 2.36% share. One-move problems fall from 24 to 10 per map. Depth increases to six, with no consecutive five-or-six-move problems in this phase. The last five maps remove the structural ease preference. They retain length and objective quotas and use the full Healthy mix weight. The fixed course cannot adapt the next puzzle to an individual rating or past activity.

### Why a separate two-solution section comes last

First learn to trust the feedback. A beginner who sees a second successful move may think the lesson rejected a good idea. Throughout the first 139 maps, each puzzle has exactly one complete published line. Once the learner can solve a broad mix without help, reset the depth to one and let the player discover that two answers can both work. All 495 problems in this last section have exactly two equal-length published lines. No line was removed to meet the rule. The two move lists differ at one learner turn. All recorded defensive replies and all other learner moves match.

| Maps | Decision to practice | Why the next step is small |
|---|---|---|
| 140 | One starting piece, two winning squares | In `DfFsf` either e8–c9 or e8–g9 wins immediately. Two arrows share an origin. There is no reply to calculate yet. |
| 141 | Two starting pieces | `9Bbgf` allows d7–d8 and f8–d8. Keep the destination constant before changing both ends of the arrow. |
| 142–143 | One shared move before the choice | Follow the reply to a familiar mate. First keep the same finishing piece, then compare two attackers and revisit short finishes. |
| 144 | A choice at the start | In `ohEr9`, g10–g9 and h1–h9 each lead to e9–e10 and then c10–d8. The player must recognize why either first move prepares the same finish. |
| 145–146 | Three learner moves | First make the last move flexible. Then let the second move vary while the first and last remain the same. |
| 147–148 | Four learner moves | Revisit an alternative finish, then move the choice into the second or third turn. Compare what is still guarded after the reply. |
| 149 | Maintain the plan over four or five moves | The same decision can occur at different times. Three demonstrations and three piece-only exercises begin the map. |
| 150 | Independent review | One to six moves in mixed order. The player knows two solutions exist but gets no automatic help locating the choice. |

The examples review 21 earlier Basic Kills. Throat Cutting, Double Toast and Moon Scooping lack a suitable pair in the screened pool. Single Horse Captures the King is a stalemate pattern. Its earlier review remains the right place to teach it. Across the final maps, 357 choices occur on the last move, 42 at the start of a longer line and 96 in the middle. The 54 fully guided puzzles in this section show two arrows together only at the choice. Solving either line completes the puzzle once. A replay can explore the other solution for practice.

## Reading the course

The canonical website file is `modules/puzzle/curriculum/PuzzleMap.sqlite3`. The [website build](../../build.sbt) places it at `puzzle-map/PuzzleMap.sqlite3` under the staged application root. The database stays outside the JAR and outside the public assets. Open it in SQLite read-only mode, check `PRAGMA user_version` for schema 2 and use a bound map and stone to request three rows. The full collection and its solutions should never have to travel to the browser. The API and course player are future work. The authoring tools and local production snapshot are unnecessary at runtime.

The SQLite file is the complete edition. It uses ordinary SQLite tables with a JSON view and needs no database server. The reading edition prints every accepted line, exact initial guidance, later cues and feedback in order. Move coordinates run from a1 to i10. Preserve the case of puzzle IDs. All map, stone, slot, sequence and learner turn numbers start at 1. Solution branch numbers start at 0.

```sql
-- Read map 2, then the first three puzzle payloads and their teaching data.
SELECT * FROM maps WHERE number = 2;
SELECT no, puzzle_id, payload, lesson FROM player
WHERE map = 2 AND stone = 1 ORDER BY slot;

-- The second learner move of MXUHj after the actual reply.
SELECT mark, marks, stars, message FROM turns
WHERE no = 46 AND after_moves = 'b2b6 i4i5';

-- Audit the common path and difficulty without loading board states.
SELECT * FROM stones WHERE map = 2 ORDER BY stone;
SELECT * FROM route WHERE map = 2 ORDER BY no;
```

| Object | Use |
|---|---|
| `metadata`, `reading` | Course version, route constants, common English strings, provenance and the four embedded guides. |
| `topics`, `maps` | Theme keys, labels and introductions. Show the short map lesson on entry. The longer introduction is the optional explanation of a new pattern. Hide both during review. Maps 120–139 have a neutral title only. Map 140 introduces two valid solutions. |
| `stones`, `route` | The actual number of puzzles, first and last sequence numbers and learner moves per step. The route includes rating policy, setup result and opening marks. |
| `player` | One row per assignment. Decode `payload` as the usual web PuzzleData or Dart Puzzle.fromJson object. Decode `lesson` as the accompanying guide. The view does not choose a new puzzle or interpolate copy. |
| `items`, `puzzles` | Ordered assignments, frozen author revisions, solver piece sequence, reply counts and standard puzzle data. `R N C P K A B` mean chariot, horse, cannon, soldier, general, advisor and elephant. Reply counts include the terminal zero for a mate. |
| `turns` | All 13,707 distinct pre-move prefixes. The empty string is the initial solver turn. Later keys consist of the moves actually played after setup, with one space between moves. |
| `endings`, `alternative_states` | Every accepted solution and its actual terminal kind. Main states and labels are in `payload.puzzle`. Additional branches have complete states and labels here. Every two-solution puzzle has two checkmates. |

The game object starts **one ply before the puzzle**. This compact history includes the actual setup move, a neutral Red/Black display and the source game ID. The post-setup position is already in `puzzle.state`. The first accepted moves come from index 0 of each line in `puzzle.playback.solutions`. Do not count or replay the setup twice. The payload retains all accepted continuations, standard native unrestricted rules, legal moves, WXF and Chinese notation, the historical rating and play count, and positive starting advantages for tactics. It omits player profiles and earlier game history. The angle is neutral presentation data. The authoritative assignment controls scoring.

On each learner turn, read only the object for the actual prefix in `lesson.turns`. An `arrowStar` uses the green lesson arrow and the [shared star](../../ui/learn/src/apple.ts) on the destination, still with reduced motion. A `piece` mark highlights only the eligible origins in yellow. A `none` mark clears both. Null text means silence. Never expose `help`, future turns, source tags, the solution or the assignment label as an automatic cue. Optional help gives every accepted move for the current turn and makes that attempt unrated. Clear marks during replies. Accept any saved continuation and use the first matching reply. Show the complete `marks` and `stars` arrays for that prefix. Never collapse a pair to its first move. Look up feedback only after a complete line. A play outside the published tree has no scripted continuation.

The `lesson` object carries `solutions` as a count, `choiceTurn` as a one-based learner turn or null, and `turns` keyed by played history. A guided arrow is a paired `{from,to,brush}` object. A piece-only mark omits `to`. Draw the stars at each distinct destination. Two arrows may share a star. Both solution paths have their own checked states after the decision, even when later move strings match. In `ohEr9` the two continuations use different keys, `g10g9 e9e10` and `h1h9 e9e10`. Optional help has its own complete arrays and text. Its contents must stay hidden until requested.

## Scoring specification

[PuzzleFinisher.ponder](../../modules/puzzle/src/main/PuzzleFinisher.scala) treats the [Basic Kills](../../modules/puzzle/src/main/PuzzleTheme.scala) as obvious hints. A themed win receives 10% and a miss 40% of the unweighted change for an established puzzle. An ordinary named material tactic gets 20% and 70%. Healthy mix gets 100% in either direction. On a provisional puzzle the existing calculation subtracts 20 and 70 percentage points respectively and floors each result at 10%. All 31,963 active puzzles in this snapshot were provisional. Use the puzzle’s status at first attempt for live scoring.

The course applies its lesson factor to **wins only** after that adjustment. Losses retain the full theme or Healthy mix loss weight for the puzzle’s provisional status. Demonstrations and opening arrows remain unrated in both directions. All entries give both effective pairs explicitly in basis points. Divide by 10,000 once. For example, 150 basis points retains 1.5% of the unweighted change. Do not apply the theme discount twice or reapply the floor. The resulting point change still depends on the two ratings and their uncertainty.

| Support | Win fraction retained from the relevant baseline | Established Basic Kill win / loss | Provisional win / loss |
|---|---:|---:|---:|
| Entire solution or opening arrows | 0% | 0% / 0% | 0% / 0% |
| Moving piece | 15% | 1.5% / 40% | 1.5% / 10% |
| Words alone | 35% | 3.5% / 40% | 3.5% / 10% |
| Unmarked, tightly selected practice | 50% | 5% / 40% | 5% / 10% |
| Unmarked, broader practice | 75% | 7.5% / 40% | 7.5% / 10% |
| Recall in a themed or comparison map | 100% | 10% / 40% | 10% / 10% |
| Open practice | 25% to 100% of Healthy mix | 25% to 100% / 100% | 20% to 80% / 30% |

For example, a marked piece in a material lesson gives 3% / 70% on an established puzzle. The first four maps and narrow single-length exercises retain only half a theme win update even when the board is unmarked. The repeated setup is still a strong clue. Mixed-length teaching blocks retain three quarters. A recall without a clue retains the ordinary theme amount, since the surrounding map still narrows the likely answer. Arrows anywhere in the exercise make the **whole** attempt unrated. The two-solution review gives the player an extra chance to find a winning move. The weight reflects that advantage. Unmarked problems retain 50% of the Basic Kill rate on maps 140–144, 75% on 145–149 and the regular Basic Kill rate on map 150. The player gets a single result regardless of the route.

Only a first eligible attempt can affect player strength. Use the same scale on the relevant aggregate and objective updates before rounding. Store the effective values at first attempt. Skip rating, deviation, volatility and rated counters completely on zero weight. Keep course results out of the shared puzzle strength estimate. The server must resolve weights from the course version and ID. A client cannot choose its percentage. Corrected retries and replays award no second rating change. Preserve a recorded miss. Keep completion distinct from coin eligibility so a corrected puzzle can unlock the next slot without granting a first-try reward. A prior outside attempt skips scoring but leaves the exercise playable.

## Scope and verification

The [playback and release guide](playback.md) describes the installed readers. The website and adult app expose the first three maps. Kids exposes the first two with its own artwork. The complete 150-map edition stays in the website package. The published lesson scripts are in English. The design and scoring progression have not been tested with learners.

The course uses the local production inventory from 12 December Pacific time, publication `selection-499201`. The package pins the snapshot and inventory SHA-256 as well as the revision of each individual source. Recheck active membership and revisions before issuing a release. The live database may have changed. The course does not publish anything. Any replacement should retain the old ID and progress history under the old version.

The [source directory](../../tools/puzzle_map/) contains the selection, exact copy, SQL schema, packaging and checks. The [verification report](verification.md) covers the edition at publication. Consult the [mobile reconciliation log](../MOBILE_RECONCILIATION.md) for the later reader work and release dependencies.
