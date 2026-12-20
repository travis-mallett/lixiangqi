# Live puzzle publication

Puzzle Studio prepares content locally and publishes through the running LiXiangQi application. Production MongoDB is authoritative for published membership, author revisions, ratings, votes, and rounds. Ordinary website deployment does not install or restore live puzzle collections or the games database.

The website package includes a separate, read-only [Puzzle Map curriculum](puzzle-map/README.md). Its frozen examples and lesson order are maintained in the website repository. Changes to the live puzzle inventory do not rewrite this file. See [Maintaining the shared puzzle course](puzzle-map/maintenance.md) for replacement and release checks.

For the website and adult app, the [puzzle map design guidelines](puzzle-map/design-guidelines.md) cover art direction, navigation, motion and rendering. They include a still and a motion study of the approved first map.

## Operator workflow

1. For **Live Site** publishing, give the operator account `PuzzleCurator` permission and create an OAuth token with the dedicated `puzzle:publish` scope. Set `LIXIANGQI_PUZZLE_TOKEN` in the environment that launches Studio. Tokens are never saved in Studio settings, review documents, or logs.
2. Set the HTTPS publication origin and Snapshot deployment transport directory in Settings. **Refresh live snapshot** and **Auto Start** download a fresh verified production snapshot over SSH, reconcile the live inventory, and import native source games for discovery without starting Local Preview or stopping the website. The transport directory contains the existing deployment credentials (`authorized_keys.txt`); credentials are never copied into Studio settings. **Use downloaded snapshot** imports the existing local snapshot without downloading. Discovery, engine verification, solution construction, and classification use local databases and local engines. Refresh queues source games; **Start** on Discover scans them, and Auto Start starts discovery automatically. Publishing itself does not require a new production snapshot.
3. In Puzzle library, filter categories and the **New - Ready for Publication**, **Published**, or **Retired** pools. Output with a supported basic kill pattern or **Winning Material by Double Attack (捉双得子)** appears automatically. Mate-in-1 through mate-in-8 are auxiliary tags and never qualify alone. Publishing withdraws previously published puzzles that lack a supported category. Pipeline queues are not library pools. Published/Retired reflect the last downloaded server inventory; the Changes column shows local edits.
4. Select one or multiple puzzles and use **Withdraw**, **Reject**, **Edit tags**, or **Restore** below the list. Rejected new puzzles are excluded from publishing. Retired puzzles retain their content and identity.
5. Choose **Publish to Local Preview** (selected by default), **Publish to Live Site** (off by default), or both. Preview startup downloads and restores the snapshot, then provisions **testing123 / testing123** with admin and puzzle-curation permissions and a repeatable publishing token. Studio uses that token automatically for loopback preview destinations; there is no preview token or login prompt. The default address is `http://localhost:9663`. Live publishing uses `LIXIANGQI_PUZZLE_TOKEN` or prompts for a token kept only for the Studio session. Click **Publish** to sync all ready additions and local changes. There is no limit on the number of changes selected for a sync. The Publish progress bar shows cumulative changes for each destination, including progress resumed after a connection loss. Bounded API requests happen internally. Failures appear in Activity; requests and receipts are retained under Studio's state directory.

6. After a connection loss, click **Publish** again. Studio checks the interrupted batch's durable server receipt and recovers an accepted request unchanged. Unsent batches are archived and rebuilt after refreshing the server inventory. Server recovery continues while Studio is disconnected. A conflict downloads the full current inventory, retains local edits, and archives the remaining stale queue; inspect the library before publishing again. The next attempt builds fresh batches rather than trying the next stale batch. Activity reports preparation and comparison counts, server status, and elapsed time during waits. Fresh batches use a new progress total after recovery.

The environment token is checked by the normal server OAuth layer; both scope and curator permission are required. Redirects and non-loopback HTTP origins are refused by the client. Local HTTP requests bypass proxies. Preview has a separate catalog, outbox, and receipts under the Studio state directory; it never confirms changes in the live inventory. When both destinations are selected, each is attempted and failures are reported separately. MongoDB is never exposed to Studio.

