# Learning to see the finish

The first question a beginner can answer is “Can I get these two cannons onto the same line?” The last is “What can I win here?” Between them lie several decisions that an experienced player makes almost without noticing. Which piece should stay still? Can the defender take the checking piece? Does stepping out of one attack uncover another? Is there a win without check?

The route introduces the 25 main Basic Kills in the order below. The numbers in this guide count **ideas**. A map can spend its whole length on one small variation, or bring several ideas together. A position can illustrate a later idea before the player needs to know its name.

## What the catalogue offers

The [website taxonomy](../../modules/puzzle/src/main/PuzzleTheme.scala) has four chariot methods, eight horse methods, eight cannon methods, four soldier methods and one general method. The [lessons](../../modules/puzzle/src/main/ui/PuzzleThemeLesson.scala) and [English text](../../translation/source/puzzleTheme.xml) illustrate characteristic positions. The [puzzle classifiers](../../tools/xiangqi_data/puzzle_mining/) establish what a tag actually promises across the pool. This matters whenever a lesson shows one particular piece delivering mate but the tag covers several finishes.

The table counts active IDs in the 12 December 2026 local inventory, **before curriculum selection**. Each column from 1 to 4+ counts the player's turns in the main line. The opening move by the opponent is excluded. “Shared” counts IDs also carrying at least one of the other 24 main tags. These are overlapping totals, never additional exercises.

| Order | Main Basic Kill                                  |     1 |   2 |   3 |    4+ |   All | Shared |
| ----: | ------------------------------------------------ | ----: | --: | --: | ----: | ----: | -----: |
|     1 | Double Cannons 重炮杀                            | 1,366 | 246 | 362 | 1,073 | 3,047 |    633 |
|     2 | White Faced General 白脸将                       |   310 | 190 | 135 | 1,070 | 1,705 |    537 |
|     3 | Double Chariots Checkmate 双车错                 |   176 | 325 | 335 | 2,191 | 3,027 |    291 |
|     4 | Throat Cutting Checkmate 大刀剜心                |     0 |  29 |   1 |     4 |    34 |     26 |
|     5 | Smothered Cannon 闷宫                            |   315 | 116 |  77 |   178 |   686 |     45 |
|     6 | Iron Bolt 铁门栓                                 |   588 | 271 | 199 |   835 | 1,893 |    282 |
|     7 | Double Chariots Threatening the Advisor 双车胁士 |     3 |   7 |   7 |    52 |    69 |     46 |
|     8 | Crowning Checkmate 平顶冠                        |    10 |  22 |  37 |    69 |   138 |     16 |
|     9 | Heaven and Earth Cannons 天地炮                  |    19 |  10 |   7 |    33 |    69 |      6 |
|    10 | Double Toast Checkmate 双杯献酒                  |     0 |  24 |   0 |     1 |    25 |      3 |
|    11 | Cannons Sandwiching Chariot 夹车炮               |     0 |  14 |  33 |   210 |   257 |    153 |
|    12 | Centroid Pawn Attack 小鬼坐龙廷                  |    12 |  31 |  51 |   731 |   825 |    169 |
|    13 | Double Ghosts Knocking 二鬼拍门                  |     1 |   3 |   3 |    70 |    77 |     53 |
|    14 | Three Chariots Harassing Advisor 三车闹士        |     0 |   7 |  27 |   254 |   288 |    130 |
|    15 | Elbow Horse 卧槽马                               |   558 | 425 | 484 | 1,455 | 2,922 |    629 |
|    16 | Palcorner Horse 挂角马                           |   463 | 463 | 388 | 1,244 | 2,558 |    905 |
|    17 | Octagonal Horse 八角马                           |    34 |  72 | 105 |   373 |   584 |    583 |
|    18 | Angler Horse 钓鱼马                              |   280 | 256 | 274 | 1,090 | 1,900 |    646 |
|    19 | High Angler Horse 高钓马                         |    86 | 149 | 134 |   766 | 1,135 |    223 |
|    20 | Horse Cannon Checkmate 马后炮                    |   182 | 377 | 167 |   509 | 1,235 |      0 |
|    21 | Double Horses Checkmate 双马饮泉                 |    80 |  96 |  72 |   191 |   439 |    331 |
|    22 | Single Horse Captures the King 单马擒王          |     2 |   1 |   1 |    53 |    57 |     33 |
|    23 | Spring Horse Checkmate 拔簧马                    |    14 |  23 |  34 |   190 |   261 |    179 |
|    24 | Repatriation of the Buddha 送佛归殿              |     0 |   0 |   2 |     4 |     6 |      3 |
|    25 | Moon Scooping Checkmate 海底捞月                 |     0 |   0 |   0 |    21 |    21 |     21 |

