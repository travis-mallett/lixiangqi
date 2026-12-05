# Game of the Three Kingdoms

Public correspondence offers reserve seats before the game clock starts. A player can advertise two human seats or reserve one seat for a level 1–5 computer. Joining players see the pending game in their correspondence deck. The last join starts the game under the same ID. Deploy the server and lobby assets together. The existing Three Kingdoms index deployment includes the pending-offer index. Adult Mobile and Xiangqi Kids retain their deferred native variant scope and use their existing two-player offer feed.

LiXiangQi's `threeKingdoms` variant is a three-player, 48-piece game on the existing
135-point board. It implements elimination, appropriation of armies, and a final
duel. Players can face two bots, invite two friends, or invite one friend and
reserve the third seat for a bot. The variant also supports analysis, history,
spectating, tournaments and TV.
There are no coins, rewards, bannermen, or promotions.

## Move notation

LiXiangQi uses a **Three Kingdoms extension of WXF notation**, not an official WXF
three-player standard. It preserves the piece/movement vocabulary in
[WXF rules, article 7](https://www.wxf-xiangqi.org/images/wxf-rules/2018_World_XiangQi_Rules_English2018.pdf),
with an explicit origin rank and an explicit destination for river crossings.
`modules/threeKingdomsCore/src/main/Notation.scala` is the canonical formatter,
compiled for both server and browser.

- Each territory has files **1–9, left to right as seen from its own seat**. This
  deliberately follows the illustrated three-player board rather than WXF's
  ordinary player-relative file numbering.
- Ranks run **riverbank to back rank**: Shu/red **A–E**, Wu/green **F–J**,
  Wei/black **K–O**. A square is file then rank: `2C`. Coordinates belong to the
  territory and never change with viewpoint, piece color, or army ownership.
- Every move includes its full origin. This one extra letter removes front/rear
  and stacked-pawn ambiguity, including multiple acquired armies and edited
  positions, without searching for other legal moves.
- Piece letters are **K A E H R C P**: general, advisor, elephant, horse, chariot,
  cannon, soldier. The interface substitutes the actual army's circled Chinese
  piece symbol; accessible labels retain the Latin token and player identity.

Within one territory, the grammar is `piece + origin-square + operator + number`:

| Example | Meaning                                   |
| ------- | ----------------------------------------- |
| `H2E+3` | Horse on 2E advances to file 3.           |
| `C2C=5` | Cannon on 2C traverses to file 5.         |
| `R1E+2` | Chariot on 1E advances two intersections. |
| `C2C-1` | Cannon on 2C retreats one intersection.   |

`=` always gives the destination file. `+` and `-` give the destination file for
horses, elephants and advisors, and the distance for generals, chariots, cannons
and soldiers. Advance is toward the river in the piece's original territory and
toward the back rank in either opponent's territory; retreat is the opposite.
An appropriated piece retains its original army's direction.

**Every territory crossing** uses `piece + origin-square + > + destination-square`.
For example, `C2C>8K` goes from Shu's cannon rank to Wei's riverbank. The two
central-file exits are distinct: `R5A>5F` and `R5A>5K`. The same rule covers
cross-river horses, flying generals, returning home, and travel between opposing
territories. It never relies on counting intersections through a fork.

Captures use the same token as quiet moves, as in WXF. There are no check or mate
suffixes: `+` only means advance, and multi-player checks/eliminations remain
position information. Origin plus destination semantics identify at most one
mechanical move in the given position. The rules engine remains responsible for
legality; notation does not duplicate it.

Move tables use **Shu, Wu, Wei** columns in turn order. A round starts when play
wraps to an earlier surviving player's column. Missing and eliminated seats stay
empty; imported positions start at local round 1 in their actual player's column.
Resignation, timeout and agreed-draw events get their own actor-labelled row and
do not consume a move slot. Variations retain the same columns and round numbers,
with the first highlighted row starting in its player's column and later rounds
flowing through the same three columns. Every variation row uses slightly smaller
type and a flat theme background; nested lines never shrink further or consume
column width. Spacing separates sibling branches and returns to the parent line.
There are no connector lines or visible branch-label rows. Accessible group labels
retain the branch's round and player. Comments, collapse controls, keyboard
navigation, and move selection remain available throughout long variations.

The column identifies the **controller**; the piece symbol identifies the
**original army**. This distinction survives appropriation. Engine score vectors
retain their internal Wei/Wu/Shu order, but their labels display in Shu/Wu/Wei
order, matching the move table. Hovering a line highlights its first move on the
main board. No miniature hover board obscures the moves.

Saved games and analyses store actor-tagged location keys, not display strings.
They acquire the new notation when rendered; no user-data migration is needed.
Deployment already rebuilds the Scala.js engine with `threeKingdomsBrowser`.

## Published rules

The authoritative implementation is `modules/threeKingdomsCore`. The same source
is compiled for the server and browser. `/variant/threeKingdoms` presents the rules
to players through the translation system.

| Army | Color | General | Elephant | Cannon | Soldier |
| ---- | ----- | ------- | -------- | ------ | ------- |
| Shu  | Red   | 蜀      | 相       | 炮     | 兵      |
| Wu   | Green | 吳      | 向       | 礮     | 勇      |
| Wei  | Black | 魏      | 象       | 砲     | 卒      |

Each army starts with the usual sixteen xiangqi pieces. Shu moves first, followed
by Wu and Wei. Seats never change, even when an army changes hands. Existing board
artwork, all four board themes, and all five piece sets are supported. Green
pieces and kingdom generals belong to the shared piece catalog.

### Movement

The board consists of three nine-file, five-rank territories, with no central
intersection. `Topology` defines explicit neighbors, rays, horse legs, elephant
eyes, and palace diagonals. Screen coordinates never determine legal movement.

- Chariots follow the logical ranks and files through their bends. Cannons use
  the same lines and require exactly one intervening piece to capture.
- Horses cannot jump over a blocked leg. Elephants cannot jump over a blocked
  eye and stay in their original territory. Advisors remain in their palace.
- Generals move one orthogonal step within a palace. An unobstructed general
  may capture another general along a logical file, including either branch of
  the center file. It then occupies the captured general's palace.
- Soldiers advance toward their river. After crossing they may move sideways or
  toward the entered territory's home edge. They cannot return to their original
  territory or cross into the third territory. Appropriation preserves their
  original army and direction.

### Elimination and the final duel

Keep your general safe whenever a safe move exists. A checked player must resolve
check if possible. With three active players only, a player already in check
with no safe response may make another mechanically valid move and remains in
the game until capture or another loss. Capturing an active general is permitted
only if the complete capture and army transfer leave the captor's general safe.
Checks never interrupt Shu–Wu–Wei turn order. There is no grace period: the third
player may rescue a checked opponent or capture its exposed general.

Capturing a general immediately awards every army its owner controlled to the
captor. All pieces retain original colors, lettering, palace/territory limits,
and soldier directions. No extra move or clock award is granted.

A checked player who resigns or times out awards their armies to the checker.
With two checkers, choose the first checker due in normal turn order, starting
with the current player for an off-turn resignation. An unchecked withdrawal
removes that player's armies. An uncaptured general in an awarded army stays as
a visibly inactive **fallen general**: an owned blocker and cannon screen, with
no moves, attacks or flying-general restriction. Its later capture is ordinary
material capture, with no new elimination or transfer.

Stalemate is judged when a player's turn arrives: no check and no safe move is a
loss. Award its armies to the opponent whose move removed the last safe move,
provided that condition remained continuous. An unrelated intervening move does
not steal credit; restoring any escape clears it. Without an eligible cause
(e.g. an imported setup or withdrawal), remove the armies. A checked player with
no mechanically valid continuation also loses, using the checked-withdrawal
allocation. There are no passes.

Once two players remain, ordinary general safety is compulsory. First complete
all transfers/removals, then adjudicate only the player whose turn begins.
Checkmate and stalemate immediately lose to the other survivor. The last active
general wins; a drawn duel preserves third place and shares first and second.
Eliminated players retain their seat as spectators and may leave without affecting
the survivors. Spectator chat is separate from active-player chat.

Draw requires all active players' agreement, threefold repetition, 180 quiet plies
with three players, 120 in the duel, or 1,500 total plies. Captures, soldier moves,
eliminations and transfers reset repetition and quiet counts. Repetition includes
piece placement/original armies, controllers, active generals, turn and causal
stalemate credit, but not clocks or counters.

There is one exception to the threefold draw: if exactly one player checked the
same opposing general after **every own move in both repetition intervals** (at
least one own move per interval), that perpetual checker loses. The continuously
checked player receives its armies; multiple eligible victims use next-turn
order. Two or more offending checkers draw. Repeated chasing draws normally;
this variant does not use Tiantian's check/chase classifier. A recurring checking
cycle shows a warning before another move. Decisive results precede move-limit
draws; the perpetual-check penalty precedes a repetition draw.

### Time and ranking

Computer games offer 7, 10, or 15 minutes and 15-, 30-, or 60-second
move deadlines. Friend challenges use the shared lobby time controls. Real-time
games support increment and optional per-move limits, including separate limits
for each player's opening moves. Only the current player's bank runs. In
correspondence each new turn gets the selected number of days, and unlimited
games have no clock. Off-turn resignation does not extend the current player's
deadline.

Three Kingdoms games are casual. Settlement records eligible variant results
and updates participants' profile counters. The counter updates and accounting
receipt commit in one transaction so recovery can retry a finished game.

Tournaments use the existing `/tournament` surface. Three-player pairings balance
seats and avoid recent repeated opponents where possible. Team battles require
three different teams. First, second, and third place score 4, 2, and 0;
ties share points. Streak and berserk bonuses do not apply. Games may finish after
the event ends, but only results before the persisted cutoff count.

## Sources and rule identity

The release rules are an explicit LiXiangQi convention, not a claim that all
historical or online three-player games use identical mechanics. Chinese
descriptions and modern 三人象戏 gameplay informed the selected family:

- [CN86209844U Chinese three-player chess patent](https://patents.google.com/patent/CN86209844U/zh)
- [CN1074386A Chinese three-player chess patent](https://patents.google.com/patent/CN1074386A/zh)
- [CN87205572U Chinese three-player chess patent](https://patents.google.com/patent/CN87205572U/zh)
- [三人象戏 gameplay](https://www.bilibili.com/video/BV19i6TBGEHL/)
- [Additional gameplay](https://www.bilibili.com/video/BV1SwDBYXELr/)
- [Additional gameplay](https://www.bilibili.com/video/BV1kgUWYPEYs/)

The safe-response exception, withdrawal allocation, fallen generals, causal
stalemate credit and exact repetition policy are explicit LiXiangQi conventions
completing the observed modern gameplay. There is one canonical rules implementation;
trial games are retired at deployment rather than supported by a legacy rules engine.

## Architecture

| Owner                       | Responsibility                                                                     |
| --------------------------- | ---------------------------------------------------------------------------------- |
| `modules/threeKingdomsCore` | Rules, topology, clocks and position codec                                         |
| `modules/threeKingdomsJs`   | Scala.js bridge to the canonical core                                              |
| `modules/threeKingdoms`     | Three-seat game aggregate, storage, invitations, offers, events and settlement     |
| `ui/board`                  | Shared graph renderer, assets, input, ownership markers, river-localized feedback  |
| `ui/threeKingdoms`          | Actor-tagged records, browser engine, history, previews, TV embed                  |
| `ui/xiangqi`                | Shared analysis workspace, variation tree, tabs, settings and three-player adapter |
| `ui/lobby`                  | Shared computer and friend setup dialogs, including three-player clocks and seats  |
| `ui/round`                  | Shared play room, controls, replay, matchmaking, and variant play adapters         |
| `modules/tournament`        | Three-player pairings and scores in native tournaments                             |
| `modules/tv`                | Shared selection cache, TV history and broadcasts                                  |

A three-player match has one identity and one `three_kingdoms_game` document;
it is never represented as two fabricated two-player games. Seats identify the
humans or bots. Positions identify army controllers. Compare-and-set revisions
reject stale writes; server clocks and rules validate every submitted action.
SSE publishes changed game state, while the shared WebSocket connection carries
normal site notifications and presence.

Homepage totals include both game stores. Shared caches supply three-player
counts, and the live WebSocket counter receives an authoritative snapshot every
15 seconds. That contribution expires after 45 seconds without a refresh.

The creator can choose any kingdom or a random seat and invite either two
distinct friends or one friend and a bot at level 1 through 5. The server checks
blocking and challenge preferences for the human accounts, and every invitee
must accept. Pending real-time invitations expire after ten minutes.
Correspondence and unlimited invitations expire after two weeks. Durable
notification receipts allow retry after failure without duplicating the game.

Histories, bookmarks, profile filters and counters, activity, recap, personal
data exports, account closure, moderation links, live listings, TV, and native
tournament records use the real three-seat aggregate. Export is JSON or NDJSON,
since ordinary two-player PGN cannot preserve three seats and army ownership.

### Functional engine

KingdomFish runs in a browser Web Worker with cancellation and a time limit.
The five computer levels use different node budgets. Analysis reports a
utility for each player and a legal principal variation.

The browser hosts both bots, with a two-second minimum response time per turn
including engine calculation. Computer play ends when the human is eliminated
or leaves: their loss is preserved and the surviving bots share the remaining
places. No server engine continues their duel. Guest losses are archived through
the rate-limited, idempotent completion endpoint. Existing unattended duels are
closed by the normal sweep using a recorded draw event, preserving their history.
The normal application deployment rebuild and restart activates this behavior;
no schema migration or additional deployment step is required.
Analysis supports variations, comments, arrows, position editing, local saves,
game-record import/export, position links, and standalone SVG board images.
The analysis workspace exposes the engine after play.

### Bot turns and recovery

In [game 0g30k6YQ](https://lixiangqi.com/three-kingdoms/game/0g30k6YQ),
Red's chariot checked Black on ply 16. Green then captured a soldier. Black
had five legal evasions. At 100 nodes KingdomFish returned
`bestmove wei:2:0>wei:4:2`, interposing an elephant. Its depth-zero line had no
evaluation, so the old browser adapter discarded the reply. The unlimited
clock left the position on Black's turn.

During play the worker searches once with the seat's calibrated node and
depth limits and checks the final `bestmove` against the TK1 legal moves.
It reserves time for submission on clocked turns. Analysis requires scored
variations and replays each continuation before displaying it.

For a game with one bot and two humans, the preferred active participant's
browser starts immediately. The server also permits the other active
participant to submit after five seconds, shortened to half the available
turn time on a short clock. Each move must match the server revision and
pass its legality and deadline checks. Concurrent replies produce one stored
event. At least one active participant must have the game open to run the bot.

After a failed submission the round reads the current game. If the same bot
turn is still due, it retries with increasing delays, capped at 30 seconds.
A new revision cancels outdated searches and timers. After a gap in the event
stream the round retrieves the full history, including any intervening
takeback. A heartbeat retries a failed history read. Reopening an unfinished
game also resumes its current bot turn.

The following local checks exercise the gameplay contract.

- `node --test external/banqifish/parallel.test.mjs` runs the shipped worker
  and WASM on the incident at all five levels, a one-node opening search,
  an elimination, and single- and multi-worker analysis.
- `node scripts/kingdomfish/audit.mjs` compares every legal move set and full
  TK1 state between the authoritative Scala.js rules and shipped WASM through
  14 deterministic games, including withdrawals, final duels, repetition,
  and move-limit endings. The incident supplies half the starting positions.
- `node ui/.test/runner.mjs threeKingdomsRoom` covers host takeover, failed
  submission, replay recovery, response timing and eliminated-player controls.
- `threeKingdomsCore/testOnly *` and `threeKingdoms/testOnly *` exercise the
  JVM rules and game service. Set both `LIXIANGQI_THREE_KINGDOMS_TEST_URI`
  and `LIXIANGQI_IN_PLAY_TEST_URI` to a local replica-set URI to include the
  concurrent move, settlement and game-count database tests.

All variants enter the shared analysis workspace at `/analysis/:variant`, with
Three Kingdoms available in its variant selector. Homepage computer and friend
actions open the shared setup dialog (`/?variant=threeKingdoms#ai` and `#friend`).
Local computer games, persisted games, spectating, and TV use the shared
`round` page.
The three-player adapter owns its rules, clocks, engine and SSE transport; room
mounting, layout, action buttons and replay navigation are shared with two-player
games. The separate three-seat game aggregate remains responsible for matching three people and validating play.

The shared analysis tabs preserve three-player events and ownership. When first
loading an older browser draft, the workspace copies its original value to
`threeKingdoms.analysis.v1.backup` before migrating to
`threeKingdoms.analysis.tabs.v1`. Invalid saved records are left intact.

### Position and record formats

`TK1` encodes pieces, active players, controllers, side to move, eliminations,
adjudication state, move counters, causal stalemate credit, repetition hashes and checking history. Decoding validates
bounds and invariants. Army ordinals are Wei 0, Wu 1, and Shu 2; turn order is
Shu, Wu, Wei. Locations use `wei:file:rank`, `wu:file:rank`, and `shu:file:rank`.

Game JSON declares `rules: threeKingdoms-v1`, `formatVersion: 1`, an initial
position, actor-tagged events, clocks, seats, and the final position. Replay
validates each event's actor against the rules. Analysis uses the same events and
positions, so appropriation and eliminations survive export and reimport.

## Build and deployment

The SBT browser-engine build generates the JavaScript bundle and source hash
manifest under `public/three-kingdoms-engine`. The asset build rejects a stale
engine manifest. Run the engine build before frontend production assets when
changing the core. The Windows startup workflow and deployment pipeline enforce
that order. The WebSocket build includes both xiangqi cores because variant
metadata exposes their initial positions.

`tools/data_migration/20261030_three_kingdoms_indexes.js` adds the game, invitation,
and TV indexes, and performs the one-time trial reset while writers are stopped.
It verifies full copies in collections prefixed
`20261030_three_kingdoms_trial_reset_`, then transactionally deletes trial games,
challenges and related references, reverses their accounted profile counters, and
clears only the affected Three Kingdoms rank. Unexpected formats, tournament
games, mixed trial/new accounting or mismatched backups abort the reset. A marker
makes repeated deployment idempotent. To recover, stop writers, restore the saved
documents by their original IDs (including full user/performance originals), remove
the reset marker, and correct the migration before rerunning. Preserve these backup
collections until the release is verified. Browser trial records are likewise
copied verbatim under `threeKingdoms.trialBackup.20261030.*` before being cleared.
Local preview and deployment already execute this entry point. MongoDB must run
as a replica set because result accounting uses transactions.

Core and service tests cover movement, blocked legs and eyes, river routes,
ownership, elimination, final-duel legality, clocks, draw rules, replay, engine
legality, authorization, and tournament scoring. Board tests cover all 135 hit
targets in all three perspectives and feedback anchors. To run the real MongoDB
accounting regression, set `LIXIANGQI_THREE_KINGDOMS_TEST_URI` to a replica-set
server URI without a database path and run `threeKingdoms/test`. That test creates
and removes its own randomly named database and verifies concurrent settlement
and recovery count each player only once.

## Shared animation choreography

`ui/board` owns feedback timing and layout; round, replay and analysis supply
semantic transitions. The original board artwork and hit coordinates are unchanged.
Capture/check use the river between the **original armies** involved, including
inherited pieces. One check per affected active general is shown. Capture is the
inner member of a simultaneous river pair; check is the outer member. Different
rivers retain separate effects. Defeat is halfway from the losing seat's palace
to the central junction; final victory uses the winning seat's territory. A
capture and elimination remain simultaneously visible in their separate regions.
All points rotate with the board, while glyphs remain upright. Normal check is
omitted for an already defeated general; withdrawals never fabricate captures.

This simultaneous visual choreography is a Three Kingdoms exception to the two-player
checkmate > check > capture hierarchy. Audio still selects only the highest-priority
semantic sound, alongside the ordinary piece-movement sound.

The shared component starts feedback with the authoritative move event,
scales/clamps peak bounds to avoid overlap, and clears stale events on navigation.
Reduced motion displays brief static indicators at the same anchors. Effects do
not intercept input. Video references for these placements: BV1CWD9Y9EFk 11:47
(capture + check); BV1SwDBYXELr 11:29 (capture + defeat) and 14:22
(capture + final defeat + victory). The previous research audit contains the
reference frames; the exact anchor formulas and collision rules are our UI contract.
