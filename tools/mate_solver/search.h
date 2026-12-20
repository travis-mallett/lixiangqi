// SPDX-License-Identifier: GPL-3.0-or-later
// Certificate export for the same bounded solver used in live puzzle playback.
#pragma once

#include "attacks.h"
#include "puzzle_solver.h"
#include <atomic>
#include <chrono>
#include <unordered_map>

namespace mate {
using namespace Stockfish;
using Clock = std::chrono::steady_clock;
using Path = std::vector<Move>;
using Proof = std::vector<Path>;
using Result = Puzzle::Verdict;
constexpr int MaxDepth = Puzzle::MaxTurns;
constexpr int MaxPaths = 16384;

struct Budget {
    Clock::time_point deadline;
    std::atomic<bool> stop{false};
    std::atomic<int> leaves{0};

    bool expired() const { return stop.load(std::memory_order_relaxed) || Clock::now() >= deadline; }
};

// A shorter proof for the same board can be substituted off the reported
// principal variation. On that variation preserve the exact chosen moves.
class Certificate {
    struct Step {
        int length = 0;
        Move move = Move::none();
    };
    std::unordered_map<Key, Step> strategy;
    Budget& budget;

    bool walk(Position& p, int turns, const Puzzle::Line& principal, bool onLine,
              Path& path, Proof& proof) {
        if (budget.expired()) return false;
        const bool attack = path.size() % 2 == 1;
        MoveList<LEGAL> moves(p);
        if (!moves.size()) {
            if (attack || ++budget.leaves > MaxPaths) return false;
            proof.push_back(path);
            return true;
        }
        Move choice = Move::none();
        if (attack) {
            if (turns == 0) return false;
            if (onLine) {
                if (int(path.size()) > principal.length) return false;
                choice = principal.moves[path.size() - 1];
            } else {
                auto step = strategy.find(p.state()->key);
                if (step == strategy.end()) return false;
                choice = step->second.move;
            }
            if (std::find(moves.begin(), moves.end(), choice) == moves.end()) return false;
        }
        for (Move m : moves) {
            if (attack && m != choice) continue;
            StateInfo state;
            p.do_move(m, state);
            bool follows = onLine && int(path.size()) <= principal.length &&
                           m == principal.moves[path.size() - 1];
            path.push_back(m);
            bool valid = walk(p, turns - int(attack), principal, follows, path, proof);
            path.pop_back();
            p.undo_move(m);
            if (!valid) return false;
        }
        return true;
    }

  public:
    explicit Certificate(Budget& b) : budget(b) {}

    void record(const Position& pos, Move m, int length) {
        auto& step = strategy[pos.state()->key];
        if (!step.length || length < step.length) step = {length, m};
    }

    bool exportBranch(Position& p, Move defense, int turns, const Puzzle::Line& line, Proof& proof) {
        Path path{defense};
        StateInfo state;
        p.do_move(defense, state);
        bool complete = walk(p, turns, line, true, path, proof);
        p.undo_move(defense);
        return complete;
    }
};
} // namespace mate
