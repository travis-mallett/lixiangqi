# Variant catalogue and profile redesign

Approved November 25, 2026. Xiangqi remains the main game. Jieqi, Banqi and Mini
Xiangqi are flagship variants. Manchu+ and Game of the Three Kingdoms are the
first catalogue variants. This change preserves canonical rules, game records,
replay and browser analysis while limiting each product surface deliberately.

## Product policy

One server-owned catalogue defines tiers, feature permissions, learning links and
appearance coverage. Analysis, Create Custom Game, and Create Correspondence Game
share a picker: circled Xiangqi, a Variants heading interrupting divider lines,
circled Jieqi / Reveal Chess, Banqi / Dark Chess, and Mini Xiangqi, then a divider
and Other Variants. Other Variants opens a responsive thumbnail chooser with up
to four columns, equal preview frames and aligned icon/name rows. Board geometry
fits centrally inside each frame; additional variants wrap without custom sizing. This approved
annotation replaces the earlier contextual-only selector restriction. Catalogue
variants remain directly addressable in editors, replay and supported APIs.
Server validation enforces restrictions, including imports and direct requests.

The homepage retains the three flagship cards and a simple More Variants › text
link beneath them, linking to `/variants`. The old `/variant` index redirects there;
`/variant/:key` rule pages remain available.

Catalogue cards use the shared site themes, typography, spacing and controls.
Each contains a populated board, a short description, Bot, Play a Human (Play
Humans for three seats), Analysis, and personal statistics when played. Manchu+
and Three Kingdoms place Learn and Xiangqipedia in the main action row. Jungle
Chess has a Details and themes disclosure with a larger preview, game style,
coordinates, animal calls, credits and learning links. Larger previews load on
demand. All previews render without starting an engine.

The public Xiangqipedia article inventory was checked on November 25, 2026; neither
Manchu+ nor Three Kingdoms has an article. Per the owner's decision, both cards link
to the Xiangqipedia homepage for now, alongside their existing rules pages. Replace
the homepage destination with each variant's article when it is published.

Human play offers direct challenges or public real-time/correspondence lobby
postings. Automatic rated-pool matchmaking is removed for catalogue variants.
Three-player public rooms wait for all seats. Rematches and notifications retain
the actual variant. Existing contextual setup dialogs are reused.

Catalogue variants cannot create tournaments, studies or rich inbox/external
embeds. There is no existing affected content according to the owner; migration
verifies this assumption rather than deleting unexpected content. Ordinary links,
game history, activity, bookmarks, reporting, exports, editors and direct
spectating remain supported. TV groups these games under Other Variants; Current
Games includes them. TV navigation contains the four main games and Other
Variants; the separate Computer section is removed, while each variant channel
continues to include its computer games. Puzzle pipelines, professional catalogues and cloud/Fishnet
analysis exclude them. Browser analysis remains available with live-game
assistance restrictions intact.

## Appearance

Manchu+ and Three Kingdoms inherit the site-wide board and piece selections,
along with Xiangqi, Jieqi, Banqi and Mini Xiangqi. Every site-wide theme must
cover their board geometries and pieces, including the Manchu banner and the
three armies. Jungle Chess uses its separate artwork catalogue and saves its
manual selections locally for guests and in account preferences for members.

## Estimated Elo and statistics

Each catalogue variant has one pooled Bayesian strength estimate and uncertainty
per player. Display the rounded mean as Estimated Elo with an information icon,
without a question mark or formal Xiangqi rank. The neutral prior is centered on
1500; no public estimate exists before an eligible result. All time controls have
equal calibration at launch (coefficient 1). No unsupported conversion from
Western chess ratings, other variants or official Xiangqi ranks is applied.

Use a Bayesian Bradley–Terry multiplayer estimator with bounded analytical
updates, explicit draws/tied placements, simultaneous updates from the same
pre-result state, and durable retry protection. Three Kingdoms is one event with
three placements, never independently recorded duels. Rating work happens only
at completion, not per move. The system stores versioned model parameters.
Later time-control calibration requires improved held-out predictions and an
explicit versioned release; correspondence is not an infinite live clock.

Model version 1 uses Weng–Lin algorithm 1 with a mean of 1500, initial deviation
350, performance scale `400 / ln(10) / sqrt(2)`, dynamics 5 per result, and a
minimum deviation of 60. Each opponent's expected result is logistic in the mean
difference divided by the combined uncertainty/performance scale. Win, draw,
and loss contribute 1, 0.5, and 0; all participants update from the same priors.
These constants define the site's estimate scale rather than an empirically
validated conversion to another service's Elo.

