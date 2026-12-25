# Puzzle playback

Published puzzles carry `playback` with an explicit `objective` (`mate` or
`tactic`), the complete list of accepted `solutions` (UCI lines after the setup
move), and a positive solver-perspective `startingCp` for tactics. The first
solution is the existing primary line. The primary `line` remains the public
solve identity; it is not a second source of playback decisions. The legacy
public JSON `solution` is derived from the first playback solution for existing
API consumers.

Publication projects this small contract from retained complete verifier traces.
The verifier's `advantage` objective becomes `tactic`. Full search evidence stays
in Studio. Common prefixes are indexed once in the browser. Every saved attacker
alternative is accepted, including nested alternatives, without an engine search.
The selected saved defense is played. Solution replaces the displayed tree with only the saved solution branches,
rooted at the puzzle position. It excludes source-game history and attempted
player lines. The notation viewer and its responsive styles are shared with
Xiangqi analysis; active attempts include source-game history, keep one attempted line,
and discard abandoned retries. Hints follow the current branch; on an
unsaved line they use the engine's recommendation for that position.

Solution opens the main line immediately from the puzzle response. The native
rules replay that supplies `solutionStates` also supplies the WXF and Chinese
`solutionLabels` for each move. A previously saved puzzle without labels uses
coordinate notation. Reviewing the main line needs neither a rules request nor
a ready engine. The browser loads other published branches on demand when
Solution opens, using their full source-game history. If a branch fails or times
out, the main line and the other loaded branches remain navigable. Retry loads
the missing branches and preserves the selected move. Restart and Next
cancel outstanding requests.

## Local search

Pikafish evaluates a new deviation in the browser with one principal variation
and a 16 MiB hash. Hints and tactics keep their one-second search. An
unrestricted mate deviation gets one continuous search with a two-second
deadline measured from the submitted move. The one-second mark controls when
the defense appears. It does not restart the search or clear the hash.
Hints, tactics and short searches use half the reported logical CPUs rounded
down, with a minimum of one.
For a mate with more than three solver turns remaining after the submitted
move, use `max(1, logical CPUs - 1)` workers. One- and two-core devices
both use a single worker. These counts include the proof search.
The native server rules validate moves and mating continuations.
The puzzle page prepares Pikafish
before enabling any move input, including saved solution moves. Preparation loads
the content-hashed engine assets and network, applies thread/hash settings, and
awaits the native readiness handshake. It performs no search. The message panel
uses the same progress component as analysis: download percentage and transferred
MB, followed by an indeterminate animated startup phase. Cached network bytes are
reused across application restarts.

Preparation fails after 60 seconds without download progress or startup completion;
a progressing download can take longer. Failed downloads are aborted, invalid
networks are evicted, and Retry is available before puzzle completion. The separate
60-second move watchdog starts only after preparation. A timed-out native search
is disposed before retrying, so it cannot block a subsequent request.

A mating deviation is a best move if its positive mate distance is no greater
than the local reference's additional solver moves after the submitted move.
A longer verified continuation can be played within the original fixed allowance.
Accepted engine continuations are retained for the attempt without deleting saved
alternatives. Restart rebuilds the attempt tree. A retry or restart can reuse
verified continuations and conclusive decisions for the same move history.
An inconclusive result gets another search on a practice retry. The recorded
first result stands. Loading another puzzle clears the cache. Only solver moves
count; allowances remain three times the primary solver length, except two-move
mates allow four. Winning on the final allowed move succeeds.

Success feedback compares the player's move count with the shortest published
line across all solutions. Equal or faster finishes earn “Best solution!”
and show the actual number of moves. Longer finishes show both counts.
This comparison ignores engine-added lines and never changes the allowance.

For unrestricted mate puzzles the browser passes `puzzlemate R`, where R is
the number of solver turns left **after** the submitted move. The defender
moves first. A forced win can use a different continuation against each legal
defense. Any win within the remaining allowance qualifies. A terminal board
is decided immediately by the rules. With zero turns left on a live board,
the allowance has already run out. The client uses ordinary search to choose
the defense for the one-second reply. It never requests a zero-turn mate
search or extends this decision.

