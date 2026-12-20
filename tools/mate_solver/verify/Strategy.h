// SPDX-License-Identifier: GPL-3.0-or-later
// Offline instrumentation for the single-worker unrestricted reference.
// Record possible moves only. No engine score can certify a strategy.
#pragma once

#include "movegen.h"
#include "position.h"
#include "uci.h"

#include <algorithm>
#include <iostream>
#include <string>
#include <unordered_map>
#include <vector>

namespace Stockfish::Audit {
struct Choice {
    int distance = 0;
    Move move = Move::none();
};
inline std::string board(const Position& pos) {
    static_assert(sizeof(Piece) == 1);
    std::string key(reinterpret_cast<const char*>(pos.piece_array().data()), SQUARE_NB);
    key += char(pos.side_to_move());
    return key;
}

inline std::unordered_map<std::string, Choice> choices;
inline Color attacker;

inline void remember(const Position& pos, Move move, int distance) {
    if (!move || pos.side_to_move() != attacker || distance < 1 || distance > 96) return;
    auto& best = choices[board(pos)];
    if (!best.move || best.distance > distance) best = {distance, move};
}

inline void record(const Position& pos, int ply, Move move, Value value) {
    if (!(ply & 1) || !move || !is_valid(value) || !is_win(value)) return;
    remember(pos, move, VALUE_MATE - value - ply);
}

// Serialize just one attacking move at each new attacker board. Both
// readers enumerate defenses in sorted zero-based UCI order. The external
// verifier uses full board equality and independently checks all children.
class Strategy {
    // Some quiet wins have hundreds of thousands of distinct defenses.
    // Limit the offline certificate only. An overflow stays unverified.
    static constexpr int MaxNodes = 1500000;
    std::unordered_map<std::string, int> heights;
    std::string moves;

    int visit(Position& pos, bool attack, int left) {
        if (left < 0 || heights.size() >= MaxNodes) return -1;
        const auto key = board(pos);
        auto [it, fresh] = heights.emplace(key, -1);
        // An unfinished entry is a cycle. A solved entry must still fit.
        if (!fresh) return it->second <= left ? it->second : -1;
        const MoveList<LEGAL> legal(pos);
        if (legal.size() == 0) {
            if (attack) return -1;
            return heights[key] = 0;
        }
        StateInfo state;
        int height = 0;
        if (attack) {
            auto choice = choices.find(key);
            if (left == 0 || choice == choices.end()) return -1;
            const Move m = choice->second.move;
            if (std::find(legal.begin(), legal.end(), m) == legal.end()) return -1;
            moves += UCIEngine::move(m);
            pos.do_move(m, state);
            const int child = visit(pos, false, left - 1);
            pos.undo_move(m);
            if (child < 0) return -1;
            height = child + 1;
        } else {
            std::vector<Move> defenses(legal.begin(), legal.end());
            const auto order = [](Move m) {
                auto square = [](Square s) { return 10 * file_of(s) + rank_of(s); };
                return 90 * square(m.from_sq()) + square(m.to_sq());
            };
            std::sort(defenses.begin(), defenses.end(), [&](Move a, Move b) { return order(a) < order(b); });
            for (Move m : defenses) {
                pos.do_move(m, state);
                const int child = visit(pos, true, left);
                pos.undo_move(m);
                if (child < 0) return -1;
                height = std::max(height, child);
            }
        }
        return heights[key] = height;
    }

  public:
    void emit(Position& pos, int left) {
        const int length = visit(pos, false, left);
        std::cout << "info string strategy " << length << ' ' << heights.size();
        if (length > 0) std::cout << ' ' << moves;
        std::cout << std::endl;
    }

    void emit(Position& pos, int left, std::ostream& out) {
        const auto root = board(pos);
        const int length = visit(pos, false, left);
        if (root != board(pos)) throw std::runtime_error("Root changed during replay");
        out << ",\"height\":" << std::max(0, length) << ",\"boards\":" << heights.size()
            << ",\"strategy\":\"" << (length > 0 ? moves : "") << '"';
    }
};
} // namespace Stockfish::Audit