## Completed game analysis publication

Discovery automatically uploads each completed game analysis to the configured Live Site. Start, Re-scan, and Auto Start request the existing session-only `puzzle:publish` token when needed. The command-line discovery script uses `--publication-origin` (default `https://lixiangqi.com`) and `LIXIANGQI_PUZZLE_TOKEN`, or a hidden token prompt in an interactive terminal. It checks access before starting engines. Preview selection in Publish does not redirect discovery uploads.

Native discovery searches retain the complete source-game history and its persisted ruleset. Tiantian searches restrict root moves using the same native rules as the website, including must-vary chase restrictions. Historical unrestricted games retain their own rules. Jieqi, Mini Xiangqi, and Three Kingdoms sources are outside standard Xiangqi puzzle discovery; their data remains in the full preview archive. Puzzle verification still starts from the isolated puzzle root. Search caches distinguish the rulesets. Native source snapshots now include the ruleset; refresh older snapshots before starting Discovery.

For a saved native upload rejected with `Missing or illegal best move` after discovery analysed an isolated board, stop Discovery, refresh its source snapshot, and run the following local repair. The default is an inspection; `--apply` backs up each affected unpublished analysis, its job, publication queue, and depth coverage under the recovery directory before requeuing it. Original analysis rows remain available until replaced by successful reanalysis. Other completed work and candidate evidence are preserved. Restart Discovery after the repair; no website deployment or production migration is required.

```powershell
.venv/Scripts/python.exe -m tools.data_migration.20261103_native_discovery_history --database data/local/xiangqi-puzzle-mining.sqlite3 --recovery data/local/puzzle-studio/recovery --apply
```

Add `--snapshot` with the verified current snapshot directory to also reject historical mining jobs for unsupported native variants. Their source data, completed analysis, and candidate evidence remain recoverable; they are excluded from further discovery and analysis publication.

Each discovery worker saves the full analysis and its pending delivery atomically, then uploads independently. Multiple workers can upload simultaneously; no database transaction is held while waiting for the website. Transient upload failures are retried with a bounded backoff for up to six minutes, so a destination restart or network blip does not stop engine work that other workers have in flight. A failure that outlasts the backoff stops the run with the analysis still saved; restarting Discovery retries pending uploads concurrently without rerunning engine analysis. Publish can also deliver pending analyses. Credentials are never written to the queue, settings, logs, or command arguments.

Publish also uploads discovery's completed full-game analyses to each selected destination, including games with no puzzle candidates. It selects the deepest retained completed run for each game and checks destination depths in batches of 100 before decompressing or uploading evidence. Interrupted, rejected, and partial discovery jobs are excluded. Catalog source aliases resolve to the canonical catalog game; native IDs stay tied to their production origin, including when publishing to a preview restored from that origin.

The application stores these results in the normal `analysis2` collection. A conditional write replaces an existing result only when the incoming depth is strictly greater. Depth is the minimum achieved search depth over the game's nonterminal positions, never the requested setting, engine version, timestamp, or node count. Equal and shallower results leave the existing analysis unchanged. Older server records without retained depth are preserved: their quality cannot be compared, so replacement could cause a downgrade. New Fishnet results now retain depth too. The unique analysis ID protects simultaneous publishers and late Fishnet results from overwriting deeper analysis.

Native publication verifies the complete move history and initial position, marks the game analysed, sends the normal analysis completion events, and removes queued or acquired Fishnet work. Retrying publication also repairs interrupted completion. Catalog results appear when their game is loaded in the analysis board, with the same score and variation projection. The progress bar reports the analysis phase separately from puzzle changes.

The curator API adds `POST /api/puzzle/publication/analysis/inventory` and `POST /api/puzzle/publication/analysis`, under the existing `puzzle:publish` scope and `PuzzleCurator` permission. Reads use `GET /api/analysis/catalog?id=...`. Native game analysis reads keep their existing routes. Each successful upload confirms the retained depth; fresh server inventory is the durable retry checkpoint, so resetting preview cannot leave a stale local uploaded flag.

