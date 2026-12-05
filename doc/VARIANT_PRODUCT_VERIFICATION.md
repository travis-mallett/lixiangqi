# Variant product verification

Implementation reviewed November 25, 2026 against website base
`d302d1819dc526a35838e66d1492acb55b0896ad`. The approved scope is in
[the product plan](VARIANT_PRODUCT_PLAN.md); exact working-tree fingerprints and
the two mobile dispositions are in
[the reconciliation receipt](VARIANT_PRODUCT_RECONCILIATION.json).

## Delivered behavior

- Xiangqi, Jieqi, Banqi and Mini Xiangqi retain the main-game surfaces. Manchu+
  and Three Kingdoms use the catalogue policy, independent appearance choices,
  contextual play/analysis, and pooled per-variant Estimated Elo.
- Profiles use the six original rail selectors. Main-game histories share one
  live/correspondence chart with six date ranges. Other Variants shows played
  variants and statistics without a chart. Leaderboards add a subordinate table.
- Direct challenges and public live, correspondence and unlimited offers remain.
  Catalogue rated pools, formal ranks, studies, tournament entry and rich embeds
  are removed at their owning boundaries. TV and Current Games retain discovery.
- Result eligibility, accepted-takeback tracking, bot milestones, duplicate
  delivery, invalidation/replay and account deletion use the new canonical
  statistics projection. Historical estimates are rebuilt, not converted from
  the retired ranks.
- Both catalogue cards link to the Xiangqipedia homepage until dedicated articles
  exist, following the owner's final decision.
- Adult native profiles, charts, statistics, leaderboards and web destinations
  consume the new contract. Native variant boards, bots and analysis remain
  deferred. Kids retains Standard-only gameplay and needs no new adult screens.

## Checks

Commands used the repository's Node 24, pnpm 11.15, Java 21/SBT launcher and pinned
Flutter SDK. Existing unrelated working-tree changes were preserved. The task
does not prepare a commit or push.

| Area / workflow                          | Command or check                                                                                                     | Result                                                                                                                                                                                                            |
| ---------------------------------------- | -------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Frontend dependencies and `lint.yml`     | `pnpm install`, `pnpm format`, `pnpm run lint`, `pnpm run check-format`                                              | Passed. Formatting preceded the final build.                                                                                                                                                                      |
| `assets.yml`: production bundle          | Git Bash `./ui/build --no-install -p`                                                                                | Passed.                                                                                                                                                                                                           |
| `assets.yml`: UI suite                   | `node ui/.test/runner.mjs --test-concurrency=4`                                                                      | 806 passed; no skips. This is the same runner used by `./ui/test`; the shell wrapper's Unix symlink entry was unsuitable for this Windows checkout.                                                               |
| `assets.yml`: BanqiFish                  | Distributed engine tests, source WASM build, rebuilt engine tests                                                    | 7 passed against each engine.                                                                                                                                                                                     |
| `assets.yml`: Pikafish                   | `node scripts/pikafish-web/smoke.mjs`; Python suites under `scripts/pikafish-web/tests` and `scripts/pikafish/tests` | Passed, including NNUE decoding, two-thread search and truncated-network rejection.                                                                                                                               |
| `translations.yml`                       | `pnpm i18n-file-gen`, `./ui/build --i18n`, `pnpm i18n-file-gen --check`, repeat generation                           | Passed; generated key files remained unchanged on repetition.                                                                                                                                                     |
| `translations.yml`: XML and text         | DTD validation using libxml2 through Python lxml; repository `bin/trans-lint` over all destination XML               | No errors; 1,393 existing translation warnings.                                                                                                                                                                   |
| `server.yml`: format/build/tests         | Bundled Java/SBT with `-Depoll=true 'scalafmtAll;scalafmtCheckAll;test;stage'`                                       | Passed on Windows. All workflow Mongo integration URI variables, including the new variant-statistics URI, pointed at an isolated MongoDB 8.2 replica set. The final run reused SBT results for unchanged suites. |
| Server integration                       | `VariantStatsPersistenceTest`, `VariantProductMigrationTest`, three-player/game completion and eligibility tests     | Passed against isolated data. Coverage includes retries, duplicate settlement, invalidation/replay, backup-era assumptions, preference seeding, old-field retirement, ongoing games and inert migration reruns.   |
| `server.yml`: publication HTTP           | `tools/attachment_scanner/tests/publication_http.py` with isolated MongoDB and Redis 8.2.7                           | 12 authenticated loopback sends; forum, inbox, reports and revocation checks passed.                                                                                                                              |
| Deployment sibling                       | Python deployment/content activation suite                                                                           | 101 passed, including writer-stop ordering and forward recovery.                                                                                                                                                  |
| Adult mobile                             | Dart formatting, `flutter analyze --fatal-infos`, full `flutter test`                                                | 583 passed; two existing skips.                                                                                                                                                                                   |
| Adult mobile visual/accessibility checks | Focused player widget suite with screenshot output                                                                   | 20 passed. Phone/tablet rendering, empty and sparse histories, information dialog, narrow widths and enlarged text are covered.                                                                                   |
| Adult Android                            | Debug APK build targeting arm64 and x64                                                                              | Passed. Artifact: `../lixiangqi-mobile/build/app/outputs/flutter-apk/app-debug.apk`.                                                                                                                              |
| Xiangqi Kids                             | Variant-isolation and gameplay suites                                                                                | 28 passed; no Kids Dart/native changes.                                                                                                                                                                           |
| Final repository checks                  | `git diff --check`; mobile reconciliation scanner                                                                    | Passed. Existing broad checkpoints and unrelated review queues are retained.                                                                                                                                      |

