// SPDX-License-Identifier: GPL-3.0-or-later
// Inference inputs only. The optional shallow NNUE scores are estimates,
// even at a large magnitude. They never supply a reference label.
#include "nnue/network.h"
#include "nnue/nnue_accumulator.h"
#include "nnue/nnue_misc.h"

#include "DefenseCase.h"

#include <chrono>
#include <memory>

namespace {
using namespace DefenseStudy;
using namespace Eval::NNUE;

struct Candidate {
    Move defense;
    int fromType = 0, toType = 0, takes = 0, checks = 0, safe = 0;
    int replies = 0, threats = 0, captures = 0, major = 0, pins = 0, minMob = 99;
    int minQuiet = 99, only = 0, answers = 0, immediate = 0, terminal = 0, replyCheck = 0;
    int raw = 0, nn = 0, guard = 0, effort = 0, bound = 0;

    // Inspect the legal attacks after this candidate. Keep checking and
    // nonchecking follow-ups separate. Either kind may leave no defense.
    void measure(Position& pos, Move move) {
        defense = move;
        fromType = type_of(pos.piece_on(move.from_sq()));
        toType = type_of(pos.piece_on(move.to_sq()));
        takes = PieceValue[pos.piece_on(move.to_sq())];
        checks = pos.gives_check(move);
        safe = pos.see_ge(move);
        StateInfo state, reply;
        pos.do_move(move, state);
        const MoveList<LEGAL> attacks(pos);
        replies = int(attacks.size());
        terminal = !replies;
        const Color us = ~pos.side_to_move();
        pins = popcount(pos.blockers_for_king(us) & pos.pieces(us));
        for (Move attack : attacks) {
            const bool check = pos.gives_check(attack);
            threats += check;
            captures += pos.capture(attack);
            major = std::max(major, int(PieceValue[pos.piece_on(attack.to_sq())]));
            pos.do_move(attack, reply);
            const MoveList<LEGAL> legal(pos);
            const int count = int(legal.size());
            immediate += !count;
            if (check) {
                minMob = std::min(minMob, count);
                only += count == 1;
                answers += count;
                replyCheck += std::any_of(legal.begin(), legal.end(), [&](Move m) { return pos.gives_check(m); });
            } else minQuiet = std::min(minQuiet, count);
            pos.undo_move(attack);
        }
        pos.undo_move(move);
    }

    void write(std::ostream& out, bool neural) const {
        out << '"' << uci(defense) << "\":{\"fromType\":" << fromType << ",\"toType\":" << toType
            << ",\"takes\":" << takes << ",\"checks\":" << checks << ",\"safe\":" << safe
            << ",\"replies\":" << replies << ",\"threats\":" << threats << ",\"captures\":" << captures
            << ",\"major\":" << major << ",\"pins\":" << pins << ",\"minMob\":" << minMob
            << ",\"minQuiet\":" << minQuiet << ",\"only\":" << only << ",\"answers\":" << answers
            << ",\"immediate\":" << immediate << ",\"terminal\":" << terminal << ",\"replyCheck\":" << replyCheck;
        if (neural)
            out << ",\"raw\":" << raw << ",\"nn\":" << nn << ",\"guard\":" << guard
                << ",\"effort\":" << effort << ",\"bound\":" << bound;
        out << '}';
    }
};

// A small, fixed tactical search gives a second perspective on the network's
// material and positional preferences. No search estimate is a mate claim.
class Evaluator {
    static constexpr int Extreme = 30000;
    static constexpr int Budget = 32;
    Network net;
    AccumulatorStack stack;
    std::unique_ptr<AccumulatorCaches> caches;
    int work = 0;

    int raw(Position& pos) {
        const auto [psqt, positional] = net.evaluate(pos, stack, *caches);
        return psqt + positional;
    }

    void play(Position& pos, Move move, StateInfo& state) {
        pos.do_move(move, state, pos.gives_check(move), stack.push(), nullptr, nullptr);
    }

    void undo(Position& pos, Move move) {
        pos.undo_move(move);
        stack.pop();
    }

