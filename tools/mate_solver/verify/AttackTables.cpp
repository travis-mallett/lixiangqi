// SPDX-License-Identifier: GPL-3.0-or-later
// Compare the small on-device tables to the direct, untabled move generators.
#include "attacks.h"
#include <cstdlib>
#include <iostream>

using namespace Stockfish;
using namespace Stockfish::Attacks;

namespace {
uint64_t comparisons = 0;

template<PieceType Type>
void verify(Square origin, Bitboard mask) {
    const Bitboard board = (Bitboard(1) << SQUARE_NB) - 1;
    Bitboard blockers = 0;
    do {
        // Test every blocker pattern with all irrelevant squares empty,
        // then filled. This also catches bits bleeding across ranks/files.
        for (Bitboard occupied : {blockers, blockers | (board & ~mask)}) {
            Bitboard expected;
            if constexpr (Type == ROOK || Type == CANNON)
                expected = sliding_attack<Type>(origin, occupied);
            else
                expected = lame_leaper_attack<Type>(origin, occupied);
            ++comparisons;
            if (attacks_bb<Type>(origin, occupied) != expected) {
                std::cerr << "Incorrect attacks for type " << int(Type) << " on square "
                          << int(origin) << " with occupancy " << u64(occupied >> 64)
                          << "/" << u64(occupied) << '\n';
                std::exit(EXIT_FAILURE);
            }
        }
        blockers = (blockers - mask) & mask;
    } while (blockers);
}
} // namespace

int main() {
    Attacks::init();
    for (Square s = SQ_A0; s <= SQ_I9; ++s) {
        const auto rays = sliding_attack<ROOK>(s, 0);
        verify<ROOK>(s, rays);
        verify<CANNON>(s, rays);
        verify<BISHOP>(s, lame_leaper_path<BISHOP>(s));
        verify<KNIGHT>(s, lame_leaper_path<KNIGHT>(s));
        verify<KNIGHT_TO>(s, lame_leaper_path<KNIGHT_TO>(s));
    }
    std::cout << "Verified " << comparisons << " attack masks.\n";
}
