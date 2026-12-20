// SPDX-License-Identifier: GPL-3.0-or-later
// Check the complete distance function with the original legal generator.
// Neither the table generator nor the puzzle search is linked into this test.
#include "FortressBoard.h"

#include <algorithm>
#include <array>
#include <atomic>
#include <chrono>
#include <iostream>
#include <thread>

namespace {
using namespace FortressProof;
using namespace Stockfish;
using namespace std;
using Clock = chrono::steady_clock;

struct Audit {
    const RankTable& ranks;
    atomic<int> work{0};
    Clock::time_point start = Clock::now();

    struct Totals {
        uint64_t red = 0, black = 0, attacks = 0, defenses = 0;
        array<uint64_t, 256> dist{};
    };

    // For a Red move the successor Black entry already includes that
    // move. At Black, Red must win against every reply. The zero encoding
    // is infinity on either side. The one-unit cost per Red move prevents
    // a cycle from justifying any finite label.
    void check(Board key, Position& p, Totals& total) const {
        const bool red = p.side_to_move() == WHITE;
        const int claim = ranks.get(key, p.side_to_move());
        if (Board::read(p).packed() != key.packed()) throw runtime_error("index mismatch");
        int expected = red ? 0 : 1;
        StateInfo child;
        const MoveList<LEGAL> moves(p);
        if (red) {
            ++total.red;
            total.attacks += moves.size();
        } else {
            ++total.black;
            total.defenses += moves.size();
            ++total.dist[claim];
        }
        for (Move m : moves) {
            p.do_move(m, child);
            const int sub = ranks.get(p);
            p.undo_move(m);
            if (red) {
                if (sub && (!expected || sub < expected)) expected = sub;
            } else if (expected)
                expected = sub ? max(expected, sub + 1) : 0;
        }
        if (claim != expected)
            throw runtime_error(p.fen() + " claims " + to_string(claim) + " expected " + to_string(expected));
    }

    void run(Totals& total) {
        Position pos;
        StateInfo state;
        for (;;) {
            const int begin = work.fetch_add(GROUP);
            if (begin >= LEN) return;
            if ((begin / GROUP) % 100 == 0) {
                const auto sec = chrono::duration_cast<chrono::seconds>(Clock::now() - start).count();
                cerr << sec << "s  " << begin / GROUP << " / " << LEN / GROUP << " groups\n";
            }
            for (int ix = begin; ix < begin + GROUP; ++ix) {
                for (int bit = 0; bit < 29; ++bit) {
                    Board key{ix, Mask(1u << bit)};
                    auto fen = key.fen();
                    if (fen.empty()) continue;
                    const auto turn = fen.find(' ') + 1;
                    if (!pos.set(fen, &state)) check(key, pos, total);
                    fen[turn] = 'b';
                    if (!pos.set(fen, &state)) check(key, pos, total);
                }
            }
        }
    }
};
} // namespace

int main(int argc, char** argv) {
    if (!(argc == 2 || (argc == 4 && string(argv[2]) == "--threads")))
        throw invalid_argument("expected FILE [--threads N]");
    int n = argc == 2 ? 1 : stoi(argv[3]);
    if (n < 1 || n > 32) throw invalid_argument("expected 1..32 threads");
    initIndex();
    Attacks::init();
    Position::init();
    RankTable table(argv[1]);
    Audit audit{table};
    vector<Audit::Totals> counts(n);
    vector<thread> jobs;
    for (int i = 0; i < n; ++i)
        jobs.emplace_back([&, i] { audit.run(counts[i]); });
    for (auto& job : jobs) job.join();
    Audit::Totals total;
    for (auto& row : counts) {
        total.red += row.red;
        total.black += row.black;
        total.attacks += row.attacks;
        total.defenses += row.defenses;
        for (size_t i = 0; i < total.dist.size(); ++i) total.dist[i] += row.dist[i];
    }
    cout << "Verified " << total.red << " attacker states, " << total.black << " defender states, "
         << total.attacks << " legal attacks, " << total.defenses << " legal defenses\n";
    cout << "No finite force on " << total.dist[0] << " defender boards\n";
    for (int i = 1; i < 256; ++i)
        if (total.dist[i]) cout << "Mate in " << i - 1 << " on " << total.dist[i] << " defender boards\n";
}