No production migration or deployment step is required. The normal application/asset deployment includes the endpoint and viewer changes; `push-local-live` already fingerprints these inputs. Studio adds and backfills a local per-run depth index from the retained compressed evidence without changing that evidence.

## Studio pipeline numbers

The overview separates retained inventory from completed work:

- **Retained candidates** counts source positions, including positions not yet verified.
- **Categorizer pool** counts checkmate and tactic candidates with an accepted, complete current-policy solution. Categorized and uncategorized members remain here after every run.
- **Needs category updates** counts pool members missing a current category check or the resulting classification snapshot.
- **Ready to publish** and **Published** describe authored publication inventory, not categorizer input.

The Categorize card divides its pool into **current** and **needs updates**. Its
matched/unmatched counts describe current members only. **Category checks** counts
completed candidate/category pairs at the current versions, so its denominator is
pool size multiplied by category count. An inconclusive attempt remains retryable.
Adding a category increases required checks; changing a version invalidates only
that category's checks. Neither operation removes puzzles from the pool.

Discover reports source games scanned at the current discovery version. Separate
**Verify & construct checkmates**, **Categorize checkmates**, **Verify & construct
tactics**, and **Categorize tactics** cards each have their own Start/Stop buttons
and repeat controls. Each verifier reports eligible solutions for its candidate
type. The tactic categorizer detects `winningMaterialByDoubleAttack` and selects
the capture endpoint; that detection is currently switched off
(`classification_job.DOUBLE_ATTACK_DETECTION_ENABLED`), so only the other tactic
categories run and already-tagged puzzles keep their tag. Raw verification
evidence is retained. Auto Start starts
discovery and all four evidence stages; worker settings apply per type. Worker
**Running/Stopped** reflects Studio's actual process state; historical database
claims are not shown as running work.

Normal **Start** performs incremental category work. **Force recheck…** deliberately
repeats same-version logic against the same eligible pool, using saved solutions
and engine evidence. **Audit published themes** is a separate frozen-release audit.

Scripts upgrade local mining storage to schema 16 transactionally, without an
automatic full-database backup. Opening Studio does not migrate or back up data.
Stop old workers before upgrading and restart Studio after updating.
[Studio performance](PUZZLE_STUDIO_PERFORMANCE.md) describes the indexed live
views, installation, refresh behavior, and measured read latency.
Category endpoints are stored separately from immutable verifier evidence;
existing categories retain their solution lengths. The live site needs no
migration. See the [pipeline specification](../tools/xiangqi_data/puzzle_mining/README.md)
for the tactic thresholds and reverse fork detection rules.

## API and ownership

- `POST /api/puzzle/publication`: `{operationId, digest, changes}`. Each change supplies `puzzle`, `expectedDigest`, `expectedRevision`, and `provenance`. New records use null preconditions and verified assessment provenance. Existing records require the exact inventory digest/revision.
- `GET /api/puzzle/publication/:id`: durable status (`submitted`, `applying`, `visible`, or `conflict`), progress, errors, and the original request.
- `GET /api/puzzle/publication/inventory?after=ID`: at most 100 authored records, revisions, and a publication version. Reads during publication conflict; clients must reject a paginated inventory whose version changes.

The shared puzzle module owns validation and publication. It rejects user-owned fields, duplicate IDs, missing source snapshots, malformed source/solution data, incompatible solve identities, stale revisions, and operation-ID reuse with a different digest. Identity comprises puzzle ID, source identity, FEN, and solution. A changed solve requires a new puzzle ID; retire the old content explicitly. Retired content remains addressable by direct ID and historical rounds.

Offline assessment application preserves the puzzle ID for category-only changes and reuses saved IDs when a previously withdrawn solve returns. Categorization carries completed categories and evidence into existing authored entries; local admission rejects a second ID for the same source game, FEN, and move line, including retired entries. The server check remains a final integrity boundary.

