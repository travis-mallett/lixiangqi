// SPDX-License-Identifier: GPL-3.0-or-later
// Independent unrestricted mate bounds for every legal defense. No puzzle
// search, evaluation network, PV, score or reduced legal generator is used.
#include "DefenseCase.h"

#include <chrono>

namespace {
using namespace DefenseStudy;

constexpr int Unknown = -1;
constexpr int Escape = 0;
constexpr int Miss = MaxTurns + 1;
constexpr int CycleDepth = 13;

struct Snapshot {
    Key key{};
    Color side = COLOR_NB;
    std::array<Piece, SQUARE_NB> board{};

    void save(Position& pos) {
        key = pos.state()->key;
        side = pos.side_to_move();
        board = pos.piece_array();
    }

    bool matches(Position& pos) const {
        return key == pos.state()->key && side == pos.side_to_move() && board == pos.piece_array();
    }
};

struct Entry : Snapshot {
    uint64_t generation = 0;
    int mate = Miss;
    int escape = -1;
    std::array<int, 3> restricted{-1, -1, -1};

    void update(Position& pos, uint64_t current, int depth, int quiet, int result) {
        if (generation != current || !matches(pos)) {
            generation = current;
            save(pos);
            mate = Miss;
            escape = -1;
            restricted.fill(-1);
        }
        if (result == Miss) {
            // A miss against attackers allowed q quiet moves also rules
            // out every unrestricted attack using at most q turns.
            escape = std::max(escape, std::min(depth, quiet));
            for (int i = 0; i < int(restricted.size()) && i <= quiet; ++i)
                restricted[i] = std::max(restricted[i], depth);
        } else mate = std::min(mate, result);
    }
};

class Referee {
    std::vector<Entry> cache{65536};
    std::array<Snapshot, CycleDepth + 1> path;
    std::array<Move, 2 * MaxTurns + 1> hint{};
    uint64_t generation = 0, nodes = 0, limit = 0;

    bool enter() {
        if (cancelled || nodes >= limit) return false;
        ++nodes;
        return true;
    }

    // This one-sided proof restricts only defensive choices. Every actual
    // attacking move is covered. Matching a full ancestor lets that strategy
    // repeat for fewer remaining turns. No open cycle is saved in the cache.
    bool counter(Position& pos, int turns, int depth) {
        if (!enter()) return false;
        for (int i = 0; i < depth; ++i)
            if (path[i].matches(pos)) return true;
        path[depth].save(pos);
        StateInfo afterAttack, afterDefense;
        for (Move attack : MoveList<LEGAL>(pos)) {
            pos.do_move(attack, afterAttack);
            const MoveList<LEGAL> replies(pos);
            bool safe = turns == 1 && replies.size();
            if (turns > 1 && depth < CycleDepth) {
                for (Move defense : replies) {
                    if (!pos.gives_check(defense)) continue;
                    pos.do_move(defense, afterDefense);
                    safe = counter(pos, turns - 1, depth + 1);
                    pos.undo_move(defense);
                    if (safe || nodes >= limit || cancelled) break;
                }
            }
            pos.undo_move(attack);
            if (!safe) return false;
        }
        return true;
    }

    // The returned distance need not be minimal. A positive result is
    // conclusive even when we searched a restricted set of attacks. A miss
    // proves a defense only after allowing every legal attacking continuation.
    template<bool Attack>
    int visit(Position& pos, int depth, int quiet, int ply) {
        if (!enter()) return Unknown;
        if (!depth) {
            // This is the position just after the last allowed attack.
            // Stalemate and checkmate both defeat the defense.
            Move moves[MAX_MOVES];
            auto end = pos.checkers() ? generate<EVASIONS>(pos, moves) : generate<PSEUDO_LEGAL>(pos, moves);
            return std::any_of(moves, end, [&](Move m) { return pos.legal(m); }) ? Miss : 0;
        }
        auto& entry = cache[pos.state()->key % cache.size()];
        if (entry.generation == generation && entry.matches(pos)) {
            if (entry.mate <= depth) return entry.mate;
            if (entry.escape >= depth
                || (quiet < int(entry.restricted.size()) && entry.restricted[quiet] >= depth))
                return Miss;
        }
        const MoveList<LEGAL> moves(pos);
        if (!moves.size()) return Attack ? Miss : 0;
        Move ordered[MAX_MOVES];
        int count = 0;
        const Move first = hint[ply];
        if (first && moves.contains(first)) ordered[count++] = first;
        for (Move m : moves)
            if (m != first && pos.gives_check(m)) ordered[count++] = m;
        if (!Attack || quiet > 0) {
            for (bool capture : {true, false})
                for (Move m : moves)
                    if (m != first && pos.capture(m) == capture && !pos.gives_check(m))
                        ordered[count++] = m;
        }

        StateInfo state;
        int best = Attack ? Miss : 0;
        for (int i = 0; i < count; ++i) {
            const Move move = ordered[i];
            const int cost = Attack && !pos.gives_check(move);
            if (cost > quiet) continue;
            pos.do_move(move, state);
            const int result = visit<!Attack>(pos, depth - int(Attack), quiet - cost, ply + 1);
            pos.undo_move(move);
            if (result == Unknown) return Unknown;
            if constexpr (Attack) {
                if (result != Miss) {
                    best = result + 1;
                    hint[ply] = move;
                    break;
                }
            } else {
                if (result == Miss) {
                    best = Miss;
                    hint[ply] = move;
                    break;
                }
                best = std::max(best, result);
            }
        }
        entry.update(pos, generation, depth, quiet, best);
        return best;
    }

