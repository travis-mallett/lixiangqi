// SPDX-License-Identifier: GPL-3.0-or-later
// Generate a sufficient, not exhaustive, condition for an unrestricted escape.
// A contains legal red-to-move states from which black can survive. D contains
// legal black-to-move states from which red can force a win. Initially A includes
// every legal board and D includes terminal boards. Remove a board from A when
// any legal attack reaches D. Add a board to D when no defense reaches A. Repeat
// until stable. Repetitions are legal. No score or search depth is involved.
#include "FortressIndex.h"
#include "puzzle_fortress.h"

#include <algorithm>
#include <atomic>
#include <chrono>
#include <cstdio>
#include <cstdlib>
#include <fstream>
#include <iostream>
#include <stdexcept>
#include <thread>
#include <utility>
#include <vector>
#ifdef __BMI2__
#include <immintrin.h>
#endif

namespace {
using namespace std;
using namespace FortressProof;

int nthread = 1;
Mask betweenB[91][91];
bool line[91][91], soldier[91][91];

// Move selected bits to a different subset, preserving their order.
Mask transfer(Mask bits, Mask from, Mask to) {
#ifdef __BMI2__
    return _pdep_u32(_pext_u32(bits, from), to);
#else
    Mask result = 0;
    while (from) {
        if (bits & (from & -from)) result |= (to & -to);
        from &= from - 1;
        to &= to - 1;
    }
    return result;
#endif
}
struct Adj {
    int size = 0;
    int sq[5];
};
Adj kAdj[91], aAdj[91], pAdj[91];
inline bool btw(int x, int y, int s) { return x < y ? x < s && s < y : y < s && s < x; }
void initGeometry() {
    for (int s = 0; s < NO; s++)
        for (int t = 0; t < NO; t++) {
            int dx = abs(t % 9 - s % 9), dy = t / 9 - s / 9;
            if (dx + abs(dy) == 1 && ((s <= 23 && t <= 23 && t % 9 >= 3 && t % 9 <= 5) ||
                                      (s >= 66 && t >= 66 && t % 9 >= 3 && t % 9 <= 5)))
                kAdj[s].sq[kAdj[s].size++] = t;
            if (dx == 1 && abs(dy) == 1 && blackA[s] && blackA[t]) aAdj[s].sq[aAdj[s].size++] = t;
            if (s >= 72 && ((dx == 1 && dy == 0) || (dx == 0 && dy == 1))) {
                pAdj[s].sq[pAdj[s].size++] = t;
                soldier[s][t] = true;
            }
            if (s == t || (dx && dy)) continue;
            line[s][t] = true;
            int inc = dx ? 1 : 9;
            for (int m = min(s, t) + inc; m < max(s, t); m += inc) betweenB[s][t] |= bmask[m];
        }
}
// True iff z blocks a known ray s-t. NO cannot be between on-board squares.
inline bool blocks(int s, int t, int z) {
    return btw(s, t, z) && (s / 9 == t / 9 || s % 9 == z % 9);
}
inline bool distinct(int a, int b) { return a != b || a == NO; }
inline Mask unexposed(int s, int t, int c1, int c2, int c3, int c4) {
    if (!line[s][t] || blocks(s, t, c1) || blocks(s, t, c2) || blocks(s, t, c3) || blocks(s, t, c4))
        return ALL;
    return betweenB[s][t];
}
// Only the side that just moved is required to be safe. Kings must
// never face. Elephants cannot capture a king or block another elephant's
// eye because the seven allowed squares all have even ranks and files.
inline pair<Mask, Mask> legal(Core c) {
    auto [p, a, w, k, r, b] = c;
    if (!distinct(p, a) || p == k || a == k || !distinct(r, p) || !distinct(r, a) || r == w ||
        r == k || !distinct(b, p) || !distinct(b, a) || b == w || b == k || !distinct(r, b))
        return {0, 0};
    Mask face = unexposed(w, k, p, a, r, b) & ALL & ~(bmask[w] | bmask[b] | bmask[r]);
    if (!face) return {0, 0};
    Mask vW = face & unexposed(r, k, p, a, w, b), vB = face & unexposed(b, w, p, a, r, k);
    if (soldier[p][k]) vW = 0;
    return {vW, vB};
}
// Compute whether a legal white move can reach a black-to-move loss.
// Every pseudo-legal destination is considered. Black-table masks include white king safety.
inline Mask canWin(Core c, int ix, Mask need, const Mask* D) {
    auto [p, a, w, k, r, b] = c;
    Mask won = 0;
    int base = ix - r * 91 - b;
    if (r != NO) {
        for (int step : {1, -1, 9, -9}) {
            Mask blocked = 0;
            for (int dest = r + step; (unsigned)dest < NO && (abs(step) == 9 || dest / 9 == r / 9);
                 dest += step) {
                if (dest == w || dest == p || dest == k) break;
                if (dest == a || dest == b) {
                    Core m = c;
                    m.rr = dest;
                    if (dest == a)
                        m.ba = NO;
                    else
                        m.br = NO;
                    won |= D[m.index()] & ~blocked;
                    if (!(need & ~won)) return won;
                    break;
                }
                won |= D[base + dest * 91 + b] & ~blocked;
                if (!(need & ~won)) return won;
                blocked |= bmask[dest];
            }
        }
    }
    for (int i = 0; i < pAdj[p].size; ++i) {
        int dest = pAdj[p].sq[i];
        if (dest == r || dest == k) continue;
        Core m = c;
        m.rp = dest;
        if (dest == a) m.ba = NO;
        if (dest == b) m.br = NO;
        won |= D[m.index()];
        if (!(need & ~won)) return won;
    }
    for (int i = 0; i < kAdj[w].size; ++i) {
        int dest = kAdj[w].sq[i];
        if (dest == r) continue;
        Core m = c;
        m.rk = dest;
        if (dest == b) m.br = NO;
        won |= D[m.index()];
        if (!(need & ~won)) return won;
    }
    // Each elephant move replaces one symbol in a sorted subset. Compressed bit order
    // is invariant in the other elephant, including singletons.
    for (int s : els)
        if (need & ~won & bmask[s]) {
            for (int t : els)
                if (abs(s / 9 - t / 9) == 2 && abs(s % 9 - t % 9) == 2) {
                    int leg = (s + t) / 2;
                    if (leg == w || leg == b || leg == r || t == w || t == r) continue;
                    int next = ix + (t == b ? NO - b : 0);
                    Mask target = D[next];
                    won |= transfer(target, bmask[t] & ~bmask[s], bmask[s] & ~bmask[t]);
                }
        }
    return won;
}
// Compute whether a legal black move can reach a white-to-move escape.
// White-table masks include black king safety. Black rook can capture an elephant.
inline Mask canHold(Core c, int ix, Mask need, const Mask* A) {
    auto [p, a, w, k, r, b] = c;
    Mask hold = 0;
    if (b != NO) {
        for (int step : {1, -1, 9, -9}) {
            Mask blocked = 0;
            for (int dest = b + step; (unsigned)dest < NO && (abs(step) == 9 || dest / 9 == b / 9);
                 dest += step) {
                if (dest == w || dest == a || dest == k) break;
                if (dest == p || dest == r) {
                    Core m = c;
                    m.br = dest;
                    if (dest == p)
                        m.rp = NO;
                    else
                        m.rr = NO;
                    hold |= A[m.index()] & ~blocked;
                    if (!(need & ~hold)) return hold;
                    break;
                }
                Mask sub = A[ix - b + dest];
                if (bmask[dest]) sub |= transfer(sub, LITTLE & ~bmask[dest], bmask[dest]);
                hold |= sub & ~blocked;
                if (!(need & ~hold)) return hold;
                blocked |= bmask[dest];
            }
        }
    }
    for (int i = 0; i < kAdj[k].size; ++i) {
        int dest = kAdj[k].sq[i];
        if (dest == b || dest == a) continue;
        Core m = c;
        m.bk = dest;
        if (dest == p) m.rp = NO;
        if (dest == r) m.rr = NO;
        hold |= A[m.index()];
        if (!(need & ~hold)) return hold;
    }
    for (int i = 0; i < aAdj[a].size; ++i) {
        int dest = aAdj[a].sq[i];
        if (dest == b || dest == k) continue;
        Core m = c;
        m.ba = dest;
        if (dest == p) m.rp = NO;
        if (dest == r) m.rr = NO;
        hold |= A[m.index()];
        if (!(need & ~hold)) return hold;
    }
    return hold;
}
template <class F> uint64_t parallel(F f) {
    vector<thread> threads;
    atomic<int> work{0};
    atomic<uint64_t> sum{0};
    for (int j = 0; j < nthread; j++)
        threads.emplace_back([&] {
            uint64_t partial = 0;
            while (true) {
                int start = work.fetch_add(GROUP);
                if (start >= LEN) break;
                auto core = Core::decode(start);
                int i = start;
                for (core.rr = 0; core.rr <= NO; ++core.rr)
                    for (core.br = 0; core.br <= NO; ++core.br) {
                        partial += f(core, i);
                        ++i;
                    }
            }
            sum.fetch_add(partial);
        });
    for (auto& t : threads) t.join();
    return sum;
}

vector<Mask> solve(vector<Distances>& ranks) {
    vector<Mask> A(LEN), D(LEN), black(LEN);
    auto legalWhite = parallel([&](Core c, int i) {
        auto [w, b] = legal(c);
        A[i] = w;
        black[i] = b;
        return __builtin_popcount(w);
    });
    cerr << legalWhite << " legal attacker boards\n";
    for (int r = 0;; ++r) {
        if (r >= 255) throw runtime_error("distance overflow");
        uint64_t deltaW = 0;
        if (r)
            deltaW = parallel([&](Core c, int i) {
                Mask old = A[i];
                if (!old) return 0;
                Mask change = canWin(c, i, old, D.data()) & old;
                A[i] = old & ~change;
                if (!ranks.empty())
                    for (Mask m = change; m; m &= m - 1)
                        ranks[i].red[__builtin_ctz(m)] = uint8_t(r);
                return __builtin_popcount(change);
            });
        auto deltaB = parallel([&](Core c, int i) {
            Mask left = black[i] & ~D[i];
            if (!left) return 0;
            Mask change = left & ~canHold(c, i, left, A.data());
            D[i] |= change;
            if (!ranks.empty())
                for (Mask m = change; m; m &= m - 1)
                    ranks[i].black[__builtin_ctz(m)] = uint8_t(r + 1);
            return __builtin_popcount(change);
        });
        legalWhite -= deltaW;
        cerr << "R" << r << " removed " << deltaW << " attacker states, added " << deltaB
             << " defender losses\n";
        if (!deltaB && (!r || !deltaW)) break;
    }
    cerr << legalWhite << " attacker states in the invariant\n";
    return A;
}

// Independent enumeration of each projected class. No captured or optional
// piece may silently shrink the quantifier over legal board configurations.
bool member(int r, int b, int mode) {
    if (mode == 0) return r == NO;
    return b != NO && b / 9 >= 3 && b / 9 <= 6 && b % 9 == 3 + (mode - 1) % 3 && r != NO &&
           r % 9 != b % 9 && r / 9 != b / 9 && ((r / 9 < 3) == (mode > 3));
}
void project(const vector<Mask>& A, bool emit) {
    using namespace Stockfish::Puzzle;
    if (emit) printf("inline constexpr uint32_t Safe[6][6][7] = {\n");
    int palace = 0;
    for (int k : bks)
        if (k % 9 <= 4) {
            if (emit) printf("    { // %s\n", name(k).c_str());
            for (int a : ads) {
                if (emit) printf("        {");
                for (int mode = 0; mode < 7; mode++) {
                    Mask mask = 0;
                    for (int p : ps) {
                        bool seen = false, robust = true;
                        for (int b = 0; b <= NO && robust; b++)
                            for (int r = 0; r <= NO && robust; r++) {
                                if (!member(r, b, mode)) continue;
                                for (int w : rks) {
                                    Core c{p, a, w, k, r, b};
                                    auto valid = legal(c).first;
                                    seen |= valid != 0;
                                    if (valid & ~A[c.index()]) {
                                        robust = false;
                                        break;
                                    }
                                }
                            }
                        if (seen && robust) mask |= 1u << redP[p];
                    }
                    if (emit)
                        printf("0x%05x%s", mask, mode == 6 ? "" : ", ");
                    else if (Fortress::Safe[palace][blackA[a]][mode] != mask)
                        throw runtime_error("stale certificate at " + name(k) + " " + name(a) +
                                            " class " + to_string(mode));
                }
                if (emit) printf("}, // %s\n", name(a).c_str());
            }
            if (emit) printf("    },\n");
            ++palace;
        }
    if (emit)
        printf("};\n");
    else {
        auto certified = parallel([&](Core c, int i) {
            if (!Fortress::holds(c.bk, c.ba, c.rp, c.rr, c.br)) return 0;
            Mask valid = legal(c).first;
            if (valid & ~A[i]) throw runtime_error("invalid projection");
            return __builtin_popcount(valid);
        });
        cerr << certified << " legal attacker boards certified, including horizontal reflections\n";
    }
}
} // namespace

