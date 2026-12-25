# Rated openings

A rated game needs one move from every seat. Arena and Swiss keep their
forfeit rules. Outside tournaments the server abandons short ranked games
in Xiangqi, Mini Xiangqi, Jieqi and Banqi, and standard unassisted human
matches that normally contribute to estimated Elo in Manchu, Jungle,
Janggi and Three Kingdoms. No clock filter applies. A Banqi flip is a move.
Choosing a Janggi starting formation does not count as a move.

Both mobile products already handle winnerless two-player aborts. The adult
app also consumes the Three Kingdoms `aborted` flag to suppress placements.
Ship that app update with the server for correct presentation. Kids has
no Three Kingdoms rooms. Scoring is authoritative on the server.

Reviewed both mobile game streams and result widgets against website base
`5ca38978a28f` and Three Kingdoms JsonView SHA-256 prefix `4ab54d918d35`.
The adult Flutter analysis and suite passed (1,059 tests, 19 skipped).
The Kids play suite passed all 34 tests including winnerless terminal
states. Neither reconciliation checkpoint advances.

## Scope

Native rank tracks use `game5.rt`. Catalogue games use the same opening
eligibility check as live play. A legacy `ra` flag alone does not identify
a rank account. The repair selects finished two-player results
with fewer than two played plies after subtracting the starting ply. It checks
the actual move record and seats, preserves the original game and start ranks,
clears the winner and settlement fields, and corrects game, rated, win,
loss and draw counts. Existing crosstables and recent matchups are reconciled
against their actual games. Time spent playing is retained. Ongoing, casual,
imported, tournament and already aborted games are outside the repair.

The repair checks Three Kingdoms move authors individually, retaining the
original event history even if a historical match continued with two seats.
It removes affected variant receipts, subtracts their human game counts and
replays eligible results for the entire affected variant in completion order,
including later opponents. The recovery set includes `variant_result`,
`variant_stats` and `three_kingdoms_game`.

Only a previously settled opening can affect rank points. For each affected
player and track, the repair first reproduces the original settlements and
account using the site's rank policy. It also computes the account without
the openings in completion order. Game-start ranks remain immutable, so
later opponents keep the agreed stakes. Score floors are applied again and
later receipts, rank titles, recent scores, daily history and retry records
are corrected. An account with no remaining settlements returns to unranked.
No new points are awarded for games excluded by fair-play checks. Incomplete
receipts, unreproducible scores, inconsistent totals or fair-play refunds on
a track requiring replay stop the repair for review before any writes.

## Release and recovery

Release the Scala server and rebuilt website together. The separate
`push-local-live` package includes `20261224_ranked_openings.sh` as
`migrations/ranked-openings-v1.sh`. Run it under the stopped-writer gate
after the variant product migration, including on forward recovery.
The Windows snapshot launcher uses the verified preview backup.

Preview reads only. Before apply the wrapper writes individual private
MongoDB archives, an absence list and a verified SHA-256 manifest to the
printed sibling directory. Keep that directory and the release logs.
Apply recomputes the plan, verifies the writes and records
`schema_migration.ranked_openings_v1` in the same majority transaction.
A completed run is inert. If interrupted, keep writers stopped and run
forward recovery with the same staged code. Do not bypass the pending marker.

For a faulty completed migration, keep writers stopped. Check the database
identity, original backup path and `sha256sum -c SHA256SUMS`. Validate a
restore to an isolated replica first. Restore the entire original set together
with `mongorestore --drop --gzip --archive=<archive>`, including the original
schema markers. Remove only collections confirmed absent in the original
`absent.txt`. Compare restored counts and sample game and account records
with the isolated restore. Run the corrected preview and normal writer gate
again. Retain the first backup until verification is complete. After writers
have resumed, reconcile intervening writes before any rollback.
