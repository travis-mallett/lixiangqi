# Games and inbox delivery incident, December 9, 2026

Production ran `650dd87b3933`. Two failure modes in that release can explain the
reports. The socket gateway could lose a signed-in user's identity during
reconnection. Separately, a game, a challenge or an inbox could miss an update
and stay stale after a connection opened. Both persisted data and fresh HTTP
page loads could remain healthy throughout.

## What happened in production

Times below are Pacific Standard Time (UTC−8). The game records were read from
the production database. The ongoing game's public export intentionally omits
the latest three plies. The original browser diagnostics use UTC.

| Time                            | Observation                                                                                                                            |
| ------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| December 8, 17:24               | The website, socket gateway and proxy had started on the new release. They remained running through the incident.                      |
| December 9, 09:28:36.846        | The rated game `GsZNtT2c` started, with a 15-minute starting clock and a 30-second limit for each opening move.                        |
| 09:28:45.947                    | The server recorded Red's first move, `C8=5`. Black reported seeing an unchanged board and a red **Reconnecting** banner.              |
| 09:29:18.196                    | The server finished the game on time in Red's favor. It had recorded exactly one ply.                                                  |
| Initial Mini Xiangqi inspection | Game `dXcB7ScT` still had 18 plies. Its last recorded move was `9...h5-6` at 07:40:49.964. The screenshot showed that same position.   |
| 10:27:25.664                    | The server recorded `10. R6=2` at ply 19. The player confirmed their retry succeeded. The investigation submitted no production moves. |

The other correspondence challenge was reported secondhand. Its game and
acceptance timestamp were unavailable. The sender reported that after each
message, the open inbox kept showing a single check mark. Refreshing that
page showed the delivered or read status. The sender had already refreshed
after each send by the time we inspected the database. All nine visible
outgoing direct messages in the checked period had a saved delivery receipt.
That finding confirms what a fresh page could load. The database has no
record of whether the live receipt event reached the original tab or whether
the tab rendered it. No message text or recipient identity was retrieved.

### Extent and evidence limits

- From 09:23 to 09:35, the website, gateway, proxy, Redis and MongoDB showed no
  service restart or out-of-memory kill. Proxy warnings concerned canceled or
  incomplete TV, API and asset responses. The available logs had no socket-route
  5xx. MongoDB recorded slow operations, including a puzzle query lasting 7.4
  seconds around 09:26. None of those records linked it to the missed opening move.
- Later public probes upgraded and exchanged four heartbeats each on site,
  lobby and spectator sockets. The spectator connection also received game
  state through the gateway and the application. These probes tested public
  connectivity after the incident. A signed-in player's seat has an additional
  authorization step.
- Only one rated, clocked game with two named seats started between 09:00 and
  10:00 that day. It was the reported game. There were zero in the same hour the
  previous day. That sample cannot establish a site-wide timeout rate.
- Firefox recorded repeated push-worker errors, including during the rated game.
  The deployed browser diagnostics omitted ordinary WebSocket handshake and
  heartbeat failures. The available proxy and application logs did not retain
  the outcome of that individual player's handshake. The exact trigger for that
  browser and the number of affected accounts remain unknown.

## Defects and fixes

**Gateway authentication.** A five-minute revalidation interval gave a browser
socket lease ten minutes of validity after its last successful verification.
When a user returned with a still-valid website session, the gateway could
find an expired lease retained in its weak cache. A successful database lookup
then produced an anonymous socket identity. A generic site socket could open
in that state and miss private messages. A signed-in game seat could reject
the handshake with HTTP 404 and repeatedly reconnect.

The candidate shares an active lease across sockets and replaces an expired
lease on a newly verified connection. A retired lease cannot reactivate or
evict its replacement. Session and token revocation remain enforced. With the
same synthetic valid session and an expired lease held in memory, the actual
production gateway JAR lost the identity and the final candidate returned the
correct identity. Both made successful primary database reads. This confirms
the release defect. There is no historical per-account trace establishing
that this particular player hit it. [Gateway implementation and regression test](../scripts/windows/lila-ws-xiangqi.patch)

**Game updates and move submission.** A page could obtain the board position
and its event sequence number at different times. An opponent moving in between
could leave the page one move behind while its sequence number made it appear
current. Player and spectator responses now obtain the game and sequence number
together from the round actor. Reconnection catches up from the authoritative
position, including after failed initial handshakes. A temporary HTTP failure
retries in place. Older responses cannot overwrite a newer request.

The browser could also miss disconnect notifications on heartbeat expiry, lose
a send after a native close, or register a queued move multiple times. The
socket now queues unsent messages and tracks each acknowledged send once.
An optimistic piece movement can precede a gateway acknowledgement, and the
acknowledgement itself can precede the server's recorded move. The page now
protects navigation while a move awaits user confirmation or server resolution.
Recovery preserves the proposal if the authoritative position still permits it.
An automatic game redirect waits until the pending move is resolved. After a
long idle interval, the player tab reconnects and reads the game again in place.
[Round snapshots](../modules/api/src/main/RoundApi.scala) · [Shared browser socket](../ui/lib/src/socket.ts) · [Round recovery](../ui/round/src/socket.ts)

