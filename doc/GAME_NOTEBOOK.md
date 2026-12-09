# Private in-game analysis

Participants can open the notebook in live games at every time control, against humans or bots. It reuses
the analysis/Study tree, comment, title, glyph, board and appearance controls.
There is no engine, opening explorer, practice mode or engine keyboard binding.
The live controller owns network moves; the notebook owns speculative moves.
Completed games and spectators keep the ordinary replay/analysis navigation.

Each open fetches the authoritative game and merges the participant's saved tree.
Recorded moves come first and cannot be removed or reordered. Matching speculative
branches become the actual line while keeping their comments and alternatives.
The cursor starts on the latest recorded move. Hidden-information variants retain
their existing analysis reveal rules. Jieqi uses the Analysis and Study
hypothetical reveal picker with counts and probabilities hidden. Three Kingdoms uses the shared move-tree
renderer with its actor-tagged rules adapter and a glow around the hexagonal frame.

## Persistence and privacy

Guest seats use the read-only endpoint `GET /api/game/:gameId/notebook/guest`.
The existing anonymous seat cookie proves ownership. The response carries the
recorded position and no private annotations. Browser drafts are scoped by game
and seat color in local storage. Native guest drafts use device secure storage.
Clearing that storage removes guest notes. An active guest plan runs only in
the open game session. Reopening restores staged lines with activation off.
Account notebooks remain separate. Time controls govern automatic replies
independently of editing access. Real-time games retain ordinary board premoves.

`game_notebook` stores one document per game and participant (`gameId:userId`).
It has no expiry. Both read and write endpoints check authenticated participation;
public game exports never join this collection. Its JSON tree is private data,
not authoritative game state. Updates use compare-and-swap revisions. A stale
writer cannot overwrite another session; the UI retains its tree and offers a
JSON download when saving fails. Exit flushes edits first. After a revision
conflict, an explicit exit asks before discarding the unsaved local copy.

- `GET/PUT /api/game/:gameId/notebook`
- `GET/PUT /api/three-kingdoms/game/:gameId/notebook`

These endpoints accept website sessions and the existing Mobile scope. The body
limit is 1 MiB. Ordinary completed-game analysis includes the owner's notebook;
its Study handoff sends the annotated PGN even if no new move was made in replay.
Three Kingdoms retains its existing analysis/JSON export interface and catalogue
restriction on Study publishing. Local replay caches that receive private notes
are separated by account in the website and adult app.

## Conditional moves

Exploring never submits a move. “Stage pre-moves to this point” adds the exact
unplayed prefix through the clicked move to a private plan. The header switch
activates that plan; switching it off clears the server forecast queue but keeps
the staged lines, moves, comments, titles and glyphs. Adding or removing a planned
line first pauses active replies. If pausing fails, the edit is rejected and the
active plan remains displayed. Deleting a variation removes all staged lines
through that branch, preserving unrelated lines. Pending operations disable the gate.

The notebook persists staged lines as premoves: { anchor, lines } beside its
root. The anchor contains the recorded UCI sequence, with the visible FEN for
Jieqi and actor:action pairs for Three Kingdoms. On reopen, matching actual moves trim the plan; divergent or exhausted
lines disappear from the plan without removing notebook variations. Existing
active forecasts initialize the staged plan. The server forecast response remains
the authority for whether automatic replies are active; no separate enabled flag
is stored. Website and adult mobile use the same private data format.

A terminal opponent move is a prediction only. A plan may contain up to 30 lines of at most 30 plies each.
The switch stays visible but disabled with no eligible staged moves. On the web,
paused plans have amber shading and a dashed underline; active plans use a solid
underline. Both clients label the gate's active/paused state. Only activated
forecasts can keep analysis open as actual play advances along a matching line.
The compact web header shares the Analysis/Study engine header styling, with the
activation switch on the left, notebook title and info hint, and exit icon on the
right. It does not load an engine.

Eligible two-player games use the round forecast service. A line
may include the player's next intended move, but that move must still be played
normally; the forecast only survives if the actual move matches. Three Kingdoms
uses `three_kingdoms_forecast`, anchored to the exact recorded event prefix, and
checks the current actor and legal move before executing a response. Its write
endpoint is `PUT /api/three-kingdoms/game/:gameId/forecasts`. Banqi allows exploration only.

Both notebook reads return a separate `forecastVersion`. Send that version
with `steps` to `POST /:fullId/forecasts`, or with the game revision and
`lines` to the Three Kingdoms endpoint. Use the returned version for each
subsequent operation. Paused queues retain their version. A 409 requires a
fresh read. A plan conflict alone does not prevent saving comments.
Existing round queues use their stored timestamp. Unversioned Three Kingdoms
queues start at version zero.

Study and the game room share branch controls and traversal. When an opponent follows a committed line, reload the recorded main line and remaining plan, including an immediate automatic reply. A deviation or missing plan returns the player to play. The green latest-move border, tooltip and preceding inline title are derived from the recorded path. They never enter comments, persisted trees, PGN or Study exports.

The blue outline follows the painted board artwork alone. Run `node scripts/board-outline-review.mjs` after an asset build and follow the [review checklist](../.agents/skills/board-outline-review/SKILL.md). The catalogue covers Xiangqi (also used by Jieqi), Mini Xiangqi, Three Kingdoms, Banqi, Janggi and Jungle Chess.

## Release and reconciliation

Deploy the website backend and rebuilt assets together before releasing the
adult binary. Older clients must refresh or update before changing active plans.
Both new Mongo collections use their standard `_id` index; there is no migration
of accounts, games or existing notes, and no deployment-script change is needed.
The local preview uses its existing database without downloading/restoring a
snapshot. The adult app implements the native workspace and completed-game handoff.
Xiangqi Kids has no analysis workspace or conditional-plan UI; its gameplay rules,
move transport and puzzle contracts are unchanged. Both broad reconciliation
checkpoints stay in place; the scoped receipt records the reviewed working tree.
