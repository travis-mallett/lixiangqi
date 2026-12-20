# An exact endgame test for regular mate puzzles

The test runs **after a legal defense**. It can prove that an attacker cannot force mate or stalemate at any finite horizon. A failed test leaves both outcomes possible. Its domain is standard Xiangqi with unrestricted checks, chases and repetition. It does not implement normal game adjudication.

## Material and projection

Normalize the attacking side to the bottom by reversing the ranks and swapping colors when necessary. Besides the two kings, allow the attacker up to two elephants, one chariot and one soldier already on rank 8 or 9 in engine coordinates. Allow the defender at most one advisor and one chariot. Reject any other material. Captures, including captures of a chariot or the soldier, stay in this set. The soldier cannot retreat.

[The generator](Fortress.cpp) indexes both kings, the optional advisor, the optional soldier and the two optional chariots. There are 9 × 9 × 6 × 19 × 91 × 91 = 76,466,754 combinations before legality checks. A 32-bit word stores all 29 possibilities for up to two elephants on seven points. This permits the generator to update multiple positions with bit operations. It rejects overlaps, facing kings and attacks on the king of the player who just moved. The moves include blockers, a clear elephant eye and all captures.

Let A be a set of live or terminal boards with the attacker to move. Let D contain positions where the defender to move has already lost or can be forced to lose. Start with all legal attacker boards in A and no defender boards in D.

1. Add to D any legal defender board with no move to A. This includes checkmate and stalemate on the initial pass.
2. Remove from A any board with a legal move to D.
3. Repeat until neither set changes.

This is a finite monotone calculation. At convergence every legal attack from a member of A has at least one legal reply back to A. Where the attacker has no move, the defender has already won. Induction gives survival for any remaining allowance. A different defense may be required after each attack. The argument would not transfer to a rule that can forbid the required moves based on earlier checks or chases.

[The runtime table](../../../scripts/pikafish/mate/puzzle_fortress.h) stores a sufficient condition. It forgets the attacking king and elephants and groups chariot placements. A class bit is set only for a nonempty class whose **every legal member** survived. File reflection reduces the defender's palace to six king locations. There are six advisor states and seven chariot classes, so the stored decision data takes 6 × 6 × 7 × 4 = 1,008 bytes. Withdrawing information this way sacrifices coverage. It cannot turn an unproved class into a positive lookup. The [material guard](../../../scripts/pikafish/mate/puzzle_solver.h) is part of the proof.

## Independent checks

[FortressVerifier](FortressVerifier.cpp) uses the ordinary Pikafish position, legal move list and move application. It checks the represented boards against a FEN round trip, requires a reply back into the set for every attack and checks exclusions in the projection. [DistanceVerifier](DistanceVerifier.cpp) checks the richer distance relation on both sides of the board. These consumers do not use the generator's move rules, the production fast move path or an evaluation network.

In the December 2026 calculation, 522,316,611 legal attacker boards survived. The small projection covered 74,913,064, counting reflections. The separate distance check visited 907,945,032 legal attacker states and 995,368,384 legal defender states, with 15,394,814,464 attacks and 12,737,892,130 defenses. A zero distance in [DistanceLookup](DistanceLookup.cpp) denotes an attacker board in the invariant. An absent reply entry means the tool could not answer the question.

## Reproduction

Use the pinned local Pikafish source checkout specified in [the main guide](../README.md). Choose a fresh scratch directory. The optional distance file takes about 4.44 GB. The closure and distance verifiers perform exhaustive offline work. The application ships only the projected table.

```bash
V=tools/mate_solver/verify
D=.tools/mate-endgame-audit
python -B "$V/build.py" --repo "$PIKAFISH" --output "$D" --fortress
"$D/fortress" --threads 3 --save "$D/safe.bin" --distances "$D/distance.bin"
"$D/fortress-verifier" "$D/safe.bin" --threads 3
"$D/distance-verifier" "$D/distance.bin" --threads 3
printf 'oam4K-0\t3k5/5P3/3a5/3r5/9/9/9/4B4/1R2K4/2B6 b - - 10 68\td6d5 b1b9\t14\n' |
  "$D/distance-lookup" "$D/distance.bin"
```

The default generator compares its result to the checked-in array. Use `--emit` to print a replacement initializer when deliberately changing the projection, then rebuild and rerun both checkers. Never ship the scratch files. For exact distance experiments, [DistancePairs](DistancePairs.cpp) takes a checked rank file, output paths for questions and truth, a quota per cell and a scan limit. Questions on either side of a deadline for the same board must stay in the same split. They test discrimination near the boundary and cannot estimate prevalence in the puzzle catalog.
