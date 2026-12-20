# Mixed puzzle training revision

This is an experimental adjustment to the [initial estimator](RESEARCH.md). The emphasis is on avoiding deceptively demanding puzzles for beginners, including those where a seemingly obvious key leads to a second independent choice. The standard Glicko calculation, production database and selection algorithm are outside this tool.

## Why change the estimate?

A reply forced on the opponent says little about how easy the next move is to find. Nine of the eleven lowest Tiantian references are two-move primary lines ending in an immediate recapture. Mixed real-game puzzles often need a new solution idea on the next turn. A discount by decision depth and another for material already won sometimes made it possible to assign an eight-move attack less than 500 Elo. The old estimate also gave credit for multiple accepted moves even when they all required recognizing the same immobilization.

## Calculation

Keep the original preparation, sacrifice, choice, pressure and execution terms. Let their weighted total be x. In each reachable path, skip moves for which every legal option works and immediate recaptures. These still enter the base calculation as before.

1. If no choices remain, set the path demand to zero.
2. If the finish immobilizes the opponent without check and requires a choice, set the demand to one.
3. Otherwise sum the decision weights after the first remaining choice. Add one for an open tactic whose first independent choice gives no check, takes no piece and is not an evasion. This represents recognizing what to win.
4. For a sum n of zero the demand is zero. For a positive sum use `min(1, 0.25 + 0.55 × ln(1+n))`. The first extra decision has a substantial effect. After three full additional decisions the correction saturates.

Average demand over the same solver branches as the base calculation. Add `4 × demand / (1 + (x / 5.6)^4)` to x and apply the original Tiantian conversion once. This effectively leaves one-move checking mates and a check followed by a simple recapture alone. A taper keeps the correction small for plans already deemed difficult. The sum is increasing in x at fixed demand. The implementation is in [model.py](model.py) and the review CSV exposes the adjustment in `continuation`.

These constants are provisional engineering choices. The scoring function sees only the position and the supplied moves. Game origin, attempt counts, results, personal skill and ratings are absent. A specific solver's 13-position trial motivated the revision. Its outcomes are unsuitable for evaluating the revised formula independently.

## Retrospective checks

On the December 12 local snapshot, the 31,963 active puzzles had an initial median of 891, now 1,707. The shift is substantial. The median of the post-replay catalogue was 1,706. The ratings here are intended for a new local trial.

| Initial estimates                      | Original | Revised |
| -------------------------------------- | -------: | ------: |
| Below 700                              |   14,130 |   8,147 |
| Below 700, at least three solver moves |    4,414 |     411 |
| Below 700, at least six solver moves   |      971 |      12 |
| 275–324, any length                    |      664 |     100 |
| 275–324, at least three solver moves   |      346 |       6 |

Lengths use the primary line. Some long sequences are almost entirely forced. Short puzzles can still be difficult.

### Human outcomes

I compared nine candidate adjustments, including a direct cumulative penalty, discounts for low branching, and changes to the overall conversion. The direct cumulative penalty pushed 7,128 of 33,239 active and retired estimates to at least 2,750. The chosen adjustment pushed 1,335 there. Counting distinct decisions retained more within-length discrimination than several versions that added further weight to legal moves or checks.

The comparison uses 1,402 first-attempt results in mixed practice from 95 accounts, excluding the two preview test accounts, all 13 trial positions and themed attempts. Some first results had to be reconstructed from older local snapshots. No existing player or puzzle rating was used in this comparison.

| Diagnostic                                                      |        Original |         Revised |
| --------------------------------------------------------------- | --------------: | --------------: |
| Solved below 700                                                | 427/675 (63.3%) | 217/263 (82.5%) |
| Solved among easiest 350 attempts                               |             263 |             270 |
| Solved among easiest 700 attempts                               |             439 |             437 |
| Correct ordering among 17,263 same-person success/failure pairs |           75.0% |           76.2% |
| Same length and finish, 2,127 such pairs                        |           64.3% |           64.2% |
| Both original estimates below 1,000, 6,060 such pairs           |           66.7% |           69.1% |

A pair counts when the missed puzzle scores higher than the solved one, with half credit for ties. People with more attempts contribute more pairs. The below-700 comparison changes the membership and size of the group. The fixed-size and within-person results show the improvement in ordering is modest. These comparisons informed the decision among variants, so this is a development sample. No measured beginner solve probability is implied. A second, fresh trial is needed.

### Tiantian tradeoff

`python -m tools.puzzle_difficulty.validate` fits the original scale using the base score on each training fold, then applies the correction to held-out positions. The full fit still reproduces midpoint 6.95 and shape 2.9. Re-fitting a separate curve to the corrected score on these composed puzzles would largely undo the intended change.

| Board holdout, 37 unique references | Original | Revised |
| ----------------------------------- | -------: | ------: |
| Rank correlation                    |    0.841 |   0.786 |
| Mean absolute error                 |      345 |     524 |
| Within 500                          |    26/37 |   18/37 |
| Within 500 for 1,500 and above      |     5/11 |    7/11 |

The revision overestimates all eight examples between 250 and 1,249 by more than 500. The reference set contains no one-move finishes or open-ended tactics. This is the main reason to treat the new estimates as a trial. If players find the middle range too easy, revisit the size of the correction with new mixed-training attempts. Preserve the outcome direction checks and zero floor as separate preview concerns.
