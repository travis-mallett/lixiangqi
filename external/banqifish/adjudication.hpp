#pragma once
#include "three-piece.hpp"

constexpr int Win = 12000, Unknown = 20000;
constexpr int MaxFrames = 31, MaxDepth = 16;

// The history covers only the reversible suffix. Addition retains multiplicity.
// Quiet count is independent of suffix length in standalone analysis diagrams.
struct History {
    Key *path;
    int first = 0, end = 0;
    Key signature = 0;
    bool duplicate = false;
    int occurrences(Key key) const {
        int count = 0;
        for (int i = first; i < end; ++i) count += path[i] == key;
        return count;
    }
    History append(Key key, int seen) const {
        path[end] = key;
        return {path, first, end + 1, signature + key, duplicate || seen != 0};
    }
    History reset() const { return {path, end, end, 0, false}; }
};

inline int terminal(const Position &p, int ply, int seen) {
    if (p.turn != Unassigned) {
        if (!p.alive[p.turn]) return -Win + ply;
        if (!p.alive[p.turn ^ 1]) return Win - ply;
    }
    if (!p.mobile()) return -Win + ply;
    if (p.quiet >= 30 || seen >= 2) return 0;
    return Unknown;
}

inline int twoPiece(const Position &p, int ply, bool repeatedHistory) {
    if (p.covers || p.alive[0] != 1 || p.alive[1] != 1) return Unknown;
    int me = __builtin_ctz(p.pieces[p.turn]), them = __builtin_ctz(p.pieces[p.turn ^ 1]);
    int a = role(p.cell[me]), b = role(p.cell[them]);
    int rights = ordinary(a, b) + 2 * ordinary(b, a);
    int dtm = ending.dtm[rights][me][them];
    if (!dtm || absInt(dtm) + p.quiet > 30) return 0;
    // Optimal decisive play strictly decreases DTM. A twice-seen ancestor
    // could still draw on its next visit, so search the actual path there.
    if (repeatedHistory) return Unknown;
    return dtm > 0 ? Win - ply - dtm : -Win + ply - dtm;
}

inline int endgame(const Position &p, int ply, bool repeatedHistory) {
    if (p.covers || p.alive[0] + p.alive[1] > 3) return Unknown;
    if (p.alive[0] == p.alive[1]) return twoPiece(p, ply, repeatedHistory);
    int solo = p.alive[0] == 1 ? 0 : 1;
    int s = __builtin_ctz(p.pieces[solo]);
    Mask pair = p.pieces[solo ^ 1];
    int a = pop(pair), b = pop(pair);
    int dtz = conversionDistance(p, s, a, b, solo == p.turn);
    if (!dtz || absInt(dtz) + p.quiet > 30) return 0;
    if (repeatedHistory) return Unknown;
    // A winning conversion ranks above every three-man win. This makes the
    // winner actually reset the clock before trying to finish the new ending.
    return dtz > 0 ? Win - 32 - ply - dtz : -Win + 32 + ply - dtz;
}
