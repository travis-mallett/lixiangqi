# Website and mobile reconciliation

## 2026-12-29 - Exploratory QA rounds 1 and 2

Reviewed both apps against website base `89d0b65d8993d7b92771fdd08212e7da7e751eef`. The scoped
receipts in each app record the individual source hashes. The combined website changes have
SHA-256 prefix `1edf5e1bae12b1d2`, excluding this reconciliation note.

- **Adult**. The adult client applies account display choices across boards and preserves them
  after saving. It retains pending guest invitations, distinguishes folders with the same
  name, labels service messages and removes the unused castling control. The inbox explains
  attachment limits, protects newer drafts from delayed saves and keeps revoked files out of
  pending edits and history responses. The leaderboard reader accepts hidden scores. After a
  rewind or divergence, guest games keep private drafts and disarm automatic replies. A
  snapshot alone cannot play a move. The mobile:play scope still excludes registered players
  from private notebook access. MOBILE-NOTEBOOK-ACCESS remains open. Formatting and static
  analysis passed. The standard suite passed 1,136 tests including 11 guest and account
  notebook regressions, with 20 opt-in cases. Separate runs passed 29 opt-in checks and two
  live trainer checks. Board and inbox widget captures and Android debug builds for both
  supported architectures passed.
- **Kids**. Kids keeps its own board display, move entry, puzzle progression and restricted
  stars. The adult folder library, inbox, studies, team and Banqi screens do not exist in
  Kids. Shared server fixes apply where those APIs are used. The Android package includes only
  arm64-v8a and x86_64 so every advertised target has the bundled engine. Formatting and
  static analysis passed. The standard suite passed 277 tests. The gated garden capture passed
  separately. Five course checks using the released lessons and both Android debug builds
  passed.

The website owns roster visibility, study imports, standings, game acceptance, player identity
for push notifications and delivery of updated correspondence state. The browser handles move
drafts, focus, keyboard commands, responsive layouts and accessible board text. No rule or
engine change is required on either device.

Release the website, assets and explorer together. Apply both verified migrations with writers
stopped before bringing up the updated server. Ship the mobile updates afterward. Neither app
needs a local migration. Keep existing device and rollout checks open. Neither checkpoint
moved. Physical devices and iOS remain separate release checks.

## 2026-12-29 - Opening Trainer recall and grading

Reviewed both apps against website base `8623456149049bb83e69b42e4b3519aa7f59f58e`.
Working tree SHA-256 prefixes are `9a7a24da3a7c` (Review), `e155d557ff72`
(Trainer), `5c4c1e215a63` (TrainerView), `4168f2b89e45` (Repertoire) and
`1154aff12840` (website trainer).

- **Adult**. The server grades the move actually recalled and owns the queue,
  prompts and counters on both clients. The native page brings new instructions
  into view when the board stays the same and announces feedback to screen
  readers. The app checkout contains the page (`fd097b8de07b`), light and dark
  widget regressions (`e98999dbf13e`) and API tests (`c3cd25af47a0`). The
  tests cover both answer orders, neutral retries and first-attempt accuracy.
- **Kids**. The app has no opening repertoire or practice session consumer.
  The shared game rules, board and puzzle grading are unchanged.

Release the server, browser assets and translations together. The native
visibility change ships in the adult app. Older clients can continue using
the server's prompts and counters. The new session fields have defaults and
the move outcome is sent only in the response to a submission. No database
migration or reconciliation checkpoint change is needed.

## 2026-12-29 - International search and public pages

Reviewed both apps against website base `63d24ad521488cfdb9666f93257f5adf0c074c24`.
Working tree Git blobs include `b0c0a2754706` (PageLinks), `98d8793150af` (VideoUi),
`26a746c19beb` (ReplayIndex) and `8ca6ec712358` (board feedback).

- **Adult**. The existing video library and official blog readers still accept
  the HTML, language headers, pagination and watch links. The puzzle API is
  unchanged. An isolated Flutter run passed 39 existing reader and board tests
  and 10 parser checks with 22 responses from the staged website. Localized
  encyclopedia links are web reading aids. The app already calls the Vietnamese
  variant Cờ úp and opens its own reference links. No native change is required.
- **Kids**. No public directory, encyclopedia, video or blog surface consumes
  these pages. Four feedback priority tests passed. Both apps already request
  the active effect asset on demand. Neither receives the browser preload policy,
  and no shared artwork, gameplay, account or puzzle contract changed.

Release the server, translation bundles and browser assets together. No app
release, data migration or checkpoint advance is required. Existing pending
items remain separate from this review.

## 2026-12-29 - Private bookmarks

The website, LiXiangQi Mobile and Xiangqi Kids now use `POST /api/bookmarks`.
The website base is `63d24ad521488cfdb9666f93257f5adf0c074c24`.
The controller and store have SHA-256 prefixes `60a190c85ef7` and
`f05fdcd23096`. Existing game rows, dates and counts stay in place.
Release the web server, assets and Xiangqi explorer together before either
app. No data rewrite or additional OAuth scope is needed.

- LiXiangQi Mobile opens Bookmarks from Me and the owner's game list.
  It supports search, folders, notes, bulk actions and positions. Studies
  and chapters open on the website. Flutter analysis and 1,084 tests
  passed with 19 skips. The review map passed validation.
- Xiangqi Kids opens My stars for standard games and puzzles. The server
  withholds adult labels, notes, folders and unsupported targets. Board-only
  replays and individual puzzle review preserve progression and rewards.
  Flutter analysis and 277 tests passed with one skip.

Both implementations were applied and tested in their sibling checkouts.
The actual Flutter repositories saved, looked up and removed games against
a staged server with separate disposable accounts. The adult client also
verified folder deletion and stale Undo. HTTP tests checked account
isolation, restricted credentials and aggregate counts. Both apps retain
device checks in their review queues. Neither checkpoint moved.

## 2026-12-28 - Completed puzzle searches

Black's i4e4 in 7Zi0d exposed a mismatched score line and best move
when time expired during a new iteration. Keep the most recent completed
exact line per worker, then vote after the workers join. A proved result
takes priority. No completed line leaves the attempt unscored.
The original clocks, replay validation and scoring rules stay in force.

The browser and adult app share completed-iterations.patch on 4c17cee.
Kids ports the same rule to ce0679e. See the completedPuzzleSearch receipt
in the mobile checkout for exact hashes.

Android debug builds passed for x86_64 and arm64-v8a. On emulator-5580,
20 uncached foreground practice checks on 7Zi0d returned advantage lost at
depths 17 through 21. All 84 submissions across 33 puzzles completed without
a check error. Ten additional checks on the full APK matched the played reply,
best move and first scored move every time, including both g6g7 and d3d7.
The Kids bridge passed 15 checks on the same position
with one, two and four workers. Web smoke tests passed nine searches plus
the existing proof, MultiPV and network cases. All 33 protocol and puzzle
tests passed against staged TypeScript sources. Both Flutter analyzers passed.
Adult tests passed 1,075 with 19 skips. Kids passed 267 with one skip.
Windows denied hardlink creation in two web publishing test fixtures.
iOS builds require macOS.

Rebuild the native apps independently. Publish the web client with the
rebuilt WASM, source archive and refreshed asset hashes. No network weight,
server contract or database change is required.

## December 25, 2026 — Palace, sky and river

[Maps 13–15](puzzle-map/scrolls/README.md) open exercises 541–675 in the
existing course. A player with 540 solves continues in the palace forecourt.
The website and adult app share the paintings, fifteen stops per map and
the same registered landing points. The mobile release depends on the web
runtime and artwork going out together first. No data migration is needed.

The course test covered 675 puzzles. The local API matched all 135 additions
and rejected 676. The 21 browser playback checks passed. Each browser engine
checked 2,160 layouts and 32,400 flag positions. All 100 runtime files matched
both adult Android packages. The Android 36 guest check included orientation
changes and a return to each arrival. Flutter analysis and 1,072 tests passed
with 19 skipped. Native iOS still needs macOS.

Kids keeps its own two worlds and the 90-puzzle limit. Its shared session and
player match the adult sources. The adult `puzzleMapPalaceSkyRiver` receipt
records the working tree hashes. Neither checkpoint moved.

## December 25, 2026 — Stars, stone and porcelain

[Maps 10–12](puzzle-map/scrolls/README.md) extend the website and adult app
from 405 to 540 exercises. Progress 405 now opens the first star. The 45 new
stops use the existing course edition, player, ratings and saved progress.

The course test checked all 540 exercises. The local API matched 406–540
and refused 541. All 18 playback tests passed. Checked the paintings in three
browser engines, both site themes and an Android 36 guest run in both
orientations. The normal and guest Android builds each matched all 85 web
assets. Flutter analysis and 1,072 tests passed with 19 skipped. iOS needs
macOS.

Release the web runtime and paintings together before the adult build.
No migration is needed. Xiangqi Kids keeps its separate artwork and 90
exercises. Its shared player and session still match. The adult app’s
`puzzleMapStarsStonePorcelain` receipt records the source fingerprints.
No queue or checkpoint change.

## December 25, 2026 — Lantern market, golden dragon and snowy wall

Maps 7–9 extend the website and adult app through puzzle 405. A player with
270 completions now starts the lantern market. The course edition, identifiers,
ratings, progress and shared player are unchanged. Each map adds 15 stops.
The [scroll notes](puzzle-map/scrolls/README.md) explain the market lights,
the stitched route and the signal that flies only on completing the wall.

The course test checked 405 puzzles. All 135 new lessons matched the local
API and puzzle 406 remained unavailable. All 15 browser playback tests passed.
Verified the artwork in three browser engines and both website themes. The
adult app passed Flutter analysis and tests. All 69 shipped assets matched
the website in both Android debug builds. A temporary Android 36 guest
launcher exercised the real map page in both orientations. iOS needs macOS.

Deploy the website runtime and artwork together before releasing the adult
app. No migration is needed. Xiangqi Kids has independent worlds and retains
its cap of 90 even with later adult progress. Its shared session and player
match the adult app. No Kids release or new queue item. The adult receipt
`puzzleMapLanternsDragonSnow` records the hashes. Checkpoints stay in place.

## December 25, 2026 — Longer opening scrolls

Maps 1–3 now span 4.2 widths in the website and adult WebView. Each gained
painted ground between two existing landmarks. The shared camera keeps the
last landing above the play button on short screens when both markers fit.
The scene releases distant animation buffers. The course, lesson count,
scoring, account progress and guest storage are unchanged.

The adult `puzzleMapLongScrolls` receipt records the source hashes. Verified
all six maps in Edge, WebKit and Firefox, including rotation, touch and reduced
motion. Checked both themes on the website, Flutter analysis and tests, and
both orientations on Android 36. All 50 assets in the normal Android debug
build match the website. The iOS app still needs a macOS build to test it.

Ship the website assets together and rebuild the adult app to bundle them.
No API, database, queue or checkpoint changes. Xiangqi Kids has its own
paintings and 90-puzzle limit. Its shared player and session already match.

## December 25, 2026 — Puzzle Map roads 4–6

The website and adult app now cover 270 exercises. The three new paths run
from a bridge up the Shu Road, along a caravan trail to a desert pass, and
across Jiangnan fields to a hillside pavilion. Each has 40% more painted
height at the same width, with 15 groups of three exercises. See the
[scroll notes](puzzle-map/scrolls/README.md) for geometry, credits and checks.

The adult app packages the website artwork and insets the controls and
painting together. The Android 36 WebView displayed all three routes,
including the last arrival. The server course test, 12 browser playback
tests, artwork checks on three browser engines, Flutter analysis, tests and
the Android debug build passed. All 49 bundled files matched the website.
No iOS build was run on Windows.

Deploy the server and website assets before releasing the adult binaries.
The canonical course, scoring, identities and saved progress are unchanged.
Kids has its own artwork and stops at 90 even when adult progress is higher.
Its shared player and session files already match. No Kids release, migration,
new queue entry or checkpoint move. The adult `puzzleMapRoads` receipt records
the source hashes and the reviewed Kids boundary.

## December 24, 2026 — Puzzle move latency

An adult mobile recording showed the destination badge over a captured
piece while the solver piece waited for rules. Both regular players now
preview legal moves immediately, keep the badge on the moving piece and
confirm the result without replaying motion or sound. The checking panel
starts its 300 ms grace period at input. A failed tactic waits for the
selected landing time. Disabled motion skips the wait and Retry gap.
The website uses the move's legal root, validates the final engine line
and reuses its verified positions. Search and scoring limits are unchanged.

Verified h8e8 in both orientations, reduced motion, slow requests, retry
and interruption on both products. Android also ran a native puzzle against
public rules. Kids and Puzzle Map have fixed course lines. Other board
consumers keep their existing marks. Deploy rebuilt website assets and a
new adult app. No API, engine, data or Kids release is needed. The adult
`puzzleMoveLatency` receipt pins the reviewed sources. Checkpoints unchanged.

## December 23, 2026 — Regular puzzle feedback on mobile

The December 20 review missed a visible part of the puzzle changes. Although
the Flutter board uses different rendering code, the regular player shares
the website's published and alternative move flow. The adult app now uses the
web glyph artwork, delayed evaluation panel and remaining-move meter, including
the refund on Retry. The annotation setting is local to each account. The web
implementation at `4511bc2def0b` remains the reference. The mobile
`puzzleMoveFeedback` receipt pins the files reviewed. Kids and Puzzle Map use
a single published lesson line. Only the adult app needs a new build, including
its native progress reporting. No API or scoring changes. Checkpoints unchanged.

## December 23, 2026 — Study chapter sorting

PR #4 (`678e5e561dcb`) prevents repeated chapter list redraws from creating
multiple SortableJS instances while the browser loads the module. Removing
the list, losing editing rights or dropping to one chapter retires the
sorter and invalidates any unfinished request. Tests cover redraws, retries,
removal, permission changes and drag ordering.

The reconciliation scanner and both sibling checkouts were reviewed.
LiXiangQi Mobile's native analysis tools do not use the website's chapter
list. Xiangqi Kids has no study editor. Neither uses SortableJS. The chapter
order message and permission contract stay the same. No app changes, queue
entries or checkpoint advances. Rebuild the website assets only.

## December 23, 2026 — Narrow crosstable results

PR #1 (`b2211135e494`, stylesheet blob `31975128774a`) counts the last
twelve game columns independently of the names, totals and optional match
score. Browser tests cover round, analysis and profile layouts on either
side of 650 px, including short histories and ongoing matches.

The reconciliation scanner and both Flutter source trees were checked.
LiXiangQi Mobile uses native game history and profile widgets. Xiangqi
Kids has no website crosstable. Neither consumes the web result columns
or changes the games returned by the server. No app updates, queue entries
or checkpoint changes. Rebuild the web stylesheets only.

## December 22, 2026 — Lobby touch usernames