Of 31,963 active IDs, 20,127 carry at least one of these tags. Of those, 2,812 carry two or more. The other website categories answer different questions.

- **Other Named Basic Kills** includes 23 labels, from attacks and pins to multiple checks and stalemate. These can appear naturally. Requiring a separate chapter for each would be impractical. The inventory has one Triple Check Checkmate and no White Horse, Drawer or Quadruple Check Checkmate puzzles.
- **Mating Methods by Piece Type** groups the 15 nonempty combinations of chariot, cannon, horse and soldier. These are useful for checking variety. A player who recognizes a horse and a cannon must still discover how they cooperate. The Horse Cannon Checkmate classifier even excludes certain overlapping horse roles, which helps explain the zero in its Shared column.
- **Mate in 1 through 8** measures distance. The stored objective can include a stalemate win, and some lines extend beyond eight moves. Read the final board before promising checkmate. A tag alone also cannot tell whether a two-move puzzle has one legal reply.
- **Basic Tactics** changes the goal. Of the 755 active tactic IDs, 372 carry Winning Material by Double Attack and 176 carry Exchanging to Win Material. None carry the other five Basic Tactics labels for trapping, restraint, skewering, exchanging for initiative or exchanging to relieve pressure. Two additional discovery tags cross categories. In open practice the learner must consider winning material as well as finishing the game. A label announcing the exact tactic would give away that decision.

## What makes one position harder than another

Count the independent choices left to the player. In one White Faced General position, a chariot checks, the defender blocks and the **same** chariot takes the blocker. A one-move Spring Horse can be harder. The player has to imagine that a friendly piece is in the way, see how moving it gives check elsewhere and find the one landing square that seals the escape.

| Source of difficulty   | Gentle starting point                      | Next decision to teach                                                         |
| ---------------------- | ------------------------------------------ | ------------------------------------------------------------------------------ |
| Seeing the target      | One obvious line reaches the general       | Compare a rank with a file or work from the other side of the palace           |
| Selecting the piece    | One piece does all the moving              | Decide which partner must keep guarding an exit                                |
| Reading a reply        | A block lands in the checking piece's path | Follow the general to a new line, then consider a change of attacker           |
| Seeing a hidden attack | An existing screen or open line            | Imagine a piece leaving, being replaced or being captured                      |
| Evaluating a sacrifice | The material comes straight back           | Accept a loss because another piece can finish                                 |
| Recognizing a win      | A move checks and leaves no reply          | Test all legal moves, including moves by pieces outside the palace             |
| Recalling the idea     | The previous exercise used the same plan   | Choose between plausible plans without a name, diagram or move count as a clue |

Depth, visual clutter and the strength of an alternative check can each increase effort. More pieces sometimes make a puzzle easier by boxing in the general. A board with only a few pieces can hide a long quiet maneuver. Each new pattern therefore deserves a fresh reduction in difficulty even for someone who has just solved a longer line.

Historical ratings give little help in ordering these examples. In the same snapshot, 29,624 of 31,963 puzzles had zero recorded plays. Only 72 had ten or more. Two puzzles with a displayed rating of 1500 can therefore place very different demands on a beginner.

## Why the ideas come in this order

The five-character IDs below are **catalogue examples for editors**. They explain the comparisons behind the order. The curriculum records determine exactly which puzzles the player receives. Coordinates use the site's files a–i and ranks 1–10, with Red's home rank numbered 1. Each example starts after the opponent's setup move.

