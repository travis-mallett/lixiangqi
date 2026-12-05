#pragma once
#include "evaluation-weights.hpp"

// The opposing army's seven presence bits select two pre-summed rows. Captures
// change this relationship; turning over an existing piece cannot change it.
struct MatchupSums {
    int16_t low[Roles][16]{}, high[Roles][8]{};
    constexpr MatchupSums() {
        for (int r = 0; r < Roles; ++r) {
            for (int mask = 1; mask < 16; ++mask)
                low[r][mask] = low[r][mask & (mask - 1)] + opponentRank[r][__builtin_ctz(unsigned(mask))];
            for (int mask = 1; mask < 8; ++mask)
                high[r][mask] = high[r][mask & (mask - 1)] + opponentRank[r][4 + __builtin_ctz(unsigned(mask))];
        }
    }
};
inline constexpr MatchupSums matchup{};
inline constexpr const int16_t *predatorWeight[] = {noPredator, onePredator, twoPredators};

struct Material {
    uint32_t stock;
    int balance;
    int16_t price[14];
};

// A capture can liberate an entire rank. Its value depends on who survives
// on both sides; a flip by itself cannot change that material relationship.
template <bool fitted = true>
inline const Material &material(const Position &p) {
    static Material table[64];
    Material &m = table[(p.stock * 2654435761u) >> 26];
    if (m.stock == p.stock) return m;
    m.stock = p.stock;
    m.balance = 0;
    // Rounded classical logistic coefficients, reproduced by bench/fit-material.py.
    constexpr int base[Roles] = {521, 257, 54, 60, 36, 85, 23};
    constexpr int scarcity[Roles] = {212, 327, 188, 19, -48, 234, 87};
    constexpr int noPreyPrior[Roles] = {132, 60, 49, -36, -24, 0, -45};
    constexpr int sparseWeight[Roles] = {-295, -213, 9, 2, 44, -49, 104};
    constexpr int uncatchable[Roles] = {6, 115, 192, -5, 87, 58, 244};
    int sparse = 16 - p.alive[0] - p.alive[1];
    if (sparse < 0) sparse = 0;
    int live[14];
    for (int i = 0; i < 14; ++i)
        live[i] = (p.stock >> stockShift(i)) & (role(i) == Soldier ? 7 : role(i) == General ? 1 : 3);
    for (int side = 0; side < 2; ++side) {
        const int *e = live + (side ^ 1) * Roles;
        int present = 0;
        for (int i = 0; i < Roles; ++i) present |= (e[i] > 0) << i;
        int n = p.alive[side ^ 1], ka = e[General] + e[Advisor], kab = ka + e[Elephant];
        int hunters[Roles] = {e[General] + e[Soldier] + e[Cannon], ka + e[Cannon], kab + e[Cannon],
                              kab + e[Chariot] + e[Cannon], n - e[Soldier], n - e[Soldier], n - e[General]};
        int prey[Roles] = {n - e[Soldier], n - e[General], n - ka, n - kab,
                           n - kab - e[Chariot], n, e[General] + e[Soldier]};
        for (int r = 0; r < Roles; ++r) {
            int i = side * Roles + r;
            int v = base[r] + scarcity[r] / (1 + hunters[r]) + sparseWeight[r] * sparse / 16;
            if (!hunters[r]) v += uncatchable[r];
            if (!prey[r]) v += noPreyPrior[r];
            if (r == Soldier && e[General]) v += 53;
            if constexpr (fitted) {
                int adjustment = survivor[r] + matchup.low[r][present & 15] + matchup.high[r][present >> 4]
                               + lateMaterial[r] * sparse;
                if (hunters[r] <= 2) adjustment += predatorWeight[hunters[r]][r];
                if (!prey[r]) adjustment += noPrey[r];
                int extras = live[i] > 1 ? live[i] - 1 : 0;
                int points = (adjustment * live[i] + extras * reserve[r]) / 32;
                m.balance += side ? -points : points;
            }
            m.price[i] = int16_t(v > 24 ? v : 24);
            m.balance += (side ? -v : v) * live[i];
        }
    }
    return m;
}