For local databases affected by the former category-only replacement bug, stop Studio workers and run the following from the repository root. The default is an inspection; add `--apply` to repair. It backs up both SQLite databases and the outbox under the state directory's `recovery/solve-identity-*` folder, preserves reconciled live IDs and assessment history, and removes redundant local publication rows. It archives and removes only outbox batches whose duplicate solve identities guarantee rejection before server journal admission; potentially accepted operations require receipt reconciliation. No live data or deployment migration is involved.

```powershell
.venv/Scripts/python.exe -m tools.data_migration.20260913_puzzle_solve_identity --database data/local/xiangqi-puzzle-mining.sqlite3 --catalog data/local/puzzle-catalog.sqlite3 --state-dir data/local/puzzle-studio
```

The repair is resumable. For recovery from a faulty repair, stop Studio and restore both database backups from the same recovery directory (including removal of their stale SQLite WAL/SHM sidecars); retain the archived outbox for inspection before resuming publication. Restart Studio after updating its Python tools.

Canonical JSON sorts object keys, preserves array order and Unicode, and writes finite numbers in plain decimal form without insignificant zeroes. SHA-256 covers `{changes}` for requests and normalized authored content for puzzle digests. `retirementReason` is normalized to null when absent. Author revisions also guard against an ABA change that restores an earlier digest.

Publication only changes authored fields and their ownership metadata. Ratings, plays, vote totals, daily dates, moderation flags, rounds, and source user profiles are not restored or replaced. Effective themes combine `managedThemes` with `communityThemes`. The theme-vote projection and tagger preserve this ownership. Theme writers use a vote generation and author revision when denormalizing so neither concurrent votes nor publication are erased by a stale projection.

## Journal and recovery

`puzzle2_publication` contains permanent requests/receipts and a singleton control record. The control record serializes publication across application processes. There is no expiring lease that can authorize a second publisher underneath a suspended worker. Workers may replay the same operation safely using revision checks and guarded phase changes.

The entire batch is validated before any puzzle is changed. Its plan stores the previous authored content durably before application. Content, journal, and selection writes use majority acknowledgment with journaling. A database error leaves the operation recoverable; a semantic conflict before application is terminal. A crash during application resumes forward. Do not reset the control record or restore an old puzzle database snapshot to recover a publication: that would lose newer user activity. To undo an editorial mistake, review a new operation using current revisions and the retained previous authored content.

Application startup polls the journal, including work left by a previous process. A disconnected client may query its receipt or resubmit its exact request. Completion is recorded before releasing the control record. Receipts are not expired.

## Selection and visibility

Publication retains the existing small-catalog rating-banded paths. It rebuilds only the affected angles (including mix), reading a compact ID/rating/theme projection rather than source snapshots or user histories. Rebuilding mix still requires reading and sorting the active inventory. No engines run on the server.

Each path-build attempt uses distinct immutable generation IDs. After all pages are durably written, the winning generation map is recorded in the journal; one atomic control-document update activates it. Interrupted and competing attempts cannot mix pages. Existing sessions retain their old immutable path positions. All training lookups check current retirement and theme eligibility. An already-issued puzzle can still be completed normally after retirement.

`visible` means authored writes and selection activation have completed. Theme counts use a cache keyed by the publication version, so an old in-flight count load cannot conceal a new publication. Anonymous pools expire within one minute and revalidate active IDs on each response. Daily results likewise revalidate active membership before serving cached HTML; the next daily lookup replaces a retired daily. Thus cached pools may delay additions for up to one minute but cannot indefinitely serve retired content. Requests already in flight can finish with the previously issued puzzle.

The application also schedules hourly path refresh through the same journal to follow live rating and community-theme changes. Superseded generated paths are collected after two days; sessions expire after one hour, and historical playback does not depend on paths. The former collection-replacing path cron and offline content installer have been removed. Do not run copies of those retired programs against production.

## Deployment and preview