### First see a line, then see an escape

**1. Double Cannons.** Two matching pieces make the target easy to describe. The nearer cannon provides the one screen the farther cannon needs. In `evfgd`, the cannon from g7 lands on d7 between its partner on d4 and the general on d9. In `F7xue`, the cannon from i6 goes to i10, behind its partner on h10. These two moves look different but answer the same question. Which cannon can reach the line with exactly one screen? Keep checking the side exits. Stacking the cannons alone cannot guarantee mate.

The second move introduces planning. Only **51 of 246** two-move main lines use the same physical cannon twice. In 50 of the 51, the first move gives no check. In `Qgd3D` the cannon moves from d7 to b7, the opponent plays d4–d3, and the same cannon goes to b10. Looking one turn ahead means spotting the turning point at b7. Here the opponent has 18 legal replies. Only one of the 51 positions forces a single legal reply, and that first move uncovers a chariot check. Reusing a cannon simplifies the choice of attacker while still requiring a plan.

**2. White Faced General.** Now one of the helpful pieces can be at the far end of the board. In `YW1Hp`, g5–d5 checks along the d-file, while the general on e3 rules out a step to e9. The two generals may never face each other on an open file. A learner can trace that empty file first, then look next door for the checking line. The general's useful file depends on the board.

In `pnZb3`, e6–d6 opens the e-file and checks, the cannon must block on d8 and the chariot takes it. The first move does two jobs. Among 190 two-move lines, 75 use the same chariot twice. In 50 of those the chariot gives the only check both times and captures the reply on its landing square. Of those 50, **43 have exactly one legal reply**. There is enough material to isolate the block and capture before asking the learner to change pieces.

**3. Double Chariots.** The two pieces look interchangeable. Their jobs differ. Start by locating the chariot that already guards a way out. Next change the orientation of the two lines, keep a chariot still while its partner takes a blocker, then switch chariots after a general move. In `BP58R`, g3–g2 drives the general to e1. The second chariot plays c1–d1 while the first still guards e2. Advanced versions hide the final division of labor behind an exchange. These are separate skills worth several maps. Of 325 two-move main lines, 249 switch chariots and 51 use the same chariot twice.

**4. Throat Cutting.** Give up one of those valuable chariots on purpose. In `uJVJ0`, e3–e9 takes the central advisor and the second advisor recaptures from f10. That clears the back rank for g9–g10. The useful question is which square the defender has just left. The exchange itself requires three half-moves, so a full example cannot be a mate in one. Twenty of the 34 examples also feature Iron Bolt. The early goal is to notice the exchange and the vacated square. The next pair of ideas explains why some defenders cannot move again.

### Count what stands between the cannon and the general

**5. Smothered Cannon.** Return to one move. A hostile advisor can serve as the screen. In `38gRK`, a4–a10 fires across the advisor on d10. Its own partner occupies e9. The advisor cannot step there to remove the screen. This is a useful correction to the habit of looking for a second friendly cannon in every position.

**6. Iron Bolt.** Change the count from one screen to two. The central cannon is silent for now. If one defender leaves the line, the other becomes its screen. In `fq7tI`, the chariot goes from d5 to d10. The advisor on e9 cannot take it because the elephant on e8 would then be the single screen. The red general on d3 also protects d10. Work through the apparent capture on the imagined board. Simply telling someone that a piece is pinned leaves out the reason.

**7. Double Chariots Threatening the Advisor.** Bring back the central advisor exchange. In `qsse9`, the two chariots flank the advisor, f9–e9 takes it, and the chariot on d9 protects the arrival. Compare this with the earlier sacrifice. A central capture can leave a supported checker in place or draw another advisor out. The two chariots can also have to assemble the formation first. Forty of 69 positions share the Double Chariots tag, so the earlier work on guarding exits pays off.

**8. Crowning.** The new difficulty is simultaneous check. A chariot or soldier immediately in front of the general can also be a cannon screen. In `4uLaD`, e8–e9 takes a horse. The chariot checks directly and the cannon on e7 checks through it. An advisor capturing on e9 would simply supply a new screen. Check separately what protects the piece against capture by the general. Here the other cannon on e2 can use e7 as its screen.

