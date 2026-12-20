// SPDX-License-Identifier: GPL-3.0-or-later
// Offline, one-sided referee. Link against the original move generator, not
// the puzzle solver. An unsuccessful search says nothing about the position.
#include "attacks.h"
#include "movegen.h"
#include "position.h"

#include <algorithm>
#include <array>
#include <cstdint>
#include <deque>
#include <iostream>
#include <sstream>
#include <stdexcept>
#include <string>
#include <vector>

namespace {
using namespace Stockfish;
constexpr int Maximum = 48;
constexpr int Closed = Maximum + 1;
constexpr int Unknown = -1;

std::string uci(Move move) {
    std::string text;
    for (Square s : {move.from_sq(), move.to_sq()}) {
        text += char('a' + file_of(s));
        text += char('0' + rank_of(s));
    }
    return text;
}

struct Snapshot {
    Key key{};
    std::array<Piece, SQUARE_NB> board{};

    void set(const Position& pos) {
        key = pos.state()->key;
        board = pos.piece_array();
    }
    // All snapshots are after a defense, with the same attacker to move.
    bool matches(const Position& pos) const {
        return key == pos.state()->key && board == pos.piece_array();
    }
};

struct Entry : Snapshot {
    uint64_t generation = 0;
    int turns = 0;
};

class Referee {
    std::vector<Entry> cache{262144};
    std::array<Snapshot, Maximum> path;
    std::array<Move, Maximum> hint;
    Position pos;
    std::deque<StateInfo> states;
    uint64_t generation = 0, nodes = 0, limit = 0;

    Move parse(const std::string& move) {
        for (Move m : MoveList<LEGAL>(pos))
            if (uci(m) == move) return m;
        throw std::invalid_argument("illegal move: " + move);
    }

    // A result below Closed depends on the ancestor at that depth. Never
    // memoize an open cycle. Once all children of that ancestor are covered
    // the same defense can be repeated, spending at least one turn each time.
    int survive(int depth, int left, int quiet) {
        if (nodes >= limit) return Unknown;
        ++nodes;
        auto& cached = cache[pos.state()->key % cache.size()];
        if (cached.generation == generation && cached.turns >= left && cached.matches(pos)) return Closed;
        for (int d = depth - 1; d >= 0; --d)
            if (path[d].matches(pos)) return d;
        path[depth].set(pos);
        int dependency = Closed;
        StateInfo next;
        const MoveList<LEGAL> attacks(pos);
        for (Move m : attacks) {
            if (nodes >= limit) return Unknown;
            ++nodes;
            pos.do_move(m, next);
            // Stalemate and checkmate on the last turn both beat a defense.
            const int result = defend(depth + 1, left - 1, quiet);
            pos.undo_move(m);
            if (result == Unknown) return Unknown;
            dependency = std::min(result, dependency);
        }
        if (dependency < depth) return dependency;
        cached.set(pos);
        cached.generation = generation;
        cached.turns = left;
        return Closed;
    }

    // Restrict only defensive choices. Enumerate all attacks at every depth.
    int defend(int depth, int left, int quiet) {
        const MoveList<LEGAL> moves(pos);
        if (!moves.size()) return Unknown;
        if (!left) return Closed;
        StateInfo state;
        for (int pass = 0; pass < 4; ++pass) {
            for (Move m : moves) {
                if (nodes >= limit) return Unknown;
                const bool check = pos.gives_check(m);
                if (!check && !quiet) continue;
                if ((m == hint[depth] ? 0 : check ? 1 : pos.capture(m) ? 2 : 3) != pass) continue;
                pos.do_move(m, state);
                const int result = survive(depth, left, quiet - int(!check));
                pos.undo_move(m);
                if (result != Unknown) {
                    hint[depth] = m;
                    return result;
                }
            }
        }
        return Unknown;
    }

  public:
    void run(const std::string& row, uint64_t budget) {
        std::istringstream in(row);
        std::string id, fen, prefix, turns, proposed;
        if (!std::getline(in, id, '\t') || !std::getline(in, fen, '\t') ||
            !std::getline(in, prefix, '\t') || !std::getline(in, turns, '\t'))
            throw std::invalid_argument("expected id, FEN, prefix, remaining turns and optional defense");
        std::getline(in, proposed);
        int left = std::stoi(turns);
        if (left < 1 || left > Maximum) throw std::invalid_argument("invalid allowance");
        ++generation;
        states.clear();
        hint.fill(Move::none());
        nodes = 0;
        if (pos.set(fen, &states.emplace_back())) throw std::invalid_argument("invalid FEN");
        std::istringstream moves(prefix);
        for (std::string token; moves >> token;) pos.do_move(parse(token), states.emplace_back());
        std::vector<Move> candidates;
        if (!proposed.empty()) candidates.push_back(parse(proposed));
        else {
            const MoveList<LEGAL> legal(pos);
            candidates.assign(legal.begin(), legal.end());
            if (candidates.empty()) throw std::invalid_argument("terminal start");
            auto rank = [&](Move m) { return 2 * pos.gives_check(m) + int(pos.capture(m)); };
            std::stable_sort(candidates.begin(), candidates.end(), [&](Move a, Move b) {
                return rank(a) > rank(b);
            });
        }
        StateInfo state;
        // Cheap attempts first. A checking cycle may be available even
        // when another defense needs a very large finite strategy.
        for (int round = 0; round < 3; ++round) {
            const int quiet = round == 2 ? left : round;
            const auto cap = round == 0 ? std::min<uint64_t>(budget / 16, 25000)
                           : round == 1 ? std::min<uint64_t>(budget / 4, 150000) : budget;
            for (Move m : candidates) {
                if (nodes >= cap) break;
                limit = std::min(cap, nodes + (round == 2 ? budget : cap / candidates.size() + 1));
                pos.do_move(m, state);
                const int proof = survive(0, left, quiet);
                pos.undo_move(m);
                if (proof == Closed) {
                    std::cout << id << '\t' << left << '\t' << uci(m) << '\t' << nodes << std::endl;
                    return;
                }
            }
        }
        std::cout << id << '\t' << left << "\t?\t" << nodes << std::endl;
    }
};
} // namespace

int main(int argc, char** argv) {
    if (argc != 2) throw std::invalid_argument("provide a positive node budget");
    const auto budget = std::stoull(argv[1]);
    if (!budget || budget > (uint64_t(1) << 60)) throw std::invalid_argument("invalid budget");
    Stockfish::Attacks::init();
    Stockfish::Position::init();
    Referee referee;
    for (std::string row; std::getline(std::cin, row);) referee.run(row, budget);
}