**Challenge acceptance.** A challenge page could read the pending challenge
and then read a sequence number which already included its acceptance. That
made the acceptance disappear from replay. The server now obtains the cursor
first and then reads the persisted challenge. The waiting page also refreshes
its authoritative state on reconnection. [Challenge reads](../modules/challenge/src/main/Env.scala) · [Waiting page](../ui/bits/src/bits.challengePage.ts)

**Inbox receipts.** The application could discard an addressed event when its
replicated online-user list lagged behind the gateway. Ready-to-send events
now go to the gateway, which owns the live connections. The application still
checks presence before doing optional, expensive per-user work. The full inbox refreshes
when its socket first opens as well as after a reconnect. If the recipient
reconnects during an outstanding scan for undelivered messages, the web and
adult mobile clients run the missed follow-up scan. A delivery receipt still
requires acknowledgement of a concrete message by the recipient client.
[Addressed event routing](../modules/socket/src/main/RemoteSocket.scala) · [Inbox connection](../ui/msg/src/network.ts) · [Delivery scans](../ui/site/src/inboxDelivery.ts)

**Other browser errors.** The production push worker included a module import
in a script registered as a classic worker. Registration failed in both
Firefox and Chromium. It handles push notifications and notification clicks.
Foreground games and inbox traffic use a separate WebSocket. The asset build
now emits a self-contained classic worker. The homepage leaderboard also
resized an element from its own resize observer. Its Firefox warning reproduced
while socket heartbeats continued. The layout now fits the rows in the next
animation frame, outside the resize callback. [Worker build](../ui/.build/src/esbuild.ts) · [Leaderboard sizing](../ui/lobby/src/leaderboard.ts)

## Verification and rollout

The production gateway and worker matched the tested release files by SHA-256.
The gateway digest starts with `c8aeaaa0f5c9` and the worker digest starts with
`2866d805cbd2`. The gateway lease implementation was already present in source
commit `dd6a44b117` on December 5. The worker's shared route import was present
on December 4. The previous production package was unavailable for comparison.
The local corrections are based on `e7c678d771`, one commit beyond production.

- Two disposable accounts signed in through the normal website login against
  isolated Play, gateway, Redis and MongoDB services. Fresh sessions on both
  the released and corrected gateways received an addressed message and a live
  receipt, opened distinct rated player seats, and exchanged legal moves in
  both directions. The corrected visible inbox changed from sent to delivered
  while the recipient was on another page, and to read when they opened the
  conversation. The sender kept the same page open. In a separate run, the
  recipient acknowledged a message after the sender's HTTP snapshot but before
  the sender had a socket. The first connection recovered the receipt.
- In a browser correspondence game, Black disconnected while Red played the
  opening. Black caught up on reconnect, confirmed a reply offline, and saw
  the navigation guard while the server still showed only Red's move.
  Reconnecting delivered the reply to Red and advanced the server to exactly
  two plies. A separate two-player rated game recovered Red's move after Black
  disconnected, then returned Black's reply to Red without a refresh. Move
  proposals and the send queue live in the open tab. Explicitly discarding it
  can discard an unconfirmed move.
- The corrected classic worker activated in Chromium 158 and Firefox 150 and
  115.0.3. Direct and group notification clicks resolved to the intended inbox
  URLs. Ten round browser checks passed across Chromium and Firefox. Separate
  browser checks covered receipt redraws and the homepage warning. The gateway
  suite passed all 48 tests and packaged successfully. The web application
  compiled, and 98 targeted Scala tests passed. A pre-existing local preview
  held the default build JARs open, so the verification used a separate artifact
  name. One concurrency test timed out in a parallel run and passed in isolation.
  The full Linux backend CI suite was outside this local incident verification.
  An additional direct type check of the asset build tools reported existing
  errors in `hash.ts`, `parse.ts` and `sync.ts` on the unchanged base. The
  standard production frontend build, its application type checks and all 920
  frontend tests passed. The Windows gateway patch preparation test passed.
- The full inbox browser suite passed 118 of 128 cases. Nine failures
  reproduced at the same assertions with the original inbox connection code.
  These covered six guest Global Chat layout checks, one Firefox avatar size
  check and two multiselect delete-button checks. The remaining Firefox contacts
  test passed five consecutive runs on both builds. It failed identically on
  both when the test scrolled after response headers arrived and before the
  contacts JSON was consumed. The delivery and reconnect checks passed.

Deploy the Play service, the rebuilt socket gateway and browser assets together.
The standard deployment fingerprints the canonical gateway patch. The changes
require no game, account or message migration. Release the adult mobile update
for its native inbox correction. Both native games already submit moves by
HTTP and reconcile from a fresh stream. Kids has no private inbox.

Production readiness currently checks HTTP pages and asset delivery. To verify
this release after deployment, use two ordinary test accounts in a disposable
game. Exchange a move, interrupt one connection, and verify both boards converge.
Send a direct message and check that the sender sees the recipient's delivery
receipt without refreshing. New browser diagnostics record the socket route
family, failure mode and reopening time without recording the private player
link. At investigation close, production was still serving the December 8 release.
