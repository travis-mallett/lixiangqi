# BanqiFish

BanqiFish is the classical Taiwanese Banqi engine for LiXiangQi play and analysis. The browser searches the public board, remaining identity counts and reversible history. The Scala referee alone holds the shuffled deal and resolves a flip. The shipped engine uses 192 KiB of fixed WASM memory per search instance and has no network weights. The worker, engine and website integration use the repository’s AGPL-3.0-or-later licence.

## Current level 10 — crowded openings and four-piece clock play

Level 10 scored **57.91% against the original 6,000-visit level 10** across 1,024 seat-swapped deals (95% paired interval 56.40%–59.35%). Against the immediately preceding 5,000-visit release it scored **50.08%** on 1,536 separate paired deals (49.90%–50.26%). All three engines played at their shipping settings. Both bot releases use 192 KiB per search instance. The distributed module grows by 9,038 bytes (3,964 bytes with Brotli quality 6). [Results, fingerprints and reproducible seeds](bench/clock-and-opening.json)

| Matched measurement | Previous 5,000-visit engine | Current engine |
| --- | ---: | ---: |
| Six reveals, original eight fixtures, median | 0.349 ms | 0.205 ms |
| Six reveals, 192 new deals, median | 0.254 ms | 0.152 ms |
| CPU per decision, four runs on the original 35 positions | 0.815 ms | 0.790 ms |
| Warm Edge worker, median / p95 | 0.9 / 1.5 ms | 0.9 / 1.5 ms |
| New Edge worker, median / p95, assets cached | 9.0 / 11.2 ms | 6.1 / 8.0 ms |
| WASM size, fixed memory | 111,316 B, 192 KiB | 120,354 B, 192 KiB |

**Crowded boards.** The deep bot computes static and capture-extended scores together. A leaf without a legal capture supplies both scores at once. It reserves enough visits to finish the static ranking of every legal action. When the entire leading group consists of flips, two successive completed iterations with identical exact scores end the search early. A changed score, a search bound or an ordinary move in that group keeps the search running. In the browser, the site starts asynchronous WASM compilation while it creates the worker. The worker receives the compiled module on its first request, owns the instance, and reuses it for bot moves. The 192 fresh six-reveal positions produced the same moves as the previous release. Against the older 6,000-visit engine, the original early corpus measured 0.203 ms versus 0.242 ms. [Search implementation](search.cpp)

**Four exposed pieces.** Each capture enters the solved endgame tables. Quiet play ends at immobilization, repetition or the draw clock. The solver uses three-piece projections to order moves, then searches legal replies to prove wins, draws and losses. Unfinished roots share the existing visit allowance. The original 768 diagrams are all correct, including three wins and one defensive draw missed by the previous release. On 24,574 playable diagrams from two fresh cohorts, WDL errors fell from **119 to 60**. There were 80 improvements and 21 regressions. The current engine preserved every result with four or eight plies remaining. All remaining errors occurred at 12 plies. The independent three-piece oracle still agrees on all 2,380,656 positions. [Clock solver](four-piece.hpp) · [Oracle and timing results](bench/clock-and-opening.json)

To repeat the immediate-predecessor comparison, extract the buildable reference and select its public asset directory. The game and speed benchmarks use Java 21 and the website rules jars. [Frozen 5,000-visit engine](bench/public-search-reference.zip)

```sh
unzip -q external/banqifish/bench/public-search-reference.zip -d .tools/banqi-public-search
export BANQIFISH_PREVIOUS="$PWD/.tools/banqi-public-search/public/banqi-engine"
node external/banqifish/bench/arena.mjs fish:10 previous:10 1536 9539000 8
node external/banqifish/bench/speed.mjs 320 previous
node external/banqifish/bench/speed.mjs 12 previous 0 192 9572000
node external/banqifish/bench/four-piece-clock.mjs 4096 9517000 previous
node external/banqifish/bench/four-piece-clock.mjs 4096 9618000 previous
node external/banqifish/bench/four-piece-clock.mjs 400 234076 previous timing
CHROMIUM_CHANNEL=msedge node external/banqifish/bench/browser.mjs previous 320
```

## Earlier 5,000-visit level 10 — public reveal search and classical evaluation

Level 10 scored **57.94% against the frozen 6,000-visit level 10** over 768 fresh deals played from both seats. It won 569 games, drew 642 and lost 325. The 95% interval from 10,000 whole-deal bootstrap samples was **56.22–59.67%**. The arena checked every legal move list against the production Scala referee across 234,250 plies. Both workers used their normal settings. The new level-10 ceiling is 5,000 visits. [Qualification, development trials and measurements](bench/public-search.json)

