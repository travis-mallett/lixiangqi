# Board renderer implementation and verification

17 December 2026 · [Original investigation](README.md) · [Required experience](experience.md)

## Outcome

The Android bitmap that used to lose nine red faces per board now shows the full back rank. The renderer holds the board until it has the images for the position, groups the resting faces together and keeps each contact associated with its actual piece. There is one path for all eight presentations, including the Three Kingdoms graph. Piece files, board files, shadow textures, audio assets and feedback rules are unchanged.

| Original WebView bitmap                                                    | Implemented renderer                                                                 |
| -------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| ![Two red back ranks missing after the scroll](captures/scroll-before.png) | ![The same two ranks complete with the animation enabled](captures/scroll-after.png) |

These are 252 × 560 Android WebView bitmaps after a 4,200 CSS pixel jump in a 24-board fixture, with the destination animation running. This fixture specifically stresses layer order. The separate opening-position test uses the legal move `a4a5`. The emulator ran Android API 36 with hardware acceleration, WebView 133.0.6943.137, 1080 × 2400 and DPR 2.625. The eleven variant and orientation captures included all expected faces. A browser owns its own tab-switcher image. The check establishes the fix in the reproducible WebView case. Physical Pixel, DuckDuckGo's own preview and iOS remain device checks.

## How the renderer changed

- [BoardArtwork](../../ui/board/src/artwork.ts) is installed before either adapter draws. It samples the actual face or back per distinct identity and orientation, including fading captures, the outgoing reveal back, required board, coordinates, texture and applicable shadows. Scope, seat, position, motion capability and restored-page changes reconcile against the current presentation. A generation check rejects late completion. A board with missing required artwork keeps its reserved area and hides the frame. It retries automatically twice, then exposes manual retry. The renderer never repaints an outdated public position to cover a load.
- [Image preparation](../../ui/board/src/appearance.ts) coalesces requests, checks URL values, times out stalled decodes and evicts rejected requests. Same-origin sampling and display share a decode. Remote sampling still requests anonymous CORS separately. The document cache is capped at 384 entries and the sidewall cache at 256. The memory use of each entry varies. A still preview skips material readback. Motion retains the original sidewall sampling, including rotation and Janggi silhouettes. Concealed moves can warm public possibilities without conditioning requests on a hidden result.
- The [ChessgroundX patch](../../ui/board/patches/chessgroundx@10.7.5.patch) and [graph adapter](../../ui/board/src/renderer/graphPieces.ts) both retain a dedicated piece parent. [Shadow reconciliation](../../ui/board/src/motion/appearance.ts) uses the actual nodes in that parent. Captured and arriving pieces retain distinct identities even on the same square. The [destination highlight](../../ui/board/src/motion/indicators.ts) rests beneath the face group. Movement and drag keep the highlight with its owner. The unanimated Janggi octagon follows the role silhouette. Check remains on the face. Active pieces keep their original stacking priority. The board still paints the contact plane below all faces. The browser can composite those layers independently.
- [Scoped themes](../../ui/lib/src/variantAppearance.ts) use targeted updates and sequence preference writes per variant. A held face and its material follow the winning theme. Destruction retires pending work and removes renderer-owned nodes before releasing a scope. Returning to a cached page checks artwork without replaying game events.
- [Independent diagrams](../../ui/lib/src/view/miniBoard.ts) reserve their aspect ratio and defer distant mounts. The first eight automatic diagrams mount immediately. Others start within 1,600 CSS pixels of the viewport, or on direct access. Manual collections also use proximity. Live and recorded mini-games retain their clocks, subscriptions and replay policy. TV replacements dispose boards. Display-only cards avoid document input listeners, with promotion to interactive use retained. Rectangular construction loads placement once. The graph reads its bounds once per redraw.

## Cost and performance

Chromium 148, a 390 × 840 mobile viewport at DPR 3, local cacheable catalog assets, fresh page per run. The counter fixture measures work requested by the renderer. Unique asset paths are specific to the fixture and do not measure transferred bytes.

| Fixture and measure                                   | Before | After |
| ----------------------------------------------------- | -----: | ----: |
| 24 full still positions, computed piece style reads   |  4,608 |   336 |
| Same, 256 × 256 sidewall readbacks                    |     14 |     0 |
| Same, unique asset paths                              |     21 |    17 |
| 24 animated thumbnails, image decodes                 |     21 |    18 |
| Same, document scroll listeners                       |     24 |     0 |
| 24 scoped Janggi stills, board style reads            |    300 |    24 |
| Same, document-wide scope events                      |     24 |     0 |
| One general, animated thumbnail, unique asset paths   |     21 |     5 |
| One general, Three Kingdoms still, unique asset paths |     28 |     4 |

For the timing comparison the previous and updated bundles used their own CSS. Each of three 24-board fixtures ran six pairs, alternating which version went first. These are medians of 36 runs on this machine with every board deliberately mounted. Readiness is the first sampled animation frame with all readiness flags, measured from the start of construction. The browser may complete painting later. The scroll test then jumps 46 times within the mounted list.