**9. Heaven and Earth Cannons.** Read the Iron Bolt idea twice at right angles. Just before the finish, each cannon has two defenders between it and the general. In `R5ERD`, trace the e-file and rank 1 before the chariot takes the advisor on d1. Following only one cannon makes the other defenders look free to intervene. The finishing attacker can also be a soldier.

**10. Double Toast.** Combine the willingness to sacrifice with screen counting. In `X98bc`, the first cannon takes on c1, an elephant takes that cannon, then the second cannon takes on c1. Both cannons use the piece on c5 as their screen. Keep looking at the same destination while the attacker changes. This differs sharply from a double-cannon stack, where both cannons survive. Twenty-four of the 25 examples take two moves.

**11. Cannons Sandwiching Chariot.** The moving piece and the checking piece can differ. The two cannons function like one long-range attacker alongside a chariot. In `ild47`, f10–f9 sets up the cannon check on rank 9, the general moves to d10 and h2–h10 checks on rank 10. The cannons still guard the way back. Other lines end with the cannon giving check and the chariot guarding the exit. This is why the theme belongs after both Double Chariots and Double Cannons.

### Bring the soldier into the palace

**12. Centroid Pawn Attack.** A crossed soldier can guard three neighboring points. A central soldier facing a general in a back corner covers the two exits that matter. In `my91J`, the soldier stays on e9, covering e10 and f9, and a chariot takes the advisor on d10. Moving the soldier because this is a soldier lesson would spoil the net. A sparse position can even end in stalemate, as in `xG1K7`. Only 12 of 825 examples take one move. The simple shape is often buried at the end of a much longer line.

**13. Double Ghosts Knocking.** The familiar pair flanking the palace center now moves one step at a time. After crossing the river, a soldier can move sideways, and it can still advance. In `voMPd`, the soldier on d9 goes straight to d10 to take an advisor. In `ASyau`, g9–f9 first puts the other soldier in place, then after f10–e10 the soldier on d9 takes the advisor on d10. Seeing two soldiers beside the center does not dictate a capture on the center. Of 77 examples, 39 also have a Centroid Pawn finish.

**14. Three Chariots Harassing Advisor.** The name describes the work the pieces do. At least one of the three is a soldier. In `8NyyT`, d7–d10 removes the advisor, the general comes to e9 and c9–d9 gives the last check. The chariot on d10 protects the soldier and the one far away on f4 controls f9. Other examples involve a pin or an attacker sacrificed along the way. A learner has to keep track of an earlier contribution even after the piece has gone. This makes a short example more informative than simply counting attackers on the final board.

### Learn the horse's reach one post at a time

A useful habit is to trace the long part of the L first. The first orthogonal step is the horse's leg. If occupied, that route fails. On an imagined capture, remove the captured piece and vacate the general's old point before tracing again. The same horse can guard a new point after either change.

**15. Elbow Horse.** Start beside the palace at the height of its middle rank, c9 or g9 against Black, c2 or g2 against Red. In `bpsCY`, e3–c2 checks the general on e1 through a clear d2. In `tTkZ5`, the horse is already on c9, guarding e10, and the chariot gives check along the d-file. The large supply supports practicing the direct horse check separately from the stationary horse's contribution. Of 558 one-move lines, 444 move a horse and 92 move a chariot.

**16. Palcorner Horse.** Move the reference point inside the palace. In `XnybR`, g6–f8 checks e10 because f9 is clear. The soldier on e8 covers e9. A learner who sees the correct corner still needs to inspect the leg. Any of the four palace corners can qualify, and the horse may guard a capture or exit. Compare the elbow and corner side by side in memory by asking which point the horse must reach after the general takes a step.

**17. Octagonal Horse.** Keep the horse on a palace corner and put the general diagonally opposite. The horse does not attack that opposite corner directly. In `RCRwk`, the horse on d10 attacks e8 and f9. The chariot's e9–f9 check works because the general on f8 can neither move to e8 nor take the chariot. In other positions one route may be blocked or covered by another attacker. Of 584 examples, 573 also carry Palcorner Horse. This is a refinement of the previous skill, so teach them together in that order.