Representative logs are local artifacts under `.tools/`: `variant-ui-tests11.log`,
`variant-assets11.log`, `variant-ci-server7.log`, `variant-ci-server8.log`,
`variant-ci-publication8.log`, `variant-deployment-tests3.log`,
`variant-i18n-final.log` and `variant-translations-check2.log`. Adult logs are
`../lixiangqi-mobile/.tools/variant-full-check2.log`, `variant-ui-captures3.log`
and `variant-android-build.log`.

## Visual review

The local screenshot gallery is
`../.tools/variant-product-screenshots/review.html`, with a Markdown companion
`review.md`. It groups the finished UI by surface and includes desktop,
intermediate-width and phone examples in the website's light and dark themes.
Native mobile captures use the app's existing dark theme at 390 and 800 pixels.
All account names, histories and statistics in these captures are synthetic.
Native images are Flutter widget renders, not physical-device screenshots.

Browser checks exercised the six profile selectors, chart ranges, rating info,
independent catalogue appearance, the main analysis picker and contextual Manchu
analysis, human setup, three-seat live/correspondence posting, bot setup and game
presentation, TV/Current Games, leaderboards and player hover cards. A reused
analysis mount was checked when moving from a catalogue board back to Xiangqi;
the global board appearance was restored. Live offers share one table header.
Default challenge and tournament selectors expose only the four main games.
Browser screenshots do not capture operating-system select-menu popups; their
option lists were verified from the rendered accessibility/DOM state.

## Limits and release dependency

This is not a claim of complete Linux CI or physical-device acceptance. No WSL
installation was available, so the Linux dependency branch, Linux packaging,
container publication and GitHub CodeQL job were not run locally. The Windows
SBT invocation used the prepared checkout's BSON non-strict setting and CPU/stack
limits. The unrelated `TrafficPipelineTest` remained skipped because its separate
`LIXIANGQI_TRAFFIC_TEST_URI` is not enabled by `server.yml`. iOS compilation needs
macOS/Xcode and was not run. The two existing Flutter skips remain.

Deploy the new server and matching assets through the updated `push-local-live`
writer gate. Its sortable migration verifies recoverable backups before mutation,
rebuilds eligible statistics/estimates, removes the old ranks and verifies the
result. See [migration and recovery instructions](../tools/data_migration/20261125_variant_product.md).
Release the adult app after that server contract is available. Kids needs no
binary release. Native variant gameplay remains deferred in both mobile queues.

No production migration, deployment, commit or push was performed. The original
verification services were stopped. The owner subsequently requested a persistent
local preview for browser annotations; that isolated preview is retained below.

## Approved browser refinements

The later annotations supersede the earlier screenshots and selector description.
Analysis, custom games and correspondence now share the accessible grouped picker
with its Other Variants thumbnail chooser. The chooser uses bounded responsive
columns, centered boards, aligned name rows and inert decorative previews. Shared
dialog dismissal respects descendant popovers outside the dialog rectangle;
Escape closes the picker before the containing dialog.

Profiles place expandable details and available photographs under the identity,
with full-width charts and a 300 ms reveal. Individual variant symbols are circled;
Other Variants uses an uncircled list symbol. Highest Bot Level uses fractions.
The rejected FIDE/cross-game sentence and duplicate game-history filters are gone.
Leaderboards use a muted subordinate estimates box with the information control
in its header and dedicated recreational-estimate help; the footnote is removed.