Eligible results are completed normal-start games under supported standard rules
between distinct eligible registered humans, from direct challenges or public
lobbies, including real-time, correspondence and unlimited play. Exclude bots,
guests, mixed bot/human games, custom positions, handicaps, imports, no-play
cancellations, aborted or invalidated results, and games with recorded hints,
engine assistance or accepted takebacks. Normal resignations, draws and timeouts
after at least one actual move count. All eligible games affect the estimate regardless of
the former casual/rated flag; setup explains this behavior.

Materialized per-user/variant statistics contain completed human-only, bot-only
and mixed game counts and the highest qualifying bot level beaten. Counts are
mutually exclusive; their sum is the total. A bot milestone requires a normal
start and a win without hints or takebacks. Three Kingdoms requires first place
against two bots and credits the lower of their levels. Milestones are personal
progress, not comparable between variants. Historical milestones require evidence
of eligibility. Account deletion and fair-play invalidation cover these records.

The info text explains that results across time controls estimate strength
relative to players of the same variant and that early estimates can change
substantially. Existing rating-visibility
preferences apply.

Recalculate Manchu+ and Three Kingdoms estimates from eligible historical games.
Do not average old accounts or continue the old live/correspondence rating
systems. Retire superseded accounts, writes, pools, indexes and code once migrated.
Preserve recoverable original data for reruns and recovery, not runtime fallback.

## Profiles and leaderboards

The existing profile left rail is the sole selector: Xiangqi, Jieqi, Banqi,
Mini Xiangqi, Other Variants, then Puzzles. These select content in the profile,
not leaderboards or the puzzle dashboard. Remove the duplicated internal tabs.
Keep the username and a short biography preview in the profile header. An inline
More… disclosure expands the full biography, social links and account details;
the chart spans the content width below it. Preserve Activity and Games navigation,
but remove the separate variant game-history tabs and homepage Game History shortcuts.
The Other Variants rail pictogram has no circle. Individual variant names use
their existing circled Chinese character symbols in statistics and leaderboards.

Each of the four main games has one chart overlaying its Live and Correspondence
daily score histories, with distinct labeled lines on a common score axis.
Provide 1M, 3M, 6M, YTD, 1Y and All ranges. Handle empty histories, single points,
unequal dates and keyboard/touch access. The surrounding identity and details
occupy the header above the graph. On narrow screens use the native
responsive layout without duplicating the selectors. Mistboard is a structural
reference only; do not copy its styling, variant list or unrelated content.

Other Variants has no chart. Show only played variants with human/bot/mixed game
counts, Estimated Elo when eligible results exist, and Highest Bot Level as
the highest qualifying victory over the variant maximum (for example, 4/10 for
Manchu+ and 4/5 for Three Kingdoms). Puzzles
retains its own rating history. Hover cards expose only the four main games.

Selecting a graph or date range reveals both plotted lines smoothly from left to
right. Axes and values remain fixed, and reduced-motion preferences show the
complete graph immediately. Adult mobile uses the same behavior in its native chart.

The main leaderboard retains main-game live/correspondence standings and adds a
subordinate Other Variants table: one row per variant and up to three eligible
players using that variant's estimate. No combined cross-variant score, minimum
game/opponent count or activity threshold is imposed.

The Other Variants leaderboard has a themed muted header and matching outline,
with the uncircled list icon and an information button beside its title. There is
no Estimated Elo footnote. The help explains the absence of official rated pools,
feature limits, the site-specific pooled estimate and the recreational leaderboard.
Profile and gallery estimate explanations remain separate.

## Approved preview refinements

- Profile details appear under the username with a short bio preview and an inline
  More… disclosure for the complete bio, social links and account information.
  An available public profile photo stays beside the username. The chart uses the
  full content width. Other Variants has an uncircled rail icon; individual variant
  names retain circled characters. Highest Bot Level displays beaten/maximum.
- All profile charts reveal their lines from left to right in 300 milliseconds,
  with axes and values unchanged; reduced-motion settings disable the reveal.
  Remove the duplicate variant game-history filters and homepage history shortcuts.
