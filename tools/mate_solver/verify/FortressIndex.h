// SPDX-License-Identifier: GPL-3.0-or-later
// Shared storage layout for an offline proof of unrestricted K[BB][R][P] vs k[a][r].
// Bottom (red) is the attacker. The optional soldier is on rank 8 or 9.
#pragma once

#include <cstdint>
#include <string>

namespace FortressProof {
using Mask = uint32_t;
constexpr Mask ALL = (1u << 29) - 1, LITTLE = (1u << 8) - 1;
constexpr int NO = 90;
constexpr int rks[] = {3, 4, 5, 12, 13, 14, 21, 22, 23};
constexpr int bks[] = {66, 67, 68, 75, 76, 77, 84, 85, 86};
constexpr int ads[] = {NO, 66, 68, 76, 84, 86};
constexpr int els[] = {2, 6, 18, 22, 26, 38, 42};
constexpr int ps[] = {NO, 72, 73, 74, 75, 76, 77, 78, 79, 80, 81, 82, 83, 84, 85, 86, 87, 88, 89};
constexpr int LEN = 91 * 91 * 9 * 9 * 6 * 19;
constexpr int GROUP = 91 * 91;

// Optional offline distance oracle. Zero represents no finite force (or
// an illegal board). Positive entries encode the number of Red moves
// needed to force a terminal position, plus one only on Black's turn.
// This makes a checkmate or stalemate at a Black node distinguishable
// from infinity. These arrays never enter the playback engine.
struct Distances {
    uint8_t red[29]{}, black[29]{};
};
static_assert(sizeof(Distances) == 58);

// An array entry represents a distinct placement of all pieces except the
// elephants. Bit 0 has no elephants, 1..7 are singletons and 8..28 are
// lexicographically sorted pairs of distinct elephant squares.
inline Mask bmask[91];
inline int redK[91], blackK[91], blackA[91], redP[91];
inline std::string name(int t) {
    return t == NO ? "--" : std::string(1, 'a' + t % 9) + char('0' + t / 9);
}
struct Core {
    int rp, ba, rk, bk, rr, br;
    inline int base() const {
        return GROUP * (((redP[rp] * 6 + blackA[ba]) * 9 + redK[rk]) * 9 + blackK[bk]);
    }
    inline int index() const { return base() + rr * 91 + br; }
    static Core decode(int i) {
        int b = i % 91;
        i /= 91;
        int r = i % 91;
        i /= 91;
        int k = i % 9;
        i /= 9;
        int w = i % 9;
        i /= 9;
        int a = i % 6;
        i /= 6;
        return {ps[i], ads[a], rks[w], bks[k], r, b};
    }
};
inline void initIndex() {
    for (int i = 0; i < 9; i++) redK[rks[i]] = blackK[bks[i]] = i;
    for (int i = 0; i < 6; i++) blackA[ads[i]] = i;
    for (int i = 0; i < 19; i++) redP[ps[i]] = i;
    int i = 8;
    for (int j = 0; j < 7; j++) {
        int t = els[j];
        bmask[t] |= 1u << (j + 1);
        for (int k = j + 1; k < 7; k++) {
            bmask[t] |= 1u << i;
            bmask[els[k]] |= 1u << i;
            ++i;
        }
    }
}
} // namespace FortressProof
