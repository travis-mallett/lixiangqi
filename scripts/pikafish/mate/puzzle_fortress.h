// SPDX-License-Identifier: GPL-3.0-or-later
// Sufficient escape certificates for unrestricted standard puzzles.
// Each bit is valid for every legal attacking king, 0..2 elephants and rook
// placement in its class. See tools/mate_solver/verify/Fortress.cpp.
#pragma once
#include <cstdint>

namespace Stockfish::Puzzle::Fortress {

// The defender is at the top, horizontally mirrored if its king is on f.
// Rows index the advisor. Column 0 omits the attacker's rook, with the
// defender's rook optional. Columns 1..3 use d/e/f for the defender's rook,
// 4..6 repeat them when the attacker's rook is on ranks 0..2.
// Bit 0 omits the soldier. Bits 1..18 index a8..i9.
// clang-format off
inline constexpr uint32_t Safe[6][6][7] = {
    { // d7
        {0x7fc01, 0x02000, 0x06000, 0x00000, 0x7ff81, 0x7fc01, 0x00000}, // --
        {0x00000, 0x00000, 0x00000, 0x00000, 0x00000, 0x00000, 0x00000}, // d7
        {0x7ffff, 0x02010, 0x7ff93, 0x00000, 0x7ff93, 0x7ffd3, 0x00000}, // f7
        {0x7ff8f, 0x7ff83, 0x7ff83, 0x00000, 0x7ff83, 0x7ff83, 0x00000}, // e8
        {0x7dfff, 0x00000, 0x04000, 0x00000, 0x7dfd3, 0x7df97, 0x00000}, // d9
        {0x77fff, 0x02010, 0x77f97, 0x00000, 0x77fd3, 0x77fd7, 0x00000}, // f9
    },
    { // e7
        {0x7fc01, 0x06000, 0x04000, 0x0c000, 0x7ff03, 0x7fc01, 0x7fe07}, // --
        {0x7ffff, 0x00000, 0x7ff87, 0x7ffaf, 0x00000, 0x7ffa7, 0x7fe0f}, // d7
        {0x7ffff, 0x7ffaf, 0x7ff0f, 0x00000, 0x7ff83, 0x7ff2f, 0x00000}, // f7
        {0x7ffdf, 0x7ff8f, 0x7ff8f, 0x7ff8f, 0x7ff83, 0x7ff8f, 0x7fe0f}, // e8
        {0x7dfff, 0x7dfaf, 0x7dfaf, 0x7dfaf, 0x7df83, 0x7dfaf, 0x7de0f}, // d9
        {0x77fff, 0x77faf, 0x77faf, 0x77faf, 0x77f83, 0x77faf, 0x77e0f}, // f9
    },
    { // d8
        {0x7fc01, 0x7af83, 0x7ff83, 0x00000, 0x7ff01, 0x7fc01, 0x00000}, // --
        {0x7ff03, 0x727c1, 0x7af03, 0x70781, 0x72781, 0x7af03, 0x72781}, // d7
        {0x7ffc7, 0x7afc3, 0x7ff07, 0x00000, 0x7ffc3, 0x7ff87, 0x00000}, // f7
        {0x7ff87, 0x7ff83, 0x7ffc3, 0x7e781, 0x7ff83, 0x7ffc3, 0x7e781}, // e8
        {0x7dfc3, 0x78fc1, 0x7df83, 0x00000, 0x7dfc3, 0x7df87, 0x00000}, // d9
        {0x77fc7, 0x72fc3, 0x77f83, 0x00000, 0x77fc3, 0x77f87, 0x00000}, // f9
    },
    { // e8
        {0x7fc01, 0x7ff03, 0x75f07, 0x7fe07, 0x7ff03, 0x7fc01, 0x7fe07}, // --
        {0x7ff8f, 0x7ff83, 0x75f03, 0x7ff8f, 0x7ff81, 0x7ff87, 0x7ff8f}, // d7
        {0x7ff8f, 0x7ff8f, 0x75e07, 0x7fe0f, 0x7ff8f, 0x7ff0f, 0x7fc0f}, // f7
        {0x00000, 0x00000, 0x00000, 0x00000, 0x00000, 0x00000, 0x00000}, // e8
        {0x7df8f, 0x7df83, 0x7df07, 0x7df0f, 0x7df83, 0x7df07, 0x7de0f}, // d9
        {0x77f8f, 0x77f87, 0x77f07, 0x77e0f, 0x77f83, 0x77f07, 0x77e0f}, // f9
    },
    { // d9
        {0x70401, 0x70303, 0x70f01, 0x00000, 0x78601, 0x70c01, 0x00000}, // --
        {0x70607, 0x707c1, 0x70f03, 0x00000, 0x70701, 0x70f03, 0x00000}, // d7
        {0x707c7, 0x707c3, 0x70f03, 0x00000, 0x78fc3, 0x70f83, 0x00000}, // f7
        {0x78f87, 0x78783, 0x70f83, 0x70783, 0x78783, 0x70f83, 0x70783}, // e8
        {0x00000, 0x00000, 0x00000, 0x00000, 0x00000, 0x00000, 0x00000}, // d9
        {0x707c7, 0x70783, 0x70f03, 0x00000, 0x70fc3, 0x70f83, 0x00000}, // f9
    },
    { // e9
        {0x71c01, 0x70703, 0x60e03, 0x41e07, 0x70703, 0x71c01, 0x41e07}, // --
        {0x71f07, 0x71f87, 0x60f03, 0x71f8f, 0x71f07, 0x71f07, 0x71f0f}, // d7
        {0x71f07, 0x71f8f, 0x60e07, 0x71f0f, 0x71f87, 0x71f07, 0x71f07}, // f7
        {0x71f07, 0x00000, 0x71f07, 0x00000, 0x00000, 0x71f07, 0x00000}, // e8
        {0x61f07, 0x61f07, 0x60e03, 0x71f0f, 0x71f07, 0x71f07, 0x71f0f}, // d9
        {0x70f07, 0x71f87, 0x60e03, 0x70f07, 0x71f87, 0x71f07, 0x71f07}, // f9
    },
};
// clang-format on

// Arguments are normalized to a bottom-side attacker, with 90 for absence.
// Input positions must be legal members of K[BB][R][P] vs k[a][r].
inline bool holds(int king, int advisor, int pawn, int attackingRook, int defendingRook) {
    constexpr int absent = 90;
    if (king / 9 < 7 || king / 9 > 9 || king % 9 < 3 || king % 9 > 5 || pawn < 72 || pawn > absent)
        return false;
    if (king % 9 == 5) {
        auto mirror = [](int sq) { return sq == 90 ? sq : sq + 8 - 2 * (sq % 9); };
        king = mirror(king);
        advisor = mirror(advisor);
        pawn = mirror(pawn);
        attackingRook = mirror(attackingRook);
        defendingRook = mirror(defendingRook);
    }
    int guard;
    switch (advisor) {
    case absent: guard = 0; break;
    case 66: guard = 1; break;
    case 68: guard = 2; break;
    case 76: guard = 3; break;
    case 84: guard = 4; break;
    case 86: guard = 5; break;
    default: return false;
    }
    int column = 0;
    if (attackingRook != absent) {
        const int file = defendingRook % 9;
        const int rank = defendingRook / 9;
        if (rank < 3 || rank > 6 || file < 3 || file > 5 ||
            file == attackingRook % 9 || rank == attackingRook / 9)
            return false;
        column = file - 2 + (attackingRook < 27 ? 3 : 0);
    }
    const int palace = 2 * (king / 9 - 7) + king % 9 - 3;
    return (Safe[palace][guard][column] >> (pawn == absent ? 0 : pawn - 71)) & 1u;
}

} // namespace Stockfish::Puzzle::Fortress