    int solve(Position& pos, int turns, uint64_t budget, bool checking) {
        nodes = 0;
        limit = budget;
        if (!MoveList<LEGAL>(pos).size()) {
            nodes = 1;
            return Escape;
        }
        if (turns >= 4 && checking && budget >= 64) {
            limit = std::max<uint64_t>(24, budget / 16);
            if (counter(pos, turns, 0)) return Escape;
            limit = budget;
        }
        if (turns > 3) {
            int answer = visit<true>(pos, 1, 1, 1);
            if (answer != Miss) return answer;
            // Share the budget between checking threats and quiet setups.
            limit = std::min(budget, std::max(nodes + 100, budget * 3 / 5));
            for (int d : {2, 3, 4, 5, 7, 9, 12}) {
                answer = visit<true>(pos, std::min(d, turns), 0, 1);
                if (answer >= 0 && answer != Miss) return answer;
                if (answer == Unknown || d >= turns) break;
            }
            limit = budget;
            for (int d : {2, 3, 4, 6, 8}) {
                if (d > turns) break;
                answer = visit<true>(pos, d, 1, 1);
                if (answer != Miss) return answer;
            }
        }
        const int answer = visit<true>(pos, turns, turns, 1);
        return answer == Miss ? Escape : answer;
    }

  public:
    void evaluate(Case& test, std::ostream& out, uint64_t cap) {
        // A board with a given side to move may belong to opposite roles
        // in different puzzles. Share proofs only inside the same root.
        ++generation;
        hint.fill(Move::none());
        const int turns = test.turns;
        const uint64_t budget = cap ? cap : turns <= 3 ? 900000000 : turns <= 5 ? 131072 : 4096;
        auto& pos = test.pos;
        auto start = std::chrono::steady_clock::now();
        bool escaped = false, incomplete = false;
        std::ostringstream visits;
        out << ",\"limit\":" << budget << ",\"defenses\":{";
        bool first = true;
        StateInfo next;
        for (Move move : MoveList<LEGAL>(pos)) {
            if (cancelled) return;
            bool checking = pos.gives_check(move);
            pos.do_move(move, next);
            const int answer = solve(pos, turns, budget, checking);
            pos.undo_move(move);
            if (cancelled) return;
            const auto key = (first ? "\"" : ",\"") + uci(move) + "\":";
            out << key << answer;
            visits << key << nodes;
            first = false;
            escaped |= answer == Escape;
            incomplete |= answer == Unknown;
        }
        const auto elapsed = std::chrono::steady_clock::now() - start;
        out << "},\"nodes\":{" << visits.str() << "},\"status\":\""
            << (escaped ? "loss" : incomplete ? "unknown" : "win") << "\",\"ms\":"
            << std::chrono::duration<double, std::milli>(elapsed).count();
    }
};
} // namespace

int main(int argc, char** argv) {
    try {
        if (argc > 2) throw std::invalid_argument("usage: defenses [positive-nodes-per-defense]");
        const uint64_t effort = argc == 2 ? DefenseStudy::positive(argv[1], DefenseStudy::MaxEffort) : 0;
        Referee referee;
        return DefenseStudy::run([&](DefenseStudy::Case& test, std::ostream& out) {
            referee.evaluate(test, out, effort);
        });
    } catch (const std::exception& e) {
        std::cerr << e.what() << '\n';
        return 1;
    }
}
