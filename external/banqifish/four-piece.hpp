#pragma once
#include "adjudication.hpp"
#include "search-types.hpp"

namespace fourPiece {
// A move toward a conversion in a three-piece projection is a search hint.
// Only subsequent full-width searches determine the four-piece result.
// Quiet moves preserve all four identities. Carry their squares through
// the search so material classes are decoded just once for the entire root.
struct SquaresOfFour {
    uint8_t square[4];
    // Every lookup is an occupied root square or the origin of a legal move.
    int index(int from) const {
        for (int i = 0; i < 3; ++i)
            if (square[i] == from) return i;
        return 3;
    }
    SquaresOfFour after(Move m) const {
        SquaresOfFour next = *this;
        next.square[index(m.from)] = m.to;
        return next;
    }
};
struct Projection {
    int solo, a, b, material, side;
};
struct Ordering {
    SquaresOfFour root;
    Projection triples[4];
    int size = 0;
    explicit Ordering(const Position &p) {
        Mask men = p.occupied();
        for (auto &sq : root.square) sq = uint8_t(pop(men));
        for (int side = 0; side < 2; ++side)
            for (Mask targets = p.pieces[side ^ 1]; targets;) {
                int solo = pop(targets), sr = role(p.cell[solo]);
                for (Mask hunters = p.pieces[side]; hunters;) {
                    int a = pop(hunters);
                    for (Mask partners = hunters; partners;) {
                        int b = pop(partners);
                        int da = duel(role(p.cell[a]), sr), db = duel(role(p.cell[b]), sr);
                        bool swap = da > db;
                        int cl = materialClass[swap ? 9 * db + da : 9 * da + db];
                        triples[size++] = {root.index(solo), root.index(swap ? b : a), root.index(swap ? a : b),
                                           cl, side};
                    }
                }
            }
    }
    int rank(const Position &p, const SquaresOfFour &squares, Move m) const {
        if (p.cell[m.to] != Empty) {
            Position child = p;
            child.play(m, 0);
            if (!child.alive[child.turn] || !child.mobile()) return 5000;
            return -endgame(child, 0, false) / 3;
        }
        const auto next = squares.after(m);
        int pressure[2]{};
        for (int i = 0; i < size; ++i) {
            const auto &t = triples[i];
            int row = (t.material * 2 + (t.side == p.turn)) * 8;
            int distance = projectedDistance(row, next.square[t.solo], next.square[t.a], next.square[t.b]);
            if (t.side == p.turn) distance = -distance;
            if (distance > 0) {
                int v = 160 - (distance == 64 ? 1 : distance) * 3;
                if (v > pressure[t.side]) pressure[t.side] = v;
            }
        }
        return pressure[p.turn] - pressure[p.turn ^ 1];
    }
};
// Between captures the clock decreases on every edge. A decisive player
// can force conversion on an acyclic shortest winning strategy. Only
// twice-seen boards in the supplied history can draw on its first visit.
// A capture resets that history and enters the solved three-piece table.
struct ClockSearch {
    const Ordering &ordering;
    History played;
    Entry *table;
    int &visited;
    int limit;
    bool interrupted = false;

