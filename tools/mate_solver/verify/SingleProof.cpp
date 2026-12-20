// SPDX-License-Identifier: GPL-3.0-or-later
// Cost of the actual proof branch on one warmed native worker. No ordinary
// engine scores, transposition tables or player timing are involved here.
#include "DefenseCase.h"
#include "puzzle_solver.h"

#include <chrono>
#include <iomanip>

using namespace DefenseStudy;
using namespace Stockfish;
using Clock = std::chrono::steady_clock;

int main(int argc, char** argv) {
    if (argc != 3) {
        std::cerr << "expected proof-probe MAX_NODES MAX_MS\n";
        return 1;
    }
    try {
        const auto nodes = positive(argv[1], MaxEffort);
        const auto ms = positive(argv[2], 60000);
        return run([&](Case& test, std::ostream& out) {
            auto& p = test.pos;
            const auto start = Clock::now();
            const auto stop = [&](uint64_t n) {
                return cancelled || n >= nodes || Clock::now() - start >= std::chrono::milliseconds(ms);
            };
            const MoveList<LEGAL> moves(p);
            const Move quick = Puzzle::Counterplay().escape(p, moves, test.turns);
            const auto first = Clock::now();
            Puzzle::Decision decision;
            if (quick) {
                decision.verdict = Puzzle::Verdict::Escape;
                decision.line.moves[0] = quick;
                decision.line.length = 1;
            } else {
                decision = Puzzle::Solver(p, stop).solveAll(test.turns, moves);
            }
            const auto end = Clock::now();
            const auto& line = decision.line;
            const bool escaped = decision.verdict == Puzzle::Verdict::Escape;
            const bool won = decision.verdict == Puzzle::Verdict::Win;
            if ((escaped && line.length != 1) || (won && (line.length < 2 || line.length % 2))
                || line.length > 2 * test.turns || (line.length && !moves.contains(line.moves[0])))
                throw std::runtime_error("inconsistent decision at " + test.id);
            using Millis = std::chrono::duration<double, std::milli>;
            out << std::setprecision(10) << ",\"maxNodes\":" << nodes << ",\"maxMs\":" << ms
                << ",\"nodes\":" << decision.nodes << ",\"initialMs\":" << Millis(first - start).count()
                << ",\"ms\":" << Millis(end - start).count() << ",\"quick\":" << (quick ? "true" : "false")
                << ",\"status\":\"" << (escaped ? "loss" : won ? "win" : "unknown") << "\",\"pv\":[";
            for (int i = 0; i < line.length; ++i)
                out << (i ? ",\"" : "\"") << uci(line.moves[i]) << '"';
            out << "]";
        });
    } catch (const std::exception& e) {
        std::cerr << e.what() << '\n';
        return 1;
    }
}
