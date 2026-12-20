// SPDX-License-Identifier: GPL-3.0-or-later
// Exhaustive reference for short attacker budgets. This deliberately
// uses ordinary Pikafish legal moves and do_move, without the production
// solver, evaluation, checking filters or search reductions. For the optional
// longer audits only, order checks first and reuse exact subtrees.
// Input rows contain id, initial FEN, history, limit in zero-based UCI notation.
#include "attacks.h"
#include "movegen.h"
#include "position.h"

#include <algorithm>
#include <array>
#include <chrono>
#include <deque>
#include <iostream>
#include <sstream>
#include <stdexcept>
#include <string>
#include <vector>

using namespace Stockfish;

namespace {
constexpr int MaxTurns = 48;

std::string uci(Move m) {
    std::string s;
    for (Square square : {m.from_sq(), m.to_sq()}) {
        s += char('a' + file_of(square));
        s += char('0' + rank_of(square));
    }
    return s;
}

using Line = std::vector<Move>;

struct Reference {
    struct Entry {
        std::array<Piece, SQUARE_NB> board;
        Color side = COLOR_NB;
        int won = 100, lost = -1;
        Line path;
    };
    Position pos;
    std::deque<StateInfo> history;
    const uint64_t nodeLimit;
    uint64_t nodes = 0;
    std::vector<Entry> cache;
    std::array<Move, 2 * (MaxTurns + 1)> first{};
    bool aborted = false;

    Reference(const std::string& fen, const std::string& prefix, uint64_t cap) : nodeLimit(cap) {
        // Unrestricted playback has no 60-move rule. The source game's
        // halfmove counter can exceed the normal engine parser's limit.
        std::istringstream fields(fen);
        std::string layout, turn, rights, marker, half, full, extra;
        const auto number = [](const std::string& s) {
            return !s.empty() && s.find_first_not_of("0123456789") == std::string::npos;
        };
        if (!(fields >> layout >> turn >> rights >> marker >> half >> full) || fields >> extra
            || rights != "-" || marker != "-" || !number(half) || !number(full)
            || pos.set(layout + " " + turn + " - - 0 1", &history.emplace_back()))
            throw std::invalid_argument("invalid initial position");
        std::istringstream in(prefix);
        std::string move;
        while (in >> move) {
            auto moves = MoveList<LEGAL>(pos);
            auto found = std::find_if(moves.begin(), moves.end(), [&](Move m) { return uci(m) == move; });
            if (found == moves.end()) throw std::invalid_argument("illegal move " + move);
            pos.do_move(*found, history.emplace_back());
        }
    }

    bool win(bool attack, int turns, Line& line) {
        ++nodes;
        line.clear();
        if (cache.empty()) return expand(attack, turns, line);
        if (nodes > nodeLimit) {
            aborted = true;
            return false;
        }
        if (!turns) {
            // Still test stalemate, including after non-checking moves.
            Move moves[MAX_MOVES];
            auto last = pos.checkers() ? generate<EVASIONS>(pos, moves)
                                       : generate<PSEUDO_LEGAL>(pos, moves);
            return std::none_of(moves, last, [&](Move m) { return pos.legal(m); });
        }
        auto& entry = cache[pos.state()->key % cache.size()];
        auto same = [&] { return entry.side == pos.side_to_move() && entry.board == pos.piece_array(); };
        if (same()) {
            if (turns <= entry.lost) return false;
            if (turns >= entry.won) {
                line = entry.path;
                return true;
            }
        }
        bool mate = expand(attack, turns, line);
        if (aborted) return false;
        if (!same()) {
            entry.board = pos.piece_array();
            entry.side = pos.side_to_move();
            entry.won = 100;
            entry.lost = -1;
        }
        if (mate) {
            entry.won = turns;
            entry.path = line;
        } else entry.lost = turns;
        return mate;
    }

    bool expand(bool attack, int turns, Line& line) {
        auto moves = MoveList<LEGAL>(pos);
        if (!moves.size()) return !attack;
        if (!turns) return false;
        StateInfo next;
        Line reply;
        // The hint changes ordering only. Every legal candidate must
        // still be visited before an exhaustive loss can be returned.
        auto& preferred = first[2 * turns + int(attack)];
        const Move hint = preferred;
        for (int pass = 0; pass <= (cache.empty() ? 0 : 2); ++pass)
          for (Move m : moves) {
            if (!cache.empty()) {
                if (pass == 0 && m != hint) continue;
                if (pass > 0 && (m == hint || pos.gives_check(m) != (pass == 1))) continue;
            }
            pos.do_move(m, next);
            bool mate = win(!attack, turns - int(attack), reply);
            pos.undo_move(m);
            if (aborted) return false;
            if (!attack && !mate) {
                preferred = m;
                line.assign(1, m);
                return false;
            }
            if (mate && reply.size() + 1 > line.size()) {
                line.assign(1, m);
                line.insert(line.end(), reply.begin(), reply.end());
            }
            if (attack && mate) {
                preferred = m;
                return true;
            }
          }
        return !attack;
    }
};
} // namespace

int main(int argc, char* argv[]) {
    std::ios::sync_with_stdio(false);
    if (argc > 2) throw std::invalid_argument("expected an optional node limit for four or more turns");
    const uint64_t nodeLimit = argc == 2 ? std::stoull(argv[1]) : 100000000;
    if (!nodeLimit) throw std::invalid_argument("node limit must be positive");
    std::string row;
    Attacks::init();
    Position::init();
    while (std::getline(std::cin, row)) {
        std::string id, fen, history, budget;
        std::istringstream in(row);
        if (!std::getline(in, id, '\t') || !std::getline(in, fen, '\t') ||
            !std::getline(in, history, '\t') || !std::getline(in, budget, '\t'))
            throw std::invalid_argument("expected four columns");
        int limit = std::stoi(budget);
        if (limit < 1 || limit > MaxTurns) throw std::invalid_argument("outside short horizon");
        Reference ref(fen, history, nodeLimit);
        if (limit > 3) ref.cache.resize(262144);
        if (!MoveList<LEGAL>(ref.pos).size()) throw std::invalid_argument("terminal start");
        bool mate = false;
        Line line;
        int survived = 0;
        Move defense = Move::none();
        auto start = std::chrono::steady_clock::now();
        for (int depth = 1; depth <= limit && !mate && !ref.aborted; ++depth) {
            mate = ref.win(false, depth, line);
            // An interrupted search at d+1 does not invalidate a completed
            // disproof through d. Keep the shorter bound separate from the
            // verdict on the submitted allowance.
            if (!mate && !ref.aborted) {
                if (line.size() != 1) throw std::runtime_error("missing root defense");
                survived = depth;
                defense = line.front();
            }
        }
        if (ref.aborted) line.clear();
        double ms = std::chrono::duration<double, std::milli>(std::chrono::steady_clock::now() - start).count();
        std::cout << "{\"id\":\"" << id << "\",\"ms\":" << ms << ",\"nodes\":" << ref.nodes
                  << ",\"survived\":" << survived << ",\"witness\":\"" << (defense ? uci(defense) : "") << "\""
                  << ",\"status\":\"" << (ref.aborted ? "unknown" : mate ? "win" : "loss") << "\",\"pv\":[";
        for (size_t i = 0; i < line.size(); ++i)
            std::cout << (i ? ",\"" : "\"") << uci(line[i]) << "\"";
        std::cout << "]}" << std::endl;
    }
}
