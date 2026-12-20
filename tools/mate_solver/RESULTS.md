# Forced mates in regular puzzle playback

The [n−1 rebaseline and failure study](ADJUDICATION.md) follows up on the
4.167-second case below. It measures the time until a proven defense is
ready from move submission, separately from the paced reply and recovery of
winning alternatives. The original measurements below retain their original
worker counts, evidence and denominators.

## Executive summary

**Benchmark version.** These measurements predate the change to one fewer
worker than the reported CPU count for more than three remaining turns.
That change reduces the two-core pool from two workers to one and increases
the 32-core pool from 16 to 31. The tables describe the tested configurations.
See [current playback rules](../../doc/PUZZLE_PLAYBACK.md) for the new policy.

Two ten-position checks in Edge on 32 logical CPUs selected 31 workers
above the threshold and 16 below it. All six accepted lines in each run
passed independent replay. One inconclusive case, `oam4K-0`, took 4.305 s
during other tests and 4.167 s when repeated. The engine reported 3.914 s
on the repeat. Include client and validation time in future comparisons.
These small checks do not establish the new policy's detection rate.

**Regular puzzle playback keeps the original move allowance and all published alternatives.** The existing rating controls and result submission stay in place. Playback accepts any qualifying mate it finds within the allowance. It shows the defense at one second if the verdict is ready, otherwise as soon as it has a verdict, up to a four-second decision budget. An inconclusive timeout still fails the attempt.

**Detection improved.** On 6,824 independently verified alternatives, the former one-second engine recovered 70.72% on two virtual CPUs. The new browser path with move validation and pacing found 96.16% in one second and 99.38% in four. The extra time saved 220 of 262 would-be failures. The mean wait was 1.046 seconds.

**The typical wait depends on move choice.** With one fresh search per ten replies and the same choices as the 2,500-game mixed test, the mean is about 1.09 seconds. About three replies in a hundred need extra time. In the same-board comparison of positions with more than three turns left, random alternatives lead to more timeouts. We have not measured how often players choose these moves.

**The 99.38% figure does not generalize to all alternatives.** The larger benchmark selected positions where a reference search had already found a win. When we sampled 2,500 departures without checking the score first, we could verify at least 1,213 wins. The desktop browser rejected 11 of them. Four-core Android rejected 61 and two-core Android rejected 59. Further wins could remain among the timeouts. The risk for individual players depends on their choices and device. We have no measurements from physical phones.