The test-account bootstrap is restricted to the fixed `lixiangqi_preview` database. It uses the application's compiled password hasher, preserves previous account/token documents under `data/local/preview-account-backups`, and runs after snapshot restoration on every preview startup. It does not provision accounts in production. The documented test password and token are public preview fixtures.

The first deployment requires `tools/data_migration/20260912_puzzle_publication_v1.py`. The September 12 live audit found that all 108 installed puzzles lacked source snapshots, retirement fields, and theme ownership. With writers stopped, deployment resolves missing snapshots from the server-owned catalog or native games, validates the entire inventory, retains immutable original MongoDB documents and per-record plans, adds only missing metadata, and verifies preservation before startup. It does not publish, retire, relabel, replace, or delete puzzles. Interrupted migration resumes from the retained plans; code rollback completes additive metadata before allowing old writers to resume. Existing unversioned selection pages remain readable until the application generates replacements. New publication indexes and the control record are initialized idempotently by the server.

`push-local-live.ps1` and its transport reject data files in application payloads. The transport moves the existing server `data` directory once to a stable sibling `<remote>-data` directory and links application releases to it. Rollout and rollback never install or restore puzzle inventories; only the explicit additive migration changes existing puzzle documents. Other existing application migrations retain their own backup/recovery mechanisms.

Disposable preview still restores verified production snapshots with recoverable local backups. Older production exports can lack required puzzle source snapshots. Preview preparation resolves those sources from the local games database, validates the entire inventory before writing, and fills missing required fields only in `lixiangqi_preview`. It preserves IDs, themes, ratings, plays, and user history; it never overlays an authored release. The immutable production archive retains the original documents, and restarting preview restores that archive before preparation. A missing source game fails startup with the puzzle ID. This local preparation does not migrate production data. Full production snapshot capture is a separate, online environment-data operation. It never stops live services or locks out writes. MongoDB performs a full `mongodump --oplog`; an isolated temporary MongoDB replays that log before producing all three canonical snapshot files. The temporary server uses the production MongoDB image, has no network or production volumes, and disables TTL deletion. Capture/replay errors (including oplog rollover or unsupported concurrent schema changes) fail preview startup rather than publish an inconsistent snapshot. A captured pending puzzle publication also fails; retry after publication completes. The deployment lock excludes deployment/migrations during capture, while normal gameplay and puzzle solving continue. Downloads read the completed immutable files.

Online capture requires the single-node `lixiangqi` replica set. `push-local-live` enables it during the existing deployment maintenance gate, retaining a full pre-conversion archive and checksum under `/opt/lixiangqi-beta-mongo-replica-backups/`. Interrupted initialization resumes on deployment retry or recovery. This is a one-time deployment prerequisite, never an action performed by preview startup. Until deployed, preview reports the prerequisite and leaves the live site running. A point-in-time database copy can still contain an application operation between separate, nontransactional writes; oplog replay prevents discrepancies introduced by the duration of the copy, not transient states already present in production.

## Verification

Python client tests: `python -m unittest tools.puzzle_catalog.test_live`. Studio: `python -m unittest discover -s tools/puzzle_catalog/desktop/tests`. Server Mongo integration: set `LIXIANGQI_PUBLICATION_TEST_URI` to an isolated MongoDB URI, then run `puzzle/testOnly *PuzzlePublicationTest`. The test creates and drops only a uniquely named test database. It exercises concurrent field writes and interrupts database access at successive journal/content/path boundaries before recovering through a fresh publisher instance. The server GitHub workflow supplies MongoDB and runs this test with the normal suite.

Verification trees stay in the local catalog. Upload provenance carries the assessment and candidate identities, verification signature and discovery revision when present, plus a SHA-256 digest of the complete retained evidence. Studio validates provenance for every proposed addition before sending any new batch. Older pending requests are archived and checked by operation ID: accepted operations retain their exact payload, while operations the server never accepted are rebuilt under current publication rules. Obsolete phase tags are removed from outgoing authored content; server receipts retain previous content.

