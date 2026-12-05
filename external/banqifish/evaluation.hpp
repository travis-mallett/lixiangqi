#pragma once
#include "material.hpp"
#include "three-piece.hpp"

template <bool fitted = true>
inline int boardValue(const Position &p) {
    const auto &m = material<fitted>(p);
    int score = m.balance;
    Mask empty = ~p.occupied();
    bool ending = p.alive[0] + p.alive[1] <= 14;
    int covered = __builtin_popcount(p.covers);
    constexpr int development[Roles] = {-134, -17, -1, -25, -4, 18, 7};
    for (int side = 0; side < 2; ++side) {
        int activity = 0;
        Mask enemyGuns = p.cannonControl(side ^ 1);
        int worst = 0, second = 0;
        for (int r = 0; r < Roles; ++r) {
            Mask mine = p.kinds[r] & p.pieces[side];
            if (!mine) continue;
            int code = side * Roles + r;
            Mask danger = neighbors(p.contactHunters(r, side ^ 1)) | enemyGuns;
            Mask prey = ending ? p.victims(r, side ^ 1) : 0;
            if constexpr (fitted) activity += exposure[r] * covered * __builtin_popcount(mine) / 32;
            while (mine) {
                int sq = pop(mine);
                Mask adj = board.adjacent[sq], targets = prey;
                Mask safe = adj & empty & ~danger;
                int mobilityCount = __builtin_popcount(safe);
                activity += (5 + m.price[code] / 50) * (mobilityCount + int(safe != 0));
                activity += 4 * __builtin_popcount(adj & p.pieces[side]);
                if constexpr (fitted) activity += (mobility[r] * mobilityCount + (safe ? 0 : immobile[r])) / 32;
                if (covered) activity += development[r] * covered / 32;
                if (danger & bit(sq)) {
                    if constexpr (fitted) {
                        int tempo = side == p.turn ? ownTurn[r] : enemyToMove[r];
                        activity += (tempo + (safe ? 0 : trapped[r])) / 32;
                    }
                    int threat = m.price[code];
                    if (!safe) threat += threat / 3;
                    if (threat > worst) { second = worst; worst = threat; }
                    else if (threat > second) second = threat;
                }
                if (ending && targets) {
                    int best = 0;
                    while (targets) {
                        int target = pop(targets);
                        int steps = board.separation[sq][target];
                        // The offline fit uses the original long-range pursuit prior.
                        int proximity = fitted ? (steps < 5 ? 5 - steps : 0) : 11 - steps;
                        int reward = proximity * (r == Cannon ? 3 : 8 + m.price[p.cell[target]] / 64);
                        if (reward > best) best = reward;
                    }
                    activity += best;
                }
            }
        }
        // One move can rescue one victim. A second threatened piece makes a
        // fork dangerous even when the defender has the next turn.
        activity -= side == p.turn ? worst / 9 + second / 3 : worst / 2 + second / 8;
        if (!covered && p.alive[0] + p.alive[1] <= 7) activity += pursuit(p, side);
        score += side ? -activity : activity;
    }
    return p.turn == 1 ? -score : score;
}

inline int evaluate(const Position &p) {
    // Geometry is independent of the reversible path, clock and search horizon.
    static Key keys[512];
    static int16_t scores[512];
    unsigned slot = unsigned(p.key) & 511;
    if (!p.key || keys[slot] != p.key) {
        keys[slot] = p.key;
        scores[slot] = int16_t(boardValue(p));
    }
    int score = scores[slot];
    return p.quiet > 8 ? score * (38 - p.quiet) / 30 : score;
}