[How the search works](#how-the-search-works) · [Sampling and limitations](#test-population)

## Browser playback with the timer

These tests use the application evaluator after engine preparation, including the initial move request, local rules validation and the reply timer. Desktop Chrome reported 32 logical CPUs. Android 4 and Android 2 are Chrome on emulators with four and two virtual CPUs. The timing ends at the callback. A decision ready at 200 ms and delivered at 1,003 ms counts as ready within one second. The clock column includes the actual timer delay. The tests exclude screen painting, a remote server and cold startup.

A published or previously accepted reply is scheduled for one second after the move. A fresh search can return a qualifying win or a proven escape before then. The client waits until the same one-second mark to play the defense. Later decisions play as soon as they are validated. A still-inconclusive position at four seconds counts as a failure, and a practice retry can search it again. An engine or rules-service error remains unscored. Real scheduling and validation can delay the display.

We checked the browser controller at 35, 40, 1,000, 1,735, 2,200, 3,945, 3,950 and 3,999 ms. We also tested a long animation, cancellation, malformed evidence and a rapid first move during setup. The adult app uses the same deadlines. Each client reuses the validated defense so that displaying it does not require another network round trip.

### Following a published solution

We played 192 puzzles from different source games, including 103 with multiple solutions. Each primary solution had at least one defensive reply. The desktop controller played all 785 defenses in the correct order and made no engine evaluation or move requests. The clock runs from player submission until the defense enters the game tree.

| Browser |    Median |      Mean | 95th percentile |   Maximum | Before 1 s |
| ------- | --------: | --------: | --------------: | --------: | ---------: |
| Desktop | 1001.3 ms | 1001.4 ms |       1002.4 ms | 1003.4 ms |          0 |

### When the player makes a fresh choice

We took one move per game across 2,500 games without filtering on success. We selected the highest-ranked move outside the solution after a 65,000-node screen. The live evaluator receives no screen result. Each first reply in this table requires new analysis. This test includes both short and long puzzles.

| Browser   | Continued | Proved escape | Timed out | Needed extra time | Mean clock |
| --------- | --------: | ------------: | --------: | ----------------: | ---------: |
| Desktop   |     1,204 |           600 |       696 |            29.96% |    1.860 s |
| Android 4 |     1,152 |           595 |       753 |            32.72% |    1.935 s |
| Android 2 |     1,154 |           597 |       749 |            32.44% |    1.929 s |

| Browser   | Mean if continued | Mean if failed | Failed with >3 turns left | Extra waits among those failures | Extra time spent on timeouts |
| --------- | ----------------: | -------------: | ------------------------: | -------------------------------: | ---------------------------: |
| Desktop   |           1.035 s |        2.627 s |                   3.696 s |                            91.2% |                        97.3% |
| Android 4 |           1.055 s |        2.687 s |                   3.724 s |                            91.7% |                        97.0% |
| Android 2 |           1.050 s |        2.683 s |                   3.722 s |                            91.7% |                        97.0% |

After subtracting the one second every reply receives, about **97% of the extra waiting time came from searches that timed out**. This explains why faster detection of easy mates barely changes the overall wait. The unresolved cases dominate the experience. Some are legitimate wins, so ending an inconclusive search early would make grading less reliable.

### Estimated experience over all replies

Here, 90% of defensive replies follow a published or previously accepted line. The remaining 10% have the same mix as the 2,500 fresh departures. A different player or collection of puzzles can give a very different result. These figures are per defensive reply. They exclude terminal player moves, over-the-network round trips and timer jitter.

| Browser   | Mean scheduled wait | Need extra time | Reach timeout | Known wins missed per 1,000 replies |
| --------- | ------------------: | --------------: | ------------: | ----------------------------------: |
| Desktop   |             1.086 s |           3.00% |         2.78% |                               ≥0.44 |
| Android 4 |             1.093 s |           3.27% |         3.01% |                               ≥2.44 |
| Android 2 |             1.093 s |           3.24% |         3.00% |                               ≥2.36 |

A second scenario assigns one fresh departure to every attempt. We count the stored prefix, the first defense and the remaining line if accepted. A failed move ends the attempt. Desktop averages 1.190 s across 11,327 replies, with 6.6% needing extra time. Android 4 averages 1.219 s across 10,627 replies, with 7.7% needing extra time. Android 2 averages 1.218 s across 10,626 replies, with 7.6% needing extra time.

## How many valid alternatives did the browser miss?

### First test, 6,824 verified wins from the reference search

All 6,824 positions came from different source games. The reference search found each win before timing. An independent verifier checked a strategy against every legal defense within the remaining allowance. For this particular timing test we completed the full set on two virtual CPUs before the lone-worker change. The two-worker policy is the same. The separate search-only comparison below covers all three hardware profiles.

| Browser   |   Ready by 1 s |   Ready by 4 s | Missed by 4 s | 95% interval at 4 s | Mean clock |
| --------- | -------------: | -------------: | ------------: | ------------------: | ---------: |
| Android 2 | 6,562 (96.16%) | 6,782 (99.38%) |            42 |        99.17–99.54% |    1.046 s |

Each cell below counts the wins ready by one second and by four seconds in the same continuous search. The length is the maximum number of further player moves in a verified strategy, including the winning move. It can exceed the minimum.

| Further moves |  Wins |     Android 2 | Two-core mean clock |
| ------------- | ----: | ------------: | ------------------: |
| 1–3           | 3,107 | 3,107 → 3,107 |             1.003 s |
| 4–6           | 2,083 | 2,078 → 2,083 |             1.005 s |
| 7–9           | 1,078 | 1,015 → 1,069 |             1.057 s |
| 10–12         |   399 |     297 → 390 |             1.224 s |
| 13–15         |   128 |      56 → 110 |             1.838 s |
| 16–22         |    29 |        9 → 23 |             2.282 s |

The 556 strategies of ten moves or more represent 8.15% of the sample and account for 33 of 42 missed wins on two virtual CPUs. On turns one and two that browser missed 38 of 2,662 wins. On turn three or later it missed 4 of 4,162. Only 29 strategies took 16–22 moves. Their detection rate of 79.3% has a wide 95% interval of 61.6–90.2%.

### Second test, 2,500 moves selected before the outcome was known

For each known win we verified a full strategy covering every legal reply. Candidates came from reference searches, offline checks and the different device trials. This found at least **1,213 wins** in 2,500 moves. Each device is compared with that same set. A new proof can increase the number of known misses. A device that helps find the test answers can look unusually good. Treat these counts as lower bounds on false failures. The rates on known wins describe this set only.

| Browser   | Known wins | Found by 1 s | Found by 4 s | Rejected wins | Share of all moves | Mean clock on known wins |
| --------- | ---------: | -----------: | -----------: | ------------: | -----------------: | -----------------------: |
| Desktop   |      1,213 |        96.3% |        99.1% |            11 |              0.44% |                  1.058 s |
| Android 4 |      1,213 |        90.6% |        95.0% |            61 |              2.44% |                  1.204 s |
| Android 2 |      1,213 |        91.2% |        95.1% |            59 |              2.36% |                  1.193 s |

All accepted lines passed legal replay. The full strategy check was incomplete for 2 desktop acceptances. We excluded these from the known wins. All acceptances on both Android profiles have a verified strategy.

The verified strategies average **5.48 further moves** (95% interval 5.24–5.72), versus 2.61 on the remaining published line. The median was 4, the 90th percentile 12, the 95th percentile 14 and the maximum 26. For 203 of these wins (16.7%), the verified strategy lasted at least ten further moves.

| Turn of departure | Moves sampled | Wins verified | Mean further moves | 90th percentile | Desktop misses | Android 4 misses | Android 2 misses |
| ----------------- | ------------: | ------------: | -----------------: | --------------: | -------------: | ---------------: | ---------------: |
| First             |         1,456 |           498 |               7.90 |              14 |             10 |               50 |               49 |
| Second            |           387 |           186 |               4.04 |               9 |              1 |                2 |                2 |
| Third or later    |           657 |           529 |               3.71 |               8 |              0 |                9 |                8 |

| Further moves | Known wins | Share of wins | Desktop by 1 s → 4 s | Android 4 by 1 s → 4 s | Android 2 by 1 s → 4 s |
| ------------- | ---------: | ------------: | -------------------: | ---------------------: | ---------------------: |
| 1–3           |        516 |         42.5% |            516 → 516 |              516 → 516 |              516 → 516 |
| 4–6           |        302 |         24.9% |            302 → 302 |              302 → 302 |              302 → 302 |
| 7–9           |        192 |         15.8% |            190 → 191 |              185 → 191 |              184 → 190 |
| 10–12         |        110 |          9.1% |             98 → 103 |                73 → 94 |                81 → 94 |
| 13–15         |         53 |          4.4% |              42 → 51 |                15 → 34 |                16 → 36 |
| 16–26         |         40 |          3.3% |              20 → 39 |                 8 → 15 |                 7 → 16 |

The selection rule favors easier wins in the first sample. Of the verified wins in this mixed test with more than three turns still allowed, the same reference found 967 and missed 118. Desktop found 110 of those 118 harder wins within four seconds. Android 4 found 59 of those 118 harder wins within four seconds. Android 2 found 61 of those 118 harder wins within four seconds. Overlap between samples means their counts cannot simply be added.

The browser has no access to any offline answers. We stopped optional repeat runs and a partial offline review when preparing the release. The tables use complete device cohorts. Additional timeouts may hide wins.

### Scheduling limits

A timeout is different from an engine or rules error. A valid but inconclusive evaluation fails at the deadline. Errors leave the attempt unscored. The clock can run slightly over budget while a result travels back or the app schedules the defense.

| Browser, mixed test | Normal median | Normal 95th percentile | Over 4.05 s | Latest clock | Before scheduled time |
| ------------------- | ------------: | ---------------------: | ----------: | -----------: | --------------------: |
| Desktop             |     1001.5 ms |              1002.5 ms |           0 |      4.004 s |                     0 |
| Android 4           |     1003.1 ms |              1004.9 ms |           6 |      4.081 s |                     0 |
| Android 2           |     1002.3 ms |              1003.6 ms |           2 |      4.074 s |                     0 |

The two-core emulator stopped responding after 5,636 observations in the 6,824-game timing run. We preserved the completed rows, resumed with the first unfinished case and verified the full order and winning lines. The earlier four-core interruption during a translated library test is described separately below.

## What changes after a deviation

### Published distance and the new winning strategy

This breakdown uses the 6,824 verified wins from the first test. The mean number of player moves remaining on the published line after the same turn was **2.40**. The mean length of a verified strategy after deviating was **4.59** (95% interval 4.51–4.66). This adds **2.19 player moves** on average (95% interval 2.14–2.24). The length counts moves after the player deviated. It is the longest branch of one verified strategy. A faster win may exist.

| Turn | Games | Mean moves to win | Median | 90th percentile | Mean extra moves | Two-core playback misses |
| ---- | ----: | ----------------: | -----: | --------------: | ---------------: | -----------------------: |
| 1    | 1,797 |              7.40 |      7 |              11 |            +2.73 |                       30 |
| 2    |   865 |              5.24 |      5 |               9 |            +2.48 |                        8 |
| 3    | 1,300 |              3.72 |      3 |               7 |            +2.03 |                        1 |
| 4–5  | 1,726 |              3.28 |      3 |               6 |            +1.90 |                        3 |
| 6+   | 1,136 |              2.64 |      2 |               5 |            +1.73 |                        0 |

The first two turns contributed 39.0% of wins and 90.5% of misses on two-core Android. More complex starting positions and the distance still to play can both contribute. A published line is a practical baseline. We found a shorter strategy in 76 cases, the same length in 304, and a longer one in 6,444. In 532, the strategy took at least six extra moves. It would take at least twice the original length in 806 cases.

The engine in the separate search-only test can choose a different qualifying mate. Among the wins it accepted, the two-core engine returned continuations averaging 5.13 moves and the seven-worker desktop engine averaged 5.20. These figures describe the lines a player could follow to finish. The verified strategies give a common yardstick for comparing detection across devices.

### Published length and the range of alternative wins

We also screened all 31,742 active mate puzzles, including one- and two-move puzzles. We tested each first turn and one seeded later turn where available. Of 56,900 sampled positions, 969 had no unpublished move available. On the other 55,931 we took the highest-ranked unpublished move after a 65,000-node search. A separate reference found **24,824 lines** ending in a win within the allowance. The rules engine replayed all 24,824 lines. Their mean length was 4.49 further moves, with a median of four and a 90th percentile of nine.

The table narrows the catalog sample to the 40,911 departures made on turn one or two. The reference found 13,070 qualifying lines. Percentages for the length bands use those lines as the denominator within each row. Each line counts only the player's moves after leaving the published solution.

| Published length | Moves tested | Lines found |     Mean |   1–3 |   4–6 |   7–9 | 10–12 | 13–15 | 16–22 |
| ---------------- | -----------: | ----------: | -------: | ----: | ----: | ----: | ----: | ----: | ----: |
| 1–2              |       14,536 |       2,812 |     1.63 |  100% |    0% |    0% |    0% |    0% |    0% |
| 3–4              |       10,214 |       3,797 |     4.81 | 31.9% | 47.2% | 17.3% |  3.6% |    0% |    0% |
| 5–6              |        8,365 |       3,698 |     6.96 |  1.7% | 51.2% | 32.6% | 10.3% |  3.9% |  0.3% |
| 7–8              |        5,429 |       2,086 |     8.60 |  0.2% | 15.8% | 56.0% | 19.9% |  6.5% |  1.6% |
| 9–10             |        1,809 |         578 |     9.94 |    0% |  8.0% | 38.8% | 39.3% | 11.2% |  2.8% |
| 11–16            |          558 |          99 |    11.67 |    0% |  5.1% | 19.2% | 40.4% | 24.2% | 11.1% |
| **All**          |   **40,911** |  **13,070** | **5.62** | 31.3% | 31.1% | 25.0% |  9.2% |  2.8% |  0.5% |

Of these 13,070 lines, 1,637 (12.5%) required at least ten further moves and 438 (3.4%) required at least thirteen. The catalog study uses exhaustive search through three remaining turns and a depth-34 reference with a six-million-node limit elsewhere. Legal replay checks a particular line. The smaller 6,824-game study above separately verifies every defense. Failure to find a line in the catalog study is inconclusive.

This sampling gives every puzzle a first-turn observation and gives longer puzzles one later observation. An equally likely puzzle followed by an equally likely turn is a different model. Weighting the first turn by 1 / N and the sampled later turn by (N − 1) / N for a published length of N gives an estimated **3.73 further moves** among qualifying lines. Testing only the first move gives **6.48**. These are different choices of denominator, and no per-turn human action frequencies have been assumed.

## How much the choice of move matters

In the separate seven-worker desktop test, we compared **two moves from each of the same 1,553 positions**, one position per source game. The prefix, position, side, turn allowance and published moves were fixed. We used the most promising unpublished move from the short screen and a seeded, uniformly chosen other unpublished move. These positions all have more than three turns available. The other choice excludes the screened move. There were 34.1 eligible unpublished moves per position on average. Both moves are legal in every pair. The website rules checked all 3,106 positions and legal reply lists.

| Seven-worker desktop        | Top alternative | Random other move |
| --------------------------- | --------------: | ----------------: |
| Continued                   |     850 (54.7%) |       351 (22.6%) |
| Proved escape               |       69 (4.4%) |       192 (12.4%) |
| Inconclusive failure at 4 s |     634 (40.8%) |     1,010 (65.0%) |
| Ready by 1 s                |     873 (56.2%) |       485 (31.2%) |
| Resolved during extension   |       46 (3.0%) |         58 (3.7%) |
| Mean scheduled wait         |         2.259 s |           2.987 s |

On these same boards, changing the move increased the average wait by **0.728 seconds** (paired 95% interval 0.646–0.810) and the probability of an extension by **25.0 percentage points** (22.2–27.8). For the 830 first-turn departures the two means were 2.725 and 3.320 seconds. For the 541 moves made on turn three or later they were 1.541 and 2.459 seconds.

Move type matters to this comparison. Of the top alternatives, 413 (26.6%) gave check, 253 captured without check and 887 were quiet. For the random alternatives the corresponding counts were 80 (5.2%), 79 and 1,394. Checks include checking captures. The difference in the two policies includes these changes in the kinds of moves they select.

Suppose 90% of replies follow a published or already accepted continuation. For the remaining 10%, picking the top alternative gives a mean of 1.126 seconds and 4.38% of all replies need extra time. Choosing the random other move gives 1.199 seconds and 6.88%. This comparison leaves out the shortest puzzles so that both policies use the same positions. The next sample includes those short cases.

### How often either move leads to a line within the allowance

We tested the same choice rule on a larger set of **9,021 pairs from different games**. The timing sample above is a subset. We applied the same depth-34 reference with a six-million-node limit to both choices. Every reported winning line finished within the original allowance and passed legal replay. These percentages describe how often that reference found such a line. It can miss existing wins.

| Turn of departure | Pairs | Top alternative, line found | Other move, line found | Mean further moves after the top alternative | Mean after the other move |
| ----------------- | ----: | --------------------------: | ---------------------: | -------------------------------------------: | ------------------------: |
| First or second   | 5,860 |               2,024 (34.5%) |             420 (7.2%) |                                         6.92 |                      7.91 |
| Third or later    | 3,161 |               2,446 (77.4%) |          1,342 (42.5%) |                                         3.15 |                      4.28 |
| All               | 9,021 |               4,470 (49.6%) |          1,762 (19.5%) |                                         4.86 |                      5.14 |

The two averages in each row are conditional on finding a win after the indicated move. The winning subsets differ. Comparing choices on the same boards controls where players start. It cannot establish the probability that a human will make either move. Early and later departures are different samples.

## Further departures and seven-worker timing

For each of 2,500 source games we took the best unpublished alternative from a short screening search. The sample includes both successful and unsuccessful moves. The same seven-worker desktop run supplied the one- and four-second observations. The independent rules engine replayed all 1,187 credited lines.

| Decision                        | Ready by 1 s | Resolved later | Still inconclusive at 4 s |
| ------------------------------- | -----------: | -------------: | ------------------------: |
| Mate within the remaining turns |        1,151 |             36 |                           |
| Proved escape                   |          583 |             17 |                           |
| Timed failure                   |              |                |                       713 |

Independent checks confirmed all 600 proved escapes in this sample, including the 17 resolved during the extension. We matched 514 to the exhaustive short study. The site's rules proved five immediate counter-wins and 64 forced counters or perpetual checks. For the remaining 17, a separate full legal search after the chosen defense ruled out a win by the player within the allowance. Two of these verifications needed more than 400 million nodes offline. These proof checks cover only the 600 explicit escapes. They do not establish what happens in the 713 timeouts.

Out of the 1,187 continuations, 36 (3.03%) needed more than a second. Among 1,313 failed moves, 730 (55.60%) needed extra time. All 514 failed moves with three or fewer turns left were decided within the first second. With more than three turns left, 730 of 799 failures (91.36%) took longer.

The extension rate was 30.64% (95% interval 28.86–32.48%). Most long waits were inconclusive failures. Of those 713 positions, 702 had at least seven turns left. All 642 positions with three turns or fewer were decided by one second. A deadline expiring says nothing conclusive about the existence of a forced mate.

| Share of all replies that need fresh analysis | Mean scheduled wait | Replies over 1 s |
| --------------------------------------------- | ------------------: | ---------------: |
| 0%                                            |             1.000 s |               0% |
| 5%                                            |             1.044 s |            1.53% |
| 10%                                           |             1.088 s |            3.06% |
| 20%                                           |             1.176 s |            6.13% |
| 50%                                           |             1.440 s |           15.32% |

If the player makes one such departure and then follows the chosen line or stops at failure, the 2,500 attempts contain 11,098 defensive replies. The resulting average is 1.198 seconds, with 6.90% of replies delayed. Changing how often a player deviates or which moves they choose changes the estimate.

We also measured 1,800 further departures after an earlier deviation. This sample required a playable continuation from the first departure. We excluded the retained reply at the new decision point and applied no win filter to the new move. The engine found 1,543 wins and proved 62 escapes in the first second. It found another 11 wins and proved another 17 escapes during the extension. The other 167 decisions timed out. Overall, 195 of 1,800 decisions (10.83%, 95% interval 9.48–12.35%) went beyond the first second. The mean wait was 1.291 seconds. The two samples represent different choices and positions, so we keep them separate.

A different sample used a seeded choice from the other legal moves. We excluded the published moves, the preferred alternative and the games in the short study. Among 1,600 departures, 343 wins and 157 escapes were ready in one second. A further 20 wins and 41 escapes were ready by four seconds. Another 1,039 timed out. This gives a **68.75%** extension rate (95% interval 66.44–70.97%) and a mean of **2.983 seconds**. With one such departure per ten replies, the overall mean would be 1.198 seconds and 6.88% of replies would take longer. This sample has a different mix of positions. It is a sensitivity check for less promising moves.

## How the search works

After a player leaves the solution tree, the opponent moves first. A forced win must work against **every legal defense**. Different defenses can require different continuations. Either checkmate or stalemate wins in Xiangqi. The player can use any line within the original move allowance.

- The client keeps the final single-line result that matches the engine's chosen move, even when a different worker previously reported more depth.
- With up to three turns left, the local solver tries to prove the win or find a defense that rules it out. It tries checks first and includes quiet moves. Incomplete work cannot establish an escape.
- With more turns left, Pikafish and the proof search share the engine, worker pool and four-second deadline. Short proofs help guide the search. Workers look for threats, including quiet moves, and can stop once they find an eligible mate. A worker that finds an overlong mate prompts the pool to search within the remaining turns.
- The website sends only the chosen variation for rules validation and reuses the result. The adult app keeps the network loaded when it changes the number of workers.

The move allowance and scoring stay the same. All engine computation runs locally. No new alternative lines or solutions from the offline study are shipped to players. A centipawn score can still trigger a lost-mate failure on a winning board.

## Test population

The read-only catalog audit found **31,742 regular checkmate puzzles from 24,648 source games**. It covered all active mate puzzles in `catalog_live` and checked 56,900 prefixes against the stored solutions. Of these, 969 offered no alternative. The other 55,931 deviations were nonterminal. Each excluded every published move at the selected point.

| Moves      | Stored solutions | Main test, moves to mate after deviating |
| ---------- | ---------------: | ---------------------------------------: |
| 1–3        |           14,186 |                                    3,107 |
| 4–6        |           10,596 |                                    2,083 |
| 7–9        |            5,893 |                                    1,076 |
| 10–12      |              983 |                                      400 |
| 13 or more |               84 |                                      158 |
| **Total**  |       **31,742** |                                **6,824** |

Stored solutions span 1–16 moves. The allowance is three times the stored length, except for two-move puzzles, which allow four. For the main study, the player had 6–41 turns remaining. The reference win after deviating took 1–22 more turns. The deviation plus its reference continuation exceeded the published length in 6,446 cases. A stored solution length is a different quantity from the length of a new mate starting after a player move.

The main study uses the highest-ranked unpublished move at a starting or later prefix. We split by source game before development and froze the engine and selection method before timing the original test games. The extension was developed with the training groups after the one-second study began. We froze its settings before timing the new policy on the same sample. We excluded previously studied games, games from the short study, previously seen boards and duplicate positions. The remaining 20,969 candidates yielded 6,824 distinct games with a qualifying reference win, one per game. Of these, 5,548 had several legal defenses and 4,470 had a quiet attacking move in the reference line. The study tests whether a known win is recovered. It does not estimate how often people play these moves.

The offline reference used single-threaded Pikafish with unrestricted repetition rules, depth 34 and a six-million-node cap. A qualifying line had to fit the turn allowance and end on a winning board. The site's independent rules engine replayed every reference line and every credited client line. The separate strategy audit checked one attacking choice at each attacking position against all legal replies. A legal principal variation alone cannot establish that all defenses lose. The broad comparison includes all qualifying reference lines. A separate audit checks strategy completeness.

The independent strategy check succeeded for **all 6,824 main games**. Summed over their verified strategies, it visited 40,957,696 boards and checked 28,814,643 defensive moves. Each board counts once within a strategy. The initial traces covered 6,822 games. Two games had incomplete traces and seven had a longer strategy than the reference line. Additional offline searches resolved all nine. The verified strategy now fits the reference length in all 6,824 games, including nine with a strictly shorter strategy. Three attempts to rule out a shorter mate exceeded 400 million nodes. Repeating those three searches with a 2.5-billion-node limit resolved all three. Only the offline audit uses these limits.

## Search performance before pacing

On desktop Chrome with seven workers, **6,784 of 6,824 winning deviations were ready by one second (99.41%)**. The same searches found 36 more wins by four seconds. Final detection was **6,820 of 6,824 (99.94%, 95% interval 99.85–99.98%)**. The one-second result has a 95% interval of 99.20–99.57%. Four wins would still have been graded wrong. Three searches found a mate outside the turn allowance and one returned an ordinary evaluation.

Only **40 of the 6,824 deviations (0.59%)** went past one second. Allowing the extension recovered 90% of these late cases. With a one-second minimum for replies and a four-second cutoff for an inconclusive result, the mean was **1.005 seconds** per deviation. Following the chosen continuation after one deviation would give a mean of **1.001 seconds** over 51,714 defensive turns. A terminal player move has no reply.

These are search timings from a prepared engine on reference wins. The player model assumes one deviation, with all other replies on the stored or newly accepted line. It excludes network, browser rendering and initial setup. Real mistakes can take longer because disproving a mate can be expensive.

| Elapsed   | Wins found | Wins still missing |
| --------- | ---------: | -----------------: |
| 1 second  |      6,784 |                 40 |
| 2 seconds |      6,812 |                 12 |
| 3 seconds |      6,816 |                  8 |
| 4 seconds |      6,820 |                  4 |

For a harder comparison we also looked at 71 distinct games where the depth-34 reference had missed the win and a deeper search found it. All 71 lines involved three or more quiet attacks. The engine found 43 wins by one second and 67 by four. Mean wait was 1.432 seconds. We report this deliberately difficult sample separately.

In **5,415 winning positions after a further departure** from an accepted line, 5,410 wins arrived within one second and 5,412 within four seconds. The mean scheduled wait was 1.002 seconds. Full strategies were verified for all 5,415 games. These games can overlap the main study. The controls below cover specific ways to lose.

## How much the extension helps on mobile

These measurements time the prepared search through the result callback. All three profiles started from the same 6,824 confirmed wins. The 1 s and 4 s columns describe **one continuous search**. The client waits until at least one second to schedule a reply. The means below use that schedule. The next set of tests includes the client's move requests and timer.

| Browser, workers |   Ready by 1 s |   Ready by 4 s | Wins recovered after 1 s | Missed | Mean wait |
| ---------------- | -------------: | -------------: | -----------------------: | -----: | --------: |
| Desktop, 7       | 6,784 (99.41%) | 6,820 (99.94%) |                       36 |      4 |   1.005 s |
| Android, 2       | 6,572 (96.31%) | 6,767 (99.16%) |                      195 |     57 |   1.047 s |
| Android, 3       | 6,635 (97.23%) | 6,795 (99.58%) |                      160 |     29 |   1.032 s |

For a player who made only such winning departures, the rate of extra waits was 0.59% on desktop, 3.69% on two virtual CPUs and 2.77% on four. With one such deviation and all other moves following the chosen line, the corresponding means over all defensive turns were 1.001, 1.006 and 1.004 seconds. The 95% intervals for final detection on the Android emulators were 98.92–99.35% and 99.39–99.70%.

### Remaining distance after the player's move

Each pair shows the wins recovered by one second and by four seconds. Length here is the longest branch in the verified strategy, which can differ from the reference line in the catalog study. The last column is the mean scheduled wait on two virtual CPUs.

| Further player moves | Games | Desktop, 7 workers | Android, 2 workers | Android, 3 workers | Two-core wait |
| -------------------- | ----: | -----------------: | -----------------: | -----------------: | ------------: |
| 1–3                  | 3,107 |      3,107 → 3,107 |      3,107 → 3,107 |      3,107 → 3,107 |       1.000 s |
| 4–6                  | 2,083 |      2,082 → 2,083 |      2,080 → 2,083 |      2,078 → 2,083 |       1.001 s |
| 7–9                  | 1,078 |      1,070 → 1,077 |      1,019 → 1,065 |      1,042 → 1,074 |       1.065 s |
| 10–12                |   399 |          390 → 398 |          295 → 385 |          324 → 389 |       1.264 s |
| 13–15                |   128 |          113 → 128 |           62 → 109 |           72 → 121 |       1.811 s |
| 16–22                |    29 |            22 → 27 |             9 → 18 |            12 → 21 |       2.438 s |

The allowance and the winning distance can differ substantially. The verified strategy used every remaining move in 77 positions. Two-core Android missed 11 of those 77 by the deadline. A generous allowance did not eliminate errors. Of 378 strategies needing ten or more moves with at least five to spare, it missed 21.

The two-core browser found 366 of the 556 wins needing at least ten moves by one second and 512 by four seconds. The extension rescued 146. For 13–15 moves, four-second detection was 85.2%. At 16–22 moves it was 62.1%, with just 29 games. The upper end has substantial uncertainty. These results quantify where the system still risks turning a winning try into a failed puzzle.

Over all distances the previous desktop engine returned an ordinary score on 975 winning positions. The new search recovered 941 of those in one second and 972 by four seconds. The two-core Android search recovered 1,928 of 1,984 such wins by four seconds. The four-core search recovered 1,773 of 1,801. The adjudication rule still requires a mate within the allowance.

### Which failures were proved?

On 744 separate control positions with an independently established counter-win or perpetual, all three browser searches rejected every attempt. Desktop proved 734 escapes within the first second and one more by the deadline. Two-core Android proved 733 in the first second and one more later. Four-core Android proved 732 in the first second and two more later. The remaining decisions used the timeout rule.

We also checked wins and losses against full legal search in three smaller samples. Both Android Chrome profiles gave the correct final grade in every case below. “Timed out” means the engine had no proof within four seconds and the scoring rule gave the correct grade on an independently confirmed loss.

| Turns left | Positions | Wins | Losses | Timed out on two cores | Timed out on four cores |
| ---------- | --------: | ---: | -----: | ---------------------: | ----------------------: |
| 1–3        |       212 |  141 |     71 |                      0 |                       0 |
| 4          |       283 |  201 |     82 |                      0 |                       0 |
| 5          |       682 |  503 |    179 |                     13 |                      28 |

The two-core engine found 502 of the 503 five-turn wins within a second. All other winning results in these three samples arrived within one second on both profiles. The proof helper works on a single worker. More workers can help the broader search without making an individual proof faster.

### Packaged Android libraries

Each library used three workers on four virtual CPUs. We extracted both libraries from the adult app's debug APK, checked their hashes on the emulator and tested the same 6,824 positions. These direct timings exclude Dart and display. Android ran ARM64 through translation on an x86-64 host.

| Library           |   Ready by 1 s |   Ready by 4 s | Exact M6 by 1 s → 4 s | Mean scheduled wait |
| ----------------- | -------------: | -------------: | --------------------: | ------------------: |
| x86-64            | 6,739 (98.75%) | 6,806 (99.74%) |             618 → 620 |             1.014 s |
| ARM64, translated | 6,428 (94.20%) | 6,736 (98.71%) |             614 → 620 |             1.078 s |

The four-core emulator stopped during the ARM64 run. We verified and kept the first 2,664 observations, restarted the guest and continued from the next position. We checked the combined file against the original order and replayed all credited wins. The two libraries above predate the single-worker change below. Their three-worker policy is unchanged.

## Comparison with the one-second searches

The old browser engine found 5,828 wins (85.40%) on the same positions. This comparison gives it credit for every legal winning line, even those delivered late. At one second the continuous seven-worker search gained 960 wins and lost four relative to this baseline. By four seconds it gained 992 and lost none. Both paired comparisons had p < 0.001. The number of missed wins fell from 996 to 40 in one second, then to four by the deadline.

| One-second desktop test                                                         |  Wins | Detection |
| ------------------------------------------------------------------------------- | ----: | --------: |
| Prior engine, four workers                                                      | 5,828 |    85.40% |
| Prior engine, corrected final-line handling, same search output                 | 5,831 |    85.45% |
| Mate-focused engine before the extension, four workers                          | 6,722 |    98.51% |
| Mate-focused engine before the extension, seven workers                         | 6,785 |    99.43% |
| Same seven workers with just 500 ms                                             | 6,706 |    98.27% |
| Same engine with the site's automatic 16 workers and local variation validation | 6,806 |    99.74% |

At four workers the mate-focused engine gained 904 and lost 10 relative to the prior engine (paired p < 0.001). The seven-worker test gained 957 and lost none. The extension also changed how workers verify escapes. We measure its effect using the one- and four-second points of the same continuous search to avoid attributing run-to-run variation to extra time.

### Android Chrome at one second

These comparisons use the original and mate-focused builds before the four-second policy. Each row covers the same 6,824 wins. Both prior-engine profiles get credit for valid late answers. All four mate-focused results below arrived within one second for every credited win.

| Virtual CPUs |          Prior | Mate search, same workers | Mate search, additional worker | Reference M6 with additional worker |
| ------------ | -------------: | ------------------------: | -----------------------------: | ----------------------------------: |
| 2            | 4,826 (70.72%) |            6,276 (91.97%) |                 6,609 (96.85%) |                             641/644 |
| 4            | 5,004 (73.33%) |            6,586 (96.51%) |                 6,648 (97.42%) |                             642/644 |

On two CPUs, using two workers gained 1,789 wins and lost six compared with the prior single worker. On four CPUs, using three workers gained 1,648 wins and lost four compared with the prior two. Both paired p-values are below 0.001. Each new profile recovered 5,187 of 5,190 reference wins in up to six moves. Longer wins remained harder. On reference lines of at least 13 moves, two workers recovered 70 of 158 and three recovered 84.

To check the margin on slower devices we repeated the test with a **500 ms limit**. Separately, we used the original one-second evaluator with local validation of the final line. The latter measurements exclude the initial move request. Each value counts wins returned by the indicated deadline.

| Test                            |      All 6,824 | Reference M1–6 / 5,190 | Exact M6 / 620 |
| ------------------------------- | -------------: | ---------------------: | -------------: |
| Two cores, 500 ms               | 6,319 (92.60%) |                  5,170 |            601 |
| Four cores, 500 ms              | 6,441 (94.39%) |                  5,180 |            610 |
| Two cores, 1 s with validation  | 6,546 (95.93%) |                  5,187 |            618 |
| Four cores, 1 s with validation | 6,643 (97.35%) |                  5,184 |            615 |

On each device two additional wins arrived after the one-second deadline with validation. Neither was counted in the table.

## Short decisions before extending the search

The exhaustive comparison includes 14,536 first departures and 2,237 further departures from those positions. Together they span 10,561 puzzles from 8,645 games. These are **16,773 decisions**, some from the same game. We counted the 3,749 wins separately from the 13,024 positions with an escape. A separate Scala verifier checked the solver's winning certificates through 60,313 terminal paths.

| Solver turns left | Could force a win | Opponent could escape |  Total |
| ----------------- | ----------------: | --------------------: | -----: |
| 1                 |               757 |                   992 |  1,749 |
| 2                 |             2,393 |                 8,656 | 11,049 |
| 3                 |               599 |                 3,376 |  3,975 |

Every short decision agreed with exhaustive search. The following measurements include the original outliers.

| Measurement                                             |   Budget | Median | 99th percentile |  Slowest | Over budget |
| ------------------------------------------------------- | -------: | -----: | --------------: | -------: | ----------: |
| Desktop Chrome, one worker                              |   500 ms | 1.7 ms |           17 ms |    76 ms |           0 |
| Two-core Android Chrome, one worker                     |   500 ms |  10 ms |           54 ms |   189 ms |           0 |
| Android APK, translated ARM64, one worker               |   500 ms |  28 ms |           99 ms |   819 ms |           1 |
| Four-core Android Chrome, through the playback decision | 1,000 ms |  72 ms |          158 ms | 1,034 ms |           1 |

The two direct browser runs proved every win and escape. ARM64 proved all wins and 13,023 escapes. On `xMqCY` the proof timed out and the ordinary score produced the correct failure. In 24 additional half-second searches and 24 one-second searches that position was proved in under 350 ms each time. The full playback run accepted every win and rejected every loss, with exactly one variation request per position. One winning decision on `ZOEG9` took 1,034 ms.

## Focused checks on exact distances and tight allowances

The seven-worker desktop run accepted **643 of 644** reference mates in six by one second and all 644 by two. The separate tight-limit study had 189 winning deviations with exactly six turns left. It accepted 188 by one second and all 189 by 2.213 seconds. Exhaustive testing ruled out a shorter mate for 169 of the 189. All 169 passed.

We found shorter wins for 24 of the 644 reference mates in six. For the remaining **620 exact mates in six**, a full strategy proved the win and exhaustive search ruled out a win in five. All 620 passed (95% interval 99.38–100%). Of these, 619 were ready in 500 ms and the last took 1,047 ms. The player could take a longer route in 357 of the 620 cases because the engine returned a slower qualifying win.

The desktop and both Android browser searches found all **620 exact mates in six** within two seconds. At one second they had found 619, 618 and 616, respectively. These positions often allow inefficient wins. On two virtual CPUs, 30 of the 57 misses came from the 157 longest verified strategies. A blanket claim of near-perfect one-second detection would hide this difference.

The original reference had 473 mates in seven. Full strategies and an exhaustive six-turn search established an exact minimum of seven for 201. Desktop and four-core Android found all 201 by one second. Two-core Android found 199 by one second and all 201 by four. We found shorter wins for another 22. The six-turn check for the other 250 reached its offline node limit, so those remain reference distances only.

### The “forced mate lost” error

In the exact six-move group we isolated positions where the previous engine returned an ordinary centipawn evaluation. These are the cases most like a player being told the mate had disappeared, then finding it in analysis.

| Exact M6 with an ordinary evaluation from the old engine | Cases | Recovered by 500 ms | By 1 s | By 2 s |
| -------------------------------------------------------- | ----: | ------------------: | -----: | -----: |
| Desktop                                                  |   118 |                 118 |    118 |    118 |
| Two-core Android                                         |   302 |                 289 |    300 |    302 |
| Four-core Android                                        |   251 |                 241 |    247 |    251 |

### Six turns left and hard positions

A position where the **shortest win needs all six remaining turns** gives the engine no leeway. The separate six-turn sample has 189 reference wins. A complete strategy and a failed exhaustive five-turn search establish the exact minimum for 169. In the other 20 we found shorter wins. The last row contains the games found by a deeper search after the original reference missed the win. The referee verified complete strategies for all 71, including 8 that needed additional offline searches on missing branches.

| Separate samples             | Games | Desktop by 1 s → 4 s | Two-core Android | Four-core Android |
| ---------------------------- | ----: | -------------------: | ---------------: | ----------------: |
| Six turns left, reference M6 |   189 |            188 → 189 |        180 → 185 |         182 → 187 |
| Exact M6 within that sample  |   169 |            168 → 169 |        160 → 165 |         162 → 167 |
| Deep-search wins             |    71 |              43 → 67 |          12 → 40 |           16 → 52 |

The two-core run missed four exact mates in six when there was no spare turn. In all four positions the engine reported a longer mate. The amount of time saved by a mate-focused search does not guarantee a win inside a tight allowance. These hard samples are kept separate from the main rate.

### When only one worker is available

Most devices can search in parallel. With one worker the engine has to decide when to stop looking beyond the move allowance. We tested using the helper's turn limit on that worker too. With nine or fewer turns remaining, it starts respecting the cutoff when search depth comes within six plies. The four-second deadline stays the same.

| One worker in desktop Chrome             | Games | Earlier search, 1 s → 4 s | Updated search, 1 s → 4 s |
| ---------------------------------------- | ----: | ------------------------: | ------------------------: |
| Six turns left, reference M6             |   189 |                 171 → 178 |                 183 → 187 |
| Exact M6 within that sample              |   169 |                 152 → 158 |                 163 → 167 |
| Main sample with at most nine turns left | 1,614 |             1,605 → 1,610 |             1,604 → 1,613 |

In the six-turn group, 14 games improved and two regressed at one second (paired p = 0.004). At four seconds ten improved and one regressed (p = 0.012). The average scheduled wait fell from 1.225 s to 1.056 s. There was no clear difference in the broader sample. Both versions graded all 704 wins and 261 losses in the separate four- and five-turn tests correctly. The new version needed the deadline for 39 of those losses, up from 37. These are single-worker tests on a desktop CPU. We kept the change for a lone worker. The multi-worker search policy is unchanged.

## Measurement conditions

The platform was a Windows development machine with a Core i9-13900HX and 32 reported logical processors. Desktop Chrome was 159.0.8154.107. The isolated Android emulators ran API 36, Chrome 133.0.6943.137, two or four virtual CPUs and about 2.4 GiB of guest RAM each. The APK contained optimized x86-64 and ARM64 engine libraries. ARM64 ran through translation. The host also ran offline verification jobs. Scheduling, emulation and contention affect speed. These runs do not certify an individual handset or iOS.

We used the same network, 16 MiB hash and one principal variation. For these tests, long mate searches on two reported CPUs used two workers. Larger devices used the higher of the ordinary half-CPU count and one less than the CPU count capped at seven. A single CPU used one worker. The proof helper counts toward the total.

The Android guests reported 2,532,296 and 2,531,836 KiB of total RAM. The WebAssembly heaps in the two- and three-worker one-second tests were 271 and 325 MiB. The seven-worker desktop engine used a 463 MiB heap. These are linear memory sizes including the hash table. They do not measure total browser memory or physical RAM in use. The successful emulator runs do not establish a minimum memory requirement.

The browser search clock covers dispatch through the final callback with a prepared engine. The playback clock also includes local HTTP variation validation, rules replay and the adjudication decision. The extended playback test adds the initial player-move request. The packaged library tests exclude the Dart handoff and polling. Initial downloads, service startup, network latency to a real server and animation delays are outside these measurements. Finishing early leaves time for slower hardware. It does not make the opponent play before the configured reply delay.

We estimate 95% intervals for means using the standard error across independent games. Matched comparisons use within-game differences. Catalog proportions are descriptive counts of sampled positions, which can include more than one position from a game. None of these intervals captures how often real players choose a particular move or how often a deeper reference would find a win.

The comparison uses the previous browser WASM and protocol from `a02ad75fa6f3` at a common 1,000 ms. We supplied the same branch history, normalized capture counter and legal replies. Each profile reused its loaded engine. Timely results require the callback within the budget. The conservative comparison credits the old build for valid answers even when late. Intervals are 95% Wilson intervals. Paired probabilities use the exact two-sided McNemar test on discordant games. Groups by length and supplementary runs are descriptive.

[Reproduction instructions](README.md) · [Playback rules](../../doc/PUZZLE_PLAYBACK.md)