Double Chariots Checkmate (`doubleChariotsMate`, logic `1.1`) is available in the categorizer and Puzzle Studio audit selector. Normal categorization revisits previously assessed candidates for this new category and retains existing category evidence. Results still require agreement across all verified branches. Publish the resulting local changes through Puzzle Studio after deploying the application; application deployment does not modify puzzle inventories. The theme is under Basic Kills / Chariot Killing Methods, and the release payload requires its dedicated icon. No database schema migration is needed.

Throat Cutting Checkmate (`throatCuttingMate`, logic `1.0`) uses the shared category registry, so normal categorization queues its assessment for existing verified puzzles and exposes it in Puzzle Studio audits. Studio tagging, filtering and publication already admit the theme. Older traces without complete decision boards need re-verification before this sequence can be assessed. The theme appears under Basic Kills / Chariot Killing Methods with a dedicated icon required by `push-local-live.ps1` release validation. No schema or production data migration is needed; publish categorized inventory through the normal Studio workflow.

Small Throat Cutting Checkmate (`smallThroatCuttingMate`, logic `1.0`) is registered for categorization and Studio audits. Existing verified inventory automatically receives the new category check; stored evidence and branch agreement follow the same rules as Throat Cutting Checkmate. Studio supports tagging, filtering, and publishing the theme, which already appears under Basic Kills / Chariot Killing Methods. It uses the existing generic icon. No dedicated asset, deployment-script change, or schema migration is required. Deploy application changes normally and publish categorized inventory through Studio.

Double Chariots Threatening the Advisor (`doubleChariotsThreateningAdvisor`) is available in categorization and Studio audits. Normal categorization revisits retained verified inventory for this category, reusing Double Chariots Checkmate terminal evidence when available. Studio tagging, filtering, and publication already support the theme, and the Theme page already lists it under Chariot Killing Methods. It keeps the generic icon. No new deployment asset, script change, or data migration is needed; publish categorized inventory through Studio as usual.

Moon Scooping Checkmate (`moonScoopingMate`) is registered for categorization and Studio audits. Retained verified inventory is automatically reassessed for the new category; missing move ledgers require re-verification. The detector uses bounded legal-move and attack inspections, reusing saved White-Faced General evidence. Studio tagging, filtering, publication, and the Theme page already support the category. It keeps the generic icon. No asset, schema migration, or deployment-script change is required. Publish newly categorized inventory through Studio as usual.

Double Horses Checkmate (`doubleHorsesMate`, logic `1.0`) requires a sole checking horse and a different winning horse that solely attacks at least one initially empty palace escape after the losing general moves there. Captures, shared escape coverage, double checks, and stalemates do not qualify. The shared category registry queues existing verified candidates and exposes the category in Puzzle Studio audits; Studio tagging, filtering, and publication already support it. The existing Basic Kills / Horse Killing Methods theme and lesson now use a dedicated icon required by deployment payload validation. No schema or production data migration is needed. Publish classified puzzles through Studio after deploying the application.

Spring Horse Checkmate (`springHorseMate`, logic `1.0`) checks the final chariot move that releases a horse's blocked leg, followed by sole horse check and exclusive empty-escape control by that same chariot. Restart Studio after updating the tools and use Categorize's normal Start to assess existing verified inventory. Audit selection, tag editing, filtering, and publication use the existing registries. Missing final-decision boards require re-verification. The Theme page retains its Horse Killing Methods entry and teaching lesson, with an updated description and dedicated SVG. `push-local-live.ps1` already discovers all theme assets and checks their packaged hashes, so the new icon is covered without a separate deployment allowlist. No schema or production data migration is required; publish categorized puzzles through Studio as usual.

Smothered Cannon (`smotheredCannon`, logic `1.2`) is registered for normal categorization and Studio audits. Restart Studio after updating the tools and use Categorize's normal Start to assess the added category across retained verified inventory. It requires confinement by the general's own pieces before the final move, allowing at most one remaining palace step controlled by the winner, followed by checkmate from a sole checking cannon with a losing-side advisor as its sole screen. The version change automatically queues older category assessments for rechecking. Required final-decision boards that are missing or inconsistent leave the category inconclusive. Studio tagging, filtering, and publication and the existing Theme page entry already support it. No icon, deployment-script, schema, or production-data migration change is needed. Publish newly categorized puzzles through Studio as usual.

