// SPDX-License-Identifier: GPL-3.0-or-later
// Link against unmodified Pikafish. This checker does not depend on the
// generator's legality, move generation, transition masks or recursion.
#include "FortressBoard.h"
#include "puzzle_fortress.h"
#include "attacks.h"
#include "movegen.h"
#include "position.h"

#include <algorithm>
#include <atomic>
#include <chrono>
#include <cstdio>
#include <deque>
#include <fstream>
#include <iostream>
#include <stdexcept>
#include <thread>
#include <vector>

namespace {
using namespace std;
using namespace Stockfish;
using namespace FortressProof;
using Clock = chrono::steady_clock;
struct Verifier {
    vector<Mask> stored;
    vector<atomic<Mask>> black;
    atomic<uint64_t> work{0}, finished{0}, totalAttacks{0}, checkedBlack{0}, covered{0};
    Clock::time_point origin = Clock::now();

    explicit Verifier(const string& path) : stored(LEN), black(LEN) {
        ifstream input(path, ios::binary);
        if (!input.read(reinterpret_cast<char*>(stored.data()), LEN * sizeof(Mask)) ||
            input.peek() != EOF)
            throw runtime_error("bad invariant size");
        for (auto& x : black) x.store(0, memory_order_relaxed);
    }

    void run(bool projectionOnly) {
        Position p;
        StateInfo initial, attack, defense;
        uint64_t att = 0, def = 0, ok = 0, cert = 0;
        for (;;) {
            int i = int(work.fetch_add(GROUP));
            if (i >= LEN) break;
            if ((i / GROUP) % 200 == 0) {
                double elapsed = chrono::duration<double>(Clock::now() - origin).count();
                cerr << int(elapsed) << "s  " << i / GROUP << " / " << LEN / GROUP << " batches\n";
            }
            for (int j = i; j < i + GROUP; ++j) {
                Core c = Core::decode(j);
                const bool claimed = Puzzle::Fortress::holds(c.bk, c.ba, c.rp, c.rr, c.br);
                if (stored[j] & ~ALL) throw runtime_error("invalid elephant mask");
                // Every omitted board in a claimed class must be impossible
                // under the independent referee, even if the generator thought
                // the board was illegal. Position::set rejects unsafe kings.
                if (claimed) {
                    cert += __builtin_popcount(stored[j]);
                    for (Mask missing = ALL ^ stored[j]; missing; missing &= missing - 1) {
                        Board s{j, missing & -missing};
                        auto fen = s.fen();
                        if (!fen.empty() && !p.set(fen, &initial))
                            throw runtime_error("missing " + fen);
                    }
                }
                if (projectionOnly) continue;
                for (Mask m = stored[j]; m; m &= m - 1) {
                    Board s{j, m & -m};
                    if (p.set(s.fen(), &initial) || Board::read(p).packed() != s.packed())
                        throw runtime_error("invalid " + s.fen());
                    ++ok;
                    // An attacker without moves already loses. A defender
                    // without moves refutes the certificate, even out of check.
                    for (Move a : MoveList<LEGAL>(p)) {
                        ++att;
                        p.do_move(a, attack);
                        Board d = Board::read(p);
                        if (!(black[d.ix].load(memory_order_relaxed) & d.b)) {
                            bool found = false;
                            for (Move b : MoveList<LEGAL>(p)) {
                                p.do_move(b, defense);
                                Board t = Board::read(p);
                                p.undo_move(b);
                                if (stored[t.ix] & t.b) {
                                    found = true;
                                    break;
                                }
                            }
                            if (!found)
                                throw runtime_error("failed against " + s.fen() + " " + uci(a));
                            if (!(black[d.ix].fetch_or(d.b, memory_order_relaxed) & d.b)) ++def;
                        }
                        p.undo_move(a);
                    }
                }
            }
            totalAttacks.fetch_add(att);
            att = 0;
            checkedBlack.fetch_add(def);
            def = 0;
            finished.fetch_add(ok);
            ok = 0;
            covered.fetch_add(cert);
            cert = 0;
        }
    }
};
} // namespace

int main(int argc, char** argv) {
    if (argc < 2) throw invalid_argument("expected FILE [--threads N] [--projection-only]");
    int threads = 1;
    bool projectionOnly = false;
    for (int i = 2; i < argc; i++) {
        string arg = argv[i];
        if (arg == "--threads" && i + 1 < argc)
            threads = stoi(argv[++i]);
        else if (arg == "--projection-only")
            projectionOnly = true;
        else
            throw invalid_argument("unexpected argument " + arg);
    }
    if (threads < 1 || threads > 32) throw invalid_argument("expected 1..32 threads");
    initIndex();
    Attacks::init();
    Position::init();
    Verifier v(argv[1]);
    vector<thread> runners;
    for (int i = 0; i < threads; i++) runners.emplace_back([&] { v.run(projectionOnly); });
    for (auto& t : runners) t.join();
    cout << "Projected " << v.covered.load() << " attacker boards into the invariant\n";
    if (!projectionOnly)
        cout << "Verified " << v.finished.load() << " attacker boards, " << v.totalAttacks.load()
             << " attacks, " << v.checkedBlack.load() << " distinct defenses\n";
}