int main(int argc, char** argv) {
    bool emit = false;
    string output, distances;
    for (int i = 1; i < argc; i++) {
        string arg = argv[i];
        if (arg == "--emit")
            emit = true;
        else if (arg == "--threads" && i + 1 < argc)
            nthread = stoi(argv[++i]);
        else if (arg == "--save" && i + 1 < argc)
            output = argv[++i];
        else if (arg == "--distances" && i + 1 < argc)
            distances = argv[++i];
        else
            throw invalid_argument("expected [--threads N] [--emit] [--save FILE] [--distances FILE]");
    }
    if (nthread < 1 || nthread > 32) throw invalid_argument("expected 1..32 threads");
    initIndex();
    initGeometry();
    vector<Distances> ranks(distances.empty() ? 0 : LEN);
    auto A = solve(ranks);
    project(A, emit);
    if (!output.empty()) {
        ofstream out(output, ios::binary);
        out.exceptions(ios::failbit | ios::badbit);
        out.write(reinterpret_cast<const char*>(A.data()), A.size() * sizeof(Mask));
        out.close();
    }
    if (!distances.empty()) {
        ofstream out(distances, ios::binary);
        out.exceptions(ios::failbit | ios::badbit);
        for (int i = 0; i < LEN; i += GROUP)
            out.write(reinterpret_cast<const char*>(&ranks[i]), GROUP * sizeof(Distances));
        out.close();
    }
}