Servant Crowding Master Attack (`servantCrowdingMasterAttack`, logic `1.0`) categorizes verified checkmate or stalemate when every one-step palace destination of the losing general is occupied by its own pieces. It uses only terminal geometry, with no engine work. Restart Studio and use Categorize's normal Start to assess retained verified inventory; existing categories remain current. Studio tagging, filtering, audits, and release admission support the new detector. The Theme page, lesson, and icon already exist, and deployment already packages and validates theme assets. No deployment-script, schema, or production-data migration change is needed. Publish categorized puzzles through Studio as usual.

Double, Triple, and Quadruple Check Checkmate (`doubleCheckMate`, `tripleCheckMate`, `quadrupleCheckMate`, each logic `1.0`) require exactly two, three, or four distinct winning checkers at terminal checkmate in every verified branch. The categories share saved terminal checker inspections and perform no continuation searches. Restart Studio and use Categorize's normal Start to assess these new categories across retained verified inventory. Studio tag editing, filtering, audits, and release admission support them. The Theme pages, lessons, and icons already exist; no deployment-script, schema, or production-data migration change is required. Publish categorized puzzles through Studio as usual.

Iron Bolt (`ironBolt`) and Small Iron Bolt (`smallIronBolt`), both logic `1.1`, require terminal checkmate with a winning cannon and losing general on file e. Exactly two pieces intervene: one losing advisor and one losing elephant, in either order. No other piece may intervene. Any other winning cannon must be off the losing side's back rank at the terminal position (rank 10 for Red's cannon, rank 1 for Black's). A second cannon is not required, and losing-side cannons are unaffected. Other pieces outside the cannon–general segment remain unrestricted. Version `1.1` causes earlier verdicts for both categories to be reassessed. Iron Bolt requires a winning chariot in the terminal checker list, and Small Iron Bolt requires a winning pawn. Additional simultaneous checkers are allowed. Stalemate does not qualify. Both use one shared formation predicate and the existing validated terminal checker inspection, persisting versioned board-bound proof without continuation searches. Every verified branch must match. Studio tagging, filtering, audits, and publication support both. Restart Studio and run Categorize to assess existing inventory. Theme pages and icons already exist; normal deployment asset validation handles them without a script or schema migration.

Old Pawn Searching the Mountain (`oldPawnSearchingMountain`, logic `1.1`) requires terminal checkmate where the final winning move moves a pawn one file left or right along the losing side's back rank (rank 10 for Red's pawn, rank 1 for Black's), and that same pawn gives check. The pawn must already occupy the back rank before the move; advancing onto it does not qualify. Additional checking pieces remain allowed. The final decision board is replayed using the shared final-move validator, and saved evidence is bound to that board, the final move, and the terminal position. Missing or inconsistent move evidence remains inconclusive. Version `1.1` invalidates earlier verdicts for normal recategorization. A pawn merely occupying that rank does not qualify. Stalemate does not qualify. One terminal Pikafish checker inspection supplies board-bound, versioned evidence reused by categorization. Every verified branch must match. Studio categorization, editing, filtering, audits, and publication support the category. Restart Studio and run Categorize to assess retained inventory. The Theme page and icon already exist and use automatic deployment asset validation; no migration or deployment-script change is required.

