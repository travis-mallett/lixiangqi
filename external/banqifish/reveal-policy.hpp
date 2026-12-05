#pragma once
#include "position.hpp"

struct RevealOrdering {
    int contact[2][14], crossfire[2][14];
    void prepareFlips(const Position &p, const int16_t *value) {
        int total = __builtin_popcount(p.covers);
        if (!total) return;
        for (int piece = 0; piece < 14; ++piece) {
            int side = army(piece), enemy = (side ^ 1) * Roles;
            int prey = 0, hunters = 0, gunPrey = 0;
            for (int r = 0; r < Roles; ++r) {
                int count = p.bag[enemy + r], stake = count * value[enemy + r];
                if (ordinary(role(piece), r)) prey += stake;
                if (ordinary(r, role(piece))) hunters += count * value[piece];
                if (role(piece) == Cannon) gunPrey += stake;
            }
            int gunHunters = p.bag[enemy + Cannon] * value[piece];
            // The other army moves immediately after the reveal.
            contact[side][piece] = (prey - 3 * hunters) / (total * 2);
            contact[side ^ 1][piece] = (hunters - 3 * prey) / (total * 2);
            crossfire[side][piece] = (gunPrey - 3 * gunHunters) / (total * 2);
            crossfire[side ^ 1][piece] = (gunHunters - 3 * gunPrey) / (total * 2);
        }
    }

    int bestSquare(const Position &p) const {
        int best = -1000000, square = 0;
        Mask up = p.pieces[0] | p.pieces[1];
        for (Mask down = p.covers; down;) {
            int sq = pop(down);
            int score = 2 * __builtin_popcount(board.adjacent[sq]);
            for (Mask near = board.adjacent[sq] & up; near;)
                score += contact[p.turn][p.cell[pop(near)]];
            for (Mask line = p.jumps(sq) & up; line;)
                score += crossfire[p.turn][p.cell[pop(line)]];
            if (score > best) { best = score; square = sq; }
        }
        return square;
    }
};

// One extra candidate competes with the best four shallow flips. Weights are
// conditioned on remaining covers; they only order public actions.
constexpr int16_t flipWeights[3][47] = {
    {-2, 0, -3, -5, 47, 13, -1, 7, -1, -26, 4, 0, -14, -10, -13, 3, 15, -3, -3, -7, 2, 1, -8, 25, -3, 9, 1, -1, -1, -3, -32, -4, -26, -2, 2, 5, 13, -1, 3, 2, -1, 5, 0, -9, 1, -2, 98},
    {0, 0, -2, -15, 56, 24, 12, 9, 7, -30, 3, 14, -27, -14, -12, -11, 18, 0, 2, -4, -10, -7, -5, 35, -3, 8, 5, -1, 1, -4, -31, 0, -22, 1, 0, 1, -3, -2, 13, -6, 3, 0, 0, -1, 2, -3, 101},
    {9, 5, -11, -22, 70, 36, 37, 41, 38, -63, 11, 59, -54, -30, -20, -21, 25, 18, -7, -25, -9, -4, -6, 85, -7, 32, 34, 7, 5, 4, -30, 6, -3, -1, 3, 0, 1, 0, 0, 0, -4, -5, 2, -2, -2, -2, 68},
};
inline int rankFlip(const Position &p, int s, const int16_t *w) {
    const int file = s % 4, row = s / 4;
    Mask near = board.adjacent[s], up = p.pieces[0] | p.pieces[1];
    int result = w[0] * (file < 2 ? file : 3 - file) + w[1] * (row < 4 ? row : 7 - row)
        + w[2] * __builtin_popcount(near & p.covers) + w[3] * __builtin_popcount(near & ~p.occupied());
    int side = p.turn * Roles;
    for (Mask men = near & up; men;) result += w[4 + (p.cell[pop(men)] + side) % 14];
    for (Mask men = p.jumps(s) & up; men;) result += w[18 + (p.cell[pop(men)] + side) % 14];
    for (Mask empty = near & ~p.occupied(); empty;) {
        int mid = pop(empty), far = 2 * mid - s;
        if (unsigned(far) < 32 && board.separation[mid][far] == 1 && (up & bit(far)))
            result += w[32 + (p.cell[far] + side) % 14];
    }
    return result;
}
