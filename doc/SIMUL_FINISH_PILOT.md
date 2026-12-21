# Standard Simul completion

This targeted adaptation follows [lichess-org/lila#22862](https://github.com/lichess-org/lila/pull/22862),
“Simul improvements for dealing with finished games,” by **johndoknjas**
(upstream commit `23fccc6000b1fcc031086482d3c2d45bf9320ab0`, merged as
`a3fd4fc9e4aa9a5a5057ce02dbd5215bad5cc4b2`). The adapted implementation retains
Lila author attribution under the repository's GNU AGPL-3.0-or-later license;
see [COPYING.md](../COPYING.md) and [LICENSE](../LICENSE).
No upstream commits were imported.

The pilot starts from LiXiangQi master
`04488d579ddc0e752503d845c6778c4078add3df`. Simuls remain outside the initial-release
navigation but are accessible through `/simul` and the existing direct routes.
The current upstream master contains this change. Searches of LiXiangQi PRs and
remote branches found no duplicate; the recent upstream simul PR search found
this change and unrelated form translations, with no superseding completion fix.
The four matching upstream simul branches retain older finish implementations
without `simulScore`.

## Adaptation

- Publish `simulScore` to the host only after a live finish has been persisted.
  The existing per-simul work queue still owns the read, update, and notification.
- Accept only an ongoing pairing in a running simul. `findStarted` also returns
  historically started, already-finished simuls, so this guard prevents duplicate
  completion and result overwrites. Unknown boards and non-terminal states are no-ops.
- Keep the existing `simulEnd` completion path. Stale/missing-board reconciliation
  still repairs stored state and completes a simul, but does not impersonate a
  live board finish by sending `simulScore`.
- Suppress terminal `SimulMoveEvent` publication. The browser also rejects late
  move notifications for boards already reported finished, and all switches after
  final completion. Update the existing `nbPlaying` state so the normal move-on
  controller also stops after final completion. Existing auto-switch preferences
  and host-turn checks remain.
- Validate the active simul and host before touching the browser panel. Match
  LiXiangQi's 12-character player URLs as well as 8-character game URLs. Keep the
  current Xiangqi construction, host colors, persistence format, routing, and labels.

The score message is transient, like the existing completion message; it is not
an acknowledged replay protocol. Reloading uses persisted server state. This
pilot does not introduce cross-tab snapshot ordering or durable notifications.

## Regression coverage

`simul / Test / definedTests` must discover `lila.simul.SimulFinishTest` and
`lila.simul.SimulApiTest`. The module previously had no test sources or explicit
MUnit bundle. The new test-only game-module dependency supplies the real BSON
repository for integration fixtures and does not alter production dependencies.

- `SimulFinishTest`: non-current score/ongoing IDs, final completion, duplicate
  non-final results, UnknownFinish reconciliation, unknown/non-terminal events,
  and created-simul rejection.
- `SimulApiTest`: real finish and reconciliation entry points with MongoDB,
  real serialization, real socket reloads, and captured host bus messages.
  Concurrent duplicate finishes produce two scores and one final completion for
  a two-board fixture. Reconciliation emits only the existing completion event.
- `SimulMoveTest`: the actual move publisher suppresses terminal events while
  retaining the playable opponent event.
- `ui/round/tests/simulFinish.test.ts`: the actual `receive` entry point updates
  another board with auto-switch enabled or disabled, removes player URLs without
  prefix collisions, ignores another simul/participant, preserves host-turn and
  current-board checks, and blocks late switches after score or `simulEnd`.

For integration tests, set `LIXIANGQI_SIMUL_TEST_URI` to an isolated MongoDB.
The suite also uses CI's existing `LIXIANGQI_IN_PLAY_TEST_URI` when present.
It creates and drops unique `simul_test_*` databases; without either variable,
the two database cases are explicitly skipped. Do not point these fixtures at
production. Run:

```sh
sbt 'show simul / Test / definedTests' 'simul/testOnly *Simul*' 'round/testOnly *SimulMoveTest'
./ui/test simulFinish
```

The browser regression suite fails against the pre-patch receiver. The two API
regressions fail against the original `SimulApi` (missing score and repeated
completion), and the original move publisher emits six events where the
regression expects only the one playable move. Disposable
headless Chromium fixtures exercise the real receiver and production CSS in
light/dark themes at 390, 900, and 1440 pixels. These are component fixtures,
not themselves proof of a complete HTTP/WebSocket gameplay session. The separate
local round flow below crosses that boundary. No production account or native
application is used.
See [mobile reconciliation](MOBILE_RECONCILIATION.md) for both app dispositions.

## Cloud validation and publication status

On the fresh LiXiangQi Cloud instance, Java 21.0.13 and pinned sbt 2.0.3 resolved
`com.github.lichess-org.liplay:sbt-plugin_sbt2_3:3.2.0-RC3` from JitPack, compiled
the application, and completed `stage`. The former JitPack blocker did not recur.
The nine targeted Scala regressions passed with both Mongo cases executed;
`definedTests` printed both named simul suites. Scalafmt checks passed.

With repository-pinned Node 24.15.0 and pnpm 11.15.0, frontend lint, format,
production asset build, and all 1,014 frontend tests passed (none skipped),
including the eight focused socket/move-on regressions. Staged lint and diff
validation passed.
Distributed and source-rebuilt Jungle/Banqi engine checks, Kingdomfish audit,
Pikafish smoke, and engine publication/preparation Python checks passed.
The staged application served `/simul`, `/api/simul`, and `/simul/simul001`
using disposable synthetic data. The server workflow's separate publication HTTP
checks also passed against synthetic local users (forum, inbox, reports and
revocation). A subsequent real Play/lila-ws finish flow is recorded below.

Full server workflow parity remains blocked: `test;stage` failed in the unrelated
`PayPalClientTest` local HTTP fixture (`403 Loopback targets forbidden`) and
`ExternalLoginTest` local token fixture (`HTTP 403`). No proxy, network policy,
authentication control, or fixture transport was changed to bypass this denial.
`stage` was subsequently run independently and passed; this does not make the
full server test run green. No production system or real account was accessed.

### Clean-base comparison and real round flow

A separate, clean detached worktree at the exact base
`04488d579ddc0e752503d845c6778c4078add3df` ran the unchanged suites in the same
Cloud instance with the same Java, sbt, and inherited network controls:

| Suite / command                        | Candidate full run                                                                           | Clean base                                               |
| -------------------------------------- | -------------------------------------------------------------------------------------------- | -------------------------------------------------------- |
| `plan/testOnly *PayPalClientTest`      | HTTP fixture failed with `PayPal access token Forbidden Loopback targets forbidden`          | Same named case and error; 1 failed, 0 passed, 0 ignored |
| `security/testOnly *ExternalLoginTest` | Authorization HTTP fixture failed with `stage=Token reason=Http http=403 providerError=none` | Same named case and error; 1 failed, 7 passed, 0 ignored |

The candidate column identifies those suites within the full `test;stage` run;
the baseline commands above ran just those suites. The clean worktree remained
unchanged. These reproduce existing environment failures, not a green full suite.
No fixture transport or proxy setting was changed to make them pass.

A bounded disposable runtime check used the repository-pinned lila-ws commit
`cd3e2e9e5a38be76d89fa76136940f6a5c086437` with the repository's existing Xiangqi
patch, staged Play, MongoDB 8.2, and Redis 8. Synthetic users and sessions were
seeded only into a unique disposable local database. The real Play simul-start
route created two Xiangqi games with alternating host colors. A host round page
loaded and its authenticated round WebSocket connected. Opponent round sockets
sent real resign messages, exercising round actors, finisher, FinishGame bus,
SimulApi, Mongo persistence, Redis transport, and host WebSocket delivery:

1. Non-current board: one host `simulScore`, 1 win, 1 ongoing; stored simul stays started.
2. Final board: one host `simulScore`, 2 wins, 0 ongoing; stored simul is finished,
   followed by one existing `simulEnd`.
3. Duplicate final resignation: no further score, end, or switch event during the
   bounded observation; persisted `finishedAt` stays unchanged.

Captured real score messages were replayed through the production browser receiver
in headless Chromium with auto-switch both on and off. Both runs removed the
correct 12-character player links, updated host counters and `nbPlaying`, and
rejected late switches. This was capture/replay, not a browser connected live to
the round server. Terminal checkmate moves were covered at the real move-publisher
entry point, not by this runtime resignation flow. Reconciliation was exercised
through the real API/Mongo integration suite, not through the WebSocket flow.

The patch preserves the existing per-simul async queue and awaits persistence
before notification; already-finished pairings/simuls are no-ops. Exactly-once
completion here means duplicate events in the existing single queue/process model,
not durable delivery across crashes or a new distributed locking guarantee.

The candidate is prepared on `fix/standard-simul-finished-boards` for an ordinary
PR to master with the still-red full server suite disclosed. No CI rules or
infrastructure were changed. Native mobile source verification remains unavailable
as recorded in the reconciliation document; no native/mobile app was accessed.
Deployment, release jobs, and CodeQL service analysis were not performed.