**18. Angler Horse.** Move the horse just outside the palace on its front rank, c8 or g8 against Black, c3 or g3 against Red. In `LLlYR`, the c8 horse guards the center e9 and the chariot's destination d10. The chariot comes from f10 to check the general on d9. Tracing those two Ls explains why the chariot can stand so close. Only 47 of 280 one-move examples actually move a horse. Two hundred move a chariot. Looking for the horse check first is now often misleading.

**19. High Angler Horse.** Move the post one rank farther from the defending back rank to c7 or g7 against Black, c4 or g4 against Red. Ask again which targets are in reach. In `qRm0V`, e6–g7 checks the general on f9 through g8. A familiar palace outline can tempt the player to reuse the previous horse's targets. Following the general away from its starting point increases the effort again.

**20. Horse Cannon Checkmate.** The horse provides a screen and guards an escape. It has to do both in the same position. In `dOxLT`, c7–e8 lets the cannon on e7 check the general on e10 and covers d10 and f10. In `vGQF4`, the horse is in place and the cannon moves from a4 to a2. Of 182 one-move examples, 105 move a horse and 73 move a cannon. The remaining four show why a fixed instruction to move one of those pieces can be wrong even in a one-move exercise.

**21. Double Horses.** One horse gives check, another alone controls an empty escape. In `x3o9h`, d7–b8 checks d9 while the horse on f7 covers d8 and e9. Inspecting the two legs of the supporting horse matters as much as finding the check. Once the direct cases feel safe, changing which horse moves second makes the learner keep both sets of targets in mind.

**22. Single Horse Captures the King.** This name can be particularly misleading. In all 57 examples the losing side is **stalemated**. The task is to leave it without a legal move. In `GHoFG`, the general captures a soldier on d2. The horse on d10 already covers e8 and f9, just as in `RCRwk`. This time the last move removes the opponent's remaining mobile piece. The general is safe from check yet has nowhere to go. This comparison separates finding a check from proving the game is over.

**23. Spring Horse.** Now deliberately look for a blocked leg. In `wNFdV`, the chariot on c3 is in the way of the horse on b3. Moving it to c1 uncovers check on d2 and covers d1. Many destinations could free the leg. The other job of the move decides which one works. The order matters here. A player who has already solved an octagonal net and a stalemate is more likely to inspect that last escape.

### Put a familiar ending together from farther away

**24. Repatriation of the Buddha.** One soldier gives the last three checks, driving the general to its home point. In `Kjekp`, f4–f3 and f3–f2 advance, then f2–e2 turns sideways to capture an advisor as the general reaches e1. The tempting error is to keep going straight. The six available examples warrant a brief visit supported by prior soldier work. They cannot establish mastery of every defense. A cannon can help, but the classifier requires the soldier's three checks and the general's return, regardless of which piece helps.

**25. Moon Scooping.** All 21 examples share White Faced General and the shortest takes five moves. In `QYlSm`, the first check sends the general from d10 to d9. Now the cannon can go **behind** it to d10. The general itself becomes the screen for a threat against the defending chariot on d3. When that chariot leaves the file, the attacker still has to arrange the final chariot check on d5. The learner must see a nonchecking threat, remember the useful open file and reconnect it to the second idea of the course. This is a better final test of planning than merely adding one more forced capture.

## How to practice without teaching the answer

**Use a stone as a small unit of attention.** The Kids garden has 15 playable stops leading to a destination. Three puzzles per stop yield 45 opportunities per map. One stop can establish a relationship, let the player try it again and show it in a different position. The destination is a natural break. The same count has a very different cost on a five-move map, where three puzzles can mean 15 decisions. Reopening the map after a single stone should feel like normal use.

