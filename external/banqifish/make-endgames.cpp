// Build-time solver. The deployed engine contains only the compressed distances.
#include "endgame.hpp"

namespace {
constexpr int States = 2 * 32 * 32 * 32;
constexpr int8_t Stuck = -64;
struct Quiet { uint16_t dest[8]; uint8_t count; };
Quiet quiet[States];
int8_t distanceToReset[States];
bool drawnCapture[States];
int8_t packed[2][8][32][32];

int index(int loneTurn, int s, int a, int b) {
    return (loneTurn << 15) | (s << 10) | (a << 5) | b;
}

bool takes(int attacker, int victim, int from, int to, int screen) {
    if (attacker != Cannon) return ordinary(attacker, victim) && distance(from, to) == 1;
    bool collinear = (from % 4 == to % 4 && to % 4 == screen % 4) ||
                     (from / 4 == to / 4 && to / 4 == screen / 4);
    return collinear && ((from < screen && screen < to) || (to < screen && screen < from));
}

// The capture resets the clock. The surviving member of the pair moves next.
int afterSoloCapture(int survivor, int solo, int from, int captured) {
    int rights = ordinary(survivor, solo) + 2 * ordinary(solo, survivor);
    int child = ending.dtm[rights][from][captured];
    return (child < 0) - (child > 0);
}
}

extern "C" void init() {
    for (int s = 0; s < 32; ++s)
        for (int a = 0; a < 32; ++a)
            for (int b = 0; b < 32; ++b) {
                if (s == a || s == b || a == b) continue;
                Mask empty = ~(bit(s) | bit(a) | bit(b));
                auto &lone = quiet[index(1, s, a, b)], &pair = quiet[index(0, s, a, b)];
                for (Mask to = board.adjacent[s] & empty; to;)
                    lone.dest[lone.count++] = uint16_t(index(0, pop(to), a, b));
                for (Mask to = board.adjacent[a] & empty; to;)
                    pair.dest[pair.count++] = uint16_t(index(1, s, pop(to), b));
                for (Mask to = board.adjacent[b] & empty; to;)
                    pair.dest[pair.count++] = uint16_t(index(1, s, a, pop(to)));
            }
}

extern "C" int8_t *solve(int first, int second, int solo) {
    for (int s = 0; s < 32; ++s)
        for (int a = 0; a < 32; ++a)
            for (int b = 0; b < 32; ++b) {
                if (s == a || s == b || a == b) continue;
                int pair = index(0, s, a, b), lone = index(1, s, a, b);
                distanceToReset[pair] = takes(first, solo, a, s, b) || takes(second, solo, b, s, a);
                int best = -2;
                if (takes(solo, first, s, a, b)) best = afterSoloCapture(second, solo, b, a);
                if (takes(solo, second, s, b, a)) {
                    int v = afterSoloCapture(first, solo, a, b);
                    if (v > best) best = v;
                }
                drawnCapture[lone] = best == 0;
                distanceToReset[lone] = best == 1 ? 1 : quiet[lone].count || best == 0 ? 0 :
                                        best == -1 ? -1 : Stuck;
            }
    // Multiple passes over one array are safe: a quiet child must have been
    // proved at a strictly earlier distance. Draws include unavoidable repeats.
    for (int d = 1; d <= 30; ++d) {
        bool changed = false;
        for (int i = 0; i < States; ++i) {
            const Quiet &q = quiet[i];
            if (distanceToReset[i] || !q.count) continue;
            bool win = false, loss = !drawnCapture[i];
            for (int j = 0; j < q.count; ++j) {
                int child = distanceToReset[q.dest[j]];
                win |= child == Stuck || (child < 0 && -child < d);
                loss &= child > 0 && child < d;
            }
            if (win || loss) {
                distanceToReset[i] = int8_t(win ? d : -d);
                changed = true;
            }
        }
        if (!changed && d > 1) break;
    }
    for (int t = 0; t < 2; ++t)
        for (int s = 0; s < 8; ++s)
            for (int a = 0; a < 32; ++a)
                for (int b = 0; b < 32; ++b)
                    packed[t][s][a][b] = distanceToReset[index(t, 4 * (s / 2) + s % 2, a, b)];
    return &packed[0][0][0][0];
}

extern "C" int relation(int attacker, int solo) { return duel(attacker, solo); }