    // The side to move may stand pat only out of check. Otherwise try
    // evasions. Favor captures with nonnegative SEE and immediate checks.
    int search(Position& pos, int depth, int alpha, int beta) {
        if (++work > Budget || depth <= 0) return raw(pos);
        const bool checked = !!pos.checkers();
        int value = checked ? -Extreme : raw(pos);
        if (!checked) {
            if (value >= beta || depth == 1) return value;
            alpha = std::max(alpha, value);
        }
        const MoveList<LEGAL> legal(pos);
        if (!legal.size()) return -Extreme;
        struct Ranked { int rank; Move move; };
        Ranked moves[MAX_MOVES];
        int count = 0;
        for (Move move : legal) {
            const bool capture = pos.capture(move), check = pos.gives_check(move);
            if (!checked && !capture && (!check || depth < 3)) continue;
            if (!checked && !check && capture && !pos.see_ge(move)) continue;
            const int rank = 2000 * check + int(PieceValue[pos.piece_on(move.to_sq())]);
            int i = count++;
            while (i && moves[i - 1].rank < rank) {
                moves[i] = moves[i - 1];
                --i;
            }
            moves[i] = {rank, move};
        }
        StateInfo state;
        for (int i = 0; i < count; ++i) {
            Move move = moves[i].move;
            play(pos, move, state);
            value = std::max(value, -search(pos, depth - 1, -beta, -alpha));
            undo(pos, move);
            alpha = std::max(alpha, value);
            if (value >= beta || work >= Budget) break;
        }
        return value;
    }

  public:
    explicit Evaluator(const std::string& network) {
        EvalFile file;
        net.load({}, network, file);
        if (!file.current) throw std::invalid_argument("cannot load the requested Pikafish network");
        caches = std::make_unique<AccumulatorCaches>(net);
    }

    void evaluate(Position& pos, Candidate* candidates, int count) {
        stack.reset();
        for (int i = 0; i < count && !cancelled; ++i) {
            auto& candidate = candidates[i];
            StateInfo state;
            play(pos, candidate.defense, state);
            work = 0;
            candidate.raw = -raw(pos);
            if (candidate.immediate || candidate.terminal) {
                candidate.nn = candidate.guard = candidate.terminal ? Extreme : -Extreme;
            } else {
                candidate.nn = candidate.checks ? -search(pos, 2, -Extreme, Extreme) : candidate.raw;
                candidate.guard = -search(pos, 4, -Extreme, Extreme);
                candidate.effort = work;
                candidate.bound = work >= Budget;
            }
            undo(pos, candidate.defense);
        }
    }
};

void measure(Case& test, std::ostream& out, Evaluator* evaluator) {
    using Clock = std::chrono::steady_clock;
    using Microseconds = std::chrono::duration<double, std::micro>;
    const auto start = Clock::now();
    Candidate items[MAX_MOVES];
    int count = 0;
    for (Move move : MoveList<LEGAL>(test.pos)) {
        if (cancelled) return;
        items[count++].measure(test.pos, move);
    }
    const auto measured = Clock::now();
    if (evaluator) evaluator->evaluate(test.pos, items, count);
    const auto done = Clock::now();
    out << ",\"shapeUs\":" << Microseconds(measured - start).count();
    if (evaluator) out << ",\"neuralUs\":" << Microseconds(done - measured).count();
    out << ",\"features\":{";
    for (int i = 0; i < count; ++i) {
        if (i) out << ',';
        items[i].write(out, evaluator != nullptr);
    }
    out << '}';
}
} // namespace

int main(int argc, char** argv) {
    try {
        if (argc > 2) throw std::invalid_argument("usage: defense-features [network-path]");
        std::unique_ptr<Evaluator> evaluator;
        if (argc == 2) evaluator = std::make_unique<Evaluator>(argv[1]);
        return DefenseStudy::run([&](DefenseStudy::Case& test, std::ostream& out) {
            measure(test, out, evaluator.get());
        });
    } catch (const std::exception& e) {
        std::cerr << e.what() << '\n';
        return 1;
    }
}