| Default Wood fixture                   | Median time to ready |        Change | Median of p95 scroll gaps |
| -------------------------------------- | -------------------: | ------------: | ------------------------: |
| Still preview                          |     226.8 → 138.8 ms | 39% less time |            33.4 → 33.4 ms |
| Animated thumbnail without a last move |     237.4 → 185.4 ms | 22% less time |            33.4 → 33.3 ms |
| Animated thumbnail after `a4a5`        |     259.1 → 189.3 ms | 27% less time |            33.4 → 33.4 ms |

There is no meaningful gain in the measured steady scroll interval. Raster time still dominates rapid jumps over already mounted boards. The list changes avoid initial work on distant diagrams. The drawing changes do not flatten the artwork, allocate a canvas per card, remove any filters or disable movement. The measurements varied with machine load. They do not predict the frame rate on a particular phone.

## Preservation and validation

The [behavior contract](experience.md) remains in force. The shared choreography, movement and capture timings, curved sidewalls, reverse slides, concealed turnover, destination sweep, reduced motion, tools, orientation, coordinate and controller rules remain active. Feedback still belongs to the move. With feedback requested, motion audio is independent of the result. Mate takes precedence over check, which takes precedence over capture. An optimistic move and its authoritative confirmation share an identity and do not duplicate the movement sound. Silence, replay resets, volume, visual preferences, Jungle calls and Three Kingdoms paired visuals keep their existing semantics. Neither a retry nor a repaint emits a new move. These checks exercise cue selection, assets, counts and timing, without listening tests on physical speakers.

- The production build, including TypeScript and Sass, passed. All 929 frontend tests passed. The ten Playwright suites passed 105 cases across Chromium and Firefox. One Chromium-specific layer inspection was skipped on Firefox. Tests exercise slow images, reload and scroll, missing-face recovery, per-piece pixel checks, drawing order, animations, optimistic confirmations, feedback, sidewalls and theme-specific artwork.
- The catalog sweep used synthetic fixtures across Xiangqi, Jieqi, Mini Xiangqi, Manchu, Banqi, Janggi, Jungle and Three Kingdoms. All 744 mounted combinations and 11,694 slots matched their expected face or back URL, shadow count and bounds. These include intentionally hidden contact nodes. Separate checks verified a failed unused back, a theme change during lift, listener counts and disposal while still connected.
- Two Chromium screencasts used 24 boards after `a4a5`, 92 jumps per theme and face, shadow-only and bare-board control images. All 8,576 occupied-slot samples with Default Wood and 7,744 with Celestial Lacquer matched faces, with zero shadow-only matches. Four initial screenshots were verified to be entirely white before publication. Screencasts sample frames and cannot establish a guarantee about unobserved browser frames.
- The live private notebook check covered 17 variant and orientation combinations at 390, 900 and 1,440 pixels in both light and dark mode, with normal and reduced motion across the matrix. This produced 102 images, including all three signed-in Three Kingdoms seats. The outline fixture covered 33 catalog entries on both backgrounds at both pulse extremes. Enlarged checks included irregular Wudang edges and rounded Bamboo corners. The live captures preceded the final decode reuse and drag refinements. Browser suites, catalog probes and Android captures were repeated on the final code.
- Original versus implemented Chromium captures covered 27 comparisons at DPR 1, 2.625 and 3. All computed source bindings, piece and shadow rectangles and sampled marker poses matched. Static previews and unmarked positions were pixel-identical. With the animated destination present, Chromium rasterization differed at some densities. At DPR 2.625 the default opening had 18,357 of 1,075,200 pixels with a channel difference over 10. The mean largest-channel difference was 0.549 on a 0–255 scale. For the diagnostic control, applying the same computed pose statically in both builds produced identical pixels at 0, 1,375 and 2,500 ms at all three densities. The product retains the three 3,300 ms animation tracks. Pixel-for-pixel identity of animated screenshots across compositors is unverified.

## Mobile and release

Both Android debug APKs built successfully. iOS builds require macOS and were not run.

The adult rectangular renderer already prepares its images. Three Kingdoms now prepares the active artwork, visible faces, fading victim and applicable shadows. Kids blocks input while preparing visible images and offers retry for required image failures. Both retain the existing Flutter painting and movement logic. Adult analysis, review tracking and 1,022 tests passed with 19 skipped. Kids analysis and 256 tests passed with one skipped. Flutter widget captures covered all three adult graph seats with notebook glow and both Kids orientations in light and dark mode. Kids has no private notebook. The [mobile review](../MOBILE_RECONCILIATION.md) records source fingerprints and release independence.

Ship the updated ChessgroundX patch, frozen lockfile and rebuilt web JavaScript and styles together. The existing deployment path installs the patch. No database migration, new service, audio or artwork publication, backend change or synchronized app release is required. No live deployment was performed.

Focused formatting, type-aware lint, stylesheet lint and whitespace checks passed. Repository-wide lint found two unnecessary assertions in `tools/puzzle_map/check_web.mts` at lines 179–180. Repository-wide formatting flagged `maps.md`, `playback.md` and `verification.md` in `doc/puzzle-map`. Those unrelated files were left unchanged.