The engine first checks for immediate counter-wins, forced checking
sequences, repetitions and a small set of verified endgame fortresses.
The fortress test applies after a legal defense. It requires a class of
boards where every attack permits a legal reply that keeps the defender
safe. A missed lookup leaves the question open.

With at most three turns remaining the main worker attempts an exhaustive
decision before starting the ordinary workers. With four to eight turns
left a helper can keep proving a defense throughout the search. For longer
distances it rejoins the pool after a short probe. A single worker divides
the same budget between the tasks. At six to eight turns it can use an
early evaluation to schedule one proof attempt. This choice affects
how the search spends time and has no scoring authority.
A proof of victory must cover every legal defense. A disproof needs one
defense that survives every legal attack within the remaining turns.
Restricted searches that omit quiet attacks can establish a win, but their
failure alone cannot disprove one. A completed disproof reports `nomate R
proved` and a legal defense. It rules out a win within R turns only.

With at most nine turns left, the helpers or a lone worker start enforcing
the turn limit when search depth comes within six plies of it. They count a
live board at that boundary as a successful defense in their own search.
In a pool, the main worker can still find a longer mate for feedback.
At any distance, if one worker finds a longer mate, all workers switch
to the cutoff.
The workers exchange mate bounds that fit the remaining turns. Reaching
the cutoff alone cannot prove that the puzzle has no solution.

Pikafish probes forcing checks at shallow leaves and prioritizes threats.
Its selective search can finish on the first qualifying mate. A score
favoring the defender, an unverified counter-mate or a longer attacking mate
cannot end the search early. One worker can investigate a counterattack.
The solver can use the moves in the search table to propose a defending
strategy. It checks each move against the actual board and covers every
attacking response, including quiet moves. It can also reverse roles and
prove a counter-mate against all replies. If Pikafish reaches its internal stack limit
early, the proof search can use the time left. Playback sets no depth target.

| Evidence after the submitted move                     | Reply and grade                                                                                |
| ----------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| Stored line, accepted continuation or qualifying mate | Play the chosen defense at one second or as soon as a later win is verified.                   |
| Escape proved within the actual remaining allowance   | Play the defense and mark the attempt wrong at one second or as soon as a later proof arrives. |
| Valid final evaluation, still inconclusive            | Use the entire two-second window and mark the attempt wrong with the selected defense.         |
| Missing, illegal, partial or unavailable evidence     | Leave the attempt unscored and offer Retry.                                                    |

The last timed failure is a scoring rule. A missed mate can still produce a
false failure. The controller keeps this result separate from a proved escape.
The client subtracts move validation, queueing and preparation from the
two-second window. When the worker count changes, the browser waits for
the pool to finish resizing and deducts that time before sending `go`.
It reserves twice the initial move latency, up to
200 ms, for the final verification of the full line. The estimate excludes
engine preparation and queueing. If a bounded search has fewer than 500 ms
left to start, the client reports an evaluation error. The engine separately reserves up
to 60 ms for dispatch and reporting.
Network latency, background throttling and scheduling can delay the actual
display. The 60-second watchdog handles a stalled engine only.

For a single line, the final score must be exact and its variation must begin
with the selected best move. A different worker can supply that result at a
lower depth than the last progress update. Native rules replay the continuation
with the complete move history and require a terminal win inside the allowance.
This replay checks one line. The benchmark separately checks complete strategies
against every defense where available. See [mate search verification](../tools/mate_solver/README.md).

Saved moves and equally fast mating alternatives show **Best move!** and
**Keep going.** Other accepted moves show **Good move!** with the remaining
opportunity to force mate or the retained tactical advantage. The feedback
does not reveal whether the move came from a saved line.