Stalemate Checkmate (`stalemateMate`), Leisurely Stroll (`leisurelyStrollMate`), Headhunter Cannon (`headhunterCannonAttack`), and Cross-Check Attack (`crossCheckAttack`) use logic `1.0`, except Headhunter Cannon, which uses `1.1`. Restart Studio and run Categorize to assess retained verified inventory. Stalemate tags every terminal stalemate; Leisurely Stroll also requires a final general move. Headhunter Cannon requires an unscreened winning center-file cannon facing the center-file losing general at terminal win. At checkmate, no cannon may give check, including alongside another checker; existing stalemate matches remain allowed. Cross-Check requires check against the winner immediately before their final mating move. Stalemate and Leisurely Stroll need no additional inspection. Headhunter inspects the terminal checker list for checkmates; Cross-Check inspects the preceding board. Both reuse versioned saved proof. The categories support Studio tags, filters, audits, and publication. Existing Theme assets need no deployment-script change or data migration.

Flanking Trio Checkmate (`flankingTrioMate`, logic `1.3`) requires the same chariot, horse, and cannon in one fixed flank of enemy territory for the entire solution, starting before the first winning move. All three must move at least once and each exact piece must check the losing general or control a palace escape at least once during the sequence; other pieces of the same type cannot substitute. Shared escape control counts, using the standard hypothetical general-move inspection including captures. A second trio, replacement, temporary exit, or extra friendly non-pawn occupant disqualifies the solution. At least one tracked piece must give the final checkmate. Winning pawns remain permitted on either flank if they stay at least two orthogonal steps from the losing palace at every position. CnYRJ no longer qualifies. Restart Studio and run Categorize: version `1.3` causes earlier Flanking Trio verdicts to be reassessed. Versioned contribution evidence records the contributing identities across the starting position and every subsequent position. Inspections are cached and stop once all three contributions are proved; no continuation searches are added. No deployment-script, schema, or production-data migration is required.

Mating Methods by Piece Type uses logic `2.0` for all 15 categories. Every
named piece type must make a winning move outside check on every solution
branch; combinations no longer accept a proper subset of their named types.
Restart Puzzle Studio after updating the tools, then use Categorize's normal
Start to reassess the retained verified checkmate pool. The version changes
automatically invalidate old category results without reconstructing solutions.
Wait for categorization to finish and review the library before publishing.
Completed category results replace authored tags on the existing puzzle IDs.
Publish sends those changes as updates, preserving the solve, rating, plays,
and user history; no retirement/replacement or deployment data migration is
needed for this correction. For `xrG6c`, expect Chariot, Double Chariots
Checkmate, and Mate in 8 (plus the internal `mate` tag). Application deployment
alone does not publish the corrected categories.

Cannon Chariot Discovered Attack (`cannonChariotDiscoveredAttack`, logic `1.0`)
categorizes verified mating and tactical solutions in which a winning chariot
leaves the cannon line it was masking, so a winning cannon attacks the losing
general anywhere in the solution. The detector replays the stored decision
boards and uses exact cannon screen geometry; it performs no engine inspection,
piece removal, or continuation search. The theme is registered in the checkmate
and tactic taxonomies, so normal categorization assesses retained verified
inventory of both kinds, and traces without complete decision boards need
re-verification before this sequence can be assessed. Studio tagging, filtering,
audits, and release admission already support the category. The theme, lesson,
and icon already exist under Basic Kills / Other Named Basic Kills, and
deployment already packages and validates theme assets. No schema,
production-data migration, or deployment-script change is needed. Publish newly
categorized puzzles through Studio.

Detonating Mine Attack (`detonatingMineAttack`, logic `1.0`) is the role-reversed
twin of the cannon chariot discovery: a winning cannon leaves the line it was
masking, so a winning chariot attacks the losing general anywhere in the
solution. It also categorizes verified mating and tactical puzzles, replays the
stored decision boards, uses exact chariot line geometry, and performs no engine
inspection, piece removal, or continuation search. It is registered in the
checkmate and tactic taxonomies, so normal categorization assesses retained
verified inventory of both kinds, and traces without complete decision boards
need re-verification before this sequence can be assessed. Studio tagging,
filtering, audits, and release admission already support the category. The
theme, lesson, and icon already exist under Basic Kills / Other Named Basic
Kills, and deployment already packages and validates theme assets. No schema,
production-data migration, or deployment-script change is needed. Publish newly
categorized puzzles through Studio.
