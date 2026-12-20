# How well can a position predict a human solve?

**This report describes the original estimates.** See [the mixed-training revision](REVISION.md) for the current implementation, new validation and the effect on the beginner range. The original results and hashes below predate that change.

_Offline evaluation on 15 December 2026. [Scoring and input contract](README.md)._

## Decision

Use a position-only estimate for **broad initial ordering**, especially for separating straightforward finishes from calculation-heavy attacks. Expect substantial error on an individual puzzle. Treat the ordering of close scores, non-mate tactics and the extreme tails as provisional. No player or puzzle rating, selection, history, service or production record was changed.

A recorded game move is one decision by one person in a game. It cannot tell us how many ordinary solvers would complete a puzzle. The practical target is the difficulty of **finding every required move on a first unaided attempt**, under comparable conditions. The estimator models which moves compete for attention and what must be calculated. It has no information about who is solving the puzzle.

| Evidence                                                                                               | Result                                                                        | Interpretation                                                                                       |
| ------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| 37 distinct Tiantian boards from 53 captures                                                           | Board-holdout Spearman 0.841, median absolute error 293 Elo, 26/37 within 500 | Rough numerical alignment. These references also informed design, so this is an internal diagnostic. |
| 80,008 previously unseen, widely played [Lichess chess puzzles](https://database.lichess.org/#puzzles) | Spearman 0.508 versus 0.330 for length, 0.394 within finish type and length   | Many people tried each item. Different game, useful test of whether the cues contain human signal.   |
| 6,225 previously held-out Xiangqi positions from 4,797 games                                           | 69.8% versus 52.4% first-move agreement in matched easier and harder quarters | Same game, different task. This estimates an aggregate association with game choices only.           |
| 32,497 active puzzles in a local frozen catalog                                                        | 138.88 s median of three four-worker runs, 98.90 s on eight workers once      | Full validation of the supplied moves and scoring, with no additional engine evaluation.             |

**The strongest remaining uncertainty is transfer to beginners solving real-game Xiangqi.** The pilot described below is ready for independent attempts. At present we have no representative per-item solve rates for this population.

## What the evidence suggests

### People notice relations and familiar distractions

[Wang et al. (2016)](https://journal.psych.ac.cn/xlxb/CN/10.3724/SP.J.1041.2016.00457) compared experienced Chinese chess players with novices in three experiments. Experienced players more often looked between pieces and made better use of information outside the point of fixation. This is direct Xiangqi evidence on perception and memory. It does not supply coefficients for puzzle Elo. [Gobet and Simon (1996)](https://www.sciencedirect.com/science/article/pii/S0010028596900110) describe how learned templates support expert chess memory. A familiar check followed by the same unit's recapture can form one recognizable idea. A move that unblocks a different checker may require seeing a relationship across the board.

[Sheridan and Reingold (2013)](https://journals.plos.org/plosone/article?id=10.1371/journal.pone.0075796) observed attention lingering on an appealing inferior move. An obvious blunder was easier to discard. This motivates separating plausible distractors from the full legal move count. Screening for immediate legal recapture also matters in Xiangqi. A nominal defender pinned to its general cannot necessarily take the checking piece.

The model treats a repeated unit, recapture, check evasion and coordination between units as proxies for recognition. It does not assume that all humans know a named mating motif. A canonical example of the limit is T37, where the quiet central cannon controls the position through two intervening units. Familiarity with that geometry varies by solver.

### Search, skill and the probability of failure

[Anderson, Kleinberg and Mullainathan (2016)](https://arxiv.org/abs/1606.04956) separate skill, time and the intrinsic difficulty of a decision. With a fixed skill population and time limit, a simple Elo interpretation would write the probability of success as `1 / (1 + 10^((difficulty - skill) / 400))`. Without those conditions and repeated observations, inverting a single result is meaningless. [Glickman's treatment of rating uncertainty](https://www.glicko.net/glicko/glicko2.pdf) is a useful reminder that a point estimate can be imprecise. This project sets one initial Elo only.

[Guid and Bratko](https://ailab.si/matej/doc/Search-Based_Estimation_of_Problem_Difficulty.pdf) used changes in the preferred move as search deepens, weighted by evaluation differences. [Bratko, Hristova and Guid](https://academic.oup.com/book/41231/chapter-abstract/350718010) studied human tactical problem solving and measures of a meaningful search tree. An engine search tree includes many moves a human would never seriously consider. Here the board rules enumerate legal options, then immediate tactical cues approximate a selective scan. No evaluation gaps, depth changes or unseen refutations are assumed.

For a player who solves a sequence one decision at a time, the probability of completing a path is the product of conditional successes, including the appropriate defense at each prefix. Negative log probabilities therefore add. Candidate attention is only a proxy for those probabilities. People test multiple moves, recognize chunks, see future threats and make correlated errors. Counting all legal branches equally or multiplying first-glance probabilities literally both misrepresent that process. The model uses discounted planning effort plus the undiscounted cost of finding the moves.

### Existing computational approaches

[Maia](https://arxiv.org/abs/2006.01855) demonstrates the value of predicting the choices of humans at different skill levels. Simply reducing the strength of a strong engine is a poor substitute. The [2025 FedCSIS competition](https://annals-csis.org/Volume_43/drp/pdf/5937.pdf) addressed the concentration of chess puzzle labels around initialization and provided 22 skill-specific success probabilities generated by Maia-2. Those probabilities are model predictions. They cannot supply the missing observations from human solvers. [Björkqvist's entry](https://annals-csis.org/Volume_43/drp/pdf/6497.pdf) combined fine-tuned Maia-2, engineered features, engine outputs and tree ensembles on roughly 4.55 million training puzzles. Another [open implementation](https://github.com/rbajrac/Decoding-Chess-Puzzle-Difficulty) compares engineered features and board grids. The chess models use different pieces, rules, players and labels. We borrowed the questions these methods ask. No pretrained policy, engine features or external numerical rating scale enter the estimator.

A direct fit of dozens of parameters to 37 composed boards would be unstable. I explored alternate weights and aggregation methods and used high-play chess puzzles to check the signs of human effects. The shipped weights are transparent engineering assumptions. Only the two numbers converting the resulting order to Elo were numerically fitted to Tiantian. None of the diagrams, tags or file identifiers are looked up during scoring.

## From a position to one Elo

### Board interpretation

The [shared Standard rules](../../modules/xiangqi/src/main/XiangqiRules.scala) supply placement validation, legal moves, checks, checking pieces, material values, recaptures and board transitions. This covers cannon screens, blocked horse legs, flying generals and palace constraints. The Java bridge never starts an application or a search engine. It checks every recorded branch for move legality, including branches that do not play automatically. It cannot prove a non-terminal advantage, find every unlisted win, or verify the shortest mate.

The [catalog contract](../../modules/puzzle/src/main/Puzzle.scala) places the board **before** one opponent setup move. The [client solution trie](../../ui/puzzle/src/solutions.ts) and [puzzle controller](../../ui/puzzle/src/ctrl.ts) take the first stored defense matching the moves played. The bridge mirrors this behavior. A caller supplying a solver-turn FEN simply omits setup. A prefix tree avoids counting a move several times because it has multiple suffixes.

At a reachable solver turn, the accepted set contains every distinct supplied continuation for that prefix plus any immediate checkmate verified among the other checking moves. A terminal position with no legal reply also includes a Xiangqi immobilization. Unlisted quiet immobilizations and deeper winning alternatives can be missed. The estimator uses the given ending, including a final defender ply when present. A mobile endpoint is treated as a non-terminal tactic. There is no evaluation or objective metadata in the input to the model.

### Decision weights

[model.py](model.py) is the numeric specification. All logs below are natural. The relative attention assigned to a legal move is `exp(z)`.

```text
z = 2.5 check + 1 capture + 0.2 apparentNet
    + 0.55 samePiece + 1.1 recapture - 0.85 indirectCheck
    + 0.04 forwardRanks + 0.06 approach
```

All indicators are binary. `apparentNet` is the captured value less the moving value if that unit can legally be taken on its destination. The native values are 9 for chariot, 5 cannon, 4 horse, 2 advisor or elephant, 1 soldier and 0 for the general. `approach` is the reduction in Manhattan distance to the opposing general. Both directional terms are side-relative. An indirect check involves a checker other than the moved unit, including double check.

Let `a` be the number of accepted moves. The surprise of finding an accepted move is `S = log(1 + otherAttention / acceptedAttention)`. It is zero if every move works. At a fork, the continuation weight is each accepted move's attention divided by the total accepted attention. This is a conditional weighting heuristic. It does not claim that a particular percentage of players would play that move. Each path weight multiplies these local shares, conditional on reaching the prefix. All path weights sum to one.

A second term counts credible competing checks and immediate material temptations. A capture and a check by the same move can provide both cues.

```text
D = log(1 + (safeChecks + 0.4 exposedChecks
             + 0.3 profitableCaptures + 0.05 totalApparentGain) / a)
```

All four counts exclude accepted moves. Only positive net gains are added. An exposed check may still win, and a safe check may be useless. The model deliberately stops before an engine would resolve that ambiguity.

### Planning and execution

- The decision weight `w` is zero if all legal moves are accepted, 0.4 for a recapture and otherwise 1. An evasion multiplies it by 0.6. Depth `d` counts prior decision weights. Forced plies neither add work nor discount the next choice.
- A non-checking key has a preparation cost if no accepted move checks and the solver is neither evading check nor recapturing. It is highest when tempting checks exist. A correct capture, fewer mobile replies, several correct moves or an immediately recognizable continuation soften it.
- For terminal attacks the basic work is `0.25 S + 0.8 D + 0.55 switch + 0.15 indirectCheck + 0.12 log(replies) + 0.2`. Use zero for the log term at a finish. The move cost multiplies this by `w × 0.70^d`, a factor between 0.35 and 1 for defender freedom on quiet preparations, and a factor between 0.5 and 1 when material has already been secured in this line. Initial material imbalance never enters the formula.
- A first-choice bonus counts safe competing checks. Half the largest discounted basic cost preserves a particularly difficult decision. The largest preparation cost and material concession each enter once. An offer is assessed even if declined. The immediate legal recapture value is credited, incidental offers elsewhere get half weight, and a final mating recapture reduces the concession cost.
- Checks the opponent could deliver if given a tempo add bounded pressure for a multi-turn plan or sacrifice. This is a geometric test at the root, skipped in check. There is no pass in the played line.
- Open-ended tactics emphasize finding profitable captures and quiet gain, with less sacrifice weight and an allowance for identifying the objective. This branch is less certain, since the Tiantian set contains no material-only examples.
- For either ending, cumulative work is at least `0.25 × sum(w S)`. This preserves the need to select moves even in long conversions. A single forced route with no decisions reaches the floor.

Sum the path-weighted components to get internal work `x`. Convert once, after averaging over paths.

```text
estimatedElo = round(50 + 2950 × (1 - exp(-ln(2) × (x / 6.95)^2.9)))
```

The curve is smooth, bounded and monotone. An input of 6.95 maps to 1,525 Elo. The endpoints reflect the requested approximate range. [validate.py](validate.py) fits midpoint and exponent by a deterministic coarse and fine grid minimizing Huber loss with a 500 Elo transition. This limits outlier leverage. The calibration cannot fix an incorrect ordering. No catalog percentile adjustment, player information, tags, attempt counts, source identity or LiXiangQi ratings enter this mapping.

## Calibration and error analysis

### Reconstruction

The supplied directory held 52 Snagit captures and one PNG. I read the embedded full-sized board images, matched the 14 piece types at the 90 grid positions, inspected ambiguous cells and transcribed the visible numbers and tags. Four highlighted cells required manual checking. The [reference table](tiantian.csv) links each row to its original filenames and contains the FEN, reconstructed main line and an alternate where available. The 53 captures collapsed to 37 unique boards. Duplicate pictures get no additional weight. No canonical solver-turn board overlaps the active local inventory, including mirrors and color reversals. All positions have Red to move.

The screenshots do not contain the full answers. For this one-time reference reconstruction I used a local classical [Fairy-Stockfish](https://github.com/gbtami/Fairy-Stockfish) build from `pyffish 0.0.91`, Xiangqi variant, NNUE off, one thread, 96 MiB hash, fresh process per board, depth 54. A separate bounded legal-move proof exercise supplied alternate defenses and lines. No Tiantian Elo went to a solver. All 299 principal plies across 37 boards, and 20 additional equal-length lines, replay legally to no reply in the site's Standard rules. A valid line need not be the author's intended one. No Pikafish search was used for this project. Estimation of a puzzle that already has a line needs no solver at all.

The sample spans 50 to 2,790 Elo. There are 12 two-move, 3 three-move, 1 four-move, 9 five-move, 4 six-move, 6 seven-move, 1 eight-move and 1 twelve-move positions, counting only solver moves. There are no one-move or non-terminal examples. That is an especially important gap for the game's 6,584 one-move finishes.

### Evaluation design

The first check withholds one entire board while fitting the Elo curve on the remaining 36. The second also withholds **all** boards sharing any displayed motif or piece-family tag with the target. Generic tags ending in 步杀 describe length and are ignored for grouping. Between 26 and 35 boards remain in these stricter training folds. The same calibration method is fit to solver-move count alone. The constant baseline is the training median. Ranks use average ranks at ties. A tied prediction receives half a point in the pair comparisons.

The weights and model family were explored using the Tiantian diagrams, a development sample of chess puzzles, and aggregate checks on a development subset of game moves. Thus holding out a board tests calibration conditional on that design. It cannot undo the design choices. A new collection reserved from the start is required for an unbiased Tiantian test. The uncertainty intervals resample **positions**, never pairs or repeated screenshots. They describe sampling variation conditional on this design.

| Predictor and holdout  | Mean absolute error | Median absolute error |      RMSE | Within 250 | Within 500 |
| ---------------------- | ------------------: | --------------------: | --------: | ---------: | ---------: |
| Training median, board |               854.3 |                   866 |     960.1 |       2/37 |      12/37 |
| Length only, board     |               719.8 |                   423 |     888.2 |       5/37 |      20/37 |
| Estimator, board       |           **345.2** |                   293 | **489.8** |      18/37 |      26/37 |
| Length only, motifs    |               773.7 |                   601 |     941.6 |       4/37 |      17/37 |
| Estimator, motifs      |           **351.6** |                   275 | **506.1** |      18/37 |      27/37 |

The fixed ranking has Spearman correlation 0.856 with the numbers on the diagrams. Its conditional 95% position-bootstrap interval from 5,000 resamples is 0.691–0.933. Length alone gives 0.395. Pooling held-out Elo predictions gives 0.841 for board holdout and 0.833 for motif holdout. Among pairs with the same solution length, the board-holdout estimates order 79.0% correctly across 126 pairs. A length rule ties every such pair.

| Gap between two board-holdout estimates | Pairs | Correct | Ties |
| --------------------------------------- | ----: | ------: | ---: |
| 0 to 249                                |   134 |      82 |    1 |
| 250 to 499                              |    75 |      50 |    0 |
| 500 to 999                              |   188 |     161 |    0 |
| 1,000 or more                           |   269 |     261 |    0 |

The 422 correct orders among 457 pairs separated by at least 500 are encouraging for rough sorting in this sample. Pairs share boards, and the selection of distinct easy and hard examples makes this easier than ranking similar puzzles.

| Tiantian Elo | Unique boards | Board-holdout MAE | Within 250 | Within 500 |
| ------------ | ------------: | ----------------: | ---------: | ---------: |
| 50–249       |            11 |                38 |         11 |         11 |
| 250–1,249    |             8 |               448 |          2 |          5 |
| 1,250–1,999  |            12 |               413 |          4 |          8 |
| 2,000–2,790  |             6 |               637 |          1 |          2 |

The 11 easiest examples separated cleanly here. There is **no guarantee of ±500 at the hard end**. Only 5 of the 11 puzzles rated at least 1,500 met that tolerance. Removing the 11 easy examples reduces rank correlation to 0.636. Above 1,250 the remaining 18 give 0.381 with a conditional interval of −0.176 to 0.758. The sample supports broad bins much better than fine ranking.

### Inspecting individual misses

| Board | Tiantian Elo | Held-out estimate | What the line reveals                                                                                                                                                                                                    |
| ----- | -----------: | ----------------: | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| T03   |           62 |                53 | `i7i10 e8g10 g3g10`. The only check forces a reply and a recapture.                                                                                                                                                      |
| T06   |           76 |                90 | Five checks with a run of obvious recaptures. Length alone predicts 997.                                                                                                                                                 |
| T15   |          380 |             1,522 | `f3f9 e9e10 d3d8 b1c3 e2e3 d1e1 e3d3 e1e3 d3e3 i6i5 d8d10`. The legal rook offer drives the estimate up even when declined. The apparent cost of the offer may exaggerate the difficulty of a recognizable forcing plan. |
| T28   |        1,875 |             1,821 | `e3h3 b10b3 h3h10`. The quiet switch allows a different cannon to fall.                                                                                                                                                  |
| T35   |        2,656 |             1,672 | The horse takes an indirect route starting `a3b5 c7c5 b5a7`. A different equal-length variation estimates 2,666 with the full fitted scale. The defense matters.                                                         |
| T37   |        2,444 |             1,289 | `d3e3 h5i5 d7d10`. Placing the cannon on the general's file constrains two intervening defenders. The quiet key gets a premium, but the model has no learned measure of how often novices see this pin.                  |
| T51   |        1,824 |               603 | `h5h10 e9f10 c7e7 d8e9 e7e9`. The model sees forcing checks, one reply at each step and two final mates. Distinguishing the correct opening check among five is likely harder than it predicts.                          |

Replacing all 20 available alternate lines at once gives rank correlation 0.834. For the changed rows the absolute Elo change at the full fitted scale has median 108.5 and maximum 947. T12 and T22 carry immobilization tags although the reconstructed lines end in checkmate. T39 repeats positions. Removing these three cases gives 0.857. Removing two repeated cycles from T39 alone changes its estimate from 1,104 to 1,061. T01's checking alternative scores 59 compared with 181 for the principal quiet line. Collecting intended main lines and alternatives alongside future diagrams would reduce this uncertainty.

### What changed during development

I compared length, legal counts, first-turn surprise, maximum and cumulative surprise, and a model that solved for a skill level giving 50% success along the entire sequence. I also tried an empirical regression on within-length chess ranks. A purely chess-derived weighting emphasized material gain and changed the ordering of the Xiangqi compositions substantially. I kept a small set of interpretable cues that can be measured identically at inference time.

- A shortcut based on initial material and opponent activity looked good on composed boards and transferred poorly. Initial material balance and game stage are absent. The line's actual concessions and banked gains matter.
- Using ply count to discount later moves made a forced prelude hide the first genuine decision. Discounting by decision weight corrects this. A calculation-only prototype also put 331 puzzles of six or more moves at or below 250 Elo. The execution bound and refitted scale reduce that to 126. This deliberately sacrifices some agreement with Tiantian. Board-holdout coverage within 500 fell from 30/37 to 26/37.
- With only realized sacrifices, T34's score changed by 1,278 when the general declined the rook. Including offers reduced the difference to 183 in the final estimator. The T15 error illustrates the opposite failure mode.
- Scoring only the main line confounds solver preferences and line order. I reversed the solver choices at every node in all 12,627 puzzles with multiple reachable paths. All weighted components were identical. Reordering defensive replies can change what the player actually sees.

### What if only the main line is available?

I scored the 13,470 positions with multiple stored solutions again using only the first. The other 19,027 inputs are unchanged by construction. Both runs still recognize immediate checking mates. Changes below are the main-line estimate minus the estimate with every supplied line. The scale and weights stayed fixed.

| Catalog group        | Positions | Rank correlation between runs | Mean change | Median absolute change | Absolute change over 500 |
| -------------------- | --------: | ----------------------------: | ----------: | ---------------------: | -----------------------: |
| All                  |    32,497 |                         0.988 |         +54 |                      0 |                      965 |
| Multiple lines       |    13,470 |                         0.955 |        +130 |                     52 |                      965 |
| Multiple first moves |     1,913 |                         0.942 |        +372 |                    275 |                      590 |

For example, `HqGdy` scores 2,622 on its first line alone and 330 when both winning starts are supplied. The recorded line begins with a chariot move, while a different route starts with the horse move `b7c9`. Both take five solver turns. An unlisted winning start can look like an attractive distraction. Conversely, an additional accepted choice can lead to a harder route. In 1,116 puzzles the estimate fell when I removed alternatives. For 23 puzzles estimated at or below 250 with all lines, the main line alone scored above 1,000. **Preserve every known solution when available.** These comparisons quantify sensitivity to the input. They cannot establish which estimate is closer to actual difficulty.

## Two independent checks of the ordering

### High-play chess puzzles

The [Lichess CC0 puzzle export](https://database.lichess.org/#puzzles) supplies ratings, plays, starting FEN and moves, with the first move being setup. I used puzzles with at least 1,000 plays and rating deviation at most 80. The development slice contained 126,154 games. The evaluation slice came from different complete compressed frames. I removed 218 repeated games or canonical positions, including mirrors and color reversals, and 3,013 items with chess-specific solution events such as promotion, castling, en passant or stalemate. That left 80,008 items with median 2,927 plays. The two ranges are slices of the archive, not random samples of all chess positions. Plays need not be unique people.

[The chess adapter](research/chess.mjs) uses the repository's chessops dependency to compute the same board facts with orthodox piece values. It calls the same Python ranking function. The numerical chess ratings are used solely as comparison outcomes. No chess-based numerical conversion is applied to Xiangqi.

To isolate discrimination beyond length, I ranked both prediction and rating within each **exact** solver-move count and finish type. I centered the percentile ranks within each group and correlated the residuals. Ties receive midranks. Singleton groups have zero weight in the covariance. The result answers whether the model adds information among puzzles with comparable endings and length.

| Sample                | Puzzles | Overall rank correlation | Length alone | Matched rank correlation |
| --------------------- | ------: | -----------------------: | -----------: | -----------------------: |
| All                   |  80,008 |                    0.508 |        0.330 |                    0.394 |
| Checkmates            |  17,407 |                    0.538 |        0.379 |                    0.410 |
| Mate in one           |   3,625 |                    0.275 |     Constant |                    0.275 |
| Mate in two           |   9,233 |                    0.435 |     Constant |                    0.435 |
| Mate in three or more |   4,549 |                    0.504 |        0.254 |                    0.467 |
| Other tactics         |  62,601 |                    0.447 |        0.252 |                    0.389 |

A diagnostic comparison on that same evaluation slice isolates which signals deserve confidence. There was no refitting after this check.

| Measure                                    | Matched, all | Matched, mates |
| ------------------------------------------ | -----------: | -------------: |
| Number of legal first moves                |        0.045 |          0.019 |
| First-turn surprise                        |        0.249 |          0.259 |
| Maximum surprise                           |        0.289 |          0.262 |
| Sum of surprises                           |        0.329 |          0.317 |
| Discounted work alone                      |        0.381 |          0.368 |
| Full score minus the direct sacrifice term |        0.387 |          0.384 |
| Full score minus the pressure term         |        0.395 |          0.414 |
| Full score                                 |        0.394 |          0.410 |

The pressure term is a tentative Xiangqi-specific hypothesis. It had no clear benefit in chess. The sacrifice comparison removes the explicit contribution only. Attention, pressure and material calculations can still contain information about the offer. These are diagnostics, not causal effects.

### Real-game Xiangqi, evaluated only in aggregate

[Candidate discovery](../xiangqi_data/puzzle_mining/discovery.py) finds a transition to a losing position or a sufficiently large loss caused by the **preceding opponent move**. It does not require that the next player miss the tactic. A player's recorded response can nevertheless be a slower win, a different good move, a time-pressure decision or a move by an unusually skilled player. A game player is also missing the puzzle solver's cue that a tactical opportunity exists. Whether that person would have solved the whole line under puzzle conditions is unknown.

I therefore used only **first-move agreement** as a secondary aggregate diagnostic. The score file was produced without a continuation column. [The audit](research/catalog.py) separately replayed the pre-setup moves to verify the board and compared the player's next move with any recorded accepted first move. The study does not infer a later correction, convert a miss to an Elo, or estimate a per-position success fraction.

- The local export had 32,497 active rows. I excluded 996 outside the catalog source, 203 unmatched or outside eligible played games and 426 with no next move. The remaining 30,872 positions came from 24,022 games.
- All positions from the same game stay together. Identical canonical roots, including color and file reflections, also link games. A deterministic hash of the connected component assigned 18,545 to exploratory work, 6,102 to a validation split and 6,225 to a final test. The two latter splits were kept out of design comparisons.
- Match within source, objective and exact number of solver moves. For strata of at least 20, compare the lowest and highest quarters by midrank. Standardize the two rates by the same stratum-size weights. The reported 95% intervals use 2,000 exponential-weight multiplier draws per game component, with quartile thresholds fixed. This addresses same-game dependence, but cannot remove strength, timing or player-selection bias.
- Pair concordance uses all within-stratum pairs consisting of one agreement and one departure. It gives half credit to ties. A value of 0.5 indicates no ordering signal for this proxy. It is unrelated to a player's probability of solving the puzzle.

| Group                     | All positions | Easier / harder quarter sizes | Easier matches | Harder matches | Gap in percentage points, 95% interval | Concordance |
| ------------------------- | ------------: | ----------------------------: | -------------: | -------------: | -------------------------------------: | ----------: |
| Validation                |         6,102 |                 1,502 / 1,497 |          71.3% |          53.1% |                      18.2 [15.1, 21.4] |       0.598 |
| Final test                |         6,225 |                 1,529 / 1,520 |          69.8% |          52.4% |                      17.4 [13.8, 20.9] |       0.582 |
| Test, one accepted start  |         5,866 |                 1,437 / 1,433 |          69.8% |          52.1% |                      17.7 [14.1, 21.3] |       0.580 |
| Test, multi-move finishes |         4,856 |                 1,197 / 1,195 |          70.6% |          50.1% |                      20.5 [16.8, 24.3] |       0.602 |
| Test, open-ended tactics  |           150 |                       19 / 19 |          67.8% |          89.6% |                     −21.8 [−45.8, 3.2] |       0.404 |

The test gap was 12.3 points for `dpxq` and 25.1 for `elephantchess`. Source matters. These are database origins, with no inferred player strength labels. The apparent reversal for open-ended tactics rests on only two eligible strata. The validation split went in the other direction and the pooled exploratory comparison of all 748 eligible tactics was 74.3% versus 70.7%, with a gap interval of −5.7 to 12.6 points. There is **insufficient evidence to endorse the non-mate ordering for Xiangqi**. The chess result can only make it a plausible starting hypothesis.

### Does the proposed distraction resemble an actual choice?

For a separate diagnostic, I took the 2,323 departures from the stored first moves in the same test split. No departures were unlisted immediate checking mates. After excluding the accepted moves, I asked which of the other legal moves a person would pick. The [comparison](research/rivals.py) uses only the first decision. The attention rule has no access to the recorded response. Simple rules give fractional credit for tied best moves. The estimator chooses its single highest-weight alternative, breaking exact ties by move string.

| Rule for picking one alternative                            | Exact match with the played move |
| ----------------------------------------------------------- | -------------------------------: |
| Uniform over non-accepted legal moves                       |                             3.7% |
| Prefer checks, then captures within each group              |                            15.8% |
| Prefer checks, then higher captured value within each group |                            16.9% |
| Estimator's most salient alternative                        |                            24.5% |

The paired gain over the strongest simple rule is 7.6 percentage points, with a 95% interval of 6.5 to 8.9 points across 2,000 multiplier resamples of 1,577 game components. It is positive on both larger sources, `dpxq` and `elephantchess`. The model still misses about three choices in four. This exploratory test supports giving different legal moves different weights. It cannot tell whether a departure was actually inferior, how novices would split their attention, or what fraction would ultimately solve the puzzle. No later continuation or correction enters any comparison.

## Catalog and performance

I used the frozen `baseline` in the local puzzle catalog. Its 33,773 rows included 1,276 retired puzzles, which were skipped. The scorer received only ID for joining, FEN, the opponent's setup move and the recorded solutions. Of 154,976 lines, 115,868 paths were reachable under stored automatic defense. There were 247,139 distinct reachable solver decision nodes and 7,685,733 legal candidate moves. Shared prefixes were expanded once. The maximum number of reachable paths for one puzzle was 3,491. Every primary sequence matched playback. Reversal of solver branch order and the whole-catalog probability-sum checks passed.

| Subset              |  Count | Median Elo |    Range |
| ------------------- | -----: | ---------: | -------: |
| Entire catalog      | 32,497 |        883 | 50–3,000 |
| Terminal finishes   | 31,742 |        891 | 50–3,000 |
| One-move finishes   |  6,584 |         70 | 50–1,031 |
| Two-move finishes   |  3,977 |        270 | 50–2,944 |
| Three-move finishes |  3,625 |        754 | 52–2,974 |
| Open-ended tactics  |    755 |        688 | 60–2,939 |

The 10th and 90th percentiles are 65 and 2,393. There are 9,496 estimates at or below 250, including 6,281 one-move finishes and 143 open-ended tactics. The 126 estimates at or below 250 requiring six or more moves deserve inspection. Among them, `d5yJ2` has ten solver turns, eight with every legal move accepted. By contrast, `g8AMy` has eight solver turns, six non-capturing, non-checking choices and a score of 243. A beginner may find the latter quite challenging. These are review candidates, with no changes to the catalog or selector.

On this Windows machine with a Core i9-13900HX, Java 21, a 768 MiB JVM heap limit and Python 3.12, three new-process runs with four replay workers took 136.65, 138.88 and 139.83 seconds. These times include JSON parsing, Java startup and source compilation, legal replay of alternative lines, scoring and CSV output. At the median rate of 234 puzzles/s, 32,000 similar puzzles take **137 seconds**. An eight-worker run on the complete catalog took **98.90 seconds**. All four outputs had identical SHA-256. Snapshot extraction, the one-time review of the reference images and research-only comparisons are outside this timing. The JVM heap limit is not a total memory measurement. Other hardware and a different mix of long, heavily branching lines will vary.

The dominant work is enumerating legal moves and checking immediate captures, plus bounded legal reply generation for candidate mates and offers. It grows with reachable solution prefixes and their legal moves. There is no expansion of arbitrary game trees to a depth parameter. Batches keep JVM startup out of the per-puzzle loop. Use `estimate_many` when scoring many positions.

## What to collect next

**First priority is repeated attempts on real positions.** The optional [pilot generator](research/pilot.py) produces 256 distinct positions, eight puzzles from each of four predicted quartiles in each of eight exact-length and finish groups. Terminal groups use one, two, three, four, five and seven solver moves. Non-terminal groups use two and three. These quantities balance the study and do not represent the site's frequency distribution.

There are 32 randomized forms of 32 positions. Each position occurs on four forms and no form repeats a position. For example, eight people per form, four beginners, two intermediate and two advanced, would give 256 participants, 8,192 first attempts and 32 per item. Assign one form per person at random within experience bands. Use identical time and hint rules, no prior exposure, no feedback until the attempt is finished and consistent treatment of alternate wins. Keep the answer key and predictions hidden. Report full-solution success first, then first-move success and time including timeouts. At 50% success, 32 independent attempts give a binomial standard error near nine percentage points. This is a pilot for ordering, not precise item ratings.

Before looking at responses, fix the model, primary metric and analysis. Compare solve rates across quartiles within each block and experience band. Estimate uncertainty by resampling both people and positions or using a mixed-effects logistic model with participant and puzzle effects. Measure ordering beyond length, and the rate of low-estimate items that most beginners still miss. Separate learning effects from item difficulty. Reserve new positions and solvers for a subsequent model test. No one was contacted, no responses were gathered and the study files contain no player information.

**For Tiantian, 60 additional distinct examples would improve coverage.** Prioritize 20 one-move finishes, 20 two- or three-move examples spread over 250–1,249 Elo and 20 above 2,000 that mix quiet keys, checking combinations and sacrifices. Include exact solutions, accepted alternatives, and the displayed number and category at the same time. If the platform has material tactics, collect them as well.

For a stronger independent audit, target 200 fresh items in total. Collect 40 each in 0–249, 250–749, 750–1,249, 1,250–1,999 and 2,000–3,000. Include at least 40 non-terminal tactics across the five groups if available. Balance short and long lines at each level. Include quiet immobilizations, direct checks, hanging pieces, sacrifices, multiple acceptable first moves, switches and defensive evasions. Deduplicate equivalent boards and keep the set untouched until the next evaluation. At 200 independent items the worst-case binomial margin for an overall tolerance fraction is about ±7 percentage points at 95% confidence. Each band of 40 still has roughly ±15 points. Constructed examples alone cannot establish the transfer to real-game Xiangqi.

## Reproduction

Run from the repository root with the prerequisites in [README.md](README.md). Create new output paths on each run. The commands below never update the input databases. The export and the optional audit use SQLite `mode=ro` and `query_only`. The estimate command does not open SQLite.

```sh
python -m unittest tools.puzzle_difficulty.test_difficulty
python -m tools.puzzle_difficulty.validate --output tiantian-validation.csv
python -m tools.puzzle_difficulty.research.catalog data/local/puzzle-catalog.sqlite3 --export catalog.jsonl
python -m tools.puzzle_difficulty --input catalog.jsonl --jobs 8 --output estimates.csv
python -m tools.puzzle_difficulty --input catalog.jsonl --review --output catalog-review.csv
python -m tools.puzzle_difficulty.research.benchmark catalog.jsonl --jobs 4 --runs 3
python -m tools.puzzle_difficulty.research.pilot catalog.jsonl catalog-review.csv human-check
python -m tools.puzzle_difficulty.research.alternatives catalog.jsonl estimates.csv --jobs 8 --output main-line-comparison.csv
```

The following research comparisons also use pandas and NumPy. The chess test uses Node 24 and the repository's chessops package. For the original 1 December 2026 Lichess snapshot the two compressed byte ranges were 0–33,554,431 and 26,468,108–46,468,107, inclusive. Only complete frames are consumed. The first file ends partway into the next frame, so its evaluated range ends at byte 26,468,107. The second starts at byte 26,468,108 and contributes 17,647,036 complete compressed bytes. Both had ETag `"6b0f3441-128994a6"`. **Offsets change with each export**. Use a frame boundary from the same archive for the second file. Do not apply these offsets to a different snapshot.

```sh
python -m tools.puzzle_difficulty.research.catalog data/local/puzzle-catalog.sqlite3 --scores estimates.csv --games data/local/xiangqi-games.sqlite3 --rivals
python -m tools.puzzle_difficulty.research.transfer development.zst holdout.zst --output transfer.csv
```

### Verification record

The base checkout was `a02ad75fa6f3ea6da73a62a67aab23bb27cd85ca`. The estimator lives only in `tools/puzzle_difficulty/`. SHA-256 identifies the tested working files and data independently of unrelated pending changes.

| Input or output                      | SHA-256                                                            |
| ------------------------------------ | ------------------------------------------------------------------ |
| `Trace.java`                         | `83f36b3de75731aede71b6cb42cfb63cad4610c938e2a19365956505e56d879f` |
| `model.py`                           | `ecb08e983f3c7ca4c19ce2d70a190111297f35c50ebb8856814e9d56d1ae4b08` |
| `scale.py`                           | `555690324dc78bd443b6ec6b254e452a861c60b71be1373aea554caa16387a1e` |
| `tiantian.csv`                       | `bbae5d307c4fef8375e71eb0ca23fd86679086577ab52810a5bfc33805b71c02` |
| Staged `org.lichess.xiangqi-4.0.jar` | `c3278090c6dd3d32fd2a18b043ff1d5ef6d82dd956a1aba11b93b0efb2e4fd6e` |
| Frozen baseline                      | `e7bdf05fe88d0474e315ff3e0d3bc6f952d8b53fc0dfef9de90d774584acda01` |
| Unrated JSON Lines, LF               | `f96573ee51b7648a9ce9a7c5333293ce1b7b7ecfd16b534946f1d1b0fb941a5c` |
| Estimates CSV                        | `1c6201362aed2ba3828c9a2a86e12785097fb24f1ec0d78f92617c6409c00058` |
| Development archive segment          | `0a2025b97e236be342635cdcda66ce2d23b181cad32e174be334a8482e1fe838` |
| Holdout archive segment              | `2c3a8185f187a5bf6822bae91f0daedd6b958f44d158d6f90dcd40fca31da6ef` |

Verification covered legal replay and alternatives, setup equivalence, both colors, file reflection, ignored fields, invalid inputs, checkmate, immobilization, a defender-final line, forced and quiet sequences, sacrifice recovery, calibration isolation, all 32,497 exported scores and all 256 pilot positions. The pilot keys reproduce the original estimates when the FEN starts after setup.

**Deployment and mobile reconciliation.** No service, schema, API, runtime dependency, production operation or deployment step changes. LiXiangQi Mobile and Xiangqi Kids each consume published puzzle playback from the existing API. Neither reads an offline CSV or runs this tool. The change is not applicable to either client. The scanner and both puzzle consumers were reviewed. No app code, review queue or checkpoint changed. A later decision to apply estimates would require a separate review.