| Per decision | Frozen level 10 | Current level 10 |
| --- | ---: | ---: |
| Search-thread CPU in the qualification games | 1.838 ms | 1.569 ms |
| CPU on 35 identical positions, 3,360 decisions per engine | 1.168 ms | 1.036 ms |
| Warm Edge worker median / p95, 9,600 decisions per engine | 1.2 / 2.0 ms | 1.1 / 1.9 ms |
| New Edge worker median / p95, 240 workers per engine, assets cached | 10.9 / 14.5 ms | 10.8 / 14.2 ms |
| WASM size / fixed memory per instance | 106,571 bytes / 192 KiB | 111,316 bytes / 192 KiB |

The 26-cover subset took longer, increasing from 0.320 to 0.445 ms median on the fixed corpus. The other five phase medians fell. Measurements used a Core i9-13900HX, Node 24.15.0 and Edge 158 on Windows. Network transfer and phone hardware were outside this benchmark. The 27,000-visit analysis allowance is shared across threads. Every higher bot level won its adjacent-level match over 192 fresh seat-swapped deals per matchup. Level 10 scored 59.64% against the new level 9. [Phase timings, browser fixtures and level ladder](bench/public-search.json)

### What changed

- **Evaluate a position once per army and rank.** Shared attack masks serve every exposed piece of that rank. Captures update the cached value of each army's survivors, reserve pieces and interactions with surviving enemy ranks. A sparse integer model adjusts that material prior for exposure, safe mobility, and threatened or trapped pieces. It was trained on CPU using 72,897 public diagrams, including 18,208 deeper frozen-engine labels. Both seats of each deal stayed in the same split. Short-range pursuit gives nearby prey value without rewarding every distant hunter for keeping an enemy piece alive. [Material cache](material.hpp) · [Board evaluator](evaluation.hpp) · [Reproducible fit](bench/fit-evaluation.py)
- **Average game value at reveals.** The score-to-utility curve accounts for how readily an advantage converts as the board opens. Root flips and the final three covers retain explicit multiplicity-weighted chance search. Farther inside the covered tree, an exhausted reveal allowance now plays real pieces drawn from the public inventory. One or two strata per army contribute their exact remaining counts at representative ranks. This approximates the value within each stratum and preserves the opportunity for the observed piece to change square safety and cannon lines. [Utility scale](utility.hpp) · [Search](search.cpp)
- **Spend deeper search on competing moves.** The root compares candidates against the score of the last place it intends to keep. A learned public-square ranking can admit a fifth flip alongside the four best shallow flips. Four-piece open positions retain their full root list. With up to 12 quiet plies remaining, a bounded proof search can find a winning conversion through the clock or into the exact endgame tables. It uses the supplied history and counts its work against the bot's allowance. [Reveal ordering](reveal-policy.hpp) · [Adjudication](adjudication.hpp)

The independent three-piece oracle confirmed all 2,380,656 scores and moves. The new engine found the unique winning elephant move from d5 to c5 in the review's eight-ply example. Both engines preserved the game-theoretic result on 764 of the 768 synthetic four-piece clock diagrams. These four decisions motivated the subsequent clock search. [Clock results and example misses](bench/public-search.json)

### Repeat the comparison or refit the evaluator

The reference archive contains the frozen opponent and the earlier reference used to generate the older training cohort, each with matching worker, WASM, build sources and licence. It is an offline benchmark fixture. Extract it to a scratch directory. The game benchmarks need Java 21 and the staged website rules jars. [Frozen references](bench/reference-engines.zip)

```sh
unzip -q external/banqifish/bench/reference-engines.zip -d .tools/banqi-reference
unzip -qo external/banqifish/bench/public-search-reference.zip -d .tools/banqi-public-search
export BANQIFISH_CANDIDATE="$PWD/.tools/banqi-public-search/public/banqi-engine"
export BANQIFISH_PREVIOUS="$PWD/.tools/banqi-reference/frozen/public/banqi-engine"
node external/banqifish/bench/arena.mjs fish:10 previous:10 768 9270000 8
node external/banqifish/bench/speed.mjs 96 previous
CHROMIUM_CHANNEL=msedge node external/banqifish/bench/browser.mjs previous 240
node external/banqifish/bench/endgame-oracle.mjs fish --all
node external/banqifish/bench/four-piece-clock.mjs
```

The fit requires Python and NumPy. Its regression target mixes game points with available deeper scores from the current and next seven sampled diagrams. The shipped coefficients use 60% shrinkage. An unconstrained outcome-only fit improved validation loss but scored just 44.0% in its development match. The final choice used separate development deals, followed by the untouched qualification above.