Gallery actions have shared icons; Details and themes is in the action row.
Personal stats are compact labeled values in the summary, without a repeated
variant column. Expanded cards use board/piece thumbnail strips and Xiangqipedia
links. The homepage has a plain More Variants link. Top-navigation Donate and the
analysis intro card are removed. TV navigation has five entries without Computer.

Rated homepage actions post public offers immediately, disable competing actions,
pulse the active control and cancel on another click or page exit. Browser checks
verified Xiangqi and Jieqi offer clocks, visible lobby rows and cancellation.
A rated friend challenge sent to the synthetic riverrook account showed Rated,
random side and the canonical 15+0 / first three 30-second moves / 90-second move
limit; the invitation was then cancelled. No real users were contacted.

Banqi page sizing includes both capture rails instead of shrinking the board a
second time. Its shared frame no longer applies a separate viewport cap. At the
annotated 1700 × 1094 viewport, browser dragging changed the frame from roughly
1,019 px high at zoom 100 to 712 px at zoom 60 and back to 1,015 px at zoom 100.
The 843 px layout settled without horizontal overflow; 390 px remained usable.
The editor and round layouts share the corrected frame ratio; browser checks
verified both the Banqi editor and a disposable bot game, which was aborted.
Jieqi outlines use the same shared artwork treatment as Banqi. Captures retain
the original size, left alignment and first-capture order. The shared full-board
measurement includes both capture rows and updates for wrapped replay groups.
Puzzle Themes and profiles now share chart rendering, calendar controls and
history data; guests and hidden-rating preferences do not expose a chart.
Collapsed gallery cards share equal heights and centered preview frames.
At 1700 × 1094, both collapsed cards measure 257.8 px tall; each preview's vertical
center matches its card center. Opening details grows only the selected card.
The complete Jieqi frame now ends at 1080.4 px, including both capture rows, with
the resize handle visible. Reloading settles to the same size; switching to Banqi
clears the Jieqi override and preserves Banqi's full-height frame.
The same sizing was verified in a disposable Jieqi bot game, subsequently aborted.
At 843 px and 390 px, the full analysis frame fits without horizontal overflow.
Gallery cards also match at the intermediate width (283.5 px) and phone width
(504.65 px), with wrapped actions and compact statistics remaining readable.

The homepage removes Puzzle of the Day and Updates, their unused preload fields
and the former homepage-only rendering/cache helpers. Global Chat follows the
leaderboard in the right rail. Separate daily-puzzle and Updates routes remain.
At 843 px the leaderboard and chat stack at the same width; at 390 px the chat
remains below the leaderboard and loads when scrolled into view. Light and dark
captures show the final homepage, and the owner's preview tab has been refreshed.

Additional verification:

- Frontend formatting, lint, format check and production assets passed.
- UI tests: 818 passed, 17 suites, no skips; includes dialog and Escape regressions.
- Scala formatting/check and stage passed; TV regression suite: 11 passed.
- Latest affected backend checks: 26 user and 93 puzzle tests passed, including
  isolated MongoDB persistence checks. Homepage cleanup compiled and staged.
- Full server/integration checks from the earlier refinement run passed against
  isolated MongoDB 8.2, with the same platform limitations listed above.
- Publication HTTP: 12 loopback deliveries, median 52.9 ms, maximum 94.1 ms;
  forum, inbox, reports, revocation and public-profile photo HTML checks passed.
- Adult: formatting and fatal-info analysis passed; full suite 598 passed with
  two existing skips, focused player/puzzle visual suite 45 passed, rated friend suite 10 passed.
- Kids: 28 Standard gameplay and variant-isolation checks passed. Native variant
  boards remain deferred; website CSS resizing and adult gallery/TV controls do
  not apply to its native Standard board.

Screenshots of the refinements are in `.tools/annotation-review/`; native captures
are in `../lixiangqi-mobile/.tools/ui-verification/`. The local review index,
`.tools/annotation-review/review.html`, links the final captures by feature.
Native screenshots are Flutter widget renders, not physical-device captures.
Only the explicitly requested preview at
`http://127.0.0.1:9663` remains running, using disposable synthetic data. The
annotation changes require matching website server/assets and the adult app
update; no additional data migration or Kids binary is required. The original
Android build predates the annotation refinements; no native platform files
changed afterward. No new iOS or Linux build is claimed.