    int solve(const Position &p, const SquaresOfFour &squares, int remaining, int alpha, int beta) {
        if (visited == limit) { interrupted = true; return 0; }
        ++visited;
        if (!p.alive[p.turn] || !p.mobile()) return -1;
        if (!p.alive[p.turn ^ 1]) return 1;
        if (p.alive[0] + p.alive[1] < 4) {
            int score = endgame(p, 0, false);
            return (score > 0) - (score < 0);
        }
        if (!remaining || (played.duplicate && played.occurrences(p.key) >= 2)) return 0;
        Key key = p.key ^ 0x648b4851743daebeULL;
        Entry &memo = table[key & (SearchTableSize - 1)];
        Move hint{255, 255};
        int originalAlpha = alpha, originalBeta = beta, best = -1;
        if (memo.key == key && memo.bound) {
            hint = memo.best;
            // A decisive result holds with more time. A drawing bound
            // holds with less time because the clock only ends quiet play.
            bool usable = memo.score ? memo.depth <= remaining : memo.depth >= remaining;
            if (usable) {
                if (memo.bound == Exact || (memo.bound == Lower && memo.score >= beta) ||
                    (memo.bound == Upper && memo.score <= alpha)) return memo.score;
                if (memo.bound == Lower) { best = memo.score; alpha = best; }
                if (memo.bound == Upper) beta = memo.score;
            }
        }
        if (remaining == 1) {
            // A quiet move runs out the clock, unless it immobilizes the
            // opponent. Filling one square cannot block two open exits.
            Mask exits = neighbors(p.pieces[p.turn ^ 1]) & ~p.occupied();
            Moves last = p.moves(!(exits & (exits - 1)), false);
            bool simpleQuiet = (exits & (exits - 1)) && (neighbors(p.pieces[p.turn]) & ~p.occupied());
            int outcome = simpleQuiet ? 0 : -1;
            for (int i = 0; i < last.size && outcome < beta; ++i) {
                Move m = last.items[i];
                bool quiet = p.cell[m.to] == Empty;
                if (quiet && exits && exits != bit(m.to)) {
                    if (outcome < 0) outcome = 0;
                    continue;
                }
                Position child = p;
                child.play(m, 0);
                int score = quiet ? !child.mobile() : -solve(child, squares, 0, -beta, -alpha);
                if (interrupted) return 0;
                if (score > outcome) outcome = score;
            }
            return outcome;
        }

        Moves moves = p.moves(true, false);
        int ranks[24];
        for (int i = 0; i < moves.size; ++i) {
            Move m = moves.items[i];
            int rank = m == hint ? 6000 : ordering.rank(p, squares, m);
            int j = i;
            while (j && rank > ranks[j - 1]) {
                ranks[j] = ranks[j - 1];
                moves.items[j] = moves.items[j - 1];
                --j;
            }
            ranks[j] = rank;
            moves.items[j] = m;
        }
        for (int i = 0; i < moves.size; ++i) {
            Move m = moves.items[i];
            Position child = p;
            child.play(m, 0);
            int score = -solve(child, squares.after(m), remaining - 1, -beta, -alpha);
            if (interrupted) {
                if (best == 0 && originalAlpha < 0) memo = {key, 0, uint8_t(remaining), Lower, hint};
                return 0;
            }
            if (score > best) { best = score; hint = m; }
            if (best > alpha) alpha = best;
            if (alpha >= beta) break;
        }
        bool failLow = best <= originalAlpha && best != -1;
        bool failHigh = best >= originalBeta && best != 1;
        memo = {key, int16_t(best), uint8_t(remaining), uint8_t(failLow ? Upper : failHigh ? Lower : Exact), hint};
        return best;
    }
};

} // namespace fourPiece

inline bool proveConversion(const Position &p, History history, Candidate *choices, int count, int remaining,
                            Entry *table, int &visited, int budget) {
    // Share the proof budget between legal roots. Reserve ordinary search
    // for positions where these bounded queries cannot certify a choice.
    const int quota = visited + 7 * (budget - visited) / 8;
    const fourPiece::Ordering ordering(p);
    fourPiece::ClockSearch proof{ordering, history, table, visited, budget};
    // At most three friendly men, each with at most four steps and four jumps.
    int ranks[24], order[24];
    for (int i = 0; i < count; ++i) {
        int rank = ordering.rank(p, ordering.root, choices[i].move), j = i;
        while (j && rank > ranks[j - 1]) {
            ranks[j] = ranks[j - 1];
            order[j] = order[j - 1];
            --j;
        }
        ranks[j] = rank;
        order[j] = i;
    }
    int safe = -1, winner = -1, left = count;
    // Revisit unfinished roots with a larger allowance. Their completed
    // bounds and move-order hints survive each interruption.
    for (int allowance = 32; left && winner < 0 && visited < quota; allowance *= 4) {
        for (int j = 0; j < count && visited < quota; ++j) {
            int i = order[j];
            if (choices[i].outcome != Unproved) continue;
            Position child = p;
            child.play(choices[i].move, 0);
            proof.limit = visited + allowance;
            if (proof.limit > quota) proof.limit = quota;
            proof.interrupted = false;
            int v = -proof.solve(child, ordering.root.after(choices[i].move), remaining - 1, -1, 1);
            if (proof.interrupted) continue;
            --left;
            choices[i].outcome = int8_t(v);
            if (v > 0) { winner = i; break; }
            if (!v && (safe < 0 || i < safe)) safe = i;
        }
    }
    if (winner < 0 && (left || safe < 0)) return false;
    int i = winner < 0 ? safe : winner;
    Candidate chosen = choices[i];
    choices[i] = choices[0];
    // A conservative distance band for WDL proofs. The quiet prefix and
    // subsequent three-man conversion can each consume a full clock.
    chosen.score = winner < 0 ? 0 : Win - 32 - 30 - remaining;
    chosen.depth = remaining;
    choices[0] = chosen;
    return true;
}