For a legal move outside the position cache, the board immediately presents
the placement and locks input. The same transition ID joins pointer or
keyboard playback to the confirmed move. Only the rules response advances
history. An error restores the solver turn without a reverse animation or
a score. The rules position can be reused by full path even if a practice
retry requires a fresh search. The engine takes legal moves from that
position and validates the final line. Tactical grading and the defense
reuse the verified variation.

The question mark follows the moving solver piece from submission. The
optional badge stays upright on the piece through confirmation and landing.
A defense that captures it clears the badge. After 300 ms from input,
**Checking move…** can appear during rules lookup or engine startup.
Completed depth appears with the first reading. The engine bar uses the native
search time reported with completed depths. Progress and displayed depth
never move backwards. Saved solutions and cached decisions skip the indicator.
Cancellation discards stale updates.

**No mate within remaining moves** requires a proved escape. A usable final
score without that proof or a qualifying mate shows **No mate found** when
the search expires, unless the score gives a longer mate distance.
Failure also distinguishes excessive mate distance, exhausted
allowance, lost tactical advantage, native draw, and native loss. Positive mate
distances beyond the allowance include moves needed and moves remaining. Missing,
bounded, illegal, incomplete, or unavailable analysis remains unscored. All
messages use the translation system.

The controller prepares the response during the wait. It reuses the native
variation's board states and notation for the verified line, avoiding another
request at the display deadline. A mating failure and its defense appear
together. A tactical failure waits for the defense to land, using the actual
travel and landing duration of 150, 300 or 450 ms at the chosen speed.
Disabled or reduced motion skips that delay and the Retry gap. The board
stays on the defense. With motion on, Retry slides the defender move
back, waits 250 ms, then slides the player move
back and removes the abandoned branch. Reverse notation navigation uses the same
Chessground slide option as analysis and game viewers; forward navigation keeps
the standard animation. Restart clears the attempt. Neither action
changes an already submitted result. Terminal positions have no fabricated reply. The compact action bar provides
Retry, Restart, Hint, Solution, and Next during an unfinished puzzle; Hint
is available after engine preparation, and Retry is available after a loading or
move-request error. Failure or success unlocks the review actions and replaces Hint
with Analyze. The action bar uses a muted failure background while showing a
failure. Analyze transfers the displayed tree including game history. Retry and
Restart preserve the completed result and unlocked actions; Next starts a new,
locked puzzle. Solution still displays only published solution branches.

## Deployment and recovery

The mate search changes no stored data or API. Release the web client with
its matching content-hashed Pikafish files. A previous WASM build cannot
provide bounded escape proofs. Rebuild the adult app with the corresponding
native library. The catalog migration below is independent of this release.

The adjacent `lixiangqi-beta-deployment/push-local-live.ps1` exports an identity-
checked playback projection from the local authored catalog (override with
`-PuzzleCatalog`) and packages it in the explorer image. It does not package the
catalog database or replace server inventory. Deployment runs
`tools/data_migration/20260920_puzzle_playback.py` with writers stopped, after the
publication metadata migration and before services resume.

The migration checks every live puzzle against its exported identity, retains
complete originals in `__lixiangqi_puzzle_playback_v1_backup`, persists plans in
`__lixiangqi_puzzle_playback_v1_plans`, and only then adds playback. It verifies that
every other field is unchanged. It preserves ratings, votes, play counts, source
snapshots, and unknown fields; accounts and puzzle rounds are not written.
Interrupted applications resume from retained plans. Rollback finishes a prepared
additive migration before old writers resume. Completed migrations never replay
old plans over later publications. Backups remain available for recovery.

Historical published mates without retained verifier evidence migrate their
existing accepted primary line, using their explicit mate category; the export
reports these IDs as `primaryOnly`. It does not invent alternate moves. Missing
objective or tactical baseline evidence blocks affected live records before any
mutation. Newly verified puzzles always publish their full retained branches.
Studio adopts additive server metadata while preserving local moderation drafts.
