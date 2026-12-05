#pragma once
#include "endgame.hpp"
#include "three-piece.inc"

inline int projectedDistance(int classRow, int s, int a, int b) {
    int mirror = (s & 2 ? 3 : 0) | (s & 16 ? 28 : 0);
    s ^= mirror;
    int row = classRow + (s / 4 * 2 + s % 4);
    int index = (row * 32 + (a ^ mirror)) * 32 + (b ^ mirror);
    unsigned leaf = unsigned(index) / LeafWidth;
    int block = middleBlock[BlockWidth * topBlock[leaf / BlockWidth] + leaf % BlockWidth];
    return distanceBlock[LeafWidth * block + unsigned(index) % LeafWidth];
}

inline int conversionDistance(const Position &p, int s, int a, int b, bool loneTurn) {
    int sr = role(p.cell[s]);
    int da = duel(role(p.cell[a]), sr), db = duel(role(p.cell[b]), sr);
    if (da > db) {
        int tmp = da; da = db; db = tmp;
        tmp = a; a = b; b = tmp;
    }
    return projectedDistance((materialClass[9 * da + db] * 2 + loneTurn) * 8, s, a, b);
}

// In a larger ending neither side is obliged to follow a projected line.
// Use its distance only as a positional incentive for coordinated pursuit.
inline int pursuit(const Position &p, int side) {
    int pressure = 0;
    for (Mask targets = p.pieces[side ^ 1]; targets;) {
        int s = pop(targets), best = 0;
        for (Mask hunters = p.pieces[side]; hunters;) {
            int a = pop(hunters);
            for (Mask partners = hunters; partners;) {
                int d = conversionDistance(p, s, a, pop(partners), p.turn != side);
                if (p.turn != side) d = -d;
                if (d == 64) d = 1;
                if (d > 0 && 32 - d > best) best = 32 - d;
            }
        }
        pressure += best * 4;
    }
    return pressure;
}
