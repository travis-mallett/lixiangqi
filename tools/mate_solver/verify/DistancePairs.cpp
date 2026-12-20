// SPDX-License-Identifier: GPL-3.0-or-later
// Synthetic stress pairs. Both submissions start from one legal position,
// share a shortest winning line length, and are slower than the optimum.
// Never use these constructed controls to estimate database prevalence.
#include "FortressBoard.h"

#include <array>
#include <cmath>
#include <iostream>
#include <numeric>
#include <optional>
#include <sstream>

namespace {
using namespace std;
using namespace Stockfish;
using namespace FortressProof;

struct Option {
    Move move;
    int distance, replies;
    bool check;
};

struct Setup {
    string fen;
    Move move;
};

// Real submissions follow a setup move. Look for a legal predecessor
// obtained by taking back a non-capturing Black rook move.
optional<Setup> predecessor(const Position& pos, Board board) {
    const auto c = Core::decode(board.ix);
    auto origins = Attacks::attacks_bb<ROOK>(Square(c.br), pos.pieces()) & ~pos.pieces();
    StateInfo state;
    Position before;
    while (origins) {
        auto from = pop_lsb(origins);
        auto earlier = c;
        earlier.br = int(from);
        auto fen = Board{earlier.index(), board.b}.fen();
        if (fen.empty()) continue;
        fen[fen.find(' ') + 1] = 'b';
        Move m(from, Square(c.br));
        if (!before.set(fen, &state) && MoveList<LEGAL>(before).contains(m)) return Setup{fen, m};
    }
    return nullopt;
}

void emit(const RankTable& tb, Position& pos, const Setup& setup, const Option& o, int n, int r,
          const string& key, const string& category, ostream& questions, ostream& truth) {
    StateInfo after, child;
    pos.do_move(o.move, after);
    const string id = key + "-" + uci(o.move);
    questions << "{\"id\":\"" << id << "\",\"game\":\"" << key << "\",\"n\":" << n
              << ",\"turn\":0,\"remaining\":" << r << ",\"group\":\"R" << r << "\",\"fen\":\""
              << setup.fen << "\",\"moves\":[\"" << uci(setup.move) << "\",\"" << uci(o.move)
              << "\"],\"defenses\":" << o.replies << "}\n";
    truth << "{\"id\":\"" << id << "\",\"pair\":\"" << key << "\",\"category\":\"" << category
          << "\",\"remaining\":" << r << ",\"distance\":" << o.distance << ",\"defenses\":{";
    bool comma = false;
    int worst = 0;
    for (Move d : MoveList<LEGAL>(pos)) {
        pos.do_move(d, child);
        const int next = tb.get(pos);
        pos.undo_move(d);
        if (comma) truth << ',';
        comma = true;
        truth << '"' << uci(d) << "\":" << next;
        worst = !next || worst < 0 ? -1 : max(worst, next);
    }
    truth << "}}\n";
    if (worst != o.distance) throw runtime_error("distance mismatch for " + id);
    pos.undo_move(o.move);
}
} // namespace

int main(int argc, char** argv) {
    if (argc != 6)
        throw invalid_argument("expected RANKS QUESTIONS.jsonl TRUTH.jsonl COUNT_PER_CELL MAX_VISITS");
    const int quota = stoi(argv[4]);
    const uint64_t count = stoull(argv[5]);
    constexpr uint64_t domain = uint64_t(LEN) * 29;
    constexpr uint64_t step = 1000000007;
    static_assert(gcd(step, domain) == 1);
    if (quota < 1 || !count || count > domain)
        throw invalid_argument("invalid count");
    initIndex();
    Attacks::init();
    Position::init();
    RankTable tb(argv[1]);
    ofstream questions(argv[2]), truth(argv[3]);
    questions.exceptions(ios::failbit | ios::badbit);
    truth.exceptions(ios::failbit | ios::badbit);
    Position pos;
    StateInfo initial, child;
    const array<string, 3> names{"boundary", "finite", "unbounded"};
    int samples[17][3]{};
    uint64_t visited = 0;
    for (uint64_t i = 0; i < count; ++i) {
        // A deterministic permutation of indices, independent of the
        // candidate solver and predictions.
        const auto x = (i * step + 51603279) % domain;
        const Board key{int(x / 29), Mask(1u << (x % 29))};
        const int n = tb.get(key, WHITE);
        if (n < 2 || n > 16) continue;
        bool full = true;
        for (int k : samples[n]) full &= k >= quota;
        if (full) continue;
        const auto c = Core::decode(key.ix);
        if (c.rr == NO || c.rp == NO || c.br == NO || c.ba == NO) continue;
        const int r = n == 2 ? 3 : 3 * n - 1;
        const string fen = key.fen();
        if (fen.empty() || pos.set(fen, &initial)) throw runtime_error("invalid source " + fen);
        ++visited;
        vector<Option> wins, misses;
        int shortest = 999;
        for (Move m : MoveList<LEGAL>(pos)) {
            pos.do_move(m, child);
            const int d = tb.get(pos) - 1;
            if (d >= 0) shortest = min(shortest, d + 1);
            // Exclude every winning move with the published minimum.
            if (d < 0 || d >= n) {
                auto& pool = d > 0 && d <= r ? wins : misses;
                pool.push_back({m, d, int(MoveList<LEGAL>(pos).size()), bool(pos.checkers())});
            }
            pos.undo_move(m);
        }
        if (shortest != n) throw runtime_error("wrong minimum " + fen);
        if (wins.empty() || misses.empty()) continue;
        int selected = 3, best = 0;
        Option a{}, b{};
        for (auto good : wins)
            for (auto bad : misses) {
                int category = bad.distance < 0 ? 2 : good.distance == r && bad.distance == r + 1 ? 0 : 1;
                if (samples[n][category] >= quota) continue;
                int penalty = 2000 * int(good.check != bad.check)
                            + 500 * int(good.move.from_sq() != bad.move.from_sq())
                            + 100 * int(pos.capture(good.move) != pos.capture(bad.move))
                            + 2 * std::abs(good.replies - bad.replies) + (r - good.distance);
                if (category < selected || (category == selected && penalty < best)) {
                    selected = category;
                    a = good;
                    b = bad;
                    best = penalty;
                }
            }
        if (selected == 3) continue;
        const auto setup = predecessor(pos, key);
        if (!setup) continue;
        ++samples[n][selected];
        const string group = "pair-" + to_string(x);
        if (a.move.raw() > b.move.raw()) swap(a, b);
        for (auto option : {a, b})
            emit(tb, pos, *setup, option, n, r, group, names[selected], questions, truth);
    }
    questions.close();
    truth.close();
    cout << "Eligible source boards examined " << visited << '\n';
    for (int n = 2; n <= 16; ++n)
        if (samples[n][0] + samples[n][1] + samples[n][2])
            cout << "N" << n << " pairs " << samples[n][0] << " at boundary, " << samples[n][1]
                 << " other finite, " << samples[n][2] << " no finite force\n";
}
