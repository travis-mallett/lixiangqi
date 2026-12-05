# Lichess learning presentation restored — December 2, 2026

The shared course renderer now uses the original lichess learning layout and
interaction patterns. Both `/learn/jungle` and `/learn` use this renderer.
The Jungle curriculum, validated positions, translations, stage identifiers and
saved progress remain intact.

## Source and adaptations

Read directly from [lichess-org/lila, ui/learn](https://github.com/lichess-org/lila/tree/master/ui/learn)
on December 2, 2026. No upstream commits were imported. The original map, layout,
table, side-map and side-home styles are restored; the existing original screen
and ribbon styles are active again. The map and lesson views reproduce the
original structure: stage status ribbons, attention borders, numbered/starred
progress, stage introductions, failure/retry feedback, congratulations, and
animated stage awards with score counting. All six original learning sound files
are used, including `LearnCapture.mp3` when collecting a star. Learning audio is
independent of the user's normal move-sound set and respects the site's sound
controls. Normal board audio is disabled within lessons to avoid duplicate cues.

Necessary course adaptations are explicit:

- The shared board retains Jungle's geometry, artwork, legal moves and native
  validation instead of lichess's chess board and chess rules.
- Jungle explanations, square-selection questions, multiple-choice questions and
  optional hints remain course content. Lessons with completion explanations use
  the original explicit Next-button pattern; lessons without them can advance
  after the original 1200 ms completion interval.
- The original 500/300/100 bonus proportions use the existing 100-point storage
  scale. Existing scores are neither rewritten nor downgraded. Best-score storage
  and the `jungle:*` namespaces are unchanged. A failed exercise requires Retry.
- Responsive sizing accounts for the rectangular board. Long course labels wrap;
  the small reference tools remain below the lesson panel. These adaptations are
  isolated in `_course.scss` and the board-aware layout calculation.
- The custom hero, seal, stage-code cards, chips and checkmark progress presentation
  are removed. The superseded standalone stage-screen views were removed.

Source base: `d302d1819dc526a35838e66d1492acb55b0896ad`. Exact changed-file hashes:
[working-tree fingerprints](../artifacts/course-restoration/fingerprints.json).

## Verification

- `pnpm format ui/learn tests/jungle-course.spec.ts ui/lib/tests/boardLayout.test.ts`: passed.
- `./ui/build --no-install -p` through Git Bash with the pinned pnpm 11.15.0 shim:
  passed, including TypeScript, Sass, bundles and translations.
- `node ui/.test/runner.mjs`: 863 passed. This is the same runner as `ui/test`;
  the Windows text representation of that link cannot execute directly in Bash.
- Playwright `tests/jungle-course.spec.ts`, Chromium and Firefox: 40 passed;
  eight authenticated-account tests skipped because credentials were not supplied.
  Coverage includes every released exercise, guest progress, retained historical
  scores, both seats, legal/illegal clicks and drags, all three course languages,
  hints, stage transitions, retry and the six learning audio cues/assets.
- Scoped Oxlint and Stylelint: passed. Scoped staged-free `git diff --check`: passed.
- Global `pnpm run lint`: blocked by duplicate imports in
  `ui/bits/src/bits.variants.ts`, outside this change.
- Global `pnpm run check-format`: flagged `ui/round/src/title.ts`, outside this change.
- Screenshot review covers 390, 820 and 1440 pixels in light and dark. No horizontal
  overflow or browser exceptions. [Screenshots](../artifacts/course-restoration/).

No backend, rules, engine, dependency, data migration, commit, push or production
deployment was performed. The preview used an isolated database and the prepared
course server. Linux server/engine workflow jobs and authenticated browser saves
were not rerun for this frontend change.

## Mobile and deployment

Adult mobile opens `/variants#jungle` from the native profile; that page links to
this website course. It receives the restored course on normal website asset
release. No native course or audio implementation needs a port or binary update.

Xiangqi Kids is not applicable: its native game boundary accepts Standard Xiangqi
and has no Jungle course. Native variant work remains explicitly deferred in both
apps. The reconciliation scanner was run, both instructions/queues were reviewed,
and neither aggregate checkpoint was advanced.

The existing `../lixiangqi-beta-deployment/push-local-live.ps1` builds and packages
the compiled assets and complete public directory, including learning sounds.
No deployment tooling change, data migration or new service is required.

The isolated preview launcher stopped its JVM, MongoDB and Redis; all three ports
were verified closed. The broader `Start-Lixiangqi.ps1 -StopOnly` cleanup was not
run because its inspected targets included a pre-existing worker and JVM from
other work. Those processes were preserved.