**Fade one kind of help at a time.** An arrow and destination star make the move a worked example. Revealing only the current move lets the player see the defense before looking at the next arrow. A piece highlight leaves the route to the player. A verbal cue alone leaves both piece and route open. A neutral position later asks the learner which idea applies. In a long line a guided opening can leave the familiar finish for the learner. [Renkl and colleagues](https://www.tandfonline.com/doi/abs/10.1080/00220970209599510) found benefits for similar problems when worked steps were withdrawn gradually, particularly when learners completed the last steps first.

**Repeat the relationship, then vary the decision.** A run of Double Cannons helps a new player notice what stays the same. A later comparison with Smothered Cannon makes the player find out whose piece is the screen. The same principle applies to Elbow and Angler, or to a sacrifice and a supported capture on e9. [Carvalho and Goldstone](https://pubmed.ncbi.nlm.nih.gov/28333507/) found that grouping examples encouraged attention to common features, while alternating categories encouraged attention to differences. [Rohrer and colleagues](https://files.eric.ed.gov/fulltext/ED595322.pdf) tested the benefit of asking students to choose the appropriate method among mixed mathematics problems in seventh-grade classrooms.

**Return after intervening work.** A corrected move while the answer is still visible is a useful rehearsal. A different position several stones or maps later gives better evidence of recall. Keep older ideas available early, then widen the range of possible answers. The position sequence creates gaps in practice. Only actual use across sessions creates gaps in time. [Roediger and Karpicke](https://pubmed.ncbi.nlm.nih.gov/16507066/) found that immediate fluency and delayed recall could tell different stories. [Cepeda and colleagues](https://laplab.ucsd.edu/articles/Cepeda%20et%20al%202008_psychsci.pdf) showed that the useful spacing interval depends on how long learning needs to last.

**Let success mean different things at different stages.** A guided finish establishes that the learner can follow the idea. Choosing a destination demonstrates more. Selecting the piece and finding the finish several maps later is stronger evidence still. A title, recent sequence or narrowly filtered pool can continue to provide help after the arrow goes away. The rating weight should reflect the assistance available before the answer. A wrong first attempt followed by a successful correction is valuable practice and should remain distinguishable from an independent first solve.

**Let the board do the prompting before teaching alternatives.** Familiar positions can reappear in unfamiliar company. A player who sees two cannons may need to use just one, keep both in place or win a piece elsewhere. Silence is purposeful at that point. Repeatedly telling the learner to look for a hidden tactic would itself become a clue. A fixed course can approach the uncertainty of Healthy mix while leaving the live service to personalize subsequent practice.

These studies support the teaching principles. The precise number of maps, three-puzzle groups, ordering and rating weights are curriculum choices. No beginner performance data from this course were available. The most useful check after release would compare independent first attempts in the first unmarked group and again on a later mixed return. A sharp drop only on return suggests dependence on the theme cue. Repeated trouble on the very first unmarked group suggests the transition came too soon. Separate a legal but unaccepted move from a missed idea before drawing either conclusion.

## Reproducing the inventory figures

Use the local inventory `2a35eeb344734a9e940e70c031ae9759/puzzle-inventory.json` under `data/local/production-snapshots`, SHA-256 `dc860395db8e25c33cc7dd936a2a7c454fb78693e71776731b6bb02f902ba7ce`. Filter out retired records, intersect each ID's tags with the first five Basic Kills categories and group by half the number of space-separated moves in `line`. The inventory has 31,208 records with the mate objective and 755 with the tactic objective. Count each ID once per qualifying theme, irrespective of alternative lines.

For piece and check comparisons, start from the stored FEN and play the first move before counting the learner's turns. The audit used the catalogue's [position replay](../../tools/xiangqi_data/puzzle_mining/position.py) and [geometric attack inspection](../../tools/xiangqi_data/puzzle_mining/attack_evidence.py). A repeated piece in two moves must depart from its previous destination. A capture of a blocker must land on the intervening reply's destination. The [native rules trace](../../tools/puzzle_map/Trace.java) supplies the legal reply counts. The [strength extract](../../tools/puzzle_map/strength.py) supplies the play counts. Geometric checks alone do not prove uniqueness, forced replies or comparative difficulty for a human.