```sh
BANQIFISH_PREVIOUS="$PWD/.tools/banqi-reference/material/public/banqi-engine" BANQIFISH_SAMPLES=.tools/older.jsonl node external/banqifish/bench/arena.mjs previous:8 previous:9 768 540100 8
BANQIFISH_SAMPLES=.tools/newer.jsonl node external/banqifish/bench/arena.mjs previous:10 previous:9 512 9210000 8
node external/banqifish/build.mjs --evaluation-prior .tools/banqi-prior.wasm
node external/banqifish/bench/label-evaluation.mjs .tools/banqi-prior.wasm .tools/older.jsonl .tools/newer.jsonl .tools/labels.jsonl
python external/banqifish/bench/fit-evaluation.py .tools/labels.jsonl .tools/evaluation-weights.hpp
```

## Earlier 6,000-visit release and investigation

The following measurements and design notes describe the reference release that preceded the current 5,000-visit engine.

### Results against its predecessor

The previous level 10 was the **actual working-tree engine at the start of this investigation**, SHA-256 `d401506b2e2483f3b80788da8d933a7c63e38834f28fc6c7828f7db7cfc050ef`. Both engines saw the same shuffled deals from opposite seats. Production `Banqi.play` adjudicated every game, and the arena checked the complete legal list on every turn. Each confidence interval resamples whole deal pairs. [Qualification data, fingerprints, seeds and timings](bench/redesign.json)

| Level-10 matchup | Games | Wins | Draws | Losses | Score | Paired 95% interval |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Current 6,000-node ceiling vs previous 27,000 | 1,024 | 358 | 446 | 220 | 56.7% | 54.4–59.0% |
| CPU-calibrated candidate at 19,700 vs previous 27,000 | 768 | 349 | 279 | 140 | 63.6% | 61.0–66.2% |
| Both at 27,000 nodes | 512 | 207 | 205 | 100 | 60.4% | 57.3–63.7% |
| Current vs the archived MistyBanqi level 10 | 128 | 73 | 45 | 10 | 74.6% | 68.8–80.5% |

