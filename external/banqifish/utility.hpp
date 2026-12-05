#pragma once
#include "position.hpp"

// Signed expected game points. Interpolate 11900*tanh(x/24) at integer x;
// cap static values below the distance-coded exact ending scores.
inline constexpr int16_t sigmoidMagnitude[] = {
    0, 496, 989, 1480, 1965, 2444, 2915, 3376, 3826, 4264, 4690, 5102,
    5499, 5882, 6248, 6600, 6935, 7255, 7558, 7846, 8119, 8376, 8619, 8848,
    9063, 9265, 9454, 9631, 9796, 9951, 10095, 10229, 10354, 10470, 10578, 10678,
    10771, 10858, 10938, 11012, 11080, 11144, 11202, 11257, 11307, 11353, 11396, 11435,
    11472, 11506, 11537, 11565, 11592, 11616, 11639, 11659, 11678, 11696, 11712, 11727,
    11741, 11753, 11765, 11776, 11786, 11795, 11803, 11811, 11818, 11824, 11831, 11836,
    11841, 11846, 11850, 11854, 11858, 11861, 11864, 11867, 11870, 11872,
};
constexpr int LastKnot = sizeof(sigmoidMagnitude) / sizeof(*sigmoidMagnitude) - 1;

inline int utility(const Position &p, int cp) {
    int covered = __builtin_popcount(p.covers), live = p.alive[0] + p.alive[1];
    int openScale = live <= 5 ? 360 : live >= 10 ? 595 : 360 + 47 * (live - 5);
    int scale = covered >= 4 ? 416 : (openScale * (4 - covered) + 452 * covered) / 4;
    int ticks = absInt(cp) * 192 / scale;
    if (ticks >= LastKnot * 16) return cp < 0 ? -sigmoidMagnitude[LastKnot] : sigmoidMagnitude[LastKnot];
    int i = ticks / 16;
    int magnitude = sigmoidMagnitude[i] + (sigmoidMagnitude[i + 1] - sigmoidMagnitude[i]) * (ticks % 16) / 16;
    return cp < 0 ? -magnitude : magnitude;
}

// The UI uses one centipawn scale across phases. Preserve exact ending scores
// and saturate finite estimates and mixtures beyond the last calibration knot.
inline int displayScore(int u) {
    int mag = absInt(u);
    if (mag >= 11901) return u;
    int lo = 0, hi = LastKnot;
    if (mag > sigmoidMagnitude[hi]) mag = sigmoidMagnitude[hi];
    while (hi - lo > 1) {
        int mid = (lo + hi) / 2;
        if (sigmoidMagnitude[mid] < mag) lo = mid; else hi = mid;
    }
    int ticks = lo * 16 + (mag - sigmoidMagnitude[lo]) * 16 / (sigmoidMagnitude[hi] - sigmoidMagnitude[lo]);
    int cp = ticks * 416 / 192;
    return u < 0 ? -cp : cp;
}