Website base `04488d579ddc0e752503d845c6778c4078add3df`. The real-time
lobby row handler now leaves touches inside `.mobile-powertip` to the existing
profile tooltip. This prevents unintended joins and cancellation of one's own
offer while preserving deliberate row selection. Adapted from
[lichess-org/lila#22892](https://github.com/lichess-org/lila/pull/22892)
by johndoknjas, merge `151660a07a715d30fece4f933b9d064352598834`, under
the existing AGPL-3.0-or-later license; no upstream commit was imported.

Review of `56c5c23fd8eb` reproduced unintended joins on a touchscreen with
a mouse and ignored mouse clicks on a touch-first device. The handler now
uses the click's pointer type when available and falls back to the shared
device check. Regression tests cover both combinations, nested username
content, deliberate joins and cancellations, anonymous viewers and variants.

Checked both native sources and ran the reconciliation scanner. LiXiangQi
Mobile uses a single tappable offer row with a non-interactive PlayerName.
Xiangqi Kids uses separate matchmaking and cancel buttons. Neither has a
nested profile action to protect. No native changes, queue entries or
checkpoint advances are needed. Rebuild the web assets only.

## December 21, 2026 — Friendly sites

Website base `04488d579d`, working SHA-256 prefixes `1bc10f101220` (view),
`140fc2287853` (English strings) and `bdf56c458355` (LiGungi logo).
The web directory adds LiGungi and short descriptions for all four sites.
Checked both native source trees and the reconciliation report. Neither
LiXiangQi Mobile nor Xiangqi Kids has a Friendly sites directory or uses
these website cards. No native change or checkpoint advance. XML validation,
translation lint and browser previews at 375, 800 and 1280 px passed.
Release the Scala view, translations and logo together. No mobile dependency.

## December 21, 2026 — Jieqi capture rows and signed-in homepage

Reviewed website base `9161f1d07352`. Working SHA-256 prefixes are
`03c87e666003` for board frame measurement, `3742dfe87d17` for diagram
mounting, `c601ada737b2` for the correspondence cards and `6c3f757af311`
for strip sizing. Only capture trays directly above or below the main
board reserve height. The homepage keeps all game links and deadlines,
prioritizes nearby diagrams and prepares more during idle periods.
Live game and replay clocks keep their original initialization.

LiXiangQi Mobile already builds correspondence cards with a lazy Flutter
list. Its Jieqi trays use native layout constraints. Xiangqi Kids has no
Jieqi trays or correspondence strip and shares the native Standard renderer.
Neither app consumes browser grids, idle callbacks or the site's duplicate
stylesheet rules. No mobile changes, queue entries or checkpoint advances
are needed. The adult outline and notebook tests (10) and Kids board tests
(2) passed with unchanged native reference sheets. Web checks cover capture
rows, rapid resizing, deferred board disposal, game updates and mixed-variant
scrolling. Rebuild the website UI assets. No API, database, artwork or
native deployment changes are required.

## December 21, 2026 — Moves after reconnect

Reviewed website base `9161f1d07352` and
[lichess-org/mobile#4237](https://github.com/lichess-org/mobile/pull/4237).
The browser now retires both unsent and unacknowledged moves on replacement
or correction. Same-turn recovery retains the original timing, acknowledgement
ID and navigation protection. The round actor checks the originating revision
before recording lag or applying a player move. Each undo increments a sparse
rewound-ply count so a repeated position cannot revive a stale request.
Existing records start at zero. No migration is needed. Accepted takebacks
flush the new revision before notifying clients, even if unsaved moves
cancel out. Ordinary moves retain the existing write batching.

Adult and Kids submit one HTTP request per move. Both send the revision
from the authoritative game stream and reconcile interrupted submissions from
a fresh full snapshot. Corrections also cancel queued input when the move
list looks identical. Three Kingdoms already requires revisions and Banqi
computer requests already require the ply and cannot take back moves.
No new variants or checkpoint changes.

Working SHA-256 prefixes are `49033992ec53` for the browser
socket, `05a87d391982` for the actor,
`27907a14ee77` for the gateway patch,
`8bdf67237d21` for the
adult controller and `71c373d4f90e`
for Kids. Regression checks cover lost acknowledgements, legal delayed moves,
premoves, correspondence, hidden pieces, takebacks and late HTTP errors.
The isolated game smoke rejected the opening request after a reply and
again after a double takeback.

Deploy Play, the patched socket gateway and rebuilt web assets together.
Reload existing browser sessions and update both apps before playing.
Move submissions without a revision are rejected. The deployment script
already prepares the patch.

## December 21, 2026 — Socket gaps and game clocks

Reviewed website base `77c7bcb17380` and lichess-org/mobile
[#4210](https://github.com/lichess-org/mobile/pull/4210),
[#4224](https://github.com/lichess-org/mobile/pull/4224) and
[#4196](https://github.com/lichess-org/mobile/pull/4196).
The browser buffers up to 128 future events. After two seconds without the
missing event, a round reconnects from the last applied version and requests
a snapshot. Other pages retain their reload behavior. Mini clocks and Three
Kingdoms measure elapsed time with the monotonic browser clock.

Both apps already receive full game state over HTTP streams. Their gameplay
lag estimates now stop at response headers. Switching Android WebSocket
libraries would not change this path. Both apps use monotonic time for claim
and rematch windows. The adult Three Kingdoms clock also resynchronizes on
resume. Kids only has Standard play. No broad checkpoint advances.

Working SHA-256 prefixes are `36e42a6c928d` for the socket,
`273eda4b321a` for the browser room,
`0c625044e2ba` for the adult game repository and
`abd12bc759cc` for Kids. Tests cover reordered and missing batches,
snapshot catch-up, clock changes and slow response bodies. No device latency
benchmark was run. Ship rebuilt assets and both apps with the move revision
rollout above. No additional API or database changes.

## December 21, 2026 — Website board resizing and scrolling

Reviewed website `c785f330fd05` with working SHA-256 prefixes `6823e1f9af0b`
for halo visibility, `8547885c7f75` for shared measurement, `86ad45aaa3eb`
for the handle preview, `8a36cebaace6` for rectangular motion and
`f5baf3397ebd` for the ChessgroundX patch.
Website handle drags, history cards, mixed-board grids and offscreen halo
timelines use browser layout and animation APIs. The artwork, rules, move
timings and stored integer zoom contract are unchanged.

LiXiangQi Mobile uses Flutter constraints and native piece layers. Xiangqi
Kids uses the same Flutter renderer for its Standard board. Neither consumes
the website's resize handle, CSS or observer callbacks. No native changes,
queue entries or checkpoint advances are needed. The adult outline and
notebook checks passed (10 tests) and Kids passed both board checks.
Native reference sheets matched byte for byte. Browser checks cover both
board adapters, gesture interruption, incoming moves, history and scrolling.
Full-range reversals now test pieces, shadows, markers and engine arrows
when a preview restarts before the browser delivers its resize callback.
Neither app uses this browser-specific coordinate cache.
Deploy the website with the locked patch and rebuilt UI assets. No native
release, server migration or API change is required.

## December 20, 2026 — Renderer performance and wood artwork

Reviewed website `c785f330fd05` and the adult checkout at `58ebaa2ba201`.
Kids has no Git baseline. Working SHA-256 prefixes are `e4fdc1df1e9d` for
the catalog, `6db08b4bd7a8` for the unchanged wood SVG master and
`2eb32bec1fc8` for the generated browser overlay. Both apps record their
file hashes under `rendererPerformance` in their reconciliation receipts.
Neither broader checkpoint advances.

Only the four standard wood border inscriptions are baked for web use.
Static exports and both Flutter apps use the editable master. Every
existing native board image remained byte-identical after regeneration.
The shared native improvements coalesce pending sidewall samples and
retain board, stationary piece and accessibility widgets during travel.
The adult app also avoids unused Jungle coordinates and bounds decoding
for small Three Kingdoms history tiles. Kids uses picker thumbnails, isolates
the hint star and batches preference reads with recovery on startup failure.
Its board remains Standard only. Browser gesture and TV lifecycle changes
have no Flutter DOM equivalent.

The web build, 993 UI tests and 10 export tests passed. Across the two
browser projects 91 tests passed and the Chromium-only layer test skipped
on Firefox. Both Android debug builds passed. Packaged board files matched
the sources in all 307 adult and 172 Kids cases. Flutter passed 1,041 adult
tests with 19 skips and 264 Kids tests with one skip. All 34 sampled adult
motion frames matched the prior renderer. Physical-device performance and
iOS packaging remain unverified.

Publish the website with its matching catalog, assets, patched dependency
and rebuilt image exporter. The native releases are independent. No account,
API or data migration is required.

## December 20, 2026 — Account, lobby and API security

Reviewed from website `cd86238d8f08` and adult `58ebaa2ba201`. Working
SHA-256 prefixes are `6be3570d6dcc` for SessionStore, `c6fc516578bb` for
AccessToken, `35abfab3bc90` for the socket patch, `308933cd064a` for the
adult player repository and `d9a3870b1884` for the Kids puzzle repository.
The Kids checkout has no Git baseline. Neither checkpoint advances.

The old build issued a browser cookie and separate adult and Kids grants.
The staged build accepted all three against the same isolated database.
Both old grants joined a game through the rebuilt socket server. Signed-in
and guest offers passed owner-only ID, snapshot, cancellation and pairing
checks. New native logins and revocation also passed.

The adult app retains player notes, public tournament standings and puzzle
sync. The server recognizes the existing adult inbox and account grant
and preserves the string type of the lobby connection ID. The Kids app
retains enable-only Kid Mode, Lotus, rewards-only fetches and puzzle sync.
It has no notes permission. The 58 HTTP checks covered both clients and
the separate class tests verified games, teams and results for members
and nonmembers. These were service tests using client contracts. No
device builds or native UI changes were needed.

Deploy the website, assets and lila-ws together. The deployment script
already prepares the socket patch. No account migration, secret rotation,
native release or forced sign-out is required.

## December 20, 2026 — Event forms and spectator chat

Website base `fa7ef133bd34`, adult base `58ebaa2ba201`. Working SHA-256
prefixes are `c2b4e99bf321` for GatheringClock, `eb75c8570db9` for the WebSocket
patch and `76768e133fb1` for the mobile tournament widgets. The adult
`eventFormsAndSpectators` receipt records the full hashes.

The adult tournament and Swiss editors now localize time controls, account
ages and event settings while preserving submitted values. There is no native
simul editor or Swiss chat selector. Signed-in spectators keep chat live
through lila-ws. The adult player socket needs no protocol change and Three
Kingdoms chat uses separate HTTP endpoints. Xiangqi Kids has neither event
administration nor chat.

All three web forms passed valid and invalid submission checks in English,
Spanish and both Chinese scripts. Live chat survived two minutes and both
service restarts. All 256 spectator-only actors expired after disconnect.
Flutter analysis, tracker and locale tests passed, with 1,037 tests passing
and 19 skipped in the full suite. Deploy the website, assets and patched
lila-ws. Rebuild the adult app independently. No migration or Kids release.
The broader checkpoints are unchanged.

## December 20, 2026 — Browser board motion and puzzle feedback

Website base `657860ac6cbf`. Working SHA-256 prefixes are `e465d1365a27`
for the board stylesheet, `2c07230d2d36` for the shared tree and
`236452094d20` for the puzzle controller. The website isolates static
artwork during motion, preserves the private board outline with reduced
motion, reuses move-list elements and shows pending verification only for
unknown puzzle moves. The rules, puzzle payloads, engine budgets and
defender deadlines are unchanged.

The adult app and Xiangqi Kids draw their own Flutter boards. Neither
consumes the browser compositor hints, DOM move list or web progress
callbacks. Neither needs a port or queue item. Both checkpoints stay in
place. The adult board, effects and notebook suites passed 27 tests and
the Kids design suite passed 6. Browser checks covered Android Chrome
with Pikafish, Chromium and Firefox, including replay and reduced motion.
Roll out with the normal website assets. No database or mobile release is
required.

## December 19, 2026 — Explorer migration dependencies

Website base `a02ad75fa6`, working `pikafish_rules.py` SHA-256 prefix
`57cb5d7a4f8d`, sibling `push-local-live.ps1` prefix `bd5c618a4070`.
Explorer now packages `pikafish.py` for puzzle publication and playback.
Local release validation imports all staged migrations before upload.
The adult app and Xiangqi Kids both use the unchanged puzzle batch API.
Neither runs the Python migrations or needs a native update. Both
checkpoints stay in place.

The check rejected the failed package. Local preparation passed with the
corrected package, as did 106 deployment tests and 21 migration tests.
Both staged puzzle migrations ran twice against disposable MongoDB.
The next normal deployment rebuilds Explorer automatically.

## December 19, 2026 — Preview snapshot retention

Website base `a02ad75fa6`, retention SHA-256 prefix `61453197049a`.
Only the preview export and local recovery directories change. Neither
the adult app nor Xiangqi Kids reads these directories. No API, mobile
release, checkpoint or server deployment changes are needed. Verified
with 24 environment-data tests, matching local and server manifests,
and a repeat dry run after cleanup.

## December 19, 2026 — Windows preview dependencies

Website base `a02ad75fa6`, launcher SHA-256 prefix `3d475ddc8247`.
The Windows launcher and local build tools use `.runtime/`. Neither the
adult app nor Xiangqi Kids uses the checkout's Windows executables. Engine
versions, gameplay and API contracts are unchanged. No native changes,
checkpoint updates or server rollout are required. The sibling deployment
scripts use the new local paths and retain the packaged Linux engine path.
Verified 85 focused tests, a full launch without `.tools/`, HTTP 200 on
the homepage, training and image health endpoints, and shutdown cleanup.

## December 19, 2026 — Puzzle seed migration

Website base `a02ad75fa6`, PuzzleFinisher SHA-256 prefix `9d50c7cc82ff`,
replay `c5099b4587f7`, migration `4b921363fb6c`. The adult app reads server
ratings and history deltas in the puzzle history and session chart. Kids uses
account-aware batch selection without a rating panel. Both inherit the
300 start and zero puzzle floor from the server. Neither API shape, offline
result submission nor rewards change. No native release or checkpoint move.
Verified the consumers by inspection, the Scala puzzle suite (one Lotus
integration test skipped) and isolated replay with full path coverage.
Deploy the matching server and push-local-live migration together.

## December 19, 2026 — External Xiangqi records

The [import guide](XIANGQI_IMPORT.md) covers PGN, Chinese text, coordinates,
DhtmlXQ and Standard FEN. Adult analysis inherits the server parser through
`/api/analysis/import`. The app sends tagged records and engine moves intact.
Friend and computer setup normalize diagrams before local preview and submission.
Kids has no external game, custom-position or analysis input. Its repository
uses the same API contract for internal records and needs no release.

Website base `a02ad75fa6f3`, importer SHA-256 prefix `6d5d05ee53c2`, move
reader `d756116b24a4`. Adult base `58ebaa2ba201`, setup `91c5e9429f16`,
analysis input `24f7565893af`. The adult `externalXiangqiImport` receipt
pins the reviewed sources. All seven ElephantChess FAQ records round-tripped
through English and Chinese notation. The website passed 964 frontend tests.
Flutter analysis and tracker checks passed, with 1,033 tests passed and
19 skipped. Physical devices and iOS were not tested. Deploy the server
and assets and rebuild the adult app. No migration or checkpoint changes.

## December 18, 2026 — Forced mates outside the puzzle tree

Regular mate puzzles on the website and in the adult app now use the same
local search. After a deviation, any forced win within the remaining turns
qualifies. A stored reply, qualifying win or proved escape waits until the
one-second mark. An undecided search keeps its work for up to four seconds
in total. A later decision plays immediately. A timeout fails the attempt
and allows a fresh search on a practice retry. Engine or rule errors stay
unscored. The short solver checks every legal defense for a win. Both clients
keep the final score with its matching move. With nine turns or fewer
a lone worker also enforces the turn limit near the search horizon.
For more than three remaining solver turns, both clients now use
`max(1, logical CPUs - 1)` workers. The previous two-core exception and
seven-worker boost limit are gone. The web evaluator (`1b4c09f15eb0`)
and adult evaluator (`0f93730731d7`) agree at the three-turn boundary.
The adult bridge reuses the network when resizing the worker pool.
Xiangqi Kids plays strict solutions
(`puzzle_player_page.dart` SHA-256 prefix `6545c0fd41f7`) and never calls
the off-tree evaluator. No Kids release is needed.

Website base `a02ad75fa6f3`, working SHA-256 prefixes `7012ca8a96cd`
for the engine and `b8bc849c211d` for the protocol. The adult
`puzzleMatePlayback` receipt includes both trees and the native bridge
(`514fa2592f3e`). Neither broad checkpoint moved.

The playback-only release passed its production build, formatting, lint,
and 944 website tests. The shared checkout passed 116 focused web tests.
Edge selected 31 and 16 workers on a 32-CPU device across the threshold.
Rating controls and result submission are unchanged. Native libraries did
not change. Flutter analysis and tracker checks passed. Flutter passed
1,032 tests with 19 skipped. See the
[timing and proof checks](../tools/mate_solver/RESULTS.md) for the limits
of the emulator measurements. Physical phones and iOS remain untested.
Ship the web bundle with the matching hashed engine and rebuild the adult
app independently. No API change or data migration.

## December 17, 2026 — Replaying Study moves on the board

Playing an existing child navigates to its exact move and reveal outcome.
With sync off, Study now follows the contributor's own new variation while
they are still on its parent. The shared web analysis controller also serves
standalone analysis and private game notebooks. Website base `a02ad75fa6f3`,
working SHA-256 prefixes `a837657beb87` (socket.ts), `ab46a8e4da65`
(studyCtrl.ts), `1c922682600f` (ctrl.ts) and `493ba1e60e7b` (jieqi.ts).

The production build and 934 web tests passed. Local browser checks covered
editable Studies in all seven supported variants, standalone analysis and
timed and correspondence notebooks. Three Kingdoms uses its own tree and
already follows an existing action by actor.

Adult mobile opens Study on the website. Native BoardSession.submit already
selects matching children by move and reveal suffix (board_session.dart
`29fd1605ac87`). All 40 board session and analysis tests in the focused run
passed. Kids has no Study or analysis workspace. Rebuild web assets only.
No native release, server migration or checkpoint change.

## December 17, 2026 — Overlapping variation arrows

Study, relay and analysis boards now paint branch numbers after all arrows.
ChessgroundX preserves that order when retaining existing SVG nodes during
updates. Adult mobile paints the same numbers last in its board overlay.
Xiangqi Kids has no study or analysis variations. No Kids change is needed.

Website base `a02ad75fa6f3` with working SHA-256 prefixes `6cfe7f06d63a`
for boardArrows.ts and `87345d676f2e` for the ChessgroundX patch. The adult
overlay is `be2a0e18e557`. The adult `variationBadges` receipt records the
full hashes. Neither broad checkpoint moved.

The production build and 931 web tests passed. Chromium and Firefox showed
R2+5 and R2+6 in both orientations at 390, 900 and 1440 pixels in light and
dark themes. Checked both glow extremes on 33 catalogue entries and live
Standard private analysis in both orientations with normal and reduced motion.
Flutter analysis and the Android debug build passed. Adult tests passed
1,023 with 19 skipped, including a pixel comparison in both orientations.
Ship the rebuilt web assets and adult app independently. No API or migration.

## December 17, 2026 — Complete board artwork

The [renderer implementation and verification](board-renderer-review/implementation.md)
cover the website at `a02ad75fa6f3` with the shared artwork gate `e7acba13ae51`
and ChessgroundX patch `48a6d19209a5` (working file SHA-256 prefixes).
The web renderer groups resting faces and only reveals a position after its
required images are ready. The website changes to CSS, list scheduling and
browser event handling have no Flutter counterpart.

Adult mobile already guards its rectangular renderer. Three Kingdoms now
waits for the graph artwork, faces and shadows before painting and accepting
input (`kingdom_board.dart`, `90dcf4d433fb`). Kids now guards input, requests
the visible images and supports retry (`xiangqi_board.dart`, `c5c80850d783`).
Native analysis passed. Adult tests passed 1,022 with 19 skipped and Kids
passed 256 with one skipped. Both Android debug builds passed. Both apps
have light and dark widget captures. iOS builds require macOS.
Both `rendererArtwork` receipts leave the broader checkpoints intact.
Release each client independently. No API, asset, migration or variant additions.

## December 15, 2026 — Banqi board stability

Website `a02ad75fa6` with `ui/lib/src/boardLayout.ts` SHA-256 prefix
`701321c3b2cc` uses the resolved CSS height of board captions. At 125% display
scaling Firefox previously alternated between 43 and 44 pixels for the same
turn label. The corrected desktop board stayed stable for 240 frames.
Firefox and Chromium passed live correspondence and private analysis checks
at 2048, 960 and 390 pixels in both orientations, including reduced motion.
The light and dark outline review covered 33 catalogue entries at both glow
extremes. The production build and all 924 UI tests passed.

Adult mobile sizes Banqi with Flutter BoardGeometry and has no browser caption
observer. Xiangqi Kids has no Banqi gameplay. Neither needs a change or release.
Deploy web assets only. No API, artwork, migration or checkpoint changes.

## 14 December 2026 — Puzzle Map

The playback revision adds opt-in continuous play within each map to both native players and the website. The adult app and website remove manual pause and step suffixes. The website uses shared theme styles and a silent lobby link. Kids retains its own world controls. This is client-only and uses the same endpoints. Five browser cases cover persistence, regular returns and both map boundaries.

The [course player](puzzle-map/playback.md) reads the first 135 lessons for the website and adult app and the first 90 for Kids. The adult artwork is isolated from the lobby. Kids retains its illustrated worlds. Both apps resume the same ordered lessons for an account. Automatic prompts differ from requested hints. Corrections advance the cursor and preserve the first reward decision. The website stores that cursor on the existing Kids decision records. Earlier wallet credit remains valid and spending does not change the cursor.

The website passed 267 frontend tests and 12 focused Scala tests, including isolated MongoDB reads, duplicate decisions and corrected solves. The staged database matched the source SHA-256. The adult suite passed 1,020 tests with 19 skipped. Kids passed 256 with one skipped. Both analyzers and both Android debug builds passed. All 31 bundled artwork files matched the website. Four browser tests passed, including both map transitions with reduced motion enabled. The browser check exercised a corrected first group, the introductions of the later maps, review navigation and the last lesson. The two mobile receipts record source fingerprints under `puzzleMapCourse`. Neither broad checkpoint moved.

Deploy the website, staged SQLite edition and public assets before releasing either app. No new wallet or account migration. No live deployment. Check iOS on macOS and a real signed-in account across devices before release.

## December 13, 2026 — puzzle performance and retry sessions

The adult app now shows first-try accuracy, replay outcomes, a playable
recommendation and two strengths. Compare themes ranks all represented
themes by first-try accuracy or initial misses in the same 7, 30 or 90 day
period. The website retains its own dashboard, practice and replay links.
Both use the same eligibility thresholds and difficulty-adjusted results.
Kids uses its own garden progression and has no performance dashboard or
account replay queue. Its reward contract is unchanged.

Deploy the Play server before the adult app. An authenticated
`GET /api/puzzle/replay/:days/mix?fresh=1` reads eligible positions without
resuming or replacing the browser queue. The existing single-puzzle read
and unrated batch submission deliver corrections. Fresh signed-in batch
results invalidate the account’s cached dashboard periods. No new grant,
migration, web UI deployment or Kids release is needed for this change.

Verified the 25/68 example, five theme counts, range selection, history,
finite replay, network recovery and the original result after correction.
Flutter widget captures cover light and dark screens, enlarged text and
landscape. The website puzzle suite passed with one skipped Lotus test.
The adult receipt `puzzlePerformance` records reviewed sources. Verify a
signed-in replay on the deployed service and iOS on macOS before release.
Broad checkpoints and unrelated review items remain unchanged.

## December 13, 2026 — puzzle progress, dashboard and rankings

The adult app and website record solver moves and elapsed foreground time
with the first attempt. The server snapshots the puzzle rating, shortest
published line in solver moves, result and rating change. Replaying a puzzle
preserves that record. Earlier rounds can use the current published rating
and solution length, with unknown times, move counts and rating changes left
empty. Scoring and engine settings are unchanged.

The app's Performance tab and the site's dashboard, improvement and strengths
views use first-try accuracy and the same difficulty-adjusted comparisons.
The website keeps replay links. The app offers direct practice from a theme.
The adult profile and Rated tab share the same chart. Kids retains its
garden, map and reward flow. Its existing batch requests accept the server
update without sending optional timing fields. It has no adult profile chart,
dashboard or Community leaderboard.

Deploy the server, web assets and the `puzzle_leaderboard` index in
`bin/mongodb/indexes.js` before releasing mobile. No historical backfill is
required. The new scoped progress endpoints are `/api/puzzle/stats/me` and
`/api/puzzle/history`. Previous builds can still use activity and dashboard
at their existing paths. Before deployment the app reads profile history,
dashboard and activity, leaves highest solved blank and rejects a live board
returned for puzzle rankings. See the adult app's `puzzleProgress` receipt.

## December 13, 2026 — Jungle Chess last-move squares from mobile

Traditional and Hong Kong now match the adult app in live play, replay,
previews and exported images. The landing cell stays turquoise while the
origin shows a light tint and outlined dashes. Bamboo Creek is unchanged.
Xiangqi Kids has no Jungle board and filters this variant from mixed feeds.

The production build, 923 UI tests and nine image export tests passed.
Chrome checks covered all nine appearance combinations with normal and
reduced motion. Ship the website assets and image export bundle together.
The adult app's `jungleMoveSquares` receipt records both source trees against
website base `32587ff024b2` and mobile base `58ebaa2ba201`. No checkpoint
advance or Kids release is needed.

## December 12, 2026 — mobile game chat

The adult gameplay footer opens the signed-in player's game room. Tournament
games open the tournament chat. Three Kingdoms keeps its existing room.
Xiangqi Kids excludes chat. The new GET and POST routes at
`/api/mobile/game/:id/chat` require mobile gameplay access and a player seat.
Deploy the server before releasing the adult app. No migration is needed.

Flutter analysis, the mobile chat tests and the server's chat, stream and scope
tests passed. The Android emulator showed the game sheet and retry state
against the previous server. Verify shared history and delivery with test
participants after deployment. The adult receipt records exact hashes in
`gamePlayerChat` against d474361c12da9598cbdd91251fae14db0796b5ee. Shared checkpoints are unchanged.

## December 12, 2026 — Correspondence auto-switch

Web moveOn.ts (SHA-256 3833f2d10a0e) waits two seconds before looking up
the next game. All 38 round tests passed. Neither adult mobile nor Xiangqi
Kids implements correspondence auto-switch. Ship web assets only.

## December 12, 2026 — Puzzle Studio bulk analysis publication

Desktop game_analysis.py (SHA-256 e37a9320d65c) skips starting-position-only
searches during bulk publication. All 19 publication tests passed, including
progress tracking. Replaying the reported payload and retrying against a fake
destination passed. Neither adult mobile nor Xiangqi Kids runs the desktop
publisher. No API, deployment or mobile release changes are needed.

## December 12, 2026 — Puzzle Studio snapshot import

Desktop snapshot_import.py (SHA-256 2ae3bff53c7e) selects standard games for
mining. Eight snapshot tests passed and two imports of bfd43dced95a into a
temporary database retained 1,272 games. Neither adult mobile nor Xiangqi Kids
runs this importer. Published puzzle data and APIs are unchanged. No deployment
or mobile release is required.

## December 12, 2026 — study comment card

Web workspaceView.ts (SHA-256 3dbb4d897530) sizes the study rail independently
of comment content. Web build and local Chrome navigation and scroll checks at
1500, 1040 and 390 px passed. Neither native app uses this browser split pane
or its resize logic. Web assets only, no API change or mobile release required.

## December 12, 2026 — Jungle last moves

Traditional and Hong Kong use the standard animated halo and origin marker tinted
with Paper blue for every piece set.
Bamboo Creek retains the standard halo. Web _themes.scss (SHA-256 4537d17e2f25)
and adult xiangqi_board.dart (03cd77b2c8d6) were checked across all nine
combinations in Chrome and Flutter. The web build, 18 board tests and Flutter
analysis passed. Ship web assets and the adult client independently. Kids has
no Jungle board. No migration or checkpoint change.

## December 12, 2026 — opening trainer guidance and line replay

The website and adult app show moves that rejoin a saved line, alternate move
orders, branch coverage and gaps. Opening a gap leaves the repertoire intact.
Hints and reveals count once per tested reply. A new practice setting replays
the selected line locally and stops before the answer. Existing preferences
are preserved. Xiangqi Kids has no opening trainer or review session consumer.

The adult app records source SHA-256 hashes under `openingTrainerGuidance` in
`doc/website-reconciliation.json` for website base `d474361c12da`
and the working files (TrainerView `05500079407d`, Flutter page `75b3629f747a`).
The shared checkpoints remain unchanged.

Server staging, production assets, 20 trainer tests, 921 UI tests and nine
Chromium tests passed. Flutter analysis, 933 tests (19 skipped), the live guest
test across two clients and the Android debug build passed. Phone layouts
were checked in Chromium and Flutter widgets. iOS and physical devices remain
untested. Deploy the server and assets together before the adult app release.
No data migration is required.

## December 11, 2026 — correspondence previews, active games, and automatic pairing

The play lobby uses the complete active-games snapshot on initial load and
refresh. Its header counts active correspondence and unlimited games, including
Three Kingdoms, while waiting offers remain visible as separate cards. The
previous nine-game preview limit omitted ongoing games. The verified local
snapshot held 19 active timed two-player correspondence games and one active
clockless Three Kingdoms game for the account in the report.

The lobby checks the posting owner and native variant before a manual join.
When that player is already an opponent, the dialog previews the newest active
game and lets the player open it or start another. Automatic same-time-control
pairing skips current opponents of the posting's variant and leaves the new
posting available when no eligible match remains.

Website base `d474361c12da9598cbdd91251fae14db0796b5ee`. The complete snapshot and
seek-queue SHA-256 prefixes are `57fff7e48f67`
and `58b8357bcbca`. The adult app's
`parallelCorrespondence` receipt contains exact source fingerprints. Deploy
the backend and rebuilt browser assets before releasing the adult app.

Adult mobile uses the complete active-games feed, its native confirmation and
the same server-side pairing rule. Flutter analysis, 49 focused tests and the
Android debug build passed. Xiangqi Kids has no public correspondence offer
list and retains its existing bootstrap and account endpoints. No migration or
Kids release is required. Neither broad checkpoint advances. The local browser
showed both 14-day postings without a dialog or a new game and scrolled through
all 20 fixture cards. The confirmation opened the existing 3-day game from a
7-day offer and separately accepted a deliberate new game.

## December 10, 2026 — studio translations

The studio and analysis scratchpad use the opening trainer catalog in all 22
supported translations. The source catalog has Git blob `1c52026ea978309697b702489c056166770f16d3`
and the browser trainer has blob `e76a485e4c0f1751e332b24140550148df42dec5`.
All 22 catalogs have the same 300 keys and format arguments as English.
Ship the server translations and rebuilt browser catalogs together.
Adult mobile already sends its locale to the server and uses its own trainer
controls. Xiangqi Kids has no opening trainer. Neither application needs a
binary change, and there is no database migration.

## December 10, 2026 — opening trainer redesign audit

Reviewed the working tree on `bb6afad54b`. The trainer action implementation
has Git blob `b12fe01c50fb902e4a2d01f6fb3286b7117793f0`. The browser opts
into studio data. Adult mobile continues to use the standard trainer response
and shares the server fix that keeps unfinished autofill drafts with their
repertoire. Existing workbook JSON loads with an empty map of parked drafts.
Deploy the Play server and browser assets together. No database migration or
mobile binary release is required.

The adult live regression now follows the existing three-choice introduction.
Its trainer widget and live repository suites passed all 16 tests, including
resuming from a second client. The web trainer passed 17 Scala tests and seven
browser scenarios. Guest adoption, account synchronization and stale revision
rejection passed against an isolated database. Xiangqi Kids has no repertoire
trainer or analysis scratchpad. Neither broad checkpoint advanced.

## December 9, 2026 — live game recovery and delivery receipts

The website changes are based on `e7c678d7717a15a0df8b986937c46cde820ed96c`.
The gateway patch, addressed-event routing and round recovery source files
have SHA-256 prefixes `799283eefb1c`, `c0c527de0025` and `5ef02106107e`.
The adult app's `inboxDeliveryReconnect` receipt in
`doc/website-reconciliation.json` records exact web and native inbox fingerprints.

Adult mobile now repeats the recipient's pending-message scan if a new
connection opens while the previous scan is in flight. The open conversation
already refreshes on reconnect. Flutter analysis passed, with 924 tests passing
and 19 skipped. Release the adult binary for the inbox fix.

Adult and Kids native games submit moves over HTTP, track pending moves and
read back the authoritative position over the game stream. They already guard
input while disconnected. Both benefit from the deployed gateway correction
on their authenticated socket routes. Neither needs the browser move queue,
navigation changes, push worker or leaderboard resize fix. Kids has no private
inbox or inbox socket grant and needs no binary change.

Deploy Play, the patched gateway and the rebuilt browser assets together. The
changes require no data migration. Both reconciliation queues were inspected
and neither broad checkpoint advanced. Game records, reproduction details and
release verification are in the [incident report](REALTIME_INCIDENT_20261209.md).

## December 8, 2026 — guest notebooks and Jieqi capture alignment

Website working diff 052ea17302103c1a8853dd9e6ed12dfae50239aa. Deploy the web
server and assets before the adult app. No database migration is needed.
Adult mobile uses the authenticated notebook at every time control, local secure
drafts for guest seats and the shared top-right and bottom-left Jieqi capture
rail. Kids has neither private notebooks nor a Jieqi capture rail. No checkpoint
advanced. Flutter analysis passed and 923 tests passed with 19 skips. The web
build and 19 focused tests passed. Guest Jieqi was checked in both orientations
at 1158, 960 and 390 pixels, including reload and spectator rejection.
The corrected alignment (SCSS blob b6b5d9f5bb048208a2ea70cc62fdda45f41e0b2c)
passed the same browser checks and 13 mobile board and analysis widget tests.

## December 8, 2026 — preferences, tournament reminders, openings and player identity

Reviewed website 5300a5a9c3 with working diff 5493f9badf8d9d60d2b7b9efd74a8fa7749e37b3
and reminder test blob 912060bc1ccbfb7972a9eed7bbf3d383dc3741ec.
Adult mobile removes auto-promotion, exposes the tournament bell beside push and passes
online and ranked player flair and flags to PlayerName. The shared trainer API owns the
three-choice introduction. Deploy the web backend and assets before releasing the app.
Existing push choices survive. No bulk migration is required. Round number styling uses
web CSS only. Kids has no corresponding promotion setting, community leaderboard,
tournament reminder controls or repertoire trainer. Neither checkpoint advances.

Flutter analysis passed with 923 tests passing and 19 skipped. Web checks passed for
19 focused Scala tests, 907 frontend tests, trainer onboarding and saved bell preferences.
The GitHub worker test configuration has no mobile runtime effect.

## Private in-game analysis — December 7, 2026

Desktop panel height follows the board with a minimum for short boards. Verified at 1654, 1024 and 390 pixels. Web CSS deployment only. Adult mobile uses native layout and Kids has no notebook.

The review follow-up ports exact pre-move endpoints, computer games, the live position marker, branch controls, artwork glow and return to play on deviation. Verification covers server forecast tests, web rendering, Flutter analysis and native notebook widgets. Deploy the web service and assets before the adult binary. The scoped receipt records source hashes. Xiangqi Kids has no private analysis surface and needs no change. Neither broad checkpoint advances.

Adult mobile supports private analysis. Both native playing pages
open isolated analysis with private comments, titles, glyphs and explicitly
committed conditional lines. Recorded moves remain protected, matching variations
become the actual line without losing annotations, and completed-game analysis
receives the owner's notebook. Private replay caches are separated by account.
The app retains its native controls and long-press interaction. See
[the feature contract](GAME_NOTEBOOK.md) and the adult app's scoped `gameNotebook`
receipt in `doc/website-reconciliation.json` for exact source fingerprints.

Xiangqi Kids is **not applicable**: its product has no analysis workspace or
conditional-plan interface. Shared rules, ordinary move transport, puzzles and
account permissions are unchanged. Its instructions, feature scope and existing
game consumer were reviewed. Neither app's broad checkpoint or unrelated review
queue advances. The reconciliation scanner was run for both applications.

Deploy the website backend and rebuilt assets before releasing the adult binary.
The new private collections require no data migration or deployment-script edit.
Validation and runtime limits are recorded in the adult reconciliation report.

## Team Swiss tournaments — December 7, 2026

Adult mobile **ported** by request. The native tournament hub and links open Swiss
discovery, a live room with registration, standings, game and replay navigation,
and organizer forms. Team membership, advanced pairing configuration, chat and
exports remain website actions. Deploy the website, its mobile Swiss endpoints
and the packaged Linux BBP Pairings executable before shipping the app.

Xiangqi Kids **not applicable**. It has no team tournament surface or tournament
write grant. Its existing Swiss first-move handling remains valid. The shared
gameplay contract did not change. Neither broad checkpoint advances.

The website compiled. Nine Swiss and five sitemap tests passed. The local API
tournament completed three rounds with five players, six Xiangqi games and three
byes. MongoDB showed the correct winner of a four-way tie before the first
podium request. The Windows pairing test covered 250 players for seven rounds.
The 14 deployment activation tests passed. Flutter analysis and 909 tests passed
with 19 skipped. The Android debug APK built successfully. Reviewed phone and
tablet widget captures and responsive browser screenshots. No physical device,
iOS or Linux runtime verification.

Website base `8692a42e354d8d99402fc9f297910aa0cab97e9a`. Working-tree SHA-256 values

- `SwissApi.scala` — `7c0220210a9cb802064e70523091658354cda169cca4edf3b3bba7f38fd1e2ee`
- `PairingSystem.scala` — `d49c7aec3646bbcdb876946f477b820d0a3053caa396095c02b846bae2dd6145`
- `Swiss.scala` — `81e1010d18b62a675c5a13527582f14b2e4d3b08f2a3cd268e8d4f7b2a887d07`
- `swiss_page.dart` — `9413a7d95b892d2b78ae58e8e0e2b80ce30b4e13552ef086ff753e096241832e`
- `swiss_form.dart` — `55a3d1b06615d1e9f67711cb5fa6c501bb66f7ed70478d7b575f4a2c8383e213`

## Analysis and study mate feedback — December 7, 2026

Analysis and study now pass complete native rules-state effects through the same
helper as puzzles. The helper lives in `ui/lib/src/game/xiangqiSound.ts`; its former
`ui/xiangqi/src/sound.ts` implementation was moved, not duplicated. The board's
existing mate > check > capture priority selects animation, effect audio and voice.
Three Kingdoms choreography and Jungle appearance-specific feedback are unchanged.

Adult mobile already forwards `node.state.effects` from `BoardSession.go`, parses
mate/stalemate in `RulesState.fromJson`, and selects mate first in `FeedbackGate`.
No native fix is needed. Kids has no analysis/study workspace; its shared gameplay
`RulesState`, `FeedbackCue.strongest` and board audio already prioritize mate.
No Kids port is applicable. Both apps' instructions, feature/reconciliation docs
and consumers were inspected; the reconciliation scanner ran. Neither checkpoint
advances. Native runtime tests were not rerun because no Dart or assets changed.

Source base `8692a42e354d8d99402fc9f297910aa0cab97e9a`; SHA-256 fingerprints:
shared helper `f33ca4dfba93735d209f3992133edc1096ff7e0bd9029d943517da5af28c50ff`,
analysis controller `b637c02a865f51d27c22edc103137262e71b91d9704009f90278348ba794ec26`.
TypeScript checking, 310 analysis/variant/board tests, 21 focused feedback/audio
tests, the production asset build, and touched-file formatting/lint passed. Chromium verified mate-only audio
dispatch and captured the shared effect fixture in light and dark themes; this
was not an end-to-end authenticated study session or a physical audio test.
Deploy rebuilt website assets; no server migration, mobile release or deployment
tool change is required.

## System sender and non-blocking security reminders — December 7, 2026

Adult mobile is **server inherited**. Its native inbox consumes `/inbox` contacts
and messages, and its team links open the website in the system in-app browser.
The backend now provisions the reserved system sender without credentials or
changes to an existing account. Its stored ID and message schema remain stable.
Team, coach, streamer and teacher pages no longer await advisory 2FA reminders.
There is no native client change or app release requirement.

Xiangqi Kids is **not applicable**: it has no private inbox, team settings,
coach/streamer settings or teacher dashboard, and does not receive the adult
inbox scope. Its account authentication and 2FA contracts are unchanged.

Source base `8692a42e354d8d99402fc9f297910aa0cab97e9a`. Working-tree SHA-256 prefixes:
Team controller `06572f0c041e`, MsgApi `3b4f914aab29`, MsgByLichess `4f4df504754f`,
UserRepo `7eda4ac22a99`. The database regression verified concurrent sender
provisioning, readable account data, absence of login credentials and preservation
of existing account fields. Three reminder regressions verified pending,
asynchronous-failure and synchronous-failure behavior. The reconciliation scanner
was run for both apps; neither broad checkpoint nor existing queue changed.
Deploy the website backend normally; automatic insert-only provisioning requires
no manual database step, data migration or mobile deployment dependency.

## Janggi pass controls — December 6, 2026

Live website games accept Ctrl+click or the translated Pass button; ordinary
double clicks pass only in analysis (within 500 ms). Legal destinations remain
authoritative. Adult mobile Janggi remains web-routed/deferred, so it receives
the website controls with asset deployment and needs no native port. Kids
excludes Janggi under KIDS-VARIANTS; no native change applies. Both checkpoints
remain unchanged. The reconciliation scanner was run.

Source base `8692a42e35`; renderer SHA-256 prefix `e6c6f989678d`, round table
`2b613963a408`. Type checking and 222 board/round/analysis tests passed, followed
by the new pass gesture regression and generated-key check. Browser screenshot
verification remains outstanding. Deploy website assets and generated translations
together; no migration or server rule change is needed.

## Adult Jungle Chess — December 5, 2026

The adult catalogue now opens Jungle Chess in Flutter, including the casual
lobby, games, ten computer levels, editor, analysis and 79 available lessons.
Changes to JungleFish, the Jungle board or course require checking the adult
snapshots with `scripts/snapshot-junglefish.py`, `scripts/snapshot-board-jungle.cjs`
and `scripts/snapshot-jungle-course.py` in the mobile repository. The mobile
receipt records source hashes for this review. Device settings and course
scores are local until mobile authentication covers their browser endpoints.
The mobile den cue uses the impact effect only. These changes require an
adult binary release. No migration or new web endpoint is required.
Kids continues to exclude the catalogue under KIDS-VARIANTS.

## Adult Three Kingdoms — December 5, 2026

The adult app now uses the website’s TK1 rules module and the corresponding
native KingdomFish release. Deploy the ThreeKingdoms controller change for
Mobile.Play authentication on the game stream and offer list. Browser and
anonymous access remain available. There is no database migration.

When rules change, rebuild the website module and manifest before updating
the mobile snapshot. Check the board geometry, army-specific artwork, three
clocks, game history, worker limits and utility ordering together. The
adult receipt is scoped to reviewed files. Kids remains Standard-only.

## Adult Manchu+ — December 5, 2026

The adult app now opens Manchu+ from Other Variants. It supports casual play,
computer opponents, challenges, Estimated Elo, history, replay and native
analysis. The app follows the current catalogue restrictions on ranked
pools, tournament entry and community board publishing. The existing
server and worker handle all ten levels without a new API or migration.

The adult `manchuMobile` receipt records reviewed source hashes. The broad
checkpoint remains unchanged. The adult board adds Banner artwork in nine
sets. Kids keeps Standard play under KIDS-VARIANTS and passed both isolation
checks.

## Technical SEO and official archive links — December 5, 2026

Website base `8692a42e354d`. Reviewed SHA-256 fingerprints for
`PublicSitemap.scala` and `UblogUi.scala` respectively are
`c588e3ea7a36e4c39bd20a52fce8c7d86ea09b57926186c39fb1c8c8e7e7f828` and
`2aa17f051f7aa24c941dad4499599ebbcaca7bffc5c65dd6604e4eeda65c36e8`.

The adult reader accepts the English, Chinese and Vietnamese official archive
paths and uses the requested edition for pagination, requests and cache keys.
The original negotiated archive still works. Deploy the web routes before
shipping the reader update. No data migration is required. Adult base
`58ebaa2ba201`, with reviewed SHA-256 fingerprints below.

- `blog_repository.dart` — `9f97626145bd32087af1724585eafb85d5b3f6069683275d86ec1fdf2efde082`
- `app_router.dart` — `53cea03b82c3d61c401df3108827ffcf60a9d3eeff676f5773285640a9fdb222`
- `blog_test.dart` — `19acd4a735995df1efde45667eeb7e60a306a305ff5746b10101413443e24179`

The adult analyzer and 45 blog and reading tests passed. The local web
preview covered negotiated and explicit archives, older articles and sitemap
coverage. Xiangqi Kids has no blog reader. Neither app needs a port of
crawler directives or sitemap files. No puzzle or tournament gameplay
contracts changed. Both broad checkpoints remain unchanged.

## Adult Mini Xiangqi — December 5, 2026

Deploy the Play server changes to `TournamentForm` and `BSONHandlers` before
the adult app. Custom Mini positions use strict editor validation and retain
all six FEN fields through save, edit and pairing. No schema migration is
required. Live checks covered both invalid positions and a Black-to-move
start. The existing Fairy-Stockfish worker serves computer opponents.
The mobile binary includes a native build of the website engine for analysis.

The adult `miniXiangqiMobile` receipt records hashes for the reviewed code
and assets. The broader checkpoint remains unchanged. Kids keeps Standard
play under KIDS-VARIANTS and passed both variant-isolation checks.

## Adult Banqi — December 5, 2026

Deploy the Play server with `MobilePlay.command` support for
`POST /api/mobile/game/:id/banqi-computer/:ply/:move` and the matching
gateway before shipping the adult app. The app bundles BanqiFish. It sends
an action for its casual computer opponent using the player's guest or scoped
credentials. The existing round handler validates the turn and resolves
reveals. Loopback tests exercised both account modes and rejected stale,
foreign and human-opponent requests.

The adult `banqiMobile` receipt records the exact reviewed sources, including
the controller, engine, board and animation files. Kids retains its Standard
gameplay scope under KIDS-VARIANTS. Both broad checkpoints remain unchanged.

## External profile ratings — December 5, 2026

The adult app reads named controls and their options from the website profile form
and submits their original values. It receives all Tiantian grades in one native
picker, the Xiangqi.com Elo field, and the amateur shogi picker. Its public About
section reads the same user-infos markup. Xiangqi Kids has no external rating
editor or public About section. Deploy the server and account assets together.
The optional BSON fields need no migration or mobile release.

Website base 8692a42e35, account form SHA-256 prefix 5ff903ee4ebd.
Both profile binding and BSON tests passed. Browser fixtures exercised Tiantian
selection and clearing at 390, 780, and 1160 pixels. Both checkpoints are retained.

## Homepage correspondence ordering — December 5, 2026

The website sorts active Three Kingdoms and ordinary correspondence games together by turn and remaining time.
Deploy the lobby assets and server preview together. The adult app and Xiangqi Kids do not consume this mixed
homepage deck or its Three Kingdoms preview. Neither needs a native change. Website base 8692a42e35, deck
SHA-256 prefix D3AB20D42951. All 69 lobby tests passed. A browser fixture verified mixed-game order.

## Adult mobile Jieqi — December 5, 2026

The adult app consumes the website's Jieqi pool, game streams, challenges,
bot setup, move and import APIs. Its native board follows the web reveal timing
and capture projections. Its analysis engines use the source archives and
networks in `public/jieqi-engine`. The mobile tournament form now reports
the eligible variants and whether an organizer can change game settings.
Deploy the Play server with those fields and the existing gateway and Jieqi
worker before releasing the adult binary. The Kids variant decision remains
separate. The [adult receipt](../../lixiangqi-mobile/doc/website-reconciliation.json)
records the reviewed working-tree bytes independently of both broad checkpoints.

## Browser resignation feedback — December 5, 2026

The browser clears the two-click resignation prompt on submission and reads the round
again if the live result misses the loading timeout. Both delivery paths present the
existing game result once. The adult and Kids apps each confirm through a native
dialog, send a game command, and render their native game stream. Neither uses this
browser controller or its loading timer. No mobile release or checkpoint change is
required. Deploy the website assets. Website base `dd6a44b117`, round controller
SHA-256 prefix `e898ec39ed86`. TypeScript and all 35 round tests passed, including
recovery of a correspondence resignation followed by late socket delivery.

## Mobile account and Kids reward policies

Password changes and enabling two-factor authentication revoke the account’s other adult and Kids grants. A change in the app preserves its authenticated grant and associated inbox push registration. A change in a browser preserves the initiating browser session and revokes all first-party mobile grants. Personal access tokens and third-party OAuth grants keep their existing lifetimes.

Each future Kids claim earns a coin only for a first-try, unhinted solve. The server records that decision in the puzzle scoring transaction for both current and older clients. Earlier earned receipts continue to count, including rewards from retries under the former policy. Deploy the server update on every Play replica.

## Adult and Kids API connections — December 4, 2026

Both apps consume the updated mobile game stream, lobby bootstrap and clock configuration. Revocation and expiry now reach active authenticated connections. The API keeps the legacy lobby response for installed versions and omits the echoed token for clients sending the new capability header. The Kids API bounds bot history reads and verifies the length of every Lotus solution line before sampling. Adult inbox and Kids presence use scoped gateway channels.

Deploy the Play server and the gateway built from `scripts/windows/lila-ws-xiangqi.patch`, then release the two apps. No schema migration is required. The source base is `92edd9504900dc288f870bcf82e8cf35cac82fbd`. Working-tree SHA-256 prefixes for the mobile controller, game stream, game JSON, Kids bot profile and Lotus batch are respectively `baee9f8e6dae`, `418b30d3763e`, `37693c322bae`, `10b50727963a` and `594a60f9ef49`. Both native repositories retain their broad reconciliation checkpoints and record their reviewed working-tree files separately. The cross-product findings, measurements and outstanding decisions are in the [adult mobile API audit](../../lixiangqi-mobile/doc/MOBILE_API_AUDIT.md).

## Player streams and puzzle playback — December 4, 2026

The server supports simultaneous mobile observers of the same seat and subscribes before reading game state. Public streams reconcile takebacks and complete after a terminal snapshot. The adult player consumes historical check data and preserves the recorded game when opening analysis.

Puzzle results accept an optional client attempt identifier. Updated clients reuse it on retries. The server acknowledges the original result and identifies permanently missing puzzles. The browser and adult app both use the published solution positions and wait for a usable hint before changing rating eligibility.

Deploy the server with the matching browser assets, then release the adult app including the new Pikafish bridge. The Kids queue tracks follow-ups for its own player and reward flows. The adult machine receipt records the reviewed working-tree fingerprints. [Implementation by review finding](../../lixiangqi-mobile/doc/PLAYBACK_FIXES.md)

## Inbox review fixes — December 4, 2026

The six high, twenty medium and eight lower-priority findings in the inbox review
were implemented across the web server, browser and adult Flutter app. Both clients
consume the same chronological contact and message cursors, conversation-only reads,
visibility checks and group receipts. The adult app also reconciles notifications,
refreshes, drafts, selection and failed attachment loads. Xiangqi Kids has no private
inbox, Global Chat interface or inbox OAuth scope. It requires no client release.

Deploy the Play server, scanner, translations and web assets together before the
adult app rollout. Deployment runs the backed-up inbox repair with writers stopped.
The five product and measurement questions D1–D5 remain open. The aggregate mobile
checkpoints keep their current positions for unrelated website work.

The website base is `d302d1819d` and the adult app base is `58ebaa2`. Working-tree
SHA-256 prefixes are `BBF31EC134D8` for the scanner, `7942DB0309DD` for the web
inbox controller, and `D444E3D82ADE` for the native inbox controller. The production
assets built and all 880 frontend unit tests passed. Chromium and Firefox each
passed 62 of 63 inbox scenarios. Both retain the D1 failure about hiding a mixed-author
selection. The adult Flutter suite passed 636 tests with three skips. Static
analysis and the Android debug build passed.

Authenticated HTTP checks retrieved all 102 tied messages in each chat type,
walked the mixed direct/group inbox, unread, archive and custom-folder pages, and checked membership on
original-message lookup. Three video range requests fetched the blob once and a
fourth request after access was revoked returned 404. The scanner passed 14 tests
against a disposable replica set. The application compiled and 20 messaging tests
and two notification tests passed. The migration recovered its unambiguous test
records, retained recovery copies, and made no further changes on a second run.
All 103 deployment tests passed.

## Public search and blog discovery — December 4, 2026

The adult app reads the website’s published blog pages and follows the server’s next-page link. It receives the corrected last page and translation visibility on deployment. Its study notifications link to individual studies. Neither native app consumes the public HTML study directory. Xiangqi Kids has no blog reader or professional game catalogue. The search titles, crawler directives, language links, sitemap, homepage image preload and HTML rendered before JavaScript are website features. Neither app needs a native release.

Website base `d302d1819dc5`. SHA-256 prefixes for the reviewed working tree are `d2178397bad6` for the public sitemap, `64c2f70ab636` for page language and canonical decisions, `5d605d0c74c5` for the homepage and `bb00e701df14` for blog pagination. All 44 adult blog and public reading tests, 880 frontend tests, 26 catalogue tests and four deployment readiness tests passed. Deploy the Play server, compiled assets and translations, and the catalogue service together. Both aggregate checkpoints retain their existing positions because this review covers only these changes.

## Janggi correspondence formation choices — December 4, 2026

The website's active-game feed reports which player must choose a formation.
After both choices it follows the board turn. The adult app's correspondence
carousel already filters this feed to games its board can play. Its Turns
notifications now apply the same filter before offering a native game link.
The web round supplies the waiting message when a player taps the board from
a mobile browser. Ship the Play server and compiled web assets together.
Ship the notification change in the next adult app build.

Xiangqi Kids filters Janggi from lobby refreshes and rejects Janggi game
bootstraps. It has a Standard live lobby and no correspondence deck. Its two
variant isolation tests passed. Native Janggi play and formations remain
deferred under MOBILE-VARIANTS and KIDS-VARIANTS. Both aggregate checkpoints
retain their existing positions.

Website base `d302d1819dc5`, active-game JSON SHA-256 prefix `5e779a7b4f62`.
Two signed-in browser sessions verified both formation choices, live updates
to both homepage cards and Blue's first move. A game created before the
change showed the corrected waiting state on reopening. Mouse and touch
checks covered desktop, tablet and phone layouts in light and dark themes.
Adult base `58ebaa2ba201`, notification adapter `75f5d34f13e8` and
mixed-turn notification test `84db9cd703a7`. The adult suite passed 623
tests with three skipped. All 378 Dart files passed formatting. Whole-app
static analysis passed and the Android debug APK built successfully.

## Inbox layout, photo caching and scrolling — December 4, 2026

Web base `d302d1819dc5`, attachment view SHA-256 prefix `5daa51381ade6644`. Adult base `58ebaa2ba201`, media view prefix `b44657e4e886ee13`. Both timelines reserve space for rich messages. The browser revalidates cached photo bytes and reopens loaded thread history. Adult mobile caches thumbnail data, retains message rows as their indices change, and tracks read visibility only for incoming unread messages. Snapshot serialization runs on a background isolate.

The browser regressions hold back metadata and image bytes on first open and reopen at 390, 820 and 1440 pixels in Chromium and Firefox. The 22 focused browser cases passed. The authenticated HTTP fixture verified geometry, 304 reuse and denial after revocation, and all 20 server messaging tests passed with a replica set. Flutter tests covered layout at three widths, a scroll gesture through read rows, upgrading an old cache, photo reuse and revocation. The full Flutter suite passed 623 tests with three skips. Deploy the scanner, Play server and web assets together, then ship the adult app. Kids has no private inbox, so it needs no client changes. Existing reconciliation checkpoints stay in place.

## Sibling variation ordering — December 3, 2026

Dragging a continuation to the insertion line moves its subtree to that boundary. The
analysis board numbers variation arrows from the saved child order. The web
tree fingerprint is `c4137a9dd385a762` (SHA-256 prefix). A desktop preview
test moved the third continuation to the second slot, checked the rendered
arrow badges, and reloaded the draft. Collaborative studies require the web
assets, Play server and patched WebSocket gateway to deploy together.

Adult mobile exposes insertion gaps during a long press in All moves, supports undo, and
numbered variation arrows. Its move-tree fingerprint is `f19a8e85ec095457`.
Ship with the next app build. Xiangqi Kids has no analysis move-tree editor.
Both app checkpoints are unchanged.

The insertion cue ships with the compiled website assets and the next adult app build. Working-tree SHA-256 prefixes are `969afe7331eadf96` for the browser gesture and `df0c0248b03662d7` for the native analysis page. Browser tests covered the first, intermediate, and final slots, arrow numbering, draft reload, and the narrow layout. All 284 web analysis/library tests and 17 native analysis tests passed. Flutter analysis passed.

The web insertion indicator now opens a physical gap in the notation. Preview checks measured row displacement and marker centering, cancelled a drag, and verified the saved order and arrow numbers after a drop. Gesture fingerprint: 78e1c159e2adae52. Ship the built web assets. Adult mobile already provides physical touch insertion gaps in All moves. Kids has no variation editor.

The notation shows the played move, its alternatives, and then its continuation. Interrupted turns put ellipses in the unused cells alongside actual moves. Only sibling alternatives can be sorted. The desktop regression covers forks for both sides and a locked mainline. Deploy web assets (9EBAD9FF0CAAAE20). The adult app uses the same ordering in All moves (9AA246FC9BE52E72) in its next build. Kids has no variation editor. Neither checkpoint advances.

Nested web lines now honor the primary continuation and explicitly forced variations at every level, and a Black reply resumes with its turn prefix after an expanded branch. Verified against the first-turn example in the local preview and with all 286 analysis/library tests. Deploy the built web assets (994FBB20D4C65B9E). Adult All moves already recurses through primaryContinuation and sideVariations and uses individual move tiles. Kids has no variation editor.

The notation list uses a period after the main row number and three literal dots for Black at the start of a variation. Verified the six displayed rows and nested reply in the running preview. Deploy web assets (EE4FCDA75A03A3A2). Adult All moves uses the same prefix in its next build (839C1F117FD6D0B1). Kids has no variation editor.

## Live ChessDB and Pikafish analysis — December 3, 2026

The web analysis board and studies race a ChessDB lookup against the configured
local search. The browser accepts the first usable result and cancels the other
operation. Website working-tree SHA-256 prefixes are `44e7eb830524eaa1` for
the analysis controller and `b358ec50018c3d38` for the ChessDB score decoder.
Preview checks exercised a real opening lookup, a mate fixture, and a completed
depth-10 search aborting a delayed lookup. Deploy the compiled web assets.

Adult mobile runs local Pikafish. Its separate Book tab queries game-opening
statistics and has no ChessDB evaluation toggle. Xiangqi Kids has no equivalent
analysis panel. Both native apps keep their existing behavior and checkpoints.

The repetition check in `cloudBook.ts` (working-tree SHA-256 prefix
`0e401e1d9137e74e`) compares piece placement and side to move along the
selected branch. A preview test played a four-ply horse cycle. At ply three
the repeating book recommendation yielded to Pikafish, and at ply four the
browser skipped the book request. In both searches the WASM engine received
the initial FEN and every move and completed depth 10. This ships in the web
assets with the same mobile dispositions.

## Standalone analysis and replay fixes — December 3, 2026

The website recovers legacy browser tabs into separate drafts, restores replay
edits against current game data, and preserves replay tags and rating preferences.
Adult mobile uses Flutter's analysis controller, file-backed drafts and its own
opening-book client. Links that open the web board receive the fixes on web
deployment. Xiangqi Kids uses the shared gameplay and puzzle endpoints and has
no standalone analysis or Study editor. Neither app needs a native change or
release. The existing variant review queues and checkpoints still apply.

Website base `d302d1819dc5`. Working-tree SHA-256 prefixes are `a8c4adae888e944b`
for draft storage, `8a7b08d7a2430d75` for legacy migration, `21cad88fd3add1ad`
for routes and `9017797856492119` for workspace styling. Browser and service
checks cover draft conflicts, fresh replay scores, both replay URLs, and the
standard and versioned JSON watcher responses. Deploy Play and its compiled
web assets together. The first browser visit imports drafts transactionally
and retains the original local storage for recovery.

## Phase 2 analysis workspace review — December 2, 2026

The browser now restores edited trees, checks draft revisions on write, and keeps
Study reloads, annotations and batch scores attached to their original positions.
The single-column move list, comments and chart share the responsive workspace
styles. The analysis and notation-trainer packages consume the shared engine
and board modules directly.

Adult mobile uses its native analysis controller and file-backed drafts. The
review changed no HTTP payload, Study socket message format, native rules or
engine assets. Xiangqi Kids has gameplay and puzzles but no Study or standalone
analysis editor. Neither app needs a code change or release for this review.
Both reconciliation checkpoints and their outstanding queues remain in place.

Website base `d302d1819dc5`. Working-tree SHA-256 prefixes are `996420965320c107` for
draft storage and `2d4410ab0b12e6b7` for the workspace stylesheet. The production UI
build, frontend lint and formatting checks, and 885 frontend tests passed.
Browser fixtures exercised draft conflicts, clipboard export, remote move
deletion, and light and dark layouts at 390, 900 and 1440 pixels. Deploy the
web assets normally. Route cutover and conversion of existing analysis tabs
belong to Phase 3.

## Manchu Banner dragon artwork — December 2, 2026

Western Chess Symbols, PyChess White Symbols and Paper International Symbols use
the 24 inner paths of the supplied Banner drawing. Each piece aligns the source
rim with its own rim and supplies its own red or black palette. The normal web
asset release delivers all six faces to boards and image exports.

Adult mobile and Xiangqi Kids both bundle the seven Standard roles in these
three sets. Their native game guards exclude Manchu, so this artwork applies
only to website boards. The existing mobile variant deferrals still apply.

Website base `d302d1819dc5`. SHA-256 prefixes for the supplied SVG, extracted
art and generator are `ca0995ca01e7c8bf`, `226967ca36a21bd4` and
`98e0fd341469fceb`. All six faces regenerated byte-for-byte. The black Paper
drawing matched the source pixel-for-pixel at 920 × 920. The production build,
lint and 885 frontend tests passed. Chromium verified all 28 opening pieces
at 390, 820 and 1440 pixels in light and dark.

## Study annotations and analysis move trees — December 2, 2026

Study updates a title by comment ID and preserves its author and current body.
Browser scores, PGN depths, forced variations, Three Kingdoms annotations, Study
scrolling, keyboard interaction and Jieqi replay notation have regression coverage.
Deploy the Study server and frontend assets together. No data migration is required.

Adult mobile's native analysis move list now displays imported inline titles and
its comment editor preserves them across edits. Ship this change with the adult
app. Xiangqi Kids has no native Study or analysis move tree, and its puzzle and
gameplay consumers are unaffected. Both reconciliation checkpoints stay in place.

Website base `d302d1819dc5`, shared renderer SHA-256 prefix `471f8c06f4d1181f`
and tree model `2185513871094093`. Adult app base `58ebaa2ba201`, analysis
model `e47fbeee814d70ce` and analysis page `1df3003ea35b8b50`. The production
assets built, 876 web tests and 29 Study tests passed, and Chromium verified
both themes at 390, 820 and 1280 pixels. Flutter analysis passed and the suite
reported 619 passes and three skips. The Android debug APK built successfully.

## Shared chat title styling — December 2, 2026

Chat identities now use the website's shared `userTitle` renderer, including
professional title colors and BOT styling. Narrow conversation headers retain
titles. This covers the common identity renderer used by contacts, conversation
headers, authors, search, quotes, forwarding and message details.

Adult mobile is **already covered** for shared identity presentation: its inbox
header, contacts, authors and details use `design/components/player_name.dart`,
the same native component as other player surfaces. Its native typography remains
independent; no website CSS port or binary release applies. Xiangqi Kids is
**not applicable** because it has no inbox or Global Chat. Both checkpoints and
unrelated review queues remain unchanged. Deploy the website assets normally;
there is no API, migration or server dependency.

Website base `d302d1819dc526a35838e66d1492acb55b0896ad`; SHA-256 fingerprints:
identity renderer `c600be26eb3dea531a01724f125fe8fa1d80b3a5808a67597382f5aeed6ba5bd`,
conversation CSS `ddc755cb57ce21901cc5de440dbb3de153e46c4cfe59fb1baf913de46630f9b5`.
Chromium verified shared computed title color, weight and visibility in light and
dark at 390, 820 and 1440 pixels. Screenshots are in `artifacts/chat-titles/`.
The production asset build, code/style lint and all 863 frontend tests passed
(the test runner was invoked directly because Windows stores `ui/test` as a
flattened symlink). Changed code was formatted. The repository format check
still flags the unrelated existing `ui/round/src/title.ts`. No native code changed,
so native builds and tests were not run. The reconciliation scanner ran before
and after the change.

## Original learning presentation restored — December 2, 2026

The shared website course restores lichess's map, lesson layout, stage screens,
star awards, retry flow and learning sounds. Jungle content and saved score keys
remain intact. Adult mobile opens the website variant catalogue from player
profiles and receives this course through the browser on web asset deployment;
no native port or binary release applies. Xiangqi Kids has no Jungle course and
accepts Standard Xiangqi only, so this change is not applicable to its native UI.
Both variant deferrals and reconciliation checkpoints remain in place.

Website base `d302d1819dc526a35838e66d1492acb55b0896ad`; exact working-tree
fingerprints, source provenance, test results and deployment disposition are in
the [restoration record](jungle-course-restoration.md). Production assets and
863 UI tests passed. Chromium and Firefox passed 40 course scenarios; eight
authenticated-account cases were skipped without test credentials. The normal
asset release delivers the change, with no migration or new service.

## Group chat profiles and mentions — December 1, 2026

The website opens the standard mini profile from chat authors, avatars and written
mentions in private groups, Global Chat and the homepage preview. Photos inherit
the avatar circle. The website and adult app filter private group members at the
caret. Global Chat suggests recent participants and searches the account directory
after two characters. Adult mobile opens the native profile on an avatar tap.
Xiangqi Kids has no inbox or Global Chat.

Website base `d302d1819dc5`, mention picker SHA-256 prefix `82e3a4274ca679b5`.
Adult mobile base `58ebaa2ba201`, picker `6a67df0e40c3bc54`. Ship the web assets
and the adult app independently. Both consume existing endpoints. This scoped
review leaves the reconciliation checkpoints in place.

The production web build and 862 UI tests passed. Chromium exercised the shared
popup request, circular photo, signed-out preview, private member list, public
lookup and mid-sentence keyboard selection. Two other inbox browser cases failed
on Three Kingdoms board annotations and mixed-author deletion. Flutter analysis
and the native suite passed (617 tests, three skipped), including a rosterless
Global Chat widget regression.

## Manchu+ and Three Kingdoms appearance — December 1, 2026

Both variants now use the website's board and piece settings. Their catalogue
cards link directly to Learn and Xiangqipedia. Adult mobile opens these cards
from player profiles, so it receives the change with the server and web assets.
Native variant gameplay stays deferred. Xiangqi Kids supports Standard Xiangqi
and has neither these boards nor a variant catalogue. Neither app needs a
binary release or a checkpoint advance. Existing global and Jungle preferences
work without a data migration.

Website base `d302d1819dc5`, catalogue view SHA-256 prefix `dcd72bc0e38b`
and appearance resolver `312f76355a48`. The production asset build, 862 UI
tests, 11 server preference tests and the MongoDB variant migration test passed.
Edge verified separate global board and piece changes, Jungle's manual choice,
page reloads, both analysis boards and the two rules links. Screenshots cover
390, 820 and 1440 pixels in light and dark.

## Jungle Chess course teaching review — December 1, 2026

Reviewed all 91 lessons and revised 56 existing strings plus seven new help strings
in English, Simplified Chinese and Vietnamese. Seventy decisions in 43 lessons now
offer a verbal clue before revealing their board answer. Guided examples, verified
positions, lesson order and saved-progress slots are preserved. The shared website
course module owns the help controls; native puzzle hints are unaffected.

Adult mobile's profile opens `/variants#jungle`, whose course link opens this
website course. Those learners receive the revised teaching and help controls on
web release; no Flutter port or binary update is needed. Xiangqi Kids accepts only
Standard Xiangqi in `supportsNativeGame` and has no Jungle course. A native Kids
port is not applicable. Both apps retain their existing checkpoints and variant
deferrals; their unrelated review queues remain open.

Website base `d302d1819dc5`. Working-tree SHA-256 prefixes: foundation `0c1c8273529e`,
killing methods `3a0660c4a746`, tactics `462d1271e040`, endgames `c624412f255d`,
openings `fb696f768169`, shared controller `ff6365dd2ca8`, shared view `6858077fbd64`,
English catalog `944a91701bd2`. Deploy the localized catalogs and web assets
together through the normal release process. No migration or new service applies.
The native course referee, production asset build, 862 UI tests, translation checks
and all 23 browser scenarios in both Chromium and Firefox passed, including
targeted rechecks. Global format checks flagged unrelated existing files. Both mobile consumers were inspected and
the reconciliation scanner was run before and after the change.
[Responsive screenshots](../artifacts/course-pedagogy/screenshots/)

## Rated matchmaking with an open unlimited Three Kingdoms game

Website base `d302d1819d`, GameRepo.scala SHA-256 prefix `2bc7b0e8d5a8`.
The server now checks for a positive initial time or increment when deciding
whether a player's Three Kingdoms game occupies their live matchmaking slot.
The adult app's pools and the Kids rated 15+0 room both send `poolIn` to the
server and receive the fix with the server release. Neither needs a binary update
or a data migration. Both reconciliation checkpoints retain their prior revisions.
The MongoDB-backed GamesInPlayTest covered unlimited, correspondence, initial-time
and increment-only games. A read-only production comparison found two players
incorrectly blocked by the previous query.

## Verified account titles

Website base `d302d1819dc5`, account-title model SHA-256 prefix `bb46dc96679f`.
The account API continues to return an optional title string. Adult mobile passes
that string through its player identity parser, including IGM and IFM. Xiangqi Kids
reads the account ID, username and kid flag and has no professional title reviewer.
Neither app needs a binary update. Existing requests can be reviewed with the new
award selector after the website server release. No database migration or mobile
checkpoint advance is required. TitleAwardTest covers awarding IGM on an existing
GM request and retaining historical verified badges.

## Shared website loading animation — December 1, 2026

The shared web loader now displays Brush and seal on a 4.4-second loop. The
production asset build and 860 UI tests passed. Edge verified the served SVG and
its motion in the local profile menu under both explicit site themes.
[Light menu](../artifacts/logo-motion-study/installed-light.png) ·
[Dark menu](../artifacts/logo-motion-study/installed-dark.png)

The adult app uses native Flutter progress indicators. Xiangqi Kids uses native
indicators and has independent branding. This website change requires only the
normal web asset release. Both mobile checkpoints retain their prior revisions.
Website base `d302d1819dc5`, loading SVG SHA-256 prefix `902b83f91f23`.

## LiXiangQi logo — December 1, 2026

Website base `d302d1819dc5`, canonical SVG SHA-256
`4d7d792ba5e0e5fad3073f37e60b3d5001f7bbb73a78c0b00cd472b1c97923d6`.
Deploy the server templates and public assets together. The logo reaches navigation,
sign-in, loading indicators, the icon font, favicons, notifications and sharing cards.
The adult app ships the new Android and iOS launcher assets and site font in its next
binary. Xiangqi Kids has separate branding by product decision. Both checkpoints
stay at their previously reviewed revisions.

Scala compilation, the production asset build and 860 website UI tests passed.
Edge checked the two supplied paths, theme and hover colors, and responsive
visibility on the running site. [Light navigation](../artifacts/site-logo/navigation-light.png) ·
[Dark navigation](../artifacts/site-logo/navigation-dark.png)

### Browser favicon — December 4, 2026

The website advertises a stable 96 px red seal PNG for browser tabs and search.
Unfocused game tabs alternate with an ivory seal on the player's turn. Both root
icon URLs redirect to their static assets. Deploy the server routes, MIME
configuration, homepage template, round bundle and generated images together.
Google can process the selected artwork after the homepage is recrawled.

Adult mobile uses its packaged launcher icons and native turn notifications.
Xiangqi Kids uses separate launcher artwork and native game screens. Neither app
consumes the browser favicon or tab indicator. Both reconciliation checkpoints
remain at their previously reviewed revisions.

Website base `d302d1819d`, favicon SHA-256 prefix `ac09279431cd`. Scala
compilation, the production frontend build and 32 round tests passed. An Edge
check followed both root redirects and verified all five icon responses against
the generated files, including their MIME types.
[Light and dark display-size preview](../artifacts/site-logo/red-seal-favicon.png)

The subsequent adult launcher update ships in the Android and iOS app binaries,
independently of the website release. Android uses adaptive ivory foreground
paths on cinnabar, a themed monochrome layer and five legacy icon densities.
Android centers the brush arc on the launcher circle. The red gap along its main
sweep ranges from 7.7 to 8.6 dp, and all strokes clear the safe circle by 4.6 dp.
An Android 16 Pixel emulator displayed the installed APK in light and dark
launchers and opened the adult app when its seal was tapped. All 19 iOS catalog
entries were checked for dimensions and opacity. The iOS comparison uses the
catalog artwork with a preview mask; an Xcode/device check is outstanding.
Mobile base `58ebaa2`, Android foreground SHA-256 prefix `360d761aca77`,
iOS master `607bb01df5cd`. Formatting and analysis passed; 620 Flutter tests
passed and three were skipped. Xiangqi Kids keeps its separate launcher brand.
[Android and iOS launcher comparison](../artifacts/site-logo/mobile-red-seal.png)
· [Android alignment before and after](../artifacts/site-logo/android-seal-alignment.png)

## Jungle Chess course, Book Openings — December 1, 2026

Section 5 contains ten lessons on the g-file rat and the lion’s inside route. The deeper opening study added an elephant escape and a counterattack against the inside lion as lesson five in their respective stages. The adult app’s player profile opens the website variant catalogue, where Jungle links to `/learn/jungle`. Its learners receive the updated lessons with the normal website release. Xiangqi Kids filters `jungle-v1` from its Standard-only native game flow and has no Jungle course. Both apps keep their current reconciliation checkpoints. Deploy the localized web assets and the two existing Section 5 score keys. All research runs offline.

Reviewed at website base `d302d1819dc5`, with current curriculum SHA-256 prefix `f453e82622fa` and original opening graph prefix `ee5ff1bb25fa`. The native referee checked all ten lessons. Chromium and Firefox each passed 21 browser tests, including legal click and drag feedback on Jungle and Xiangqi, returning four-score records, and signed-in five-score saves. Both apps retain their existing checkpoints. [Adult profile entry](../../lixiangqi-mobile/lib/features/players/player_profile_page.dart) · [Kids variant isolation](../../lixiangqi-mobile-kids/test/play/variant_isolation_test.dart)

## Jungle Chess course, Endgame Basics — December 1, 2026

Section 4 adds 15 one-animal-per-side lessons to the shared website course at
`/learn/jungle`. The adult Flutter profile opens the website variant catalogue,
so the same course and board reach those learners on website release. Xiangqi
Kids supports Standard Xiangqi and has no Jungle course. Both apps retain their
existing checkpoints. The three additive stage keys use the existing web score
form and collection. Ship the website server, course assets and translations
together. Neither app needs a binary update or a data migration.

Website base `d302d1819dc5`, Section 4 curriculum SHA-256 prefix
`04172f6bae21`. The qualified engine, the exhaustive one-animal solver and the
website referee checked the positions, including both turns of the cat–dog
ending.

## Jungle Chess course, Basic Killing Methods — December 1, 2026

Section 2 follows How to Play in the existing `/learn/jungle` course. It adds
12 exercises and three `jungle:*` score keys. The adult app already opens the
website's variant catalogue from a player's profile. Its Jungle course link
will serve the lessons on website release. Xiangqi Kids supports Standard
Xiangqi and has no Jungle board or course. Both apps keep their existing
checkpoints. This change requires no native build or data migration.

Reviewed against website base `d302d1819dc5` and Section 2 curriculum SHA-256
prefix `492eccaf53dc`. Native and independent search agree on 22 positions.
Chromium and Firefox exercised all 12 lessons, guest progress and signed-in
score persistence. The existing website deployment packages the course assets,
three language editions and server score keys together. Public entry is pending
the Section 00 engine qualification.

## Jungle Chess course, Basic Tactics — December 1, 2026

Section 3 opens from the website course map after Basic Killing Methods and uses
the existing board, translations and `jungle:tactics` scores. The adult app's
profile links to the variant catalogue, which opens the course in a browser.
It receives this content with the website server and asset deployment. Xiangqi
Kids offers Standard Xiangqi and has no Jungle course consumer. Website score
storage already supports these lessons. Neither mobile binary needs a change.

Reviewed against website base `d302d1819dc5` with Section 3 curriculum SHA-256
prefix `79f6257c4d14`. The qualified research engine searched all 21 diagrams.
The website referee checked the bounded claims and replayed 493 search lines.

## Fundamentals of Jungle Chess — December 1, 2026

The Jungle Chess card on `/variants` links **Learn this variant** directly to
the top-level course overview at `/learn/jungle` (and `/variant/jungle` links
there as well). Both `/learn` (_Fundamentals of Xiangqi_) and `/learn/jungle`
(_Fundamentals of Jungle Chess_) render through the shared course module
(`ui/learn/src/course/`), shared `learn` stylesheet, and shared `LearnUi`
course page, including chapters, stage cards, roadmap sections, gold-star
movement arrows, square and multiple-choice steps, and collapsible reference
tools. The adult app opens the website's variant catalogue from its profile,
so learners reach `/learn/jungle` directly in their browser on web deployment.
Native Jungle boards remain deferred under MOBILE-VARIANTS. Xiangqi Kids
restricts its native board to Standard Xiangqi and has no Jungle guide or
course. Both apps keep their existing reconciliation checkpoints. Neither
requires an app-store release.

Reviewed against website base `d302d1819dc5`. Course fixture SHA-256 prefix
`93f1ccf8adeb`, native board projections `e830a61b32fb`, shared lesson
controller `77d568e2574e`, Jungle course definition `3b8300cbf921`, server
course view `c75620842683`, and variant catalogue view `244e55ed98d6`. Native
and independent replay cover all 34 exercises. Browser verification in
Chromium and Firefox covers `/variants` navigation, both seats, gold-star
hints, legal and illegal attempts, completion and course-namespaced progress
(`jungle:*`). The existing beta build packages the routes, translations and UI
assets together. The course requires no database migration.

## Three Kingdoms bot replies and recovery — November 30, 2026

Adult mobile opens Three Kingdoms game links on the website. Those games receive
the corrected KingdomFish reply, host handoff and history recovery when the
website server and browser assets deploy together. Xiangqi Kids offers Standard
play and has no Three Kingdoms board or bot. Neither app requires a native
release. Both reconciliation checkpoints stay in place.

Website base `d302d1819dc5`. Working-tree SHA-256 prefixes are
`82b765fb7966` for the worker, `5abe5f8f66ad` for the round controller and
`688210faa13a` for the game aggregate. The existing packager ships the required
server and hashed assets. Existing games resume from their stored revision.
There is no database migration.

The deployed worker reproduced the empty reply at ply 17 of game
`0g30k6YQ`. In Edge the repaired round advanced the same position through
the preferred host and through the second participant after a failed POST.
The production asset build, 841 UI tests, 68 JVM rules and game-service tests,
and seven distributed-worker tests passed. The full-game comparison matched
12,917 positions across 14 games. [Reproduction and coverage](three-kingdoms.md#bot-turns-and-recovery)

## Inbox photo uploads — November 29, 2026

The shared attachment service admits inbox photo originals up to 10 MiB. It screens and stores a WebP up to 2048 pixels and 4 MiB. The website and adult Flutter inbox read the limits from the same policy, identify failed attachments by filename and retain the caption and other files. The adult app supplies the new messages through its own localization catalogs. Xiangqi Kids has no inbox or attachment composer. Both app checkpoints stay in place.

Website base `d302d1819dc5`. Working-tree SHA-256 prefixes are `b5fbfa539c41` for the attachment controller, `e5d5114221c9` for HTTP errors, `54c79f871c16` for storage, `f70ec2ec41f2` for the scanner and `bb97c8c156f7` for the browser composer. Adult mobile base `58ebaa2ba201`, composer `86baaaf72adf` and HTTP client `07a4daeab1f8`. Verification covers a rotated 48-megapixel JPEG, the 10 MiB boundary, publication of a large PNG, failed-file removal, retry and clipboard file items. Deploy the scanner, website backend and web assets together through the existing release process before distributing the adult app. Existing stored photos require no migration.

The staged HTTP test published a 9,694,947-byte PNG and verified that the recipient downloaded the exact WebP stored in MongoDB. An upload one byte over the photo limit returned HTTP 413. All 13 scanner tests, 20 focused Chromium and Firefox checks, and 834 web UI tests passed. Flutter analysis and the Android arm64 debug build passed. The adult app suite passed 616 tests with three skips. The local scanner tests use fixture antivirus and moderation verdicts. iOS and physical-device verification remain outstanding.

## Inbox sends in Firefox 115 — November 29, 2026

The web inbox now marks messages containing replay boards when it renders them. Game-link previews use that marker to skip those messages without requiring the browser's `:has()` selector. The former selector threw during conversation initialization in Firefox 115 and prevented sending plain text. In a local conversation fixture, Firefox 115 reproduced the exception before the change and sent Chinese text after it. The regression also passed on current Firefox and Chromium, along with inbox receipt, composer, conversation switching and replay-board tests. Website base `d302d1819d`. Working-tree blobs are `03554c7b9355` for message rendering, `9edffe4e8e56` for link previews and `c8b1c19b7d45` for the browser tests.

The adult mobile app renders its inbox in Flutter and submits messages through `InboxRepository.send`. Xiangqi Kids has no inbox. Both app checkpoints stay in place. Release the updated website assets through the existing deployment process. No backend, database or mobile release is required.

## Rematch seat ownership — November 29, 2026

Three Kingdoms uses the same estimated Elo system as Jungle Chess and Manchu+. Its three-player Rematch button creates a fresh challenge for the other participants. GameMaker assigns accepted human seats directly from account IDs. The room regression (test blob `58a383cdd5c9`) clicks Rematch after two resignations and checks both invited accounts and the original correspondence time control. All six room tests and 29 targeted server tests passed. The adult app opens Three Kingdoms game links on the website. Kids supports native Standard play. This additional coverage requires no production or mobile release.

The server preserves each account when creating rematch seats, including in Jungle Chess and Manchu+, which have no rank snapshots. Web redirects and the mobile play API resolve the returning player's seat from the same game data. The adult app opens Jungle on the website. Both the adult app and Xiangqi Kids use the mobile play API for native Standard rematches. Deploy the server through the existing release process. Neither app needs a binary update or checkpoint advance.

Website base `d302d1819d`. Working-tree blobs are `cda54ac59aee` for Rematcher, `447e932040a5` for Pov, and `905d07564a1a` for MobilePlay. All 30 round tests passed, including checks of the stored account and seat IDs, redirects for both players, and guest cookies.

## Homepage translations — November 29, 2026

Website preload blob `b7443f87fd50` renders the rated-play heading from the same localized string as the hydrated lobby. Other changes cover website variant labels, support links, and leaderboard help. Both mobile apps render independent native home screens and do not consume these website views or XML catalogs. No API, ranking rule, native release, or checkpoint change is involved. The web translation build and generated Scala key check passed. Deploy the server catalogs and browser assets together.

## Homepage global chat — November 29, 2026

Homepage view blob `c07eee241e41` loads the translation catalogs used by the embedded inbox. Verified the homepage declares every catalog declared by the inbox page. The adult app renders its native inbox with Flutter localizations. Kids has no public global chat. Deploy the website view through the existing release process. Neither app requires a release or checkpoint update.

## Puzzle Themes split Elo, win-rate rings and collapsible categories — November 28, 2026

Website base `d302d1819d` adds puzzle-level Checkmate (`puzzleMate`) vs Tactic (`puzzleTactic`) Elo ratings and daily histories alongside Overall (`puzzle`), precomputed per-theme/subcategory/section win rates in `puzzle2_user_stats`, a framed 3-line puzzle performance chart with clickable soloing legend on `/training/themes` and `/@/:username`, Opening-Trainer-style win-rate percentage + progress rings on major categories, subcategories and cards (moving web `Learn` to card header lower-right), and collapsible major categories and subcategories. Key working-tree SHA-256 prefixes: `be8697c85c17` (`PuzzleStatsApi.scala`), `a4f273f44f3a` (`PuzzleStatsMigration.scala`), `bf1e732fc4a3` (`PuzzleFinisher.scala`), `177d67aeb0a3` (`PuzzleUi.scala`), `82c71e9e17a2` (`chart.history.ts`), `ffd34a80252d` (`_themes.scss`), `1f36c50070e9` (`20261128_puzzle_stats_v1.sh`).

Adult mobile (`lixiangqi-mobile`) ports all four features natively: framed 3-line puzzle performance chart with tappable soloing legend on Puzzle Themes and player profiles (`ac13f997532b`, `705895def067`), single authenticated `/training/themes` personal fetch with page-level lifecycle (`ed3810a105f0`, `974f1f56792a`), Opening-Trainer-style win-rate rings on cards, subcategories and major sections, collapsible major sections and subcategories, structured `"sections"` parsing with backward-compatible `"themes"` fallback (`0865d944e177`, `0c28e396c5e7`), and 8-locale ARB updates. Verification passed: Scala `scalafmtCheckAll`, `puzzle/test` (95 tests), `history/test` and `-Depoll=true stage`; web `oxfmt --check`, `oxlint`, `stylelint`, `i18n-file-gen --check`, `trans-lint` (0 errors), production asset build, 826/826 UI tests, light/dark Edge visual checks at 1280/768/390 px; deployment migration tests (5/5); and adult mobile `dart format`, `flutter analyze --fatal-infos`, CJK light/dark UI captures and full `flutter test` (614 passed, 3 existing skips).

Xiangqi Kids (`lixiangqi-mobile-kids`) has no native counterpart: it keeps its child-focused garden/journey-map puzzle flow and reads unauthenticated `/training/themes` (`"themes"` preserved verbatim) and `/api/puzzle/batch` (contract preserved). No Kids code edit, migration or app release applies. Deploy the website backend, assets and `20261128_puzzle_stats_v1.sh` backfill migration (wired into `push-local-live.ps1` under the writer gate) before releasing the updated adult mobile app. Neither mobile repository's broad `websiteCommit` checkpoint was advanced.

## BanqiFish crowded openings and four-piece clock play — November 27, 2026

Website base `d302d1819d`, qualified WASM SHA-256 prefix `5bd897cb152a` and worker `4b9a8c019b89`. The adult app opens the website's Banqi route in its in-app browser and receives this search update on web deployment. Xiangqi Kids supports native Standard Xiangqi and has no Banqi consumer. The existing deployment packages both browser assets. The website bundle and worker use a new private startup message carrying a compiled module. Deploy the hashed UI, worker and WASM together. The referee and public position histories keep their existing contracts, and both mobile checkpoints stay in place. Verified the paired arena, endgame oracle, distributed workers and local browser analysis including restricted roots and cancellation. [Qualification](../external/banqifish/bench/clock-and-opening.json)

## BanqiFish level-10 redesign — November 27, 2026

Website base `d302d1819d` replaces the BanqiFish engine and its matching
worker. The qualified working-tree SHA-256 prefixes are `8c60e0a249a3`
(WASM) and `2439c1321998` (worker). Level 10 scored 57.94% over 768
seat-swapped deals against the former level 10. Browser coverage includes
one and four analysis threads, restricted roots and cancellation. The arena
verified public legality and both search workers run locally in the browser.

The adult app's `_openBanqi` opens the website's `/?variant=banqi` route,
so the adult app receives the upgrade with the web asset deployment. Kids'
`supportsNativeGame` accepts Standard Xiangqi and excludes Banqi. Both app
checkpoints stay in place. The existing deployment already publishes the
worker and WASM together. No migration or app-store release is required.

## Opening Trainer — November 27, 2026

The website and adult mobile app both expose Learn → Opening Trainer. Each uses its own board and presentation. One site account holds the repertoire, review history and current exercise across clients. The adult binary consumes the website trainer API and the new first-party mobile token scope. Ship the updated explorer, website and assets before the adult binary. The existing Master Games Database supplies all reference moves.

Website base `d302d1819d`. Working-tree SHA-256 prefixes are `3cdab9c074132003` for the workflow, `c096e0b8f5041a0c` for its view contract, `322abc29ea747a1b` for the opening catalog and `8ce7a139d8786fc6` for the web client. Adult mobile base `58ebaa2`, native page `3e5d4d5c58cc3c0c`, API repository `6e56f89f218633d0`. Verification exercises the two Learn entries, real master moves, account adoption and cross-client review, and native portrait and landscape board input. [Implementation and screenshots](opening-trainer/README.md)

Xiangqi Kids has a separate garden puzzle progression and an intentionally empty Learn tab. This adult repertoire feature has no Kids counterpart. Both broad checkpoints still cover their previously reviewed changes.

The translation follow-up adds 200 trainer messages in each Chinese script, Vietnamese, Spanish, both Portuguese regions, and German. The adult app translates its Learn entry, trainer controls, and board accessibility labels and requests trainer prompts in its own language. Deploy the website catalog before releasing the adult binary. Website base `d302d1819d`, catalog SHA-256 prefix `94a57132a9f2b780` (all seven XML files in filename order), trainer controller `f8c3234b0a71964e`. Adult base `58ebaa2ba2`, ARB files `b2b192811f456322` (filename order), native page `89742b2ce8bf727b`. No checkpoint advance. Xiangqi Kids has no trainer client and does not consume these catalogs.

Candidate hover previews use the website board’s forward and backward transitions. The adult trainer uses the existing Master Openings outcome widget. Both clients render structured counts from the website trainer API. Website base `d302d1819d`, trainer view SHA-256 prefix `d074f94cee4fa341`, web client `d1f8ff02edc9bf1c`, shared outcome renderer `ee2e91f10eb662d0`. Adult base `58ebaa2ba2`, trainer page `f0bd380947fb68d6`. Deploy the website first. Verification covers sequential hover, commit after preview, and outcome bars at desktop and phone widths on web and native. Kids consumes neither the trainer nor the master opening book. No checkpoint advance.

The trainer home groups the two opening sides, daily tasks and recent games into cards. Both general icons follow the player’s current piece set on web and adult mobile. Web controller fingerprint `0e9cb07a774b65e6`, mobile page `55c4276e369174bb`. Verification covers switching piece sets, repertoire navigation and Flutter layout. Release the shared localized headings with the web assets. Xiangqi Kids has no repertoire trainer.

The folder organizer groups repertoires under fixed Red and Black sections on web and adult mobile. Existing repertoires use the default folder for their side. Folder membership and disclosure persist in the workbook and follow guest adoption. Model fingerprint `ad2e5cda41961bbf`. Browser coverage exercises creation, moving and reload. Flutter checks cover the native folder layout. Ship the server before the adult app. Xiangqi Kids has no repertoire library.

The panel redesign uses the same board throughout the trainer and the same localized section order on both clients. Coverage rings, mastery bars, streaks and due counts use the shared view contract. Website base `d302d1819d`, workflow SHA-256 prefix `77ea064ae714b1db`, view `52022ba69b2ebf98`, web controller `93a05b393322dc1e`, panel `983e0964b57766c5`. Adult base `58ebaa2`, native page `14a3fa3cf32d0f4c`, panel `5b094d8b94927c24`. Verification covers browser onboarding and saved repertoires, schedule counters, master-game playback, phone and landscape Flutter rendering, and an Android debug build. Release the server and web assets before the adult binary. Existing workbooks read the new optional session fields with defaults. Xiangqi Kids has no repertoire or Master Openings feature. Both reconciliation checkpoints stay in place.

## AB JChess 2 — November 27, 2026

Website base `d302d1819d` uses upstream source `26ed809bed76` and the
November 27 release network (SHA-256 prefix `26f4fc895f20`) for Jieqi
analysis. The release tag itself still contains the October engine source.
The rebuilt WASM matched the release executable's 38,074-node benchmark
and passed the repeatability, restricted-move and browser loading tests.
Adult mobile opens Jieqi on the website and receives the engine with the
web deployment. Xiangqi Kids supports Standard gameplay and has no Jieqi
engine. Neither native app requires a change or checkpoint advance.

## Jieqi capture tray spacing — November 26, 2026

The shared web tray uses the bottom tray’s existing board-facing gap for both
sets of capture outlines. This applies to games, analysis, replay viewers and
mini boards. Adult mobile opens Jieqi on the website and receives the fix when
the matching web assets ship. Xiangqi Kids supports Standard gameplay and has
no Jieqi capture tray. No native change, checkpoint advance or migration applies.

Website base `d302d1819d`. Working-tree SHA-256 prefixes are `e7f6fa192499`
for the shared styles and `aadfde731756` for the tray renderer. The production
asset build, UI suite and targeted lint and formatting checks passed. Local Edge
previews using the built styles and an embedded replay measured both gaps at
390, 820 and 1294 pixels in light and dark themes. The gaps matched within
0.02 CSS pixels in each preview, with clearance above the top count badge.

## Homepage More Variants and gallery layout — November 26, 2026

The website restores the illustrated More Variants homepage card and makes
`/variants` the Other Variants gallery. Adult mobile opens the website for
variant statistics links. Their Manchu+, Three Kingdoms and Jungle card
destinations remain available, so no app change applies. Xiangqi Kids has no
variant gallery and needs no update. Both mobile checkpoints stay in place.

Website base `d302d1819d`. Working-tree SHA-256 prefixes are `4d015180526c`
for the homepage view, `24711e7a6bf1` for the gallery view, `08059cc7b115`
and `3d06365b2eca` for their styles, and `617f3bfc3ae4` for the English
translation source. The production asset build, 826 UI tests, stylesheet
checks and light and dark Edge previews at 390, 1007 and 1440 pixels passed.
The previews used saved page HTML and the rebuilt stylesheets. Deploy the
compiled website with its matching assets. No data migration or app release
is needed.

## Approved variant annotations — November 25, 2026

Other Variants uses an uncircled list symbol; individual variants retain their
circled Chinese symbols. Profile details expand beneath the identity, photographs
use the existing public picture contract, and charts reveal in 300 ms with reduced
motion support. Highest Bot Level displays the level beaten over the variant's
maximum. Estimated Elo help omits the rejected FIDE/cross-game sentence. Adult
mobile implements the corresponding existing profile and leaderboard behavior in
its native interface, including the subordinate estimates section. The latest
leaderboard information button sits beside Other Variants; its dedicated help
replaces the Estimated Elo footnote. Puzzle Themes reuses the native profile
chart for signed-in users, with private history isolated from the cached public
catalogue and cleared on sign-out.

Homepage rated actions create cancellable public offers using the shared ranked
clock and matching rules. Adult public-lobby rows understand `rankTrack`; its
existing rated friend challenge already chooses the server's canonical settings
and passed ten focused tests. Kids uses the Standard matching service and needs
no copy of the web controls. The full adult suite passed 598 tests with two existing skips;
28 Kids gameplay/isolation checks passed.

The shared web picker has readable selection colors, an adaptive thumbnail
dialog, and correct nested-popover dismissal. Gallery cards use action icons,
compact personal statistics and board/piece thumbnail strips. The homepage uses
a More Variants text link. Top navigation Donate, duplicate game-history tabs,
the analysis introduction card and the Computer TV navigation entry are removed.
Banqi layouts size the board together with its capture rails, removing the
duplicate shrink and viewport cap. Jieqi sizing includes both capture rows and
restores their original capture order and spacing while retaining outlines.
Collapsed gallery cards share a centered preview frame and equal heights.
These web layouts have no native counterpart:
adult Banqi/Jieqi boards and analysis remain deferred, and Kids has neither those
variants nor adult gallery/profile/TV navigation. Native Standard board geometry
and artwork are unchanged. Kids has a garden/map puzzle progression rather than
the adult profile chart or Puzzle Themes page, so its interface stays unchanged.
Both apps inherit web-destination improvements.

The homepage removes Puzzle of the Day and Updates cards and places Global Chat
below the leaderboard, including when the right rail stacks. This is website
layout only: adult native home navigation has no corresponding community rails,
and its separate Updates and inbox destinations retain their contracts. Kids
retains its garden and child navigation without adult community cards.

Exact file fingerprints, checks and deployment dependencies are recorded in
[the task receipt](VARIANT_PRODUCT_RECONCILIATION.json) and
[verification record](VARIANT_PRODUCT_VERIFICATION.md). Deploy the website server
and matching assets together, then the adult app update. No additional migration
or Kids binary is needed for these annotations. Broad checkpoints and unrelated
pending reviews remain unchanged. The explicitly requested local preview stays
available for annotations; other task-owned verification services are stopped.

## Variant product and profiles — November 25, 2026

The approved [variant plan](VARIANT_PRODUCT_PLAN.md) replaces Manchu+ and Three
Kingdoms ranks with independent pooled Estimated Elo accounts and personal game
statistics. The website retains four main live/correspondence tracks. Profiles
use six rail selectors and one combined chart per main game. The gallery, setup,
analysis and TV use the new catalogue policy and shared appearance infrastructure.

**Adult mobile: implemented.** Existing native profiles and leaderboards consume
the new histories, estimates, statistics and rating-visibility contract. Six
profile choices, six date ranges, a live/correspondence overlay and the information
dialog preserve the native interface. Variant destinations open the web gallery.
Native variant boards, bots and analysis remain explicitly deferred.

**Xiangqi Kids: no UI change applies.** Kids has no public profile, leaderboard,
community inbox, studies, correspondence lobby or analysis screen. Twenty-eight
Standard-only gameplay and variant-isolation tests passed. Its existing bots,
puzzles, account and appearance consumers retain their current contracts.

Deploy the migrated website server and matching assets before the adult release.
The migration uses the deployment writer gate and verified recoverable backups;
see [recovery instructions](../tools/data_migration/20261125_variant_product.md).
No Kids binary release is needed. [Exact task fingerprints and app receipts](VARIANT_PRODUCT_RECONCILIATION.json)
preserve both broad checkpoints and unrelated pending reviews.

The website owns shared game semantics, API contracts, engine release pins and original
board artwork. Each Flutter app owns its navigation, responsive layout and product scope.
Reconciliation means preserving the applicable behavior, not reproducing web screens.

## Homepage games in play

The lobby counts each started, hosted realtime game across all variants. A
correspondence or unlimited game contributes while a participant has the player
board open. For Three Kingdoms, the seat must still be active. TV, spectator
streams and lobby previews contribute no attendance. Connected guest Three
Kingdoms computer boards use their browser-local game ID until play ends.

LiXiangQi Mobile opens the participant NDJSON stream for Standard realtime,
correspondence and unlimited play. Xiangqi Kids uses the same participant
stream for its Standard games and has no correspondence lobby. Both inherit
the server fix. Neither native interface displays this homepage statistic.
Deploy the website, round assets, socket gateway and additive MongoDB indexes
together. Neither app needs a release or a checkpoint advance.

Reviewed website base `0b80c22905`, native query blob `7fd8af4f79`, Three
Kingdoms repository blob `a3c3380b00` and combined gateway patch `fb8d3b7750`.
The server and gateway stage builds, production assets, 803 UI tests and 39
gateway tests passed. Server regressions exercised stream teardown, snapshot
parsing, game lifecycles, time controls and seat elimination against MongoDB.
On the staged homepage, one realtime game and one idle correspondence game
showed **1**. Opening TV and a spectator board kept it at **1**. Opening two
player tabs raised it to **2** until the last player tab closed. Opening the
native mobile player stream raised it to **2** again. Overlapping the stream
with a player tab and closing both returned the counter to **1**.

## Leaderboard online population

Websocket patch blob `ecc1f58d10` supplies the homepage total, registered account
count and up to 50 account IDs from the same presence snapshot. The website
renders the registered total and the anonymous remainder. Adult mobile reads
the localized breakdown from the leaderboard on load and refresh. Kids has no
community leaderboard and continues to contribute its existing socket presence.
Deploy the website and websocket service together. The adult app update can
follow. Gateway presence, server snapshot parsing and native leaderboard tests
cover this change. No data migration or reconciliation checkpoint advance.

## Windows deployment preflight

Gateway preparation helper blob `f11c0aec26` passes Git's reverse-check option
as a single argument in Windows PowerShell 5.1. The open-input regression test
covers a fresh checkout, an already applied patch and an upgrade. The interactive
deployment command passed preflight. This local build-tool fix needs no server
migration or mobile release. Neither LiXiangQi Mobile nor Xiangqi Kids runs the
Windows helper or receives a protocol change from this fix.

## Website account menu picture

Header blob `f001a97ba5` uses the signed-in account's existing picture URL.
The adult and Kids apps have independent native navigation and do not render
this header. The change requires only the website server and stylesheets.
The Sass build passed. Browser component checks covered the picture and icon
fallback at 390, 820 and 1280 pixels in light and dark themes.

## Challenge creation and rematches

Website base `0b80c22905`, rematch maker blob `7ab6f7adfd`, variant contract
blob `32500a65e2`. Friend challenges, rematches, lobby offers, API defaults
and ranked-room re-entry are covered in the [variant audit](CHALLENGE_VARIANT_AUDIT.md).
Deploy the website server and assets together. No data migration is required.

LiXiangQi Mobile sends Standard friend challenges through the shared server
and checks the board and rules when reading an invitation. Its challenge and
supported-game suites passed all 12 tests. Xiangqi Kids offers the Standard
rated room and has no player invitation flow. Its 16 rated-room tests passed.
Both apps use native navigation for finding another opponent. These changes
require no Flutter release. The deferred native variant work and both review
checkpoints retain their existing disposition.

The lobby pavilion, correspondence bamboo slips and player-challenge jiàn use
website SVG blobs `af9f794142`, `68bf0eeda5` and `5da2b61b29` respectively
(working tree based on `b2fd2f7fe1`). Adult mobile uses the same jiàn artwork
in its player-profile challenge button. Its play screen uses text controls for
lobby, correspondence and challenges. Xiangqi Kids' garden and rated room have
no equivalent challenge button or offer tabs. The web build and all 793 UI
tests passed. Browser captures cover both themes at 390, 900 and 1480 pixels,
and the native profile widget capture verifies the jiàn. Deploy the web server
and assets together. The adult app can ship independently.

## Three Kingdoms public correspondence

The web lobby controller (blob `60ad7a784a46`) keeps public posts and partial joins in the correspondence tab. All viewers see the listing, the creator can cancel, and only the final join opens the game. Pending carousel cards and existing participant links lead back to that lobby. Verified with creator, joining player and final player browser sessions, a signed-out read of the production listing, the production asset build, 79 lobby and Three Kingdoms tests, and the server compile. Deploy the website server and assets together. Adult Mobile and Xiangqi Kids do not use this web flow and native variants remain deferred in both.

Carousel card blob `ed8b41b2413a` uses the Three Kingdoms miniature board for pending and active games. Browser previews at 390, 900 and 1280 pixels verified the opening board and all 48 pieces. This website carousel change has no native counterpart in Adult Mobile or Xiangqi Kids. Deploy the lobby page and assets together.

Website base `b2fd2f7fe1`, challenge implementation blob `209273a83cfa`. Adult Mobile and Xiangqi Kids continue to use their existing lobby contracts. Public Three Kingdoms offers use a separate endpoint and require the deferred native three-player board in either app. The existing MOBILE-VARIANTS and KIDS-VARIANTS decisions cover these offers. Neither checkpoint advances. The website requires matching lobby assets, server routes and the pending-offer index in the existing Three Kingdoms deployment migration. Verification covers the one- and two-seat setup, pending and started seat transitions, participant visibility, public listing clicks and the displayed bot level.

## Products and receipts

### Homepage games played today

The web counter counts games created in the preceding 24 hours on each one-minute
cache refresh. Game and Three Kingdoms cache blobs are `209ae96787` and
`4b2ee243f7`. Reviewed both count queries and checked the diff for whitespace.
Neither LiXiangQi Mobile nor Xiangqi Kids consumes the homepage statistic in
its native UI. Only the website server needs deployment.

### Homepage variant shortcuts

The web homepage groups its variant rows and links to the existing rated rooms,
bot and friend setups, analysis boards and variant directory. The variant-name
menus retain rules, game history and live player counts. Website base
`0b80c22905`, view blob `9317b98426`, stylesheet blob `628a048051`.
The gateway (patch blob `d4d9baebfd`) counts distinct people per variant
across rated, bot and friend activities. Rated matchmaking and active rated
games share the same mode counter, including the Three Kingdoms pool without
an opening clock phase. Rated friend invitations retain their friend activity.
Deploy the patched gateway, website server, translations and web assets together.

LiXiangQi Mobile owns a native Standard play screen with deferred variant
entries. Xiangqi Kids has a Standard-only garden and rated room. Neither app
renders these rows or needs an API or artwork update. Both existing variant
deferrals and review checkpoints still apply.

The Scala build and stage, production assets and all 797 UI tests passed.
Edge verified both themes at 320, 390, 900 and 1480 pixels, including 44-pixel
phone controls. Browser checks exercised the four variant menus, bot and friend
setups, guest rated redirects and the directory link. All 35 gateway tests
passed, including coverage of multi-tab overlap, activity changes and disconnects
for all four variants. Browser checks with sample counter snapshots verified the
mode breakdowns, zero updates, an 8 px gap between adjacent cards in both themes,
and counter alignment beneath wrapped names.

### Chat notification sounds

Reviewed website base `51a15034ab`. Working-tree SHA-256 prefixes are
`31b47d327003` for sound playback and `cfeb4e5574b4` for the Sound settings
panel. The browser preference mutes the shared incoming-chat cue, including
tournament chat, independently of board sounds. The setting defaults to on.

- **LiXiangQi Mobile (not applicable).** Native chat does not play the web
  chat cue. Native board audio has no separate Voice Sound Effects setting.
- **Xiangqi Kids (not applicable).** Its board audio has no chat cue or
  separate Voice Sound Effects setting.

The production asset build and UI test suite passed, including the chat
mute regression test. Deploy the website translations and web assets
together. Neither app needs a release or a checkpoint change.

### Global Chat registration welcomes

Reviewed website base `b2fd2f7fe1`. Working-tree SHA-256 prefixes are
`b898093512b8` for the global chat writer and `260a330b96c6` for the web
announcement row. Successful account creation queues a public welcome entry
for eligible adult accounts. The server publishes the optional `welcomeUser`
field with existing global chat history, preview and live updates.

- **LiXiangQi Mobile** renders the announcement in its existing Global Chat
  using its shared player profile widget. Cached messages preserve the field.
  Deploy the website backend to start sending greetings. Older app builds
  can display the plain-text message.
- **Xiangqi Kids** has no public inbox or Global Chat. The website excludes
  registrations from the Kids app from the public announcement.

The chat asset build and 795 UI tests passed. Browser fixtures cover
signed-in and signed-out chat at 390, 900 and 1440 pixels across light and
dark themes. The adult Flutter suite passed with two skips, and a focused
widget test captured the welcome entry in the native inbox. Analysis reported
three existing informational findings outside the inbox. Both apps retain
their existing reconciliation checkpoints.

### Three Kingdoms friend challenges

Reviewed website base `b2fd2f7fe1a21e529675b4b2fe3d056d4feeea46`. Working-tree SHA-256 prefixes
are `3f9d30ec0124` for the shared lobby modal and `8428ecb87c3a` for the
Three Kingdoms clock. The web challenge creator and round now share real-time,
correspondence and unlimited settings. The invitation retains the creator's
requested side and supports a bot as the third player.

- **LiXiangQi Mobile (not applicable).** No native Three Kingdoms challenge,
  round or clock consumes the changed API. The inbox recognizes Three Kingdoms
  links and continues to open the website for unsupported boards.
- **Xiangqi Kids (not applicable).** Its native gameplay is Standard-only and
  does not consume the Three Kingdoms challenge or round APIs.

Both native variant projects remain deferred. No checkpoints advanced. The
existing website deployment builds the shared rules bundle and packages the
server and web assets together. Existing clock and invitation records read the
new optional fields without a data migration. No mobile release is needed.
The production asset build, Scala compile, scoped clock and invitation tests,
and all 795 UI tests passed. Chromium fixtures exercised the modal at 390, 900
and 1440 pixels and verified correspondence in the invitation and round.

### Open game indicators

Reviewed website base `1ab0406b31882ea4444879ef1f068dcc10ba440a`.
Working-tree SHA-256 prefixes are `94b1445dc5fc` for the lobby controller,
`a78470d69dc4` for the lobby socket, `7d2cb65bb2c4` for the tab view,
and `eb39063d017e` for its stylesheet.

- **LiXiangQi Mobile (ported).** The native Play screen shows a dot on each
  offer tab with an open game from another player. Its existing lobby
  subscription and filtered offer lists supply the state. The Play screen
  SHA-256 prefix is `5cc5be292d14`. Flutter analysis and the full suite
  passed with 566 tests and two skips. The widget test covers offers arriving
  and leaving in the app's dark theme.
- **Xiangqi Kids (not applicable).** Its online Play flow exposes a rated
  matchmaking room and has no public Lobby or Correspondence offer tabs.

The production web asset build and all 793 UI tests passed. Chromium verified
both themes at 390, 900, and 1480 pixels with simulated lobby events and seeks.
Ship the web translation and browser assets together. The native update can
ship independently because it uses the existing API. Neither app's
reconciliation checkpoint advanced.

The janggi editorial article (`nZliOV3S`) has English, Simplified Chinese and
Vietnamese editions with two static diagrams. The localized FAQ links to the
article and PyChess. Reviewed website base `1ab0406b31882ea4444879ef1f068dcc10ba440a`,
with SHA-256 prefixes `d1cd1d287062` for `modules/web/src/main/ui/FaqUi.scala`
and `26d8ee281753` for `translation/source/faq.xml`.

- **LiXiangQi Mobile (server inherited).** `BlogRepository` consumes the existing
  published article/display contract, including edition URLs, paragraphs and
  static images. All 22 blog and edition tests passed. This content introduces no
  native gameplay or rules changes. The website FAQ has no native duplicated
  question list to update.
- **Xiangqi Kids (not applicable).** Its product has no blog reader, community
  article feed or FAQ content consumer. Its Standard gameplay is unaffected.

The article is published through the existing content system. The FAQ requires
the next website backend/translation deployment; neither app needs a release.
Scala formatting and compilation, generated translation checks and XML
validation passed. The broad frontend checks found existing inbox stylesheet and
TypeScript formatting issues outside this change. Both apps' review checkpoints
and deferred variant decisions remain unchanged. No physical-device or iOS check
was performed for this content-only update.

Tournament opening deadlines and the final board were reviewed against website
base `1ab0406b31`. The round server judges each move at receipt, and the web board
restores the last accepted position when a result arrives. Clock history uses
the saved bank balance when a per-move limit expires. Working-tree SHA-256
prefixes are `67edd150d443` for TimedMove, `7e2f1ba5d7ae` for the round
controller and `9c46ca1916ae` for clock history.

LiXiangQi Mobile and Xiangqi Kids both use the server result for online games.
Both now check the opening deadline, active bank and per-move limit before
sending, and both restore an unaccepted move when a result arrives on the same
ply. The native result screens identify a missed first move alongside the
winner. Their play controller SHA-256 prefixes are `a7df65bf5e51` and
`1442c6c097fe`, respectively. Flutter analysis, both full test suites and both
Android debug builds passed. Verification covered 94 server tests, the Scala
application compile, the production web build and all 793 UI tests. The opening
cannon regression passed in Chromium, Firefox and WebKit. iOS builds and
physical-device gameplay remain unverified. Deploy the server and web assets
together and release both apps. Existing games use the same storage format.

The shared web renderer reveals each board after its board artwork, pieces, backs,
shadows and coordinates are ready. Appearance changes keep the previous complete
theme visible during loading. Website base `1ab0406b31`, working-tree SHA-256
prefixes `3c060e46b5dd` (appearance loader) and `a74a0d6f4eac` (board CSS).
Delayed-image browser checks cover Standard, Mini, Jieqi, Manchu+ and Three
Kingdoms on refresh and scroll in Chromium, Firefox and WebKit. Chromium also
recorded compositor frames. The production asset build and web UI suite passed.

LiXiangQi Mobile and Xiangqi Kids now reveal their entire shared Flutter board
after the selected artwork and pieces are ready. This covers the existing native
Standard boards, including bots and puzzles in both products. The respective
board widget SHA-256 prefixes are `22704bb83582` and `2c8e1b580b95`. Both apps
passed Flutter analysis, their full test suites including first-paint checks, and
Android debug builds. iOS builds and physical-device testing remain unverified.
Deploy the rebuilt website assets and release each Flutter app to deliver its fix.
This scoped review leaves the existing variant decisions and review checkpoints in place.

The server-rendered homepage rated Xiangqi card displays `15 min` on first paint
(`preload.scala` blob `215f4fcd7e`). LiXiangQi Mobile's home card and Xiangqi Kids'
rated room use native localized descriptions, so this web markup fix is inapplicable
to both apps. Scala formatting and compilation passed. Deploy the rebuilt website
backend. Neither app requires a release.

Jieqi players can resize throughout a game unless they selected Never (round
board blob `6bccd673b5`). Rectangular grips use the artwork corner (renderer
`977bc59226`, styles `522ee1475d`). The shared grip (`0083b38663`) sits 4px
farther inside the rectangular corner along its bisector. Three Kingdoms draws
the strokes 6px closer to the wood while keeping the hit area outside the hexagon
(graph renderer `9a5d1cc025`, styles `1e5118a97d`). Edge verified the move-14
Jieqi player position, Standard, Mini Xiangqi, Manchu+ and all three hexagon
perspectives, including an occupied corner with coordinates on and off. The checks covered
390, 900 and 1440 pixels. The production asset build and all 796 UI tests passed.
Deploy rebuilt web scripts and styles together. LiXiangQi Mobile and Xiangqi Kids
size their native boards through Flutter layout and have no web resize grip.

Three Kingdoms friend challenges support a second human or a level 1–5 bot, and
computer setup aligns the kingdom selector with the clock controls (website
`1ab0406b31`, working-tree blobs `f79e385b19` for lobby setup, `a065ea75a60`
for invitations, and `5a161a34d8` for setup styles). LiXiangQi Mobile and
Xiangqi Kids filter game feeds to their supported variants and have no native
Three Kingdoms invitation or computer setup. Both changes are inapplicable under
the existing variant deferral. The Three Kingdoms Scala suite, all 793 web UI
tests, production asset build, and Edge spacing checks at 320, 768, and 1280
pixels passed. Deploy the website backend and web assets together. Existing
invitations require no migration, and neither app needs a release.

Blog article mentions omit presence dots and vertically center patron wings (website
`1ab0406b31`, working-tree blobs `20f0a71967` for the blog stylesheet,
`41c5b2dcaa` for the blog opt-in, and `4249fda1e5` for profile expansion).
LiXiangQi Mobile renders article links through Flutter's native markup component
without the website's profile expansion. Xiangqi Kids has no blog reader. The
change is inapplicable to both apps. The profile-link tests and production asset
build passed. Deploy the rebuilt website JavaScript and CSS.

Three Kingdoms TV game cards place players beside their board sides using the homepage
widget's layout (website `1ab0406b31`, working-tree blobs `9a124a3998` for the
Scala view and `83fdc2eba9` for the shared stylesheet). This is inapplicable to
LiXiangQi Mobile and Xiangqi Kids because their native game feeds exclude Three Kingdoms
and they do not render the website cards. Scala formatting and compilation, the
production asset build, all 791 UI tests, and Edge layout checks at 320, 768, and
1280 pixels passed. Deploy the website server and rebuilt assets together.

Chat board previews (MsgBoards.scala blob `7c478b485a`) now carry optional title
and source text. Adult mobile preserves these fields in its inbox cache and opens
supported replays full screen at the selected move. Its existing variant scope
continues to apply. Xiangqi Kids has no messaging inbox. Verification included
Chromium and Firefox replay tests, the Flutter full-screen widget regression,
static analysis and the full Flutter suite. Deploy the web assets and backend
together and release the adult app. Existing messages require no migration.

The website Lobby and Correspondence offer tables show each variant's localized
name and TV icon (website `2eb026d70d`, working-tree blobs `2772cf0b72` for
`home.scala`, `3296ff5672` for `util.ts` and `72eb8326b0` for `_hook-list.scss`).
Adult mobile's offer lists accept only Standard Xiangqi through
`supportsNativeGame`. Xiangqi Kids has no offer list and applies the same
Standard-only filter at the lobby data boundary. The column is inapplicable
to both apps. All 791 web UI tests passed, and Edge verified the circled icons
and table widths from 320 to 1440 pixels. Deploy the website server and rebuilt
web assets together. Neither app requires a release or checkpoint change.

Friend challenge setup now uses default Tiantian rules (website `2eb026d70d`,
working-tree blobs `b527414884` for `setupCtrl.ts` and `b5e7da5995` for `modal.ts`).
Adult mobile removes its corresponding challenge selector and uses its existing
Tiantian default. Xiangqi Kids has no friend challenge setup screen. The web lobby
suite passed all 55 tests, including switching from computer setup with unrestricted
rules. Adult Flutter analysis and all nine challenge tests passed. Deploy rebuilt
web assets and release adult mobile independently.

The Manchu+ variant badge uses the shared website circle styling (`_data-icon.scss`
blob `9efa6f654a`). The production Sass build passed and the compiled rules match
Mini Xiangqi. Neither Flutter app renders the Manchu+ badge or consumes website
CSS. Deploy the rebuilt web stylesheets. Neither app requires a release.

Analysis move navigation retains the displayed evaluation while the next score is
pending (website analysisSuggestions.ts blob `6e788adc6c`). Adult mobile ports
the same behavior in its engine summary while clearing position-specific lines.
Regression coverage lives in the website Xiangqi contract and Flutter analysis
tests. Deploy the web assets and release the adult app independently. Xiangqi
Kids has no analysis board.

The CI repairs against website commit `7b97edceee` affect the HTTP test client,
the sender-only group deletion assertion, generated website translation types, and
the standalone bot build command. The staged publication and inbox HTTP suite
passed on Windows. Neither Flutter app consumes these test or build paths, and
neither requires a release. There is no deployment dependency.

Variant chat previews (MsgBoards.scala blob `c2dcab1b76`) use the existing board
message endpoint and snapshot storage. Deploy the backend and web assets together.
The adult app needs a release to open linked variants or show the selected encoded
position without invoking its Standard-only renderer. Native mobile variant replay
and drawing remain in the adult app's MOBILE-VARIANTS queue. Kids has no inbox.
Verification covered native notation and rules, message snapshots, web replay,
Chromium and Firefox annotation submissions, and the Flutter inbox board tests.

Website and adult mobile inbox composers recognize twelve-character player links.
The shared board endpoint resolves the public eight-character game ID (MsgBoards.scala
working-tree blob `efaa86fc08`). Older website messages fetch the PGN export for
inline replay. The web messaging and Flutter inbox board tests passed. Deploy the
website backend and assets together and release the adult app for its composer change.
Xiangqi Kids has no messaging inbox.

The correspondence analysis change on `d7f7a5234b` (working-tree blobs
`f82ee2cf57` for UserAnalysis.scala and `8bf6534e0c` for analysisXiangqi.ts)
disables engine assistance until the game finishes. Adult mobile already exposes
its game analysis button only in the finished branch of `play/game_page.dart`.
Kids has no analysis workspace. Verification covered the website Xiangqi TypeScript
project and inspection of mobile feature coverage. Deploy the website backend and
UI assets together. Neither app requires a release.

| Product          | Checkout                   | Receipt and review queue                                             |
| ---------------- | -------------------------- | -------------------------------------------------------------------- |
| LiXiangQi Mobile | `../lixiangqi-mobile`      | `doc/WEBSITE_RECONCILIATION.md`, `doc/website-reconciliation.json`   |
| Xiangqi Kids     | `../lixiangqi-mobile-kids` | `docs/WEBSITE_RECONCILIATION.md`, `docs/website-reconciliation.json` |

Resolve the actual checkout before writing. Do not create a second kids app because its
product name was abbreviated to `lixiangqi-kids`. The scanner accepts `--mobile PATH`
and `--kids PATH` for other workspace layouts. A missing checkout is an outstanding
review, not evidence that a change is inapplicable. Record unavailable-checkout items here
temporarily with the product, source changes, behavior and completion criteria, then move
them into that app's queue when accessible.

## Routine workflow

Apply this process in both directions. A change reported on mobile may require
a website implementation even when the website scanner reports no new commits.
Trace the behavior from the originating product to each supported consumer.
Shared board markers, playback, movement, puzzle engine budgets and icons for
the same function should agree across products that implement them. Check
effective behavior with the same scenario. Keep navigation, layout, gestures
and device-specific interactions local unless the change concerns a shared
feature. A mobile footer can stay unique while its playback actions match the
website. Check Kids separately against its supported games and modes.

1. Read the changed owning modules, callers and each app's actual feature coverage. Run
   `node scripts/mobile-reconciliation.mjs` before work and again before handoff. Include
   the outgoing commit range and uncommitted changes; dates alone are not checkpoints.
2. Classify each change for each app as **ported**, **already covered**, **server inherited**,
   **not applicable**, or **pending decision/implementation**. Record why and the concrete
   consumer. A shared filename is a review hint, not a verdict.
3. Port clear changes to existing features automatically. Read the app's AGENTS.md, use
   its pinned SDK, localization and shared components, and test the affected contracts.
4. For a new variant, major feature, different interaction design, profile graph redesign,
   new permission or significant scope question, ask whether to implement it concurrently.
   Honor decisions already made in the chat. Put a pending item in each affected app's
   queue while waiting; do not stop unrelated authorized work.
5. Validate shared APIs and fixtures, regenerate checked-in assets/pins, run each app's
   checks, build Android for native changes and verify iOS on macOS/Xcode. Name unrun
   checks. Do not equate emulator testing with physical-device or iOS testing.
6. Update the app's receipt only after reviewing every change through the recorded commit.
   Keep intentionally deferred work in `pending`, with a stable ID, reason, user decision,
   impacted features and acceptance criteria in the Markdown queue. Retain past decisions.
   A receipt records a completed review, not necessarily complete implementation.

`node scripts/mobile-reconciliation.mjs --json` produces machine-readable findings.
`--check` exits nonzero for new source changes, missing baselines/checkouts or items marked
`review-required`. Explicit user deferrals remain visible but do not block unrelated work.
The scanner is read-only: it never edits apps, approves changes, or advances checkpoints.

Receipt schema: `version: 1`, `websiteCommit` (full reviewed Git SHA, or null if unknown),
`reviewedWorkingTree` (map of repository-relative source paths to SHA-256 of reviewed
bytes; null means reviewed deletion), `report` (local report path), `pending` (items with
`id`, `state`, `summary`). Only add file hashes after inspecting those exact bytes. Remove
obsolete fingerprints when advancing the commit anchor. Concurrent edits that change
those bytes must appear as new work; never bless someone else's pending work wholesale.

## Applicability guide

| Website change                                            | Main app                                                                   | Kids                                                            |
| --------------------------------------------------------- | -------------------------------------------------------------------------- | --------------------------------------------------------------- |
| Legal moves, repetition, results, clocks, game actions    | Check existing rules/API consumers; keep server authoritative              | Same for online and bot games                                   |
| Pikafish source, NNUE, analysis protocol                  | Port pin, network, bridge and cache identity together                      | Evaluate local puzzle/hint engine; bots may be server-owned     |
| Bot levels, identities, modes, progress                   | Existing main computer opponents                                           | Existing 26 kids opponents; preserve child-specific progression |
| Board/grid/piece geometry, shared art, sounds/icons       | Regenerate supported assets and align hit targets/overlays                 | Check shared board; preserve original garden/avatar art         |
| Analysis, notation, export, explorer                      | Existing native workspace and catalogue; preserve metadata and user drafts | No analysis board; inspect puzzle/replay import only            |
| Puzzles, solutions, attempts, hints                       | Port behavior; verify history and scoring                                  | Port applicable simplified puzzle behavior                      |
| Account/security/settings/profile contracts               | Verify native forms, auth/scopes and profiles                              | Only implemented account and child-appropriate settings         |
| Profile charts or significant new profile presentation    | Assess native counterpart; ask about substantial redesign                  | Usually inapplicable; do not introduce adult social surfaces    |
| Blog carousel, lobby footer, web CSS/browser focus/embeds | Usually no counterpart; preserve mobile navigation                         | Usually inapplicable                                            |
| New variant or other large feature                        | Ask/log; never silently enable via shared feeds                            | Separate product decision; usually omit                         |
| Operational jobs, migrations, backend-only fixes          | Confirm shared service effect and release dependency                       | Same where consumed; no duplicate client implementation         |

Variant deferral still requires protecting standard-only clients from mixed feed payloads.
Do not render a new variant on a 9×10 board, accept incompatible challenges, or offer its
matchmaking/tournament rules accidentally. Keep future unsupported keys closed by default.

## Asset and engine ownership

From the main app, use `node scripts/snapshot-board-assets.cjs ../lixiangqi` and its
`--check` mode. This snapshots Standard Xiangqi only, including generated board geometry.
Use `node scripts/snapshot-pikafish.cjs ../lixiangqi UPSTREAM_CHECKOUT` and `--check`.
It exports clean objects at `scripts/pikafish/release.json`'s commit, applies documented
mobile sandbox patches and verifies the website's network checksum. Do not copy a
browser-patched engine working tree or update the NNUE without its matching engine.

The 2026-11-05 main-app audit explains the reconstructed October baseline and the
explicitly deferred variant project. Kids has a review queue rather than a claim of parity.

## Unavailable-checkout queue

None. Both checkouts were located when establishing this workflow.

## GitHub Actions repairs, November 19, 2026

Reviewed website base `c4ba2fdf0180dd201c726a0682362d5751c22d14`.

- **LiXiangQi Mobile (not applicable).** The server and standalone browser bot workflow changes are confined to CI. The viewer outline uses web CSS. The Firebase refactor preserves recipient compatibility and the payload that the native inbox consumes.
- **Xiangqi Kids (not applicable).** The app uses neither the web viewer nor the standalone browser bot build. The Firebase refactor preserves the existing device routing and payload.

Verified the MongoDB 8.2 primary election, Scala formatting, frontend lint and formatting, the production asset build and 783 UI tests, and the standalone bot build and 55 unit and integration tests. No deployment dependency, migration, or mobile release is required. Both app checkpoints retain their prior positions.

| Source                                     | Working-tree SHA-256                                               |
| ------------------------------------------ | ------------------------------------------------------------------ |
| `.github/workflows/human-bot.yml`          | `e6743f0e83404b4bc889aff6412ca384b4320a39ccd022a22d67b38a592e45d4` |
| `.github/workflows/server.yml`             | `1653fe606fc6b532f2c11d1604945ca25674dcfa948680c9fc41874bd9fd395a` |
| `modules/push/src/main/FirebasePush.scala` | `1cf2e992b0017631c49afa320d21f172fbb6d04ab94a91bf1b7ce3deb5528c6a` |
| `ui/viewer/css/_viewer.scss`               | `72b4b151f9c92678d2583122baf4888161f001a21b3739c2bbab213fb18d28be` |

## Inbox receipts and Global Chat, November 19, 2026

LiXiangQi Mobile implements the public room, its pinned position, text posting,
moderation and notification preferences. The main app and website use the same
receipt timestamps and the original mobile red for outgoing bubbles. The homepage
card is specific to the website. Xiangqi Kids has no community inbox or public-chat
surface. Its authentication scopes exclude the room.

Deploy the website backend and assets before the mobile release. The change uses
the existing inbox gateway. Server and client behavior, verification, and the
reviewed file hashes are recorded in [Messaging](MESSAGING.md#global-chat-and-message-alerts)
and the [messaging receipt](MESSAGING_RECONCILIATION.json#globalChat).
Both broader reconciliation checkpoints retain their previous positions.

## Mobile browser Inbox message options, November 18, 2026

Reviewed the responsive button placement and blank-space dismissal changes in
`ui/msg/css/_convoMsgs.scss`, `ui/msg/css/_messageActions.scss`, and
`ui/msg/src/view/messageActions.ts` on website HEAD
`731862cfe76613fccfb2b1f14117f4907fdb3112`.

- **LiXiangQi Mobile (not applicable).** The Flutter Inbox owns its message
  layout and uses a dismissible modal barrier in `message_actions.dart`.
- **Xiangqi Kids (not applicable).** The app has no private-message Inbox.

The website production asset build and the Inbox touch regression passed. The
fix ships with the website assets and requires no API change, data migration,
or native release. This review leaves both app checkpoints at their current baselines.

## Community blog listings

Reviewed website HEAD `cffca4bbfe5df809b8b303a7c08dbbafe7d68818` with
`modules/ublog/src/main/UblogPaginator.scala` at SHA-256
`14c0a9b4067a1331abc48068514fa34340461aa4a45be363783391f81a055490`.

- **LiXiangQi Mobile (server inherited).** The native blog screen loads
  `/blog/community` through `BlogRepository` and renders the returned post cards.
  The corrected list takes effect with the website backend deployment.
- **Xiangqi Kids (not applicable).** The app has no blog listing or feed consumer.

Verified the Community page and Atom feed call the same server paginator and
checked both app source trees for consumers. No native release or data migration
is required. This review does not advance either app's checkpoint.

## Public mobile reading, November 17, 2026

The main mobile app consumes the opt-in theme, feed, Blog and Forum display responses, conditional validators and separate visible article view endpoint. Token-bearing Forum requests use current website permissions. The main app's [public reading guide](../../lixiangqi-mobile/doc/PUBLIC_READING.md) records the deployment contract, integration pattern and verification. The app's focused receipt fingerprints the reviewed checkout at `cffca4bbfe5df809b8b303a7c08dbbafe7d68818`. Concurrent reviews retain their existing checkpoints.

The Kids app has no adult feeds, Forum or article reader. Its Lotus puzzle flow has no theme-catalog consumer and retains its existing server contracts.

## Player leaderboard flags

Reviewed website HEAD `731862cfe76613fccfb2b1f14117f4907fdb3112` with this
working-tree change in `app/controllers/User.scala`, `app/views/user/list.scala`,
and `modules/user/src/main/ui/UserList.scala`. The HTML leaderboard now loads
profile flags for ranked players, including the viewer's row outside the top 100.

- **LiXiangQi Mobile (server inherited).** `PlayerRepository.parseLeaderboard`
  already reads `img.flag` from each Xiangqi leaderboard row, and
  `LeaderboardPage` passes it to `PlayerName`. The existing
  `test/players/players_test.dart` fixture passed its parsed flag URL check.
  The website backend deployment supplies this markup to existing app builds.
- **Xiangqi Kids (not applicable).** The app has no player leaderboard or
  `/player` consumer.

Working-tree SHA-256 fingerprints:

- `app/controllers/User.scala`: `61b6eec32b84d01416190e06603ad21712d8c6603cfacf25f09695aa26639e4b`
- `app/views/user/list.scala`: `8dfad2091ebbb7b706fe66b976ef18739ec4b1f7041e043a01df24fe42e8315a`
- `modules/user/src/main/ui/UserList.scala`: `1ee62fe8283a474f25ca3762afc48bd861b91b3ea83f9a85ea0c7e78b19fded6`

This focused review leaves both app checkpoints at their previous positions.

## Official blog website entry point

Reviewed website HEAD `731862cfe76613fccfb2b1f14117f4907fdb3112` with working-tree
navigation changes in `modules/web/src/main/ui/TopNav.scala` and
`modules/ublog/src/main/ui/UblogUi.scala`. The Community > Blog top-menu link opens
the official blog, and the official section now leads the blog sidebar.

- **LiXiangQi Mobile (already covered).** The native `BlogPage` defaults to
  `/blog/official` and exposes Official and Community as its own feed choices. This
  change affects website navigation and sidebar ordering only; mobile navigation
  remains app-owned.
- **Xiangqi Kids (not applicable).** The app has no blog reader, listing or feed
  consumer.

Working-tree SHA-256 fingerprints:

- `modules/web/src/main/ui/TopNav.scala`: `03577ade64e0b2bc3c1afea8d84c8fb3331d142ca22a6faca0e24782d423d18f`
- `modules/ublog/src/main/ui/UblogUi.scala`: `aeef3d9eb3c5fbdcdb4edb9cb977979e0b1e3b0dc759a70d93f7b5fce612f8b2`

No mobile changes, migration or mobile release are required. Website deployment is
required for the navigation update. No tests were run for this presentation-only
change. This focused review leaves both app checkpoints at their previous positions.

## Signal inbox media, composer and links, November 18, 2026

The main app now creates and reads polls, shared LiXiangQi contacts and link previews, and plays approved private clips through the authenticated endpoint. The web viewer and four-item menu follow the pinned Signal Desktop source. Xiangqi Kids has no private inbox or inbox OAuth grant. Both broad review checkpoints retain their previous positions.

The website and its FFmpeg-enabled scanner must ship before the native client. Existing messages need no migration. The focused review records source hashes for both working trees against website base 731862cfe76613fccfb2b1f14117f4907fdb3112. [Source fingerprints](MESSAGING_RECONCILIATION.json#signalMediaMenuLinks)

## Inbox search focus spacing

Reviewed against website base `731862cfe76613fccfb2b1f14117f4907fdb3112` with `ui/msg/css/_side.scss` SHA-256 `da88911326dc51409d4231ccaedbb316bd0b316a2bed8ab6b196615c94982c0c`. The main app uses native Flutter search fields and shares no affected CSS. Xiangqi Kids has no private inbox. Both checkpoints retain their prior positions.

The production asset build and six Chromium and Firefox layout tests passed at 320, 768 and 1440 CSS pixels. This fix ships with the website assets.

## Signal link previews and composer

The main Flutter app adopts Signal Android’s inline emoji and attachment controls, compact thumbnail and landscape banner layouts. The website uses Signal Desktop’s square-image cutoff and three-line composer. Eligible links generate previews automatically on both clients, and composers can dismiss an individual snapshot. Xiangqi Kids has no private inbox. Both checkpoints retain their previous positions. The website and native app ship independently using the existing backend contract. [Pinned sources and working-tree fingerprints](MESSAGING_RECONCILIATION.json#signalPreviewComposerLayout)

## Puzzle solution review, November 18, 2026

The website now opens the primary answer from the puzzle's verified positions.
Each additional published line loads independently of the main answer. The
response includes move labels from the same rules replay as `solutionStates`.
Ship the server and browser assets through the normal website deployment.

- **LiXiangQi Mobile (already covered).** Its puzzle controller builds the replay
  from `solutionStates` and the first published line. Its puzzle screen uses
  board replay controls. All 15 native puzzle controller tests passed, including
  the check that Solution and Restart preserve the first result.
- **Xiangqi Kids (already covered).** Its puzzle controller also builds the answer
  from the loaded states. Its 15 controller tests passed, including the check
  that revealing earns no reward and practice preserves the original loss.

Both checks exercised the existing Flutter implementations. Neither app requires
a release or data migration. The broad reconciliation checkpoints remain at their
previous positions. Reviewed website base `65026cc5a8c2846458e874f8b480ff6b5f11c09e`
with the following working-tree SHA-256 fingerprints.

| Source                                   | SHA-256                                                            |
| ---------------------------------------- | ------------------------------------------------------------------ |
| `modules/puzzle/src/main/Puzzle.scala`   | `9a52b9c0728ec53ee030344b251cb22659ba52530ddcb976ba2b8d2ee6ca87a0` |
| `modules/puzzle/src/main/JsonView.scala` | `ec87cb5c2aeaf7fdf44ae0fd6ddd0d1ac0924bd22fb651c0c4453e30b67be323` |
| `ui/puzzle/src/xiangqi.ts`               | `52061e185101cf6178c2f6ce2335964426dd0bcea2331eb96977358864d32373` |
| `ui/puzzle/src/ctrl.ts`                  | `6839be14e3fcf1920f751b8cc40455e672b3ffdf938fd8de3289c9bd330f7a00` |

## November 19 Global Chat and group membership

The main app consumes the shared public-room media, group permissions and invitation APIs, and implements the Android picker, avatars, sender identities and message actions. Xiangqi Kids has no community inbox or Global Chat entry point. Deploy the website and assets before releasing the native update. The scoped working-tree review records source fingerprints and verification without advancing either checkpoint. [Messaging reconciliation receipt](MESSAGING_RECONCILIATION.json)

## Mid-desktop homepage spacing

Reviewed website HEAD `8f5db4bab2fdac94a51113958993aa5301e77792`. The browser
homepage now stacks Standard Xiangqi, Variants, the blog, and Global Chat
independently of the height of the TV and puzzle sidebar.

- **LiXiangQi Mobile (not applicable).** Its Global Chat lives in the native
  Flutter Inbox, which does not use the homepage markup or CSS.
- **Xiangqi Kids (not applicable).** It has no Global Chat surface and does not
  use the website homepage layout.

The production asset build, 783 UI tests, and Chrome layout checks at eight
widths passed. Deploy the website template and compiled assets together.
Neither app requires a release. Both reconciliation checkpoints retain their
prior positions.

| Source                       | Working-tree SHA-256                                               |
| ---------------------------- | ------------------------------------------------------------------ |
| `app/views/lobby/home.scala` | `de08181175de09bde4e0502d6545f5230ac7fd9e5782b81c0418323c64d60aad` |
| `ui/lobby/css/_layout.scss`  | `1fbe671cf9754b593ab2287076b87902334c5859aac7400ae7549bace673c417` |

## In-message Xiangqi boards

- **LiXiangQi Mobile (ported).** The native Inbox previews and sends boards
  from notation, files and links. It uses the shared native board and plays
  the server's stored positions with marks at the sender's chosen starting ply.
- **Xiangqi Kids (not applicable).** It has no messaging composer, conversation
  viewer or inbox scope. Its gameplay and puzzle APIs have no contract change.

Deploy the backend and web assets before the adult mobile release. See the
[messaging receipt](MESSAGING_RECONCILIATION.json#messageBoards) for source
fingerprints and verification. Both checkpoints retain their prior positions.

## Inbox moderator removal

Site chat moderators can remove other authors’ messages from Global Chat, groups they belong to, and their direct conversations. The main app and website consume the same capability and removal event. Authors retain their existing Delete message options. Xiangqi Kids has no Inbox or Global Chat, and its credentials exclude Inbox moderation. Deploy the backend and website assets before the adult app update.

The focused review leaves both checkpoints at their prior positions. [Messaging source fingerprints](MESSAGING_RECONCILIATION.json#moderatorRemoval)

## User-uploaded profile pictures

- **LiXiangQi Mobile (ported).** Native email and Google registration accept an optional photo. The owner can replace it from the profile. The native profile, inbox contacts and chat identities read the published picture. Moderation, the 8 MiB limit and 512-pixel WebP normalization belong to the server.
- **Xiangqi Kids (excluded by product decision).** The Kids app never uploads or displays user-provided pictures. Its signup, player identity and board widgets keep their existing presentation. Game chat on both apps keeps its existing identities.

Reviewed website base `b2fd2f7fe1a21e529675b4b2fe3d056d4feeea46` with working-tree SHA-256 prefixes `536c93cba895` (signup), `9d3444fcff64` (account controller), `38a3fae3eab4` (scanner) and `41357472f03b` (Flutter profile widget). Verification passed for the 11 scanner tests on a MongoDB replica, multipart registration over HTTP, a browser profile edit through moderation to publication, the production web asset build and 796 web UI tests. Flutter analysis and 572 host tests passed, with two existing skips. Deploy the scanner, backend and web assets before releasing the updated adult app. No data migration is required. Both broad reconciliation checkpoints retain their previous positions.

## TV channels and Three Kingdoms replays

Reviewed website base `2eb026d70d`, TV view blob `50dc56588073`, and game repository
blob `f3cb19d9d899`. The website lists Xiangqi once, removes Bot from its channel menu,
and shows the eight most recently completed Three Kingdoms games alongside current games.

- **LiXiangQi Mobile** watches individual games through `/api/stream/game/$id`. Its
  watch screen does not consume the website channel list or the Three Kingdoms grid.
- **Xiangqi Kids** has no TV channel browser. Its gameplay and puzzle contracts are unaffected.

Both apps require no release. The website deployment packages the completed-game index
with its existing Three Kingdoms index migration. Verification covered TV selector and
grid tests, the MongoDB index migration, and Chrome layout fixtures at 390, 900, and 1440 pixels.

## Rated friend challenges

Members can send rated invitations on each website variant's existing rank track.
Casual remains the initial mode. Rated play uses the pool's clock, move limits,
opening position and rules, with random sides and eligible human players.
Three Kingdoms requires two named opponents and applies its repeated-opponent limit.

- **LiXiangQi Mobile** uses the authenticated play bootstrap to discover the
  Standard pool and rated challenge capability. Both profile challenges and
  shareable invitations use the same native form. Incoming invitations show
  their rating mode. Native variant games remain deferred.
- **Xiangqi Kids** has no friend invitation flow. Its existing Standard rated
  room continues to use matchmaking. No Kids release is required.

Deploy the server and web assets together. The adult app exposes Rated when the
deployed server advertises support. Existing invitations need no data migration.
Neither reconciliation checkpoint advances. Reviewed against website base
`51a15034ab`, with challenge joiner blob `8731dac648`, Three Kingdoms challenge
blob `aa29cf0b3f`, lobby setup blob `b8b9d6b3c5` and native form blob
`6c0d3cadda`. Verification covered game creation on all four two-player tracks,
three-player accounting on a MongoDB replica set, pool settings, the web UI
suite, responsive browser captures, Flutter analysis and the native widget suite.

## November 23, 2026 · Correspondence ranking

The web and server changes add separate correspondence accounts for all five variants.
LiXiangQi Mobile displays live and correspondence standings for all five variants.
Full player profiles offer a dated correspondence rank and score graph for each
played variant. Native Standard Xiangqi play supports days per move and game
history omits the mode tag for correspondence. For other variants, play links
open the website under the existing deferred native-board project. Xiangqi Kids
has no correspondence setup, public leaderboard or player-profile graph.

Reviewed against website base `51a15034ab`, replay blob `6820c0c589`, chart blob
`c2f24efdf2`, adult player repository blob `e4ca59617f` and native graph blob
`ce207fb5ed`. Server verification covered the staged server and assets, the
five-variant fixture, a cached production snapshot on a local replica, repeat
deployment and deployment recovery. Browser checks covered the graph, mode selector
and history cards at 390, 900 and 1440 pixels in light and dark themes. Mobile
verification covered fatal-info analysis, the full Flutter suite (579 passed, two
skipped), a local Android arm64/x64 debug build, and phone and tablet renders of
the leaderboard and graph. Release the
migrated server before the adult app update. The app consumes the server’s profile
and leaderboard responses. Both broad checkpoints retain their reviewed revisions.

### Full profile rating tabs

The website and the adult Flutter app show Live, Correspondence and Puzzles.
The two game tabs include all five variant tracks and show an empty graph when
a player is unranked. The adult app uses a swipeable chart with arrow controls.
Xiangqi Kids has no public player profile. Its private learning and puzzle
screens use separate progress views. Release the web assets and server together
before distributing the adult app. The deployment writer gate also fills missing
live history days using historical game and account observations. Existing
scores, correspondence history and puzzle history are preserved.

Reviewed against website base `51a15034ab`. Working-tree SHA-256 prefixes are
`67f819c63555` for the profile markup, `cfaea4172987` for the chart, and
`326ace3738b5` for the native chart. Browser captures cover 390, 800, and 1300
pixels. The Flutter suite passed 579 tests with two skips. The website UI suite
passed 796 tests. The five-variant historical replay was exercised twice against
isolated MongoDB and verified against known scores.

## Banqi website launch

### BanqiFish browser engine

Reviewed against website base `0b80c22905e3` and BanqiFish WASM SHA-256
`6cac80c6ce994e2b2ea2849d88673f286d44242ece1efca651d1f1df3db3cbe3`.
LiXiangQi Mobile opens Banqi in its in-app browser, where the new opponent,
ten levels and analysis take effect with the web release. Its native
Standard engine and the MOBILE-VARIANTS deferral still apply. Xiangqi Kids
offers Standard bots and excludes Banqi at the gameplay boundary under
KIDS-VARIANTS. Neither app needs a binary release or checkpoint change.
The release packages the matching web bundles, worker, WASM, licence,
sources and server-generated bot names. Engine verification uses the
production Scala referee and both shipped WASM opponents. The adult home and
supported-game suites passed 16 tests. Both Kids variant-isolation tests passed.

### Variant launch

The adult app shows Banqi in live and correspondence standings and in public profile rank history. Its Home entry and watch links open the website. Mixed invitations, game history and watch streams keep Banqi positions outside native Standard play. Native Banqi gameplay, bots and analysis remain in MOBILE-VARIANTS. Xiangqi Kids continues to offer Standard only. Its mixed-game and bootstrap tests now exercise Banqi. KIDS-VARIANTS retains its existing scope.

The launch receipts in both apps record website base `0b80c22905e3`, working-tree hashes and verification. The web server, assets, ranks and gateway must ship before the adult app exposes the web entry. Both aggregate checkpoints retain their earlier positions.

Banqi capture-rail spacing was reviewed at stylesheet SHA-256 726599ff73da926970d4ceb78ed5833f86cb75b8129bda18548d4394bf7c3d56. The lower rail is anchored inside the web board on either orientation. Adult mobile opens this board on the website. Kids offers Standard only. Shipping the website CSS delivers the fix.

The empty Banqi capture slots now use the ring and character paths from the default-wood SVGs. The adult app receives these assets through web play. Kids offers Standard only. Release the web assets together. Rail view SHA-256 5637ed9ccefccde796a77099f8fe47168717f586e6d31cbb46c937139921b416.

Banqi’s Default Wood, Paper and Tournament boards restore their stepped rim and four fret corners. The adult app opens web Banqi and receives these assets with the web release. Kids offers Standard only. Verified with the board-theme suite and responsive browser captures. Default Wood SVG SHA-256 f7a9cdb89e72d29b8ba720dd1ac5919d33d65f059cdd0af4b342ec54622b905d.

### Banqi integration audit, 2026-11-25

The adult inbox recognizes pasted Banqi positions and server-generated board attachments. It preserves the public position and opens a linked game or analysis in the web viewer. Native variant boards remain deferred under MOBILE-VARIANTS. Five adult inbox tests passed. Ship the adult inbox change in the next app build.

The website supplies the adult app's Banqi play, study, editor, replay and watch boards. The new study paths require the website and the socket gateway built from the same sources. The deployment script fingerprints the shared rules sources when rebuilding the gateway. Existing study paths retain their stored identities. Xiangqi Kids offers Standard play and has no inbox, public standings or study viewer. Its two variant-isolation tests passed. KIDS-VARIANTS and both aggregate checkpoints retain their existing scope and positions.

Website base `0b80c22905`. Working-tree Git blobs include study path codec `ba659ee15120`, study engine `ac4efd65835e`, miniature replay `f99c99fb4e37` and editor `ccaee3716f8a`. The adult inbox parser and attachment view have blobs `09415f6b115c` and `930bdfc8870b`.

## Homepage leaderboard title link — 2026-11-25

The website leaderboard card title now links to the same `/leaderboard` destination as its More link. This only changes the server-rendered homepage heading without changing its appearance.

- **LiXiangQi Mobile — not applicable.** The native app has a separate Community entry and leaderboard route, but no homepage leaderboard card or Updates card.
- **Xiangqi Kids — not applicable.** The Kids garden has no homepage leaderboard card or community leaderboard.

No mobile feature or API contract is affected. No queue item was added and neither reconciliation checkpoint advances. Website base `0b80c22905e3111db34dcccfc040c23e9f809247`; working-tree SHA-256 prefixes are `4b307a497818` for `app/views/lobby/bits.scala` and `dde016263a31` for `ui/lobby/css/_lobby.scss` (both files also contain unrelated pre-existing Banqi/variant edits). No data migration is needed. Deploy the website server-rendered view and web assets together. The production asset build passed, and the UI suite passed all 803 tests. Git Bash could not initialize in this Windows session, so the same `ui/.test/runner.mjs` entry point was run directly with Node.

### Banqi move animation and computer replies, 2026-11-26

Adult mobile opens Banqi on the website and receives both armies’ reveal animations, capture flights and paced bot replies with the web assets. Kids offers Standard only. Native variant checkpoints retain their existing deferral. The production UI build and 820 UI tests passed. A browser fixture checked a black reveal, the flying victim, and the rail before and after landing in light and dark themes. Chessground patch SHA-256: 518bec485dadefd8f7cc5cae46d7027b842c582fe811389dea189ca8c4dc594f.

### Banqi analysis recommendations, 2026-11-26

BanqiFish publishes its final result to the analysis board. Ordinary moves and captures use the Xiangqi engine arrows in the moving army’s color. An open fretwork frame marks a recommended flip. Its corners are bronze before the opening flip assigns armies. The captured disc travels to its rail within the board’s piece layers so the attacker stays visible throughout its lift and landing.

LiXiangQi Mobile opens the web Banqi board and receives the change with the website assets. Native variant analysis remains deferred. Xiangqi Kids supports Standard gameplay and has no Banqi analysis screen. Neither app needs a binary release or checkpoint update. The change has no server or migration dependency.

Reviewed against website base `d302d1819d`, with SHA-256 prefixes `2bce8a744f5f` for the recommendation artwork and `eb4528f7688e` for the rail flight. The production asset build, 821 UI tests, and five Banqi browser tests passed. Browser checks covered the recommended square, normal move arrows, Black as the first seat’s assigned army, capture layering, both orientations and reduced motion. Screenshots cover light and dark themes and widths of 390, 820 and 1260 pixels.

Each recommended flip centers the standard green Xiangqi arrow badge on the covered piece. The fretwork frame identifies the moving army in red or black, with bronze for the unassigned opening. Secondary recommendations fade the frame while the number stays opaque. Website base `d302d1819d`, recommendation artwork SHA-256 prefix `d7734e45dbe6`. Adult mobile receives the update with the web assets. Kids has no Banqi analysis board. Both native checkpoints retain their existing positions.

The shared web board consumes a covered-disc flip before mouse, touch or keyboard selection can lift it. A decisive Banqi result uses the Xiangqi checkmate artwork and audio. Live result confirmation shares the final move’s feedback ID, and analysis and replay recognize both elimination and immobilization. Verified with the production asset build, 825 UI tests and eight Banqi browser tests, including live mouse and touch play, a resignation and a winning capture. Shared rectangular renderer SHA-256 prefix `c467dee968e8`, round controller `ac97a0d3417f`. Adult mobile inherits this through its web Banqi board on the next website asset deployment. Kids offers Standard only. No new native release, checkpoint advance or data migration is required.

## Jungle Chess — 2026-11-26

The native public profile and leaderboard recognize Jungle Chess and display its estimated Elo, results and bot milestones. The gallery leads to the website, which owns live play, correspondence, analysis, artwork, animal calls and the independent border-coordinate switch. Native gameplay remains deferred under MOBILE-VARIANTS. The profile, leaderboard and mixed-game isolation suites passed 30 Flutter tests. Ship the website, assets, gateway and JungleFish worker together. The adult app binary update supplies the native display changes.

Xiangqi Kids supports Standard Xiangqi. Its shared account and lobby consumers filter Jungle Chess before constructing a native board. Both variant-isolation tests passed, including Jungle in a mixed account feed and its ruleset in a direct game. KIDS-VARIANTS retains the existing native gameplay deferral. The Kids app requires no binary release for this website feature.

Website base `d302d1819d`. Working-tree SHA-256 prefixes are `50de5bcd413c` (rules), `e9dd5e633c80` (engine) and `36965b984f2f` (artwork catalogue). Both broader checkpoints keep their existing positions.

### Traditional Jungle Chess win cue

The traditional Jungle board uses the Xiangqi checkmate brushstroke and audio for den entry, elimination and immobilization. Adult mobile receives this presentation through web play. Kids supports Standard only. Ship the web assets. Verified all 24 tested style and result combinations. Adjudication helper SHA-256 prefix 2D6559CB1B2A.

### JungleFish analysis and search

The website searches the displayed Jungle position first and reuses completed results when analysing a variation or revisiting a board. The panel reports depth, nodes and completion for the displayed position. Browser workers split the root search, share the configured memory budget across their private tables, and default to half the selectable logical threads. The server move service uses the same classical core with one thread and a 2 MB hash table per engine.

Adult mobile opens Jungle gameplay and analysis on the website and receives these changes on deployment. Native variant boards remain deferred under MOBILE-VARIANTS. Xiangqi Kids supports Standard play and has no Jungle engine or analysis board. Both apps keep their existing checkpoints. Deploy the matching website assets and move-worker package together. The existing deployment script copies the full JungleFish directory. No database migration or native binary update is required.

Website base d302d1819dc526a35838e66d1492acb55b0896ad. Working-tree SHA-256 prefixes are 4d2d5e01e99daa73 for the engine, 1adebe421666c0d0 for the browser coordinator, b63f5e4f26e56572 for the UCI adapter and f80f9500916a57e1 for the analysis controller. The production asset build, 826 UI tests and 16 move-worker tests passed. Browser checks exercised multiple thread counts, cancellation, restricted MultiPV, a five-position variation and light and dark panels at 390, 820 and 1300 pixels. The independent endgame oracle checked all 320,136 two-animal positions. Search methods, strength comparisons and reproduction commands are in the [JungleFish engine notes](../external/junglefish/README.md).

### JungleFish den defense and search cost

Website base `d302d1819dc526a35838e66d1492acb55b0896ad`. Working-tree SHA-256 prefixes are `9eb234a080be0afd` for the shared engine, `ab0ed1ff36dd5fdf` for the browser coordinator and `b97f196b3f6879ec` for its UCI adapter. JungleFish now evaluates routes to unguarded den entrances, reduces work in shallow searches and validates variations against the current game history. The browser analysis board and server Jungle bots use the same core. Deploy the matched website assets and move-worker package together through the existing packager.

Adult mobile opens Jungle on the website and receives the engine upgrade there. Native Jungle gameplay and analysis remain explicitly deferred. Xiangqi Kids supports Standard and has no Jungle bot or analysis board. Neither app needs a binary release or checkpoint change. Verification covered the production web assets, all ten server bot levels, eight engine tests including all 320,136 legal two-animal positions, and Edge searches with one through sixteen threads. The engine notes record the loss replays and color-swapped strength matches.

### Variant engine threads and selected-position status

BanqiFish and KingdomFish now run parallel local analysis. Browser engine settings mark the Lichess thread recommendation. The panel reports completed depth and visited nodes for the displayed board. Adult mobile opens variant play on the website, which supplies the new variant engines. Its native Standard analysis uses the same recommendation, a persistent thread selector, native Pikafish threads and the concise status. Puzzles and bot play retain their separate budgets.

Xiangqi Kids offers Standard gameplay and puzzles. It has no analysis panel or native Banqi or Three Kingdoms consumer. The existing deferred mobile variant project and reconciliation checkpoints remain in place.

Verified browser engine searches at one and four threads and the 31-of-32 recommendation, the website asset build, 33 Three Kingdoms JVM tests, and light/dark web layouts at 390, 820 and 1300 pixels. Adult Flutter static analysis and 601 tests passed with two skipped. See the [custom engine contract](LIXIANGQI_ENGINE_BOUNDARY.md#custom-variant-engines).

Website base `d302d1819dc526a35838e66d1492acb55b0896ad`. Working-tree SHA-256 prefixes are `d401506b2e2483f3` for BanqiFish WASM, `32fb37a48d5067cc` for KingdomFish WASM, and `cdb25f69d7c22342` for the shared root coordinator. The deployer ships the complete website public directory. Ship the compiled UI and hashed engines together. Adult native settings require an updated app binary.

### BanqiFish search, opening play and exact three-piece endings

Adult mobile routes Banqi through `_PlayPageState._openBanqi` to the website. Its Banqi bots and analysis receive the new client-side engine on website deployment. Xiangqi Kids offers Standard play and puzzles and has no Banqi engine consumer. Both native variant projects keep their existing deferral. Neither app requires a binary release or checkpoint advance.

Website base `d302d1819dc526a35838e66d1492acb55b0896ad`. Working-tree SHA-256 prefixes are `8c8efdc90d973ab3` for the WASM and `8ff1c27e246800b7` for the worker. The production asset manifest fingerprints both. Deploy the matching website assets and compiled UI through the existing packager. Search uses the public board on the device. There is no data migration or server search dependency.

Verification covered the production asset build, 826 UI tests, actual one- and four-thread Edge analysis, restricted roots, cancellation, all ten bot levels, 1,024 paired-deal games against the previous strongest bot and 2,380,656 nonterminal three-piece oracle queries. [Engine research, results and reproduction](../external/banqifish/README.md)

### Offline Jungle Chess KataGo training

Website base `d302d1819dc526a35838e66d1492acb55b0896ad`. Working-tree SHA-256 prefixes are `cf11d99a876b7eda` for the KataGomo patch, `8699ae53a7e8c645` for the launcher and `d3310e18e227d67c8` for the independent self-play replay. The Windows GPU smoke test generated 24 games in two rounds, resumed from its checkpoint and exported two networks. The KataGomo rules test matched the website’s opening move counts at depths 1–3. JungleFish’s shipped WebAssembly accepted all 3,353 plies and matched the recorded results. The full-size network completed a separate batch-size-32 training probe using smoke data.

Adult mobile routes Jungle Chess play and analysis to the website. A local training run has no effect on those routes, its native profile, or its standings. Xiangqi Kids filters Jungle Chess from its Standard-only board and has no Jungle bot. Both dispositions are **not applicable** to this offline training setup. Existing variant deferrals and checkpoints continue. The production packager still ships JungleFish to the browser and move worker. The training workflow has no deployment, API or migration dependency. [Training workflow](../scripts/jungle-katago/README.md)

The offline launcher now reports checkpoint match scores against the first full-size network. Source SHA-256 prefix `4bfd5204f39eaa6b`. The same mobile dispositions apply because the evaluator runs entirely in the Windows training process. Neither app checkpoint advances and no website deployment is required.

## Inbox image attachment control alignment — November 29, 2026

The web inbox centers the remove and add icons inside their existing buttons.
Website base `d302d1819d`, attachment stylesheet blob `fe51de3737f9`.
The adult Flutter composer already centers its remove IconButton and add
OutlinedButton. Xiangqi Kids has no private inbox. This CSS change needs no app
release or API update. The production inbox stylesheet compiled, and Chromium
measured both icons within one CSS pixel of center in light and dark at 320,
768, and 1440 pixels. Deploy with the website assets. Neither mobile checkpoint
advances for this scoped review.

## Janggi — December 2, 2026

Website base `d302d1819dc526a35838e66d1492acb55b0896ad`. Working-tree SHA-256 prefixes
are `d2a92405c5e3` (Scala referee adapter), `8f45549eb802` (upstream JNI bridge), `a38a3413e41f` (board catalogue), `5496bd26ac81` (Fairy search adapter).
Deploy the website, study gateway, bot worker, Janggi referee libraries and artwork together.
The website implements casual human and computer games, formation choice, analysis, and Studies.

The adult app recognizes Janggi in profile statistics and opens its website catalogue.
Flutter analysis passed. Its full suite passed 617 tests with three skipped. Native variant
play, bot search, formation choice and Studies remain in the existing MOBILE-VARIANTS queue.
Xiangqi Kids filters Janggi from mixed game feeds and direct game bootstraps. Both variant
isolation tests passed. Its native variant project remains in KIDS-VARIANTS.
Neither aggregate website checkpoint moved. Release the website before the adult app update.

The referee matched pyffish 0.0.91 on 1,179 positions. Two independent browsers completed
a friend challenge and a lobby game. Browser verification also covered live bot replies,
all 12 appearances, local analysis, saved study notation and export, TV selection and
statistics recovery. Both Windows and Linux x86-64 libraries are included in the application
and gateway. The native runtime checks ran on Windows. The adult and Kids isolation suites
each passed both tests.
The Janggi board renderer sizes resting and airborne shadows from each piece face. The adult app receives this through its web catalogue after the asset deployment. Kids only renders standard Xiangqi. The shared motion regression covers all three Janggi diameters.

### Analysis sidebar Start button

The website Analysis sidebar now offers Board Editor as its only action under the variant picker. LiXiangQi Mobile is not applicable because its native Analysis page has no corresponding Start button. Web Analysis opened from mobile receives the same asset update as desktop. Xiangqi Kids is not applicable because it has no Analysis workspace. Both checkpoints retain their positions.

Website base `d302d1819dc526a35838e66d1492acb55b0896ad`. Working-tree SHA-256 prefixes are `42c3f9fe893b` for `ui/analyse/src/ctrl.ts` and `ba7c77598f29` for `ui/analyse/src/workspace/workspaceView.ts`. The frontend build and type check passed, and the local preview was checked at desktop, tablet, and phone widths. This ships with the website assets.

### Batch analysis settings and buttons

The web batch runner reads the live engine's search settings and the three Analysis actions share the homepage button style. LiXiangQi Mobile is not applicable because its native Analysis page evaluates the active position and has no main-line or all-variations batch action. Its web-routed Analysis receives the updated website assets. Xiangqi Kids is not applicable because it has no Analysis workspace. Neither checkpoint advances.

Website base `d302d1819dc526a35838e66d1492acb55b0896ad`. Working-tree SHA-256 prefixes for `localAnalysis.ts`, `localAnalysisRun.ts`, and the shared ceval `ctrl.ts` are respectively `bf05c2c46c4a`, `1b4757fefaf0`, and `70fa961a57a5`. The frontend build and 131 Analysis and Lobby tests passed. The local preview was checked in light and dark themes at desktop width, with layout checks at tablet and phone widths. Release through the normal website asset deployment.

The follow-up squares the three web buttons while retaining the shared style. The workspace SCSS fingerprint is `b8f9974aa003`. The frontend build passed, and the preview confirmed square buttons without label clipping at 1478, 1024, and 390 pixels. The same mobile dispositions and website asset deployment apply.

### Flat evaluation bar

The shared web Xiangqi evaluation bar uses flat fills and retains its theme-specific corner radii. LiXiangQi Mobile is not applicable because its Flutter analysis display uses native widgets and does not consume this stylesheet. Xiangqi Kids is not applicable because it has no Analysis workspace. Neither checkpoint advances.

Website base `d302d1819dc526a35838e66d1492acb55b0896ad`. Working-tree SHA-256 prefixes for `_eval-gauge.scss`, `_analysis-gauge.scss`, and the Wudang `_board.scss` are respectively `868ab9dc0e7c`, `42c6e30d79eb`, and `07b408685adf`. The frontend build passed. The study preview showed flat fills and the existing 5-pixel radius in light and dark themes. Release through the normal website asset deployment.

The follow-up adds a fixed zero marker to the same web gauge. Working-tree SHA-256 prefixes are `7a3010800ff2` for `_analysis-gauge.scss` and `b064e5339c70` for the Wudang `_board.scss`. The frontend build passed, and the study preview verified the centered line in light and dark themes. The same mobile dispositions and website asset deployment apply.

### Engine lines with evaluation off

The web analysis engine collapses the candidate-line rows while evaluation is off. LiXiangQi Mobile already clears its native candidate lines when disabled and shows an off message. Xiangqi Kids has no Analysis workspace. No native changes or checkpoint advances are needed.

Website base `d302d1819dc526a35838e66d1492acb55b0896ad`. Working-tree SHA-256 prefixes are `30d70df36b92` for `xiangqiEngine.ts` and `ece57f46e233` for `_analysis-engine.scss`. The frontend build and all 64 Analysis tests passed. The local study verified the toggle and the collapsed panel in light and dark themes. Release through the normal website asset deployment.

The follow-up removes all placeholder rows, including when evaluation is on in Practice with Computer, and collapses the list whenever it has no candidates. LiXiangQi Mobile renders only received candidates in its native analysis list and has no matching practice mode. Xiangqi Kids has no Analysis workspace. Working-tree SHA-256 prefixes are `92aa17acc9d6` for `suggestions.ts`, `f0c9fbaee83d` for `engineView.ts`, and `a0cbb945c102` for `xiangqiEngine.ts`. The frontend build and 182 Analysis and Xiangqi tests passed. The study preview confirmed zero row height during practice in both themes and a visible line during regular analysis. The same deployment and checkpoint decisions apply.

### Practice recommendation notation

The web Practice with Computer panel selects WXF or Chinese notation from the viewer's preference. It resolves unplayed alternatives through the existing move-label endpoint. LiXiangQi Mobile has no corresponding analysis practice verdict or alternative-move link. Xiangqi Kids has no analysis practice workspace. Neither checkpoint advances.

Website base `d302d1819dc526a35838e66d1492acb55b0896ad`. Working-tree SHA-256 prefixes are `548ca7a9018b` for `practiceCtrl.ts` and `fd90c9c2cf41` for `practiceView.ts`. The frontend build and all 64 Analysis tests passed. Local practice displayed a WXF recommendation in light and dark themes. Release through the normal website asset deployment.

## Chat photo sender placement — December 4, 2026

The website places the sender above attachments in group conversations and the homepage global chat. Six Chromium album cases measured the sender and first image at 320, 768 and 1440 pixels. Deploy the compiled web assets. Working-tree Git blob prefixes are 8dd5a4d8 (conversation), 73c0ae8f (homepage) and 2232f37e (attachment styles). Adult mobile already renders the sender before InboxMedia in its message column. Xiangqi Kids has no chat. Neither app needs a change.

Web inbox media dialogs now open outside the message row so browser image commands are available. Attachment viewer blob b8d7b0930bbb. Seven Chromium gallery cases cover image context-menu dispatch, album navigation and video playback. Deploy the web messaging assets. Adult mobile presents its touch gallery on a separate route. Kids has no chat.

## Conditional plan uncommit label — December 7, 2026

Renamed the existing clear-plan action to "Uncommit Conditional Pre-moves" on the
website and adult native app, including ordinary and Three Kingdoms notebooks.
The owning forecast writers already modify only the plan, not the notebook tree.
A web regression now commits two branches, uncommits both, checks highlights
are off, and compares the complete tree including comments, titles and glyphs.
Local preview DNI6K61D verified the renamed button and retained every speculative
move after clicking it. No new snapshot or backend deployment is needed.
Ship rebuilt web translations/assets and the adult app's regenerated localizations.
Kids is not applicable: no notebook or conditional-plan UI. No checkpoints advance.

Source fingerprints (SHA-256):

- website translation/source/site.xml: F63CAB1E5AEC6AC9256CC8011DD06DB9FA1FC06EC1E0CB7406A4F88E6E65E312
- website ui/analyse/tests/gameNotebook.test.ts: 2ADA0C7B64DE1304285687872FCF17002DAA13833CE1D0A3DF3DF2B70D48309A
- adult lib/l10n/app_en.arb: D0C126B74EEE56A12CB7A7347940053F702950B978B91F8E0EA22CBED4DA7115

Verification: production asset build/type checking, frontend lint, all 901 web
tests, repeatable translation generation/key check, Flutter fatal-info analysis,
generated Dart formatting, and 923 mobile tests passed (19 existing skips).
The repository-wide format check reports the pre-existing unformatted
ui/analyse/css/_game-notebook.scss; this label-only change did not edit that file.
No native Android/iOS changes or builds.

## Notebook action buttons — December 7, 2026

The website notebook hides the redundant move-comment header and uses shared
filled site buttons with existing Back, X and Trash icons for exit, uncommit
and clear-comment actions. Ordinary and Three Kingdoms notebooks share the
exit/uncommit button helper. Study's comment header and lesson controls stay intact.
Desktop dark/light and 1048px/390px layouts were reviewed; long labels wrap.

Adult mobile: not applicable to this web presentation change. Its Flutter
notebook panels retain their independent native controls and unchanged comment
and forecast contracts. Kids: not applicable, no notebook or analysis workspace.
Both sibling instructions and feature scope were reviewed; reconciliation scanner
run; no checkpoints or queues advanced. Deploy web assets only, no backend change.

Source SHA-256: shared notebook helper
58C51E45A5D8F942747AE665B65E03BD65939D60BDB7484D260BCE9F391A2FED;
comment rail D1827E23CE3CC736FE3229B274AA695C65325779FBBAE0FA98A30D9BDBBFF1F5;
notebook stylesheet 0AE682AE7AAC34CE916947F40F958463CB55B9879F81593E3BFA6F6439B45111.
Production asset build and type checking, all 901 frontend tests and lint passed.

## Latest-position whole-cell outline — December 7, 2026

The shared move-tree renderer assigns the notebook highlight to the containing
move group when a variation control is present, or to the move button otherwise.
The tooltip remains on the move. This fixes the text-only outline without changing
stored annotations. Regression coverage checks grouped and ungrouped moves.

Adult mobile needs no port: its latest-position Container already wraps the full
native move child, including its controls. Kids has no notebook or analysis
workspace, so this change is not applicable. Reconciliation scanner completed;
checkpoints remain unchanged. Deployment requires rebuilt web assets only.

Working-tree SHA-256: move-tree renderer
D646DBC76C688D1E13E9A78C6BB3D1AF84AD68B6D53067CA3F5031CE4EBAF685;
notebook stylesheet
174BE139B93A7886E1018BE7E8F2306CEF5D6E4B8A6EC26D66120650A36BF91F.
Production asset build/type checking, all 901 frontend tests, lint and format
checks passed. Both notation layouts and light/dark themes were reviewed in the
local preview.

## Notebook activation gate — December 7, 2026

The web header reuses the shared engine header styles and switch with an exit
icon. Right-click now stages a plan without activation. The gate activates it or
pauses server replies while retaining the plan. Plan edits pause first; failures
retain the previous active plan. Staged plans persist with an actual-move anchor
and rebase on reopen. There is no data migration or new server compute.

Adult mobile implemented now within the session's authorization: ordinary and
Three Kingdoms notebooks share the persisted plan contract and native switches,
with active/paused labels and translated actions in all eight app locales. Kids
is not applicable: it has no notebook or conditional-plan interface, and shared
gameplay transport/rules are unchanged. Both sibling instructions and reconciliation
records were reviewed and the scanner ran. Broad checkpoints remain unchanged.

Deploy rebuilt web assets and the adult app update. Existing active server
forecasts retain their meaning; no backend or deployment-script change is needed.

Working-tree SHA-256:

- `ui/analyse/src/gameNotebook.ts`: `d59347561914707260ed6b90530b6eae92b140af58a93998a98e76b8e443f359`
- `ui/round/src/variants/kingdomNotebook.ts`: `af133bd7a59b203a3f8aead90b37e7040846ebf5a9a67329da3c5a8bd99994b6`
- `ui/lib/src/game/premovePlan.ts`: `7ce512c585394d71c59b7de3e40be1ec687b4119eab11c8737c24c5900a32691`

Web production build/type checking, 904 frontend tests, lint and format checks
passed. Translation XML validation and translation lint passed (existing warnings
only). The live local game verified staging, activation, automatic pause on plan
edits and reopen persistence; desktop, intermediate and phone layouts were reviewed
in dark/light themes. Native validation is recorded
in the sibling reconciliation report.

## Notebook comment action removal — December 7, 2026

The in-game notebook omits the comment action row, including Clear Comment.
The textarea remains editable; Study and ordinary analysis retain their controls.
Removed the superseded notebook action spacing and icon branch. Production asset
build/type checking, lint and formatting passed; live preview confirms no clear
button.

Adult mobile: no change needed, its native notebook already uses editable comment
fields without a separate clear button. Kids: not applicable, no analysis notebook.
Reconciliation scanner ran; checkpoints unchanged. Web assets only, no backend or
data change. Source commentForm SHA-256: 34A6ADE824C81BF333E46C8AE29E4133DE86A0735A250937A944D2B89C1D9DA9.

## Notebook review fixes, December 8, 2026

Website base `ffdb846b5a3d861535657cd02797eaef04791cde` and adult base
`58ebaa2ba201aaf4559e0235b2b7a75b204c980a`. See the scoped SHA-256 entries
under `gameNotebook` in the adult app's reconciliation receipt.

Both clients restrict the live notebook to correspondence and unlimited games,
including bot opponents. They remove staged descendants on branch deletion,
check queue versions, distinguish note and plan failures, and use the shared
Jieqi hypothetical picker without odds. Only an explicit exit can confirm
discarding a conflicting note. Study transfer and indefinite retention are unchanged.
The scrolled menu and Three Kingdoms clock fixes are web layout changes.
Kids has no notebook or pre-move plan surface. Its live game and puzzle contracts
are unaffected. Neither broad checkpoint advances.

Deploy server and assets together before the adult app. Earlier clients need
a refresh or update to change a queue. No database migration is required.
Verification covers 11 focused Scala tests, 907 web tests with a final 43-test
focused rerun, mobile static analysis and 11 native tests. Chromium checks used
the local preview with simulated write failures and variant fixtures.

## Website localization source audit, December 8, 2026

Added 2,561 English source entries for website pages, gameplay and analysis,
the games catalogue and learning materials, moderation, forms, account emails,
notifications and study messages. Browser and Scala keys use the existing
generation pipeline. Account validation codes and response fields retain their
previous meanings. Existing destination locale files were preserved.

Adult mobile **inherits server copy** in account email, inbox and push delivery.
Its native interface uses Flutter ARB resources, and its authentication and
notification consumers already use the stable codes and payload structure.
Xiangqi Kids **inherits account emails**. Its authentication messages use the
same stable error codes, and its game, puzzles and account screens have separate
native ARB copy. Website catalogue, analysis, study and moderation UI do not
apply to Kids. Neither app needs a Dart change or a release for this pass.
The reconciliation scanner ran for both checkouts. The checkpoints and queues
stay at their existing reviewed revisions.

Website base `ffdb846b5a3d861535657cd02797eaef04791cde`. SHA-256 of the eight
changed English source XML files concatenated in namespace order with a newline
separator is `ec13acaa86edd5c29af828e01e46593fea945dc4607d37547079b656decbd35d`.
Deploy the rebuilt website server and browser assets together. No data migration
is required. Verified the original English at 936 server call sites, generated
English and French-fallback browser resources, 6,099 XML files against the
translation DTD, and 907 frontend tests. Native runtime tests did not run.

Remaining audit items include standalone outage pages, text emitted by some
third-party controls and raw import diagnostics, and a residual pass over
inherited administration and long-form copy. Editorial material such as blog
posts and CMS pages uses its existing content workflow. The audit did not
exercise every signed-in route in a browser.

## Localization review fixes, December 8, 2026

Website base `ffdb846b5a3d861535657cd02797eaef04791cde`. The eight English XML sources in
namespace order, joined with a newline, now have SHA-256
`ec8c94e1470e897cba6921eeb6e4ae9dc75961fe854441e87c738361c904b90c`.

Adult mobile inherits the notification fixes. Newly keyed English notifications
require no extra recipient read. Private message text, inbox routing fields,
correspondence data, authentication codes and validation responses retain their
original contracts. Kids inherits account message fallback and keeps its native
authentication handling. Neither app needs a Dart change. Website course metadata,
catalog filters, accessibility and browser formatting have no native counterpart
to update. The scanner ran for both apps without advancing either checkpoint.

Scala compile, nine translation tests, TypeScript checking, 907 frontend tests,
XML validation and generated browser checks in six locales passed. Translation
lint reported warnings only. No native runtime or live push delivery tests ran.
Deploy the server and rebuilt browser resources together. No data migration or
historical notification rewrite is needed.

## Browser localization payloads, December 8, 2026

Website base `ffdb846b5a3d861535657cd02797eaef04791cde`. The ten English XML
sources (ancientManuals, broadcast, gameCatalog, insight, jungleLearn, learn,
nvui, site, web, xiangqiLearn), joined with a newline in that order, have SHA-256
`37cfee24505a332868bc24bd2ac1f1c5ff297b29a43588ea68e948b8e414c433`.

The main app uses its own localization resources and receives the same rendered
notification content. Kids also uses native resources and does not load the
website lesson, manual, database or accessibility bundles. Neither app needs
code changes. The reconciliation scan ran for both without moving checkpoints.

Generated output matched for 1,066 relocated keys across 150 locales. All 907
frontend tests and 10 Scala translation tests passed. No native tests ran.
Deploy the server and browser assets together. No API or data migration is needed.

## Translation catalog cleanup, December 8, 2026

Website base `ffdb846b5a3d861535657cd02797eaef04791cde`. The 580 changed
destination XML files, concatenated in Windows path sort order, have SHA-256
`6db60dd9338b9d0ecc7cfa353850a9549bade1c4cc28aa1643695e28175df07e`.

The adult app snapshots only active English puzzle themes and Jungle-specific
messages from the relevant catalogs. None of the removed entries are included.
Kids uses its own localization resources. Neither app consumes the website's
study tour or these browser labels. No native changes or API updates are needed.
The scanner ran for both apps without advancing either checkpoint.

Verified all 580 compiled catalogs, XML validity, production asset generation,
907 frontend tests, 10 translation tests and 4 puzzle theme tests. The Hungarian
study links and Esperanto PGN step were checked in Chromium. No native tests ran.
Deploy server templates and rebuilt translations together. No migration is needed.

## Website destination translations, December 8, 2026

Adult mobile now includes the Vietnamese Jungle Chess setup, rules, appearance
and result labels and the Simplified Chinese title from the website. The existing
snapshot refreshed 37 Vietnamese entries and one Chinese entry and reproduced
all 79 playable lessons. The snapshot also uses the website's short variant
name for the existing native `playersJungle` label in Simplified Chinese and
Vietnamese. The Traditional Chinese catalog supplies its own `鬥獸棋` label.
Flutter regenerated the localized getters. The app
also receives the server's localized Opening Trainer responses, account emails
and notification text through its existing clients.

Xiangqi Kids receives the localized account emails through the shared server.
Its game, puzzle and account interface uses its own Flutter catalogs. Kids has
no Jungle Chess, Opening Trainer, or adult analysis and catalogue screens.
The reconciliation scanner ran for both checkouts. The adult app's broad
checkpoint remains at its reviewed revision. The Kids checkpoint was already
unset and this narrow review leaves its pending baseline work open.

Website base `ffdb846b5a3d861535657cd02797eaef04791cde` and adult base
`58ebaa2ba201aaf4559e0235b2b7a75b204c980a`. Snapshot source SHA-256 values
for `site/zh-CN.xml` and `site/vi-VN.xml` were
`64f168e9b23da6a96cd90c1f7d9e01362834551e5cad98afa668f6e8824b93a2` and
`2ca794c40f95ca2dc1bf6c2456c3917e336b24e0a4db9f551f6743d1888738c6`.
The later Vietnamese color and special-move labels changed the source fingerprint.
Regeneration and `--check` confirmed the native lesson and label payloads were
byte-for-byte identical after updating their provenance.

The Jungle snapshot check, generated Dart formatting, fatal-info analysis
and 36 focused Flutter tests passed across the Jungle course, Opening Trainer,
play pages and player profiles. Two visual widget tests confirmed that the
native Vietnamese rules screen shows its localized title and rules in light
and dark themes. Deploy the
website server and translation assets for server-rendered messages. Ship the
adult binary for its refreshed native strings. No data migration is needed.

### Puzzle map playback preferences · 2026-12-14

The adult player centers the portrait board and shares rated, continuous and
background image preferences through the signed-in website account. Guests
keep local choices. Kids uses its independent layout and local settings.
Ship the website API and assets before the adult app. No migration is needed.
See coursePreferences in both app receipts for fingerprints and verification.

### Puzzle map website navigation · 2026-12-14

Website a02ad75fa6 with working tree SHA-256 prefixes 1961f275e546 (map CSS)
and 23557ac3e492 (map TypeScript) removes the map exit link and keeps the
site dropdowns accessible. Neither native app uses the website header or
its overflow rules. No mobile change or migration is needed. Rebuild web
assets. Playwright checks the last menu item over both map and player.

### Puzzle map desktop rails · 2026-12-14

Website a02ad75fa6 with puzzle.map.scss SHA-256 prefix bab402f5d680
mirrors the regular puzzle tools rail to center desktop playback. Verified
the board midpoint at 1260, 1440 and 1722 pixels in Edge. Rebuild website
assets only. Neither adult nor Kids native layouts consume desktop CSS.

### Puzzle Map loss weights · 2026-12-14

Website a02ad75fa6 with PuzzleMap.sqlite3 SHA-256 prefix e658b1c0bac9
removes only the lesson multiplier from eligible losses. Both adult and
Kids course sessions submit attempts to the same server scorer. Neither
client computes the rating change. Ship the database with the server and
restart to clear cached lessons. No app update or rerating is needed.
The curriculum audit passed all 6,750 lessons. Comparison with the prior
edition confirmed identical win weights and 438 unrated demonstrations.

### Puzzle Map defense playback and guest entry · 2026-12-14

Website a02ad75fa6 with puzzle.map.ts SHA-256 prefix 8738cb06f339 and
shared course_player.dart 548f443524b9. Adult and Kids now run native
Pikafish on a missed move and rewind the temporary defense. Both retain
their existing sign-in navigation. The guest link belongs to the site.
Ship the web page WebAssembly permission with the assets and translation
and rebuild each app. No scoring migration. Both Dart analyses passed,
along with 6 adult tests and 23 Kids tests. The browser exercised a real
engine reply. The native tests cover recovery without a live engine.

### Puzzle reply timing and settings · 2026-12-14

Website a02ad75fa6 with SHA-256 prefixes baa3a1a7eb5f (solutions.ts)
and c451ab8bfe82 (puzzle.map.ts). All three clients share a 1,000 ms
puzzle search budget and count elapsed work toward reply timing. Kids
passes the budget through the native bridge and preserves 3,500 ms for
bot hints. Rebuild both mobile apps, including the Kids native library,
and publish web assets. The shared website dialog only affects the web.
Verified 70 web puzzle tests, 48 adult tests, 256 Kids tests with one skip,
and a Kids Android debug build. No iOS build on Windows.

The mobile website toolbar (puzzle.map.scss SHA-256 prefix cf58dd02bccb)
uses the bottom edge below 940px. Checked 360, 390, 540 and landscape 844px
in Edge. This website layout change does not affect either native app's
independent navigation. Deploy with the same UI assets.

## 2026-12-19 · Regular mate deviations

Website base `a02ad75fa6f3ea6da73a62a67aab23bb27cd85ca`. SHA-256 prefixes are `31d3e0dfa817` for the WebAssembly engine, `102c7df59ef6` for the source archive and `eba3481f04f0` for the two-second timing in `ui/puzzle/src/solutions.ts`. Early results retain the one-second display floor. The existing scoring rule for a complete unresolved evaluation now applies at two seconds. Hints, tactics, Puzzle Map, the allowance and rating logic are unchanged.

The adult app uses the same verified native solver snapshot and two-second controller deadline. The native snapshot check, production web build, 117 focused web tests, engine smoke tests and anonymous oam4K preview passed. No Flutter or phone run for this revision. Kids follows published solutions and has no off-tree mate evaluation to port. Ship the hashed web assets together and rebuild the adult application for its next release. No server migration or checkpoint change. The requested local preview remains available.

## 2026-12-19 · Remaining-move feedback

Website base `a02ad75fa6f3ea6da73a62a67aab23bb27cd85ca`. The regular mate fallback now says “No mate within remaining moves” in English, with corresponding web translations. The specific message still shows the required count when available. SHA-256 prefixes are `df9e8f052690` for translation/source/puzzle.xml and `5915b0cca711` for the adult app English catalogue. Adult localization sources and generated fallback strings match. Kids has no off-solution mate evaluation. The production web build, XML validation, translation lint, 117 focused tests and local preview check passed. No mobile build was run. Release with the ordinary web translations and next adult build. No migration or checkpoint change.

## 2026-12-19 · Shortest published puzzle solution

Website base `a02ad75fa6f3ea6da73a62a67aab23bb27cd85ca`. SHA-256 prefixes are `51022c0e2063` for solutions.ts, `90c36bbe5332` for ctrl.ts and `10bbd531136e` for the English puzzle catalogue. Regular puzzle success feedback compares player turns to the shortest published line, including alternative published solutions. The original primary line still sets the allowance. The adult app uses the same comparison in both panel sizes (puzzle_panel.dart `ca47cee25847`). Kids has its own solution-only reward flow and no regular solve comparison panel. Puzzle Map is unchanged.

Production assets, translation generation and checks, scoped lint, 118 focused web tests, 36 adult app tests and scoped Dart analysis passed. The local preview showed tT6ym at 390, 1152 and 1440 pixels. Ship the web translations and bundle together and include the adult changes in the next app build. No schema, API or checkpoint change.

## 2026-12-19 · Regular puzzle feedback

Website base `a02ad75fa6f3ea6da73a62a67aab23bb27cd85ca`. SHA-256 prefixes are `09d13a1add53` for feedback.ts, `73c73d602ed9` for xiangqiAdjudication.ts and `dbe63e1493bd` for the English catalogue. The adult panel (`5c2968be44b7`) uses the same short encouragement and separates a proved defense from an inconclusive search. Download progress stays specific to the browser. No changes to ratings, deadlines or retry behavior. Kids uses a separate solution-only flow without these alternative evaluations. Puzzle Map is unaffected.

The production asset build, scoped formatting and lint, translation validation, 119 focused web tests, 36 adult tests and scoped Dart analysis passed. Checked the ykfQ9 preview and English message widths at 320, 390, 1152 and 1440 pixels. Ship matching web translations, styles and scripts. Include the adult changes with the next app build. No migration or checkpoint change.

## 2026-12-19 · Regular puzzle prompt scrollbar

Website base `a02ad75fa6f3ea6da73a62a67aab23bb27cd85ca`, `ui/puzzle/css/_tools.scss` SHA-256 prefix `d0cfeadb8180`. Text in the puzzle feedback panel now sizes naturally. Reproduced the one-pixel overflow on 4w4VY at 946 and 1152 pixels. Verified the rebuilt preview at 320, 390, 946, 1152 and 1440 pixels with scrollbars enabled. Scoped formatting, Stylelint, production build and 119 focused tests passed. Adult and Kids use native layouts outside this web CSS scope. Deploy the standard web assets. No app, API, data or checkpoint change.

The follow-up meter check used “No mate found” with eight moves left. The original stylesheet produced a six-pixel scrollbar. The first fix removed scrolling but the text still exceeded the line box by one pixel. The final shared instruction padding (`_tools.scss` SHA-256 prefix `4aea921eceb2`) eliminates the overflow. Verified with visible Edge scrollbars at all five widths and added a passing regression test in `tests/puzzle-feedback.spec.ts`. The same web-only release and mobile disposition apply.

## 2026-12-25 · Puzzle Map piece marks

On website base `94b3ddce06c1`, the map player (`puzzle.map.ts` SHA-256 prefix
`233d0f05f162`) frames each authored piece with outlined gold corners. LiXiangQi
Mobile and Xiangqi Kids use the same corners in their native course players.
Regular board circles, hint arrows, credit and saved progress are unchanged.

The 6,750-lesson audit matched all 867 piece-only turns to their solution
origins. Native fixtures cover e5 in lesson 12 and Black's i1 in lesson 9.
Both Flutter suites, analysis and Android debug builds passed. Release the
web assets and rebuild each app independently. No API, data migration or
checkpoint change. iOS packaging requires macOS.