The shipping game policy averaged 0.75 ms of search-thread CPU per decision versus 3.74 ms for the previous engine across 163,672 played plies. A separate 96-deal calibration at 16,000 nodes set the near-equal-CPU allowance at 19,700 before its fresh 384-deal match. Actual search-thread CPU in that match was 3.51 ms per decision versus 3.33 ms, 5.3% more for the candidate. The equal-node match used the first 256 deals of the shipping-policy comparison. MistyBanqi played a separate set. These match scores describe their respective populations of deals. [Earlier qualification](bench/qualification.json) · [MistyBanqi source](https://github.com/brianhliou/misty-banqi/tree/ad8f20262017fe7774fffdda4b5bec6ecac01fb4)

All nine adjacent bot-level matchups favored the stronger setting, with each paired 95% interval above 50%. Level 10 scored 57.6% against level 9 in their 512 games (54.3–60.9%).

### Latency and resources

A seeded capture-first referee generated 35 public positions independently of the engines. The shipping-policy benchmark alternated engines for 24 passes, with 840 timed decisions per engine after warm-up. It included public FEN conversion and result marshalling. The machine was a Core i9-13900HX running Windows x64 and Node 24.15.0. Times apply to this corpus and machine.

| Per level-10 decision | Previous | Current |
| --- | ---: | ---: |
| Median wall time | 3.092 ms | 0.971 ms |
| 95th percentile | 4.448 ms | 1.318 ms |
| Mean process CPU time | 2.508 ms | 0.894 ms |
| Mean visited nodes | 21,359 | 5,103 |
| Fixed linear memory | 192 KiB | 192 KiB |
| WASM module | 20,516 bytes | 106,571 bytes |
| WASM with Brotli quality 6, offline measurement | 11,902 bytes | 43,804 bytes |

Median wall time fell by a factor of **3.18** and CPU time per decision fell **64.4%**. Opening lookup took 0.012 ms, mixed positions 0.937 ms, three-cover positions 1.202 ms, open positions 1.084 ms and endings 0.690 ms. The early six-reveal sample took 0.231 ms, up from 0.157 ms.

The more expensive evaluator has a measurable cost. When both engines searched **every legal root to depth two with two capture extensions**, bypassing the opening book and bot budget, the median was 0.128 ms versus 0.083 ms previously. The end-to-end gain comes from better allocation of search and exact lookups. In Edge 158, a warmed worker on the two-cover fixture took 1.1 ms versus 3.1 ms. First decisions in newly created workers, with the assets in the HTTP cache, took 7.4 ms versus 9.3 ms. Cold network download time and device energy were outside the measurement.

### How the 6,000-visit reference searched

**Opening.** Before anyone moves, 32 legal flips reduce to eight square classes by reflection and seven rank outcomes by army symmetry. The first revealed army belongs to the first seat. The second player must flip, can see the first rank, and can choose any of the 31 remaining squares. The build evaluates every reply, every possible identity with its real multiplicity, and every legal third action including all available flips. A six-ply capture extension resolves immediate exchanges. The first flip’s value averages the opponent’s best reply *separately for each observed rank*. The resulting depth-three opening and depth-two replies take one runtime lookup. These are finite-horizon values. The smaller bot levels retain their own search and randomization.

**Covered middlegame.** An expanded flip branches on each distinct identity in the public bag. Subsequent decisions can depend on the identity just revealed. The search averages bounded utilities, then converts the answer to the site’s evaluation scale. Weighted Star1 bounds include all remaining probability mass and account for integer rounding. A flip starts a new repetition history and resets the clock, so its search can be reused across paths to the same public action. Capture-only continuations also have their own cache.

With more than three covers, the engine orders reveal squares by the inventory-weighted danger from contact captures and cannon screens. At the selective horizon it prices an actual covered square with the next mover’s initiative and a reset clock. With at most three covers it tests every available flip and identity at searched decision plies. Captures, escapes and threatening ordinary steps compete with flips. Game bots progressively narrow the root and can use a fully searched challenger that refutes the incumbent during an unfinished iteration. Analysis publishes a common completed depth across its active root groups and counts work spent on the interrupted iteration.

**Material and geometry.** Losing the last predator of an opposing rank changes the value of every surviving piece of that rank. The evaluator recalculates both armies from their public inventory after captures and caches the result. Its linear material terms were fitted offline to 34,330 positions from referee-adjudicated games. A separate split of 8,524 positions held out both seats of each deal. Validation log loss was 0.5323, compared with 0.5374 using seven material counts alone. The browser uses integer arithmetic. The fitted terms, training program and search utility scale are explicit in source. Search scores have no calibrated interpretation as win probabilities.

The 4×8 geometry lets a cannon’s rank and file each fit in a byte. A common lookup finds the squares beyond the screen through the next occupied square. The evaluator measures safe escape squares and distinguishes a single threat from a fork that one move cannot answer. In open endings of up to seven pieces, two-attacker projections from the solved table reward pairs that can coordinate a capture. Extra pieces can change the outcome of a projection, so these larger positions still receive ordinary search.

**Exact endings.** With two open pieces, only their capture rights and squares matter. With three, the two members of one army each have a relationship to the lone opponent in both directions. Contact capture, cannon capture and inability to capture give 20 realizable material classes. A build-time solver computes distance to a winning conversion or immobilization under the 30-ply clock. A capture into a two-piece ending starts a fresh clock. The browser reads the result with three indexed accesses to shared blocks. Decisive probes use a real-history search when a twice-seen ancestor could intervene.

An independent JavaScript solver propagates results backwards from captures and immobilizations. Across all 20 classes, both movers, every ordered placement, fresh clocks and boundary clocks, the shipping engine gave the correct result and chose a result-preserving move in **2,380,656 of 2,380,656 nonterminal queries**. Immobilized states were checked separately. On the same 21,120-query sample, the previous engine preserved the result on 20,940 moves and reported the correct score sign 14,852 times. The current engine was correct on all 21,120 for both measures. Mean core time fell from 995.7 to 0.636 μs, and mean visits fell from 18,556 to 4.65. The exhaustive run covered the public position and clock. Separate tests exercise supplied repetitions.

## Earlier research on the 6,000-visit reference

Research on reveal policy, rank equivalence and endgame databases shaped these experiments. Successful Banqi programs have used several search methods. DarkKnight won with Monte Carlo tree search. The 2022 Olympiad report describes Yahari using alpha-beta and a heuristic evaluator, and CLAP_CDC using AlphaZero. At the 2025 Olympiad, Yahari took gold ahead of CLAP_CDC. The local 30-ply no-progress rule materially affects which chases can win. The 2022 event allowed 180 plies. BanqiFish’s standing against these programs requires a head-to-head match under common rules. [Chen, Shen and Hsu on reveal search](https://homes.cs.washington.edu/~armin/ICGA2010.pdf) · [Saffidine and colleagues on material symmetry](https://www.lamsade.dauphine.fr/~cazenave/papers/chineseDarkChess.pdf) · [DarkKnight tournament report](https://ir.lib.nycu.edu.tw/server/api/core/bitstreams/931e95d8-4a08-44b5-bf08-5a81ba3eb6ee/content) · [2022 Olympiad report](https://journals.sagepub.com/doi/10.3233/ICG-230220) · [2025 Olympiad results](https://www.lamsade.dauphine.fr/~cazenave/papers/ReportAthenanOlympiad2025.pdf)

The endgame table alone scored 50.5% over 96 development games. An early implementation that expanded each selected late flip into a further tactical search used less time but scored 46.5% over 128 games. On 384 development games the candidate with cached reveal actions and projected endgames scored 56.5%. Adding cannon control, safe mobility and fork evaluation brought that to 60.9% on the same deals. A separate 384-game budget comparison produced 60.0% at 10,000 nodes and 60.2% at 6,000. These development results selected the cheaper policy. The release results above use fresh deals.

## Flip-ranking experiment

The strongest experimental policy kept the first four flips from the shallow search and admitted one more for deeper search. An integer model selected that fifth square using the shallow score, board geometry, cannon screens and nearby piece ranks. Training used 5,241 positions. On 1,321 positions from held-out deals, the model by itself placed a depth-three best flip in its top four 89.3% of the time, up from 81.2% for the shallow search.

To measure the game cost of a missed flip, we took 192 separate games where the deeper search preferred a discarded flip to every ordinary move. We compared that flip with the shipping bot's actual choice on four resampled layouts per position. Frozen level 10 played both continuations to completion on each layout. Forcing the deeper flip gained 0.46 percentage points of game score, with a position-paired 95% interval of −2.67 to +3.45 points.

After testing 12 policies, the finalist scored **51.68%** against the shipping engine on 1,024 fresh seat-swapped deals (577 wins, 963 draws, 508 losses). The deal-paired 95% interval was 50.24–53.10%. Calibration set the finalist's level-10 ceiling to 5,950 visits against 6,000 for the shipping engine. CPU on the fixed corpus averaged 0.910 ms per decision for both. Warm Edge worker p95 measured 1.5 ms for the finalist and 1.6 ms for the shipping engine. The early-game corpus median rose from 0.243 to 0.280 ms. Both modules used 192 KiB of linear memory.

A second comparison isolated the fifth square's selection rule. Both engines searched five flips with the same 5,950-visit ceiling. The control kept the fifth flip by shallow score. The learned challenger scored **51.22%** over another 1,024 fresh seat-swapped deals (paired 95% interval 49.76–52.71%). This leaves open how much of the qualification gain comes from the ranking model itself.

The shipping engine retains its existing flip policy. The experiment fell short of its 55% release target. The candidate patch applies to the baseline identified in the report and rebuilds with the standard engine build. The experiment has no deployment or mobile integration dependency. [Match and training data summary](bench/flip-ranking.json) · [Experimental source patch](bench/flip-ranking.patch)

## Pre-redesign architecture review, November 27, 2026

**Build the next BanqiFish around expected game score on the public position.** Retain the bitboards, multiplicity-weighted chance nodes, opening generator and exact endgames. Change how the engine estimates what happens *after* a reveal, how it recognizes a winning conversion before the 30-ply draw, and how it chooses which uncertain decision to investigate next. A small CPU-trained value model and a bounded tactical search can share this work. The investigation established a speed improvement and identified missed wins. The playing strength of the proposed architecture remains an open match question. [Measurements, fingerprints and example positions](bench/search-review.json)

### Where the current search loses information

In website Banqi neither player knows a covered square's identity. Given the referee's uniform shuffle, the public board, remaining inventory, side assignment, mover and reversible history are sufficient for planning. Before a reveal, the player chooses a square. After the identity becomes public, the opponent can choose a different response for each outcome. A solver that privately samples an entire deal and lets its players exploit the unseen layout gives them information they could never use in a game. The existing engine gets the public-state boundary right. [Scala referee](../../modules/xiangqi/src/main/Banqi.scala) · [Position representation](position.hpp)

At a non-root decision with more than three covers, the engine searches ordinary moves and selects one flip square. When explicit reveal allowance remains, that interior flip searches only one decision ply plus capture extensions. When the allowance has been spent, the code switches the mover, resets the clock and adds the square's exposure score. The square stays covered and the inventory stays intact. The contact and cannon prices used to select the square were computed at the root. Thus a nominal depth of 12 can describe a long sequence of ordinary moves alongside a very shallow model of consecutive reveals. The root itself enumerates every identity of an expanded flip with its correct weight. [Decision search and reveal handling](search.cpp)

I compared both policies at exactly two decision plies and two capture extensions. The full-width reference is the engine's own opening-generator search. Both sides used the same evaluator and complete legal root list. Sixty-four fresh level-10 self-play deals supplied the first position at each cover count reached. A disagreement counts only when the two sets of best moves had *no* move in common.

| Covers | Positions | Different best action | Changed between moving and flipping | Mean selective visits | Mean full-width visits |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 27 | 64 | 21 | 5 | 507 | 184,838 |
| 16 | 63 | 7 | 6 | 1,408 | 102,269 |
| 6 | 60 | 2 | 1 | 864 | 3,940 |
| 3 | 59 | 0 | 0 | 779 | 779 |
| 0 | 57 | 0 | 0 | 237 | 237 |

All root scores agreed at three and zero covers. With 27 covers, full-width search cost 364 times as many visits on average. To test the playing consequence, on another 256 deals I changed just the first decision at 27 covers. A tie kept the shipping choice. When the reference preferred another move, both games continued on the same underlying deal with frozen level 10 playing both armies. The action changed 172 times. The mover's mean game score changed by **−1.17 percentage points**, with a deal-paired 95% interval of **−5.86 to +3.32**. This tests one decision, one horizon and one opponent. It gives little reason to spend the browser budget on blanket expansion or to train a policy solely to imitate these rankings. [Reproducible reveal and continuation experiment](bench/reveal-audit.mjs)

### Where deeper search makes a demonstrable playing difference

The 64 survey games contained 9,258 decisions. Of these, 4,984 had four or more covers outside the book, 1,758 had one to three covers and 2,376 had at least four pieces on a fully open board. Only 12 actual turns began in a solved two- or three-piece position. Searches can still benefit from the table several plies *before* the game reaches it. Of the 34 draws, 27 reached the clock and seven repeated. A draw can be the best attainable result, so I measured missed wins directly.

I generated 768 four-piece diagrams with four, eight or twelve quiet plies left, using equal numbers of two-against-two and three-against-one positions. Each is a standalone diagram with no supplied ancestors. From these positions a capture enters the verified three-piece ending, and an all-quiet line reaches repetition, immobilization or the clock. Searching every root through the remaining clock disables the engine's late-move reduction at each quiet node. This gives a win/draw/loss reference that shares the engine's rules and table. The separate exhaustive three-piece oracle again passed all 2,380,656 nonterminal queries.

Level 10 preserved the result in 256/256, 255/256 and 253/256 diagrams respectively. **All four errors discarded a forced win for a draw.** For example, in `4/4/4/3b/4/P3/1k2/a3 b banqi r 22 61 -`, Black played the elephant from d5 to d4. Moving it to c5 is the only win with eight quiet plies left. These synthetic positions establish a failure mode. Its frequency in normal games needs a separate measurement. [Clock experiment and diagram generator](bench/four-piece-clock.mjs) · [Independent three-piece oracle](bench/endgame-oracle.mjs)

### Where the CPU goes

I reproduced the reference asset byte for byte. A fresh 840-decision run per engine on the existing 35-position corpus measured 2.57 ms median and 4.58 ms p95 for level 10, versus 7.90 and 14.69 ms for its predecessor. Mean visits reproduced exactly at 5,103 and 21,359. Absolute times varied appreciably with machine load, so each comparison below alternated both engines within the same run.

In a sampling profile of the release WASM, 6,864 warmed searches on 286 diagrams produced 17,619 samples. **39.1% landed in `boardValue` itself and 28.4% in recursive `search` itself**, excluding separately compiled callees. Move application accounted for 4.6%. The board evaluator repeatedly constructs threat and victim masks for identical ranks on the same side. I tested grouping pieces by army and rank, computing those masks once per group and visiting individual squares for mobility, threats and pursuit. The prototype kept the same integer evaluation and fixed 192 KiB memory. All moves, scores, depths and visit counts matched on 738 held-out diagrams.

| Measurement | Current | Grouped evaluator |
| --- | ---: | ---: |
| Process CPU per decision, first interleaved run, 2,240 decisions each | 1.856 ms | 1.743 ms |
| Process CPU per decision, second run, 3,360 decisions each | 0.962 ms | 0.879 ms |
| Warm Edge worker p95, 40 positions, 1,920 decisions each | 1.7 ms | 1.5 ms |

The CPU saving was **6.1% and 8.6%** across the two runs. Early-position and ending medians rose slightly in the second run. The browser test also exercised one and four analysis threads, restricted roots and cancellation. This prototype provides a budget for better decisions. It has no measured playing-strength gain of its own. [Rebuildable evaluation patch](bench/role-group-evaluation.patch) · [Phase timings and browser results](bench/search-review.json)

### The design I would implement

1. **Give the evaluator a game-score target.** The current material fit has a held-out outcome loss, but the complete evaluator mixes that material with handcrafted geometry, a linear clock discount and a separate saturating transform. Averaging a nonlinear score over revelations gives its scale a strategic meaning. Fit expected game points, or win/draw/loss with utility `P(win) − P(loss)`, on positions with reliable outcomes. A regularized linear model with small lookup tables for interactions can run in integer arithmetic. Start with clock and repetition pressure, which ranks can still capture each other, whether a capture or reveal can reset the clock, trapped pieces, current cannon screens and the mover's initiative. For a candidate escape, vacating the origin can remove the very screen that made the destination appear unsafe. Compute that tactical feature from the resulting occupancy. Use solved endings, stronger offline tactical searches and paired continuations on common hidden layouts. Calibrate by phase on entirely held-out deals and opponents. Separate improvement in prediction from improvement in played games. [Current evaluator](evaluation.hpp) · [Material training](bench/fit-material.py) · [Chang et al. on using endgame databases to improve evaluation](https://journals.sagepub.com/doi/10.3233/ICG-180048)
2. **Make the second public decision affordable.** Keep exact enumeration for small bags, forced tactical replies and roots whose result is sensitive to one identity. With many covers, cheaply score the available outcomes using the fitted evaluator. Spend deeper search on close competing actions and on outcomes whose probability times plausible value change could reverse their order. Compare opposing replies *inside* each revealed outcome. For an experimental sampled version, compare candidate squares using the same stratified identity draws, respecting multiplicity and removal from the bag. Keep unresolved probability mass as an interval when using proven Star1 bounds. A sampled estimate belongs in ordering and budget allocation until its result has been verified. Measure ordinary moves and flips together. The existing permanent top-four flip cutoff and subsequent root widths of eight, five and three can discard a challenger before new evidence arrives. [Current root allocation](search.cpp) · [Chen, Shen and Hsu on reveal decisions](https://homes.cs.washington.edu/~armin/ICGA2010.pdf) · [Lanctot et al. on sparse sampling in stochastic search](https://arxiv.org/abs/1304.6057)
3. **Teach open play to convert before the clock.** Use the four-piece failures as regression positions. Generate offline four-piece material classes ordered by how often search reaches them and how many game points an exact answer could save. Reuse army interchange, board reflections and equivalence of capture relationships where the complete relationship graph permits it. Store distance to the next winning capture or immobilization and verify the reset into the smaller table. Include real repetition history at runtime. Measure bytes and hits per class before embedding it. A single ordered four-piece material class already has 1,726,080 placements with side to move before symmetry. Larger tables can also train the evaluator offline at zero download cost. A focused exact search near the clock is a competing implementation for the same positions. The survey gives stronger grounds for improving four-plus-piece conversion than for expanding the existing three-piece table indiscriminately. [Existing solver](make-endgames.cpp) · [Saffidine et al. on material symmetry](https://www.lamsade.dauphine.fr/~cazenave/papers/chineseDarkChess.pdf)
4. **Test an independent search challenger.** Compare the selective expectiminimax design with public-state Monte Carlo tree search on covered positions. Give its decisions cheap action priors, progressively widen the candidate squares, draw chance identities in proportion to the public inventory and use tactical search at leaves. Both candidates should share the same evaluator and deterministic open-board solver. Random playouts can spend most of a millisecond reproducing weak tactics. Determinizing complete deals also risks combining lines that depend on a still-hidden identity. The MCTS experiment is worthwhile because it allocates work differently under uncertainty. DarkKnight's experiments support testing progressive bias, while Yahari's historical alpha-beta design and its 2025 gold make a classical competitor credible. Tournament clocks and draw rules differ from this website. [Hsueh et al. on DarkKnight](https://scholar.ntpu.edu.tw/en/publications/an-analysis-for-strength-improvement-of-an-mcts-based-program-pla/) · [2022 tournament methods and rules](https://journals.sagepub.com/doi/10.3233/ICG-230220) · [2025 tournament results](https://www.lamsade.dauphine.fr/~cazenave/papers/ReportAthenanOlympiad2025.pdf)

For the first covered-position prototype, use the cheap evaluator on each identity of a shortlisted flip. Its initial value is the sum of each identity's probability times its estimated game score. Deepening an identity replaces just that term with the result of searching the opponent's best public reply. Record its probability, improvement in accuracy on held-out positions and measured cost. These quantities let the scheduler choose between refining this flip, a competing square and an ordinary move. If certified child bounds are available, prune when even the best remaining probability mass cannot change the choice. Otherwise a budget stop returns an estimate. Every covered square draws from the same bag, so all squares have the same identity probabilities. Their strategic differences come from where the piece lands and what each player can then do.

### Code ownership and release decision

Keep one compact public position and one implementation of captures, transitions and endgame probes in the engine, with differential checks against Scala. Separate position/history, evaluation and immutable tables, decision/chance search, root scheduling, and the WASM data adapter. Today `search.cpp` couples frame decoding, global history scratch, root-derived prices, both transposition tables, stopping flags, iterative narrowing and output buffers. Give each search instance explicit ownership of that mutable state. Distinguish exact results, upper/lower bounds, sampled estimates and interrupted work in the return type. Keep ordering hints reusable when a score would depend on a different clock, history, root-relative price, horizon or sampling policy. Use the verified evaluator and fixed-depth rankings as equivalence checks during the split. Make/unmake versus copying the small position is a benchmark decision.

Game play and analysis have different consumers. The bot needs one move at its calibrated budget. Browser analysis needs ranked legal roots, completed-depth progress, cancellation and a public continuation up to the next unresolved flip. Currently the JS adapter emits just one move even on a fully open board. The shared coordinator starts subordinate workers for each parallel request, splits roots by count and can restart an interrupted group from its first root. Preserve completed roots with a cursor and measure a reusable worker pool on real devices, including startup, cancellation and total memory. Keep shortcuts for solved and book roots. Multi-thread analysis timing is separate from single-thread bot strength. [Worker](../../public/banqi-engine/banqifish-worker-v1.js) · [Coordinator](../../public/variant-engine/root-search.js) · [Website adapter](../../ui/lib/src/game/banqi.ts)

I would land the verified evaluation work first after device testing, then qualify the game-score evaluator, then give that same evaluator to the two search challengers. Keep evaluator-only, scheduler-only, combined and four-piece-conversion builds so a match can identify which change earned its cost. Freeze the current WASM before development. Calibrate on separate deals with one search thread at the current level-10 CPU allowance. Apply the project's previous substantial-upgrade target of **55% game score against current level 10**, with the lower deal-paired 95% bound above 50%, and no increase in mean CPU per decision or warmed browser p95. Preselect the final deal count and seeds, swap seats, inspect both colors, terminations and phase-specific regressions, and run against an independent opponent with the website rules. Verify the ten-level ladder, mobile-browser latency and cache-cold startup before release. An increase in depth or nodes per second cannot substitute for the paired match. None of the new search designs has yet cleared this gate.

The review used the working tree at base `d302d1819d`, release WASM `8c8efdc90d97` and worker `8ff1c27e2468`. Research tools and the experimental patch are offline. Adult mobile opens Banqi through its website play route. Xiangqi Kids filters Banqi from its Standard board. This investigation has no deployment, native update, checkpoint or migration dependency.

To reproduce the new comparisons, use the compiler and staged referee described below. The reference build takes an explicit output path and uses the existing opening generator's search. The normal build still reproduces the release hash.

```sh
node external/banqifish/build.mjs --full-reveal-reference .tools/banqifish-review-full.wasm
node external/banqifish/bench/reveal-audit.mjs .tools/banqifish-review-full.wasm 64 9121000
node external/banqifish/bench/reveal-audit.mjs .tools/banqifish-review-full.wasm 256 9133000 continuations
node external/banqifish/bench/four-piece-clock.mjs
```

## Build and reproduce

Build from the repository root with Node 24, Clang and its matching `wasm-ld`. Set `CXX` to select the compiler. The measured binary used LLVM revision `7b58716d96c3ae4c0c4e6f72e29b16137bb6224b`. The build generates both tables in a temporary directory, embeds them in a single module, then atomically replaces the live asset. The normal website asset build fingerprints the module and worker. The worker receives only a public FEN and a reversible suffix of at most 31 frames. Browser analysis supports up to five distinct legal recommendations, limits all threads together to 27,000 visits and applies authoritative root restrictions before ranking. Opening lookups and solved endings need no extra workers.

```sh
node external/banqifish/build.mjs
node --test external/banqifish/*.test.mjs
node external/banqifish/bench/endgame-oracle.mjs fish --all
```

The game arena and corpus benchmark also need Java 21 and the website’s staged rules jars. Set `JAVA` to the executable if necessary. Set `BANQIFISH_PREVIOUS` to the archived previous BanqiFish directory containing its matching worker and WASM. On the investigation checkout the pair is under `.tools/banqifish-redesign/prior`. The archived MistyBanqi uses `BANQI_BASELINE`. `BANQIFISH_BENCH_NODES` overrides only the candidate’s node ceiling for experiments. The JSON records the per-deal score histograms, bootstrap intervals, model fit, ten bot ceilings and adjacent-level results. [Release measurements](bench/redesign.json)

```sh
node external/banqifish/bench/arena.mjs fish:10 previous:10 512 7402000 8
BANQIFISH_BENCH_NODES=27000 node external/banqifish/bench/arena.mjs fish:10 previous:10 256 7402000 8
BANQIFISH_BENCH_NODES=19700 node external/banqifish/bench/arena.mjs fish:10 previous:10 384 7440000 10
node external/banqifish/bench/arena.mjs fish:10 baseline:10 64 7426000 8
node external/banqifish/bench/speed.mjs 24 previous
node external/banqifish/bench/speed.mjs 18 previous 2
CHROMIUM_CHANNEL=msedge node external/banqifish/bench/browser.mjs previous
BANQIFISH_SAMPLES=train.jsonl node external/banqifish/bench/arena.mjs previous:8 previous:9 768 540100 8
python external/banqifish/bench/fit-material.py train.jsonl
```