- Jieqi capture trays share Banqi's exact outline artwork and neutral treatment,
  while retaining their original left alignment, piece size and first-capture order.
  The shared main-board sizing observes both capture rows, including wrapped
  replay groups, and reserves their height before applying the saved zoom.
  Shared live, analysis, replay and miniature-game consumers display the slots
  without deriving concealed captures from missing material.
- Homepage rated buttons post a canonical rated offer immediately to the live
  lobby. The active button pulses once per second; other rated buttons are disabled.
  A second click, disconnect or page exit cancels the offer, including an in-flight
  creation. Reduced motion uses a static active outline. Retain authentication,
  account eligibility, rank compatibility and canonical time controls. Native pool
  clients can match these rated offers through the shared matchmaking service.
- Remove the top-navigation Donate button. The homepage donation panel remains.
- Friend setup places a Rated checkbox beside the variant picker. Checking it
  uses that main variant's canonical rated clock and random side, while preserving
  the user's casual settings when unchecked. Existing server eligibility and
  opponent rank checks apply. Correspondence keeps its existing automatic ranking.
  Other Variants use their pooled estimate policy. Adult mobile already exposes
  its native rated challenge switch with the same clock and side contract.
- Picker selections use clear text on a neutral themed background with an accent
  edge. The same shared control serves analysis, live and correspondence setup.
- Remove the introduction card below the analysis workspace. Page metadata stays
  available for search and link previews.

## Mobile and deployment

Adult mobile ships corresponding changes to existing profiles, overlaid graphs,
date ranges, leaderboards and web destinations, preserving its native interface.
Update actual HTML/API consumers together with the website contract. Native
variant boards, bots and analysis remain deferred. Kids has no public-profile,
leaderboard or variant catalogue counterpart; verify its Standard-only feed and
gameplay isolation rather than introducing adult screens or variants.

Keep the existing reconciliation checkpoints. Record exact source fingerprints,
tests and release dependencies for the affected consumers separately.

Deployment integrates a sortable migration under `tools/data_migration/` into
the existing `push-local-live` writer-stop, backup, migration and recovery flow.
Verify backups before mutation, validate empty unsupported-content assumptions,
rebuild historical statistics/estimates deterministically, handle unfinished
games, verify results and make reruns safe. Ship server and assets coherently;
coordinate adult mobile's changed display contract.

## Acceptance

Verify feature policy at UI and server boundaries; scoped appearance on mixed
boards; all setup routes and three-seat postings; rating math, draws, ties,
uncertainty, eligibility, assistance flags, concurrency and repeated delivery;
migration replay, reruns and recovery; historical and ongoing games; mobile
parsers and Standard-only isolation. Run applicable formatting, lint, translation,
asset, backend/integration, migration and Flutter checks. Capture every changed
UI surface in light and dark themes at desktop, intermediate and phone sizes,
plus native mobile examples. Stop task-owned verification services afterward.

## Research basis

- [Glickman's Glicko specification](https://www.glicko.net/glicko/glicko.pdf)
- [Weng and Lin, Bayesian online ranking](https://www.jmlr.org/papers/v12/weng11a.html)
- [TrueSkill 2, shared ability across modes](https://www.microsoft.com/en-us/research/wp-content/uploads/2018/03/trueskill2.pdf)
- [Time pressure and chess skill](https://pubmed.ncbi.nlm.nih.gov/17186308/)

Time-control coefficients, initial scale and product eligibility above are
LiXiangQi decisions; the papers do not establish a calibrated xiangqi conversion.

## Additional approved annotations

- Signed-in Puzzle Themes shows the same puzzle history chart as the profile,
  directly below its title and before Healthy Mix. It shares its six calendar
  ranges, 300 ms reveal, keyboard access, themes, empty state and rating visibility.
  The adult app shares its native profile chart, refreshes after returning from
  practice, and removes personal data on sign-out. The public theme catalogue
  response stays independent of personal history. Kids retains its garden/map
  progression, without adding an adult rating-history screen.
- Collapsed gallery cards have equal heights. A fixed preview frame centers
  different board shapes and preserves the current Manchu board size. Expanded
  details can grow naturally.
- Remove the homepage Puzzle of the Day and Updates cards, including their unused
  homepage data loading. Global Chat sits immediately beneath the leaderboard in
  the right rail and follows it when the rails stack on narrower screens. The
  separate Updates and daily-puzzle destinations remain available to their consumers.
