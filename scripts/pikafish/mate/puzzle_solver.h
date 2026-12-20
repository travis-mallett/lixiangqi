// SPDX-License-Identifier: GPL-3.0-or-later
// Bounded proof search for LiXiangQi's unrestricted standard mate puzzles.
#pragma once

#include "attacks.h"
#include "movegen.h"
#include "position.h"
#include "puzzle_fortress.h"
#include <algorithm>
#include <array>
#include <cstdint>
#include <deque>

namespace Stockfish::Puzzle {

// Depth counts future attacker turns. At the root the defender moves first.
// A win needs one move per attacker node and all replies per defender node.
constexpr int MaxTurns = 48;
enum class Verdict { Unknown, Win, Escape };

struct Line {
    Move moves[2 * MaxTurns];
    int length = 0;

    void prepend(Move m, const Line& tail) {
        moves[0] = m;
        std::copy_n(tail.moves, tail.length, moves + 1);
        length = tail.length + 1;
    }
};

struct Decision {
    Verdict verdict = Verdict::Unknown;
    Line line;
    uint64_t nodes = 0;
};

struct NoTrace {
    void operator()(const Position&, Move, int) const {}
};

// The board and side completely determine move legality in unrestricted-v1.
// Use the position key as an index only. An alias can evict, never decide.
struct Board {
    std::array<Piece, SQUARE_NB> pieces;
    Color turn;
    void save(const Position& p) {
        pieces = p.piece_array();
        turn = p.side_to_move();
    }
    bool matches(const Position& p) const {
        return turn == p.side_to_move() && pieces == p.piece_array();
    }
};

struct Failed : Board {
    int depth = -1, quiet = -1;
    Move escape = Move::none();
    // Preserve the deepest restricted misses when later layers explore
    // shorter wins with one or two more quiet moves.
    std::array<uint8_t, 4> depths{};

    bool covers(int d, int q) const {
        return (depth >= d && quiet >= q) || (q < int(depths.size()) && depths[q] >= d);
    }

    void record(const Position& p, int d, int q, Move m) {
        if (depth < 0 || !matches(p)) {
            // A completed deeper survival proof typically costs much more
            // than rechecking a position near the horizon.
            if (depth > d && quiet == depth && d <= 2) return;
            save(p);
            depths.fill(0);
        }
        depth = d;
        quiet = q;
        escape = m;
        for (int i = 0; i <= q && i < int(depths.size()); ++i)
            depths[i] = std::max(depths[i], uint8_t(d));
    }
};

struct Proven : Board {
    Line line;

    void record(const Position& p, const Line& path) {
        save(p);
        line = path;
    }
};

// The logical hash slots stay fixed. Most short probes write only a few,
// so allocate their boards on demand. A deque keeps parent references
// valid as children append. The zero index marks an unwritten slot.
template<class Entry, std::size_t Slots>
class ProofTable {
    static_assert(Slots > 0 && Slots < 65536);
    std::array<uint16_t, Slots> indices{};
    std::deque<Entry> entries;
    const Entry empty{};

  public:
    const Entry& read(Key key) const {
        const auto index = indices[key % Slots];
        return index ? entries[index - 1] : empty;
    }

    Entry& write(Key key) {
        auto& index = indices[key % Slots];
        if (!index) {
            entries.emplace_back();
            index = static_cast<uint16_t>(entries.size());
        }
        return entries[index - 1];
    }
};

// Only valid immediately after a legal defense under unrestricted rules.
// The offline invariant covers all legal general and elephant placements
// in this material class. Exclude additional pieces before indexing it.
inline bool certifiedFortress(const Position& pos) {
    const Color attack = pos.side_to_move(), defense = ~attack;
    if (pos.pieces(KNIGHT, CANNON) || pos.pieces(attack, ADVISOR)
        || pos.pieces(defense, BISHOP, PAWN) || pos.count<BISHOP>(attack) > 2 || pos.count<PAWN>(attack) > 1
        || pos.count<ADVISOR>(defense) > 1 || pos.count<ROOK>(attack) > 1
        || pos.count<ROOK>(defense) > 1)
        return false;
    auto square = [&](Color side, PieceType type) {
        Bitboard pieces = pos.pieces(side, type);
        if (!pieces) return SQ_NONE;
        Square s = lsb(pieces);
        return attack == WHITE ? s : flip_rank(s);
    };
    return Fortress::holds(square(defense, KING), square(defense, ADVISOR), square(attack, PAWN),
                           square(attack, ROOK), square(defense, ROOK));
}

inline bool hasLegalReply(Position& pos) {
    Move moves[MAX_MOVES];
    auto end = pos.checkers() ? generate<EVASIONS>(pos, moves) : generate<PSEUDO_LEGAL>(pos, moves);
    return std::any_of(moves, end, [&](Move move) { return pos.legal(move); });
}

// A chain of checking defenses can consume the remaining turns, force a
// terminal position, or close a cycle. Every legal attack must be covered.
// After the last attack even a noncheck can win by stalemate.
class Counterplay {
    static constexpr int Pairs = 10;
    Board ancestors[Pairs];
    int budget = 0, horizon = Pairs;
    bool evasions = false;

    bool holds(Position& pos, int turns, int depth) {
        for (int i = 0; i < depth; ++i)
            if (ancestors[i].matches(pos)) return true;
        if (depth == horizon || --budget < 0) return false;
        ancestors[depth].save(pos);
        Move moves[MAX_MOVES];
        Move* end = pos.checkers() ? generate<EVASIONS>(pos, moves)
                                   : generate<CHECK_CANDIDATES>(pos, moves);
        for (auto it = moves; it != end && budget > 0; ++it) {
            if ((!pos.gives_check(*it) && !(evasions && pos.checkers())) || !pos.legal(*it)) continue;
            if (forces(pos, *it, turns, depth)) return true;
        }
        return false;
    }

    bool forces(Position& pos, Move defense, int turns, int depth) {
        StateInfo checked, reply;
        pos.do_mate_move(defense, checked);
        bool forced = true;
        for (Move m : MoveList<LEGAL>(pos)) {
            pos.do_mate_move(m, reply, turns == 1);
            forced = turns == 1 ? hasLegalReply(pos) : holds(pos, turns - 1, depth + 1);
            pos.undo_move(m);
            if (!forced) break;
        }
        pos.undo_move(defense);
        return forced;
    }

  public:
    // Playback passes the complete legal list. Certificate recovery may
    // constrain only the defender's first move, never an attacking reply.
    template<class Defenses>
    Move escape(Position& pos, const Defenses& defenses, int turns) {
        if (turns < 1 || turns > MaxTurns) return Move::none();
        StateInfo state;
        Move fortress = Move::none();
        const bool sparse = pos.count<ALL_PIECES>() <= 9;
        for (Move m : defenses) {
            pos.do_mate_move(m, state, true);
            bool terminal = !hasLegalReply(pos);
            if (sparse && !fortress && certifiedFortress(pos)) fortress = m;
            pos.undo_move(m);
            if (terminal) return m;
        }
        if (fortress) return fortress;
        evasions = false;
        ancestors[0].save(pos);
        // A long, inconclusive first check can starve every other root
        // move. Look for short cycles and counters across the whole list
        // before spending the full budget. The internal horizon can only
        // make a proof attempt fail. The actual allowance never changes.
        for (int depth : {4, 6, Pairs}) {
            if (depth < Pairs && depth >= turns) continue;
            horizon = depth;
            budget = depth == 4 ? 512 : depth == 6 ? 1024 : 1536;
            for (Move m : defenses)
                if (budget > 0 && pos.gives_check(m) && forces(pos, m, turns, 0)) return m;
        }
        // A quiet evasion may start a forced counterattack. Keep this
        // second pass short and preserve the checking probe's full budget.
        if (turns > 3 && pos.checkers()) {
            evasions = true;
            budget = 1024;
            for (Move m : defenses)
                if (budget > 0 && forces(pos, m, turns, 0)) return m;
        }
        return Move::none();
    }
};

template<class Stop, class Trace = NoTrace>
class Solver {
    friend struct LastTurnChecks; // Offline comparison with full legal move generation.
    Position& pos;
    Stop stop;
    Trace trace;
    uint64_t nodes = 0;
    bool aborted = false;
    ProofTable<Failed, 16384> failed;
    ProofTable<Proven, 2048> proven;
    std::array<Move, 2 * MaxTurns> preferred{}, checking{};
    bool exhaustive = false;
    bool hintChecked = false;

    bool expired() {
        if ((++nodes & 63) == 0 && stop(nodes)) aborted = true;
        return aborted;
    }

    Move* generateMoves(Move* list, bool checksOnly = false) {
        if (pos.checkers()) return generate<EVASIONS>(pos, list);
        return checksOnly ? generate<CHECK_CANDIDATES>(pos, list) : generate<PSEUDO_LEGAL>(pos, list);
    }

    // A check usually leaves the attacker few options. A capture can
    // remove the attack altogether. Only change move order: each defense
    // must still pass the normal legality and recursive survival tests.
    Move defensiveHint(Move* moves, Move* end, int depth, Move fallback) {
        Move checks[MAX_MOVES];
        Move* tail = generate<CHECK_CANDIDATES>(pos, checks);
        for (auto it = checks; it != tail; ++it)
            if (pos.gives_check(*it) && pos.legal(*it)) return *it;
        if (depth > 1) {
            Value best = VALUE_ZERO;
            for (auto it = moves; it != end; ++it) {
                if (!pos.capture(*it)) continue;
                const Value value = PieceValue[pos.piece_on(it->to_sq())];
                if (value > best) {
                    best = value;
                    fallback = *it;
                }
            }
        }
        return fallback;
    }

    // A non-checking last move can win only by stalemate. A remote
    // defender can still move without exposing its king if neither
    // endpoint is on a king ray or an incoming horse leg. Intersect the
    // squares that the attack would have to occupy to stop each reply.
    Bitboard stalemateTargets() const {
        using namespace Attacks;
        const Color side = ~pos.side_to_move();
        const Square king = pos.king_square(side);
        const auto remote = ~(attacks_bb<ROOK>(king) | unconstrained_attacks_bb<ADVISOR>(king));
        const auto destinations = remote & ~pos.pieces(side);
        auto pieces = remote & pos.pieces(side, PAWN, ADVISOR, ROOK);
        Bitboard targets = ~Bitboard(0);
        while (pieces && targets) {
            const Square from = pop_lsb(pieces);
            const PieceType type = type_of(pos.piece_on(from));
            const auto steps = type == PAWN ? attacks_bb<PAWN>(from, side)
                             : type == ROOK ? unconstrained_attacks_bb<KING>(from)
                                            : attacks_bb<ADVISOR>(from);
            if (steps & destinations) targets &= square_bb(from);
        }
        // A horse or elephant also needs a clear intermediate square.
        // A cannon needs an empty neighbor for a one-step non-capture.
        pieces = remote & pos.pieces(side, KNIGHT, BISHOP, CANNON);
        while (pieces && targets) {
            const Square from = pop_lsb(pieces);
            const PieceType type = type_of(pos.piece_on(from));
            auto steps = destinations & (type == CANNON
                ? unconstrained_attacks_bb<KING>(from) & ~pos.pieces()
                : attacks_bb(type, from, pos.pieces()));
            while (steps && targets) {
                const Square to = pop_lsb(steps);
                const auto path = type == CANNON ? square_bb(to)
                                : type == KNIGHT ? lame_leaper_path<KNIGHT>(Direction(to - from), from)
                                                 : lame_leaper_path<BISHOP>(Direction(to - from), from);
                targets &= path | from;
            }
        }
        return targets;
    }

    // Check the defending king's exits before making a possible last attack.
    // The attacked side may capture the new occupant of the destination. Use
    // the same incoming attack types as Position::checkers_to, with the
    // attacker's piece moved and the defending king removed from its origin.
    bool hasFlightAfter(Move move) const {
        using namespace Attacks;
        const Color us = pos.side_to_move();
        const Square king = pos.king_square(~us), to = move.to_sq();
        Bitboard exits = attacks_bb<KING>(king) & (~pos.pieces(~us) | to);
        if (!exits) return false;
        const auto piece = type_of(pos.moved_piece(move));
        const auto changed = square_bb(move.from_sq()) | to;
        const auto occupied = (pos.pieces() ^ king ^ move.from_sq()) | to;
        const auto updated = [&](Bitboard group, bool moved) { return moved ? group ^ changed : group; };
        const auto lines = updated(pos.pieces(us, ROOK, KING), piece == ROOK || piece == KING);
        const auto cannons = updated(pos.pieces(us, CANNON), piece == CANNON);
        const auto horses = updated(pos.pieces(us, KNIGHT), piece == KNIGHT);
        const auto pawns = updated(pos.pieces(us, PAWN), piece == PAWN);
        while (exits) {
            const Square exit = pop_lsb(exits);
            if (!(lines & attacks_bb<ROOK>(exit, occupied))
                && !(pawns & attacks_bb<PAWN_TO>(exit, us))
                && (!horses || !(horses & attacks_bb<KNIGHT_TO>(exit, occupied)))
                && (!cannons || !(cannons & attacks_bb<CANNON>(exit, occupied))))
                return true;
        }
        return false;
    }

    // Try to certify a defense with one attacking turn left. The check
    // case examines all legal evasions. Otherwise the existing independent
    // replies can also rule out non-checking stalemates.
    bool survivesLast(Move defense, bool deferred = false) {
        if (expired()) return false;
        StateInfo state, terminal;
        // A deferred board has no pin or direct-check tables. Guess only
        // which tables the next ply will need, never whether it checks.
        const bool light = deferred ? hintChecked : pos.gives_check(defense);
        pos.do_mate_move(defense, state, light);
        const bool check = bool(pos.checkers());
        if (deferred) hintChecked = check;
        if (light && !check) {
            pos.undo_move(defense);
            pos.do_mate_move(defense, state);
        }
        const auto targets = check ? ~Bitboard(0) : stalemateTargets();
        Move moves[MAX_MOVES], responses[MAX_MOVES];
        auto end = generateMoves(moves, !targets);
        bool holds = true;
        for (auto it = moves; it != end; ++it) {
            const Move attack = *it;
            if (!(targets & attack.to_sq()) && !pos.gives_check(attack)) continue;
            if (!pos.legal(attack)) continue;
            if (expired()) {
                holds = false;
                break;
            }
            if (hasFlightAfter(attack)) continue;
            pos.do_mate_move(attack, terminal, true);
            auto last = generateMoves(responses);
            holds = std::any_of(responses, last, [&](Move m) { return pos.legal(m); });
            pos.undo_move(attack);
            if (!holds) break;
        }
        pos.undo_move(defense);
        return holds;
    }

    // A miss here has no meaning. The ordinary recursion still constructs
    // the complete winning line, records the trace and handles cancellation.
    Move lastDefense(Move hint, bool deferred = false) {
        // The deferred state has exact checkers and forces full king-safety
        // tests. A recurrent defense usually needs no other information.
        if (hint && pos.pseudo_legal(hint) && pos.legal(hint) && survivesLast(hint, deferred)) return hint;
        if (deferred) {
            StateInfo& state = *pos.state();
            const auto attack = state.move;
            pos.undo_move(attack);
            pos.do_mate_move(attack, state);
        }
        Move moves[MAX_MOVES];
        if (!pos.checkers()) {
            auto end = generateMoves(moves, true);
            for (auto it = moves; it != end && !aborted; ++it)
                if (*it != hint && pos.gives_check(*it) && pos.legal(*it) && survivesLast(*it)) return *it;
        }
        auto end = generateMoves(moves);
        for (auto it = moves; it != end && !aborted; ++it)
            if (*it != hint && pos.legal(*it) && survivesLast(*it)) return *it;
        return Move::none();
    }

    // Order legal defenses by their chance of keeping the attack narrow.
    // A check often restricts the attacker to a few evasions. A quiet move
    // may prepare a check. The ordering never excludes an attack or certifies
    // a defense. In particular, the estimate of a future check need not hold.
    struct DefenseOrder {
        int scores[MAX_MOVES];

        static int priority(const Position& pos, Move m, int turns, Move checking, Move quiet) {
            const Color us = pos.side_to_move();
            const Square from = m.from_sq(), to = m.to_sq();
            const PieceType type = type_of(pos.moved_piece(m));
            const bool nearEnd = turns == 2;
            int score = 0;
            if (pos.gives_check(m)) {
                score = nearEnd ? 16000 : 6000;
                if (!nearEnd && (pos.attackers_to(to, pos.pieces() ^ from) & pos.pieces(~us)))
                    score -= 2300;
            } else if (type == ROOK || type == CANNON || type == KNIGHT) {
                const auto occupied = (pos.pieces() ^ from) | to;
                auto next = Attacks::attacks_bb(type, to, occupied) & ~pos.pieces(us);
                if (type == CANNON)
                    next = (next & occupied) | (Attacks::attacks_bb<ROOK>(to, occupied) & ~occupied);
                if (nearEnd) score += 300 * std::min(popcount(next & pos.check_squares(type)), 3);
                else {
                    // Project future checking destinations after the attacking
                    // piece leaves its new square. A rook can open a file
                    // and a cannon can gain or lose its screen.
                    using namespace Attacks;
                    const auto open = occupied ^ to;
                    const auto king = pos.king_square(~us);
                    const auto rays = type == ROOK ? attacks_bb<ROOK>(king, open)
                                    : type == CANNON ? attacks_bb<CANNON>(king, open)
                                                     : attacks_bb<KNIGHT_TO>(king, open);
                    if (int checks = popcount(next & rays))
                        score += 900 + 350 * std::min(checks, 3);
                }
            }
            if (m == checking) score += nearEnd ? 5000 : 1200;
            if (nearEnd && m == quiet) score += 4000;
            if (type == KING && !nearEnd) score += 400;
            if (pos.capture(m)) {
                score += PieceValue[pos.piece_on(to)];
                if (nearEnd) score += 2000;
                else if (distance(pos.king_square(us), to) <= 2) score += 600;
            }
            return score;
        }

        void prepare(const Position& p, Move* moves, Move* end, int d, Move checking, Move quiet) {
            for (auto it = moves; it != end; ++it)
                scores[it - moves] = priority(p, *it, d, checking, quiet);
        }

        // Most nodes need only the first choice.
        void pick(Move* moves, Move* it, Move* end) {
            auto current = scores + (it - moves);
            auto best = std::max_element(current, scores + (end - moves));
            std::iter_swap(current, best);
            std::iter_swap(it, moves + (best - scores));
        }
    };

    // A restricted miss is useful only to searches with both limits no
    // larger. A winning strategy remains valid for any sufficient deadline.
    template<bool Attack>
    bool visit(int depth, int quiet, int ply, Line& line, const Move* plan = nullptr) {
        if (expired()) return false;
        Move moves[MAX_MOVES];
        if (!depth) {
            auto end = generateMoves(moves);
            line.length = 0;
            return std::none_of(moves, end, [&](Move m) { return pos.legal(m); });
        }
        auto key = pos.state()->key;
        const auto& loss = failed.read(key);
        const auto& win = proven.read(key);
        if (win.line.length && win.line.length <= 2 * depth && win.matches(pos)) {
            line = win.line;
            return true;
        }
        const bool known = loss.depth >= 0 && loss.matches(pos);
        if (known && loss.covers(depth, quiet)) return false;
        if constexpr (!Attack) {
            if (depth == 1 && quiet) {
                const Move m = lastDefense(known ? loss.escape : preferred[ply], exhaustive);
                if (aborted) return false;
                if (m) {
                    preferred[ply] = m;
                    failed.write(key).record(pos, 1, 1, m);
                    return false;
                }
            }
        }
        const auto targets = Attack && depth == 1 && quiet ? stalemateTargets() : ~Bitboard(0);
        const bool tryQuiet = Attack && (quiet || plan) && targets;
        Move* end = generateMoves(moves, Attack && !tryQuiet);
        Move& hint = preferred[ply];
        Move first = Attack && plan && plan[ply] ? plan[ply] : hint;
        DefenseOrder order;
        const bool ranked = !Attack && exhaustive && depth >= 2;
        if constexpr (!Attack) {
            if (ranked) {
                order.prepare(pos, moves, end, depth, checking[ply], hint);
                first = Move::none();
            } else if (known && loss.escape) first = loss.escape;
            else if (!pos.checkers() && quiet == depth) first = defensiveHint(moves, end, depth, hint);
        }
        Move* rest = moves;
        if (first) {
            auto found = std::find(moves, end, first);
            if (found != end) std::iter_swap(rest++, found);
        }
        // All children of this layer have the same unrestricted budget.
        // Test the last successful attack before partitioning the others.
        const bool singlePass = Attack && exhaustive && depth >= 2;
        if (singlePass) std::partition(rest, end, [&](Move m) { return pos.gives_check(m); });
        StateInfo state;
        Line child;
        line.length = 0;
        Move escape = Move::none();
        // Checks are cheaper because they constrain the set of replies.
        for (int pass = 0; pass <= int(tryQuiet && !singlePass); ++pass) {
            // Adding the last quiet turn cannot improve a checking first
            // move: all subsequent turns were already unrestricted.
            if (Attack && !singlePass && !pass && quiet == depth && known && loss.covers(depth, depth - 1))
                continue;
            for (Move* it = moves; it != end; ++it) {
                if (ranked) order.pick(moves, it, end);
                const Move m = *it;
                if (pass && !(targets & m.to_sq())) continue;
                if constexpr (Attack)
                    if (!singlePass && pos.gives_check(m) != (pass == 0)) continue;
                if (!pos.legal(m)) continue;
                // In a counter-mate proof, try captures, evasions and
                // the proposed continuation before other quiet moves.
                // The opposing side always gets every legal reply.
                int left = quiet - pass;
                if (pass && plan) {
                    if (pos.checkers() || pos.capture(m) || m == plan[ply]) left = quiet;
                    else if (!quiet) continue;
                }
                const int d = depth - int(Attack);
                // Full unrestricted A2 always calls lastDefense on a D1
                // cache miss. Let that probe restore the tables if needed.
                pos.do_mate_move(m, state, d == 0 || (Attack && exhaustive && d == 1));
                bool won = visit<!Attack>(d, std::min(d, left), ply + 1, child, plan);
                pos.undo_move(m);
                if (aborted) return false;
                if constexpr (Attack) {
                    if (!won) continue;
                    hint = m;
                    line.prepend(m, child);
                    trace(pos, m, line.length);
                    proven.write(key).record(pos, line);
                    return true;
                } else {
                    if (!won) {
                        escape = m;
                        if (ranked && pos.gives_check(m)) checking[ply] = m;
                        else hint = m;
                        break;
                    }
                    if (child.length + 1 > line.length) line.prepend(m, child);
                }
            }
        }
        if constexpr (!Attack) {
            if (!escape) {
                proven.write(key).record(pos, line);
                return true;
            }
        }
        failed.write(key).record(pos, depth, quiet, escape);
        return false;
    }

    // Different defenses need not have the same winning reply, distance or
    // number of non-checks. Finish each branch as soon as it is proved.
    Verdict afterDefense(int limit, Line& line) {
        for (int cost = 1; cost <= 3 * limit; ++cost) {
            // For a short deadline, try cheap attacks first, then cover
            // every legal attack in one pass. A timeout is never a loss.
            // At three turns finish the layer of pure checks first.
            if (limit >= 3 && limit <= 8 && cost > (limit == 3 ? 3 : 6)) {
                exhaustive = true;
                const bool won = visit<true>(limit, limit, 1, line);
                exhaustive = false;
                if (won) return Verdict::Win;
                return aborted ? Verdict::Unknown : Verdict::Escape;
            }
            for (int q = 0; q <= cost / 3; ++q) {
                int d = cost - 2 * q;
                if (d > limit) continue;
                if (visit<true>(d, q, 1, line)) return Verdict::Win;
                if (aborted) return Verdict::Unknown;
            }
        }
        return Verdict::Escape;
    }

  public:
    Solver(Position& p, Stop deadline, Trace record = {}) : pos(p), stop(deadline), trace(record) {}

    // The offline proof checker can distribute independent root defenses
    // across workers. Each worker owns its position and proof tables.
    Verdict solveDefense(Move defense, int limit, Line& reply) {
        if (limit <= 0 || limit > MaxTurns || stop(nodes)) return Verdict::Unknown;
        StateInfo state;
        pos.do_mate_move(defense, state);
        auto verdict = afterDefense(limit, reply);
        pos.undo_move(defense);
        return verdict;
    }

    uint64_t visited() const { return nodes; }

    // Reverse the roles to verify a counter-mate in a fresh solver. The
    // engine's legal first move is a candidate, the rest only ordering hints.
    // An early escape requires covering every legal reply to that move.
    template<class Moves>
    bool counterMate(const Moves& pv) {
        if (pv.empty() || pv.size() >= preferred.size() || !(pv.size() & 1) || stop(0)) return false;
        const int turns = int(pv.size()) / 2;
        std::copy(pv.begin(), pv.end(), preferred.begin());
        StateInfo state;
        Line line;
        pos.do_mate_move(pv[0], state);
        bool wins = false;
        for (int q = 0; q <= turns && !wins && !aborted; ++q)
            wins = visit<false>(turns, q, 1, line, pv.data());
        pos.undo_move(pv[0]);
        return wins;
    }

    // The caller has already tested the root for immediate counterplay.
    Decision solveAll(int limit, const MoveList<LEGAL>& defenses) {
        Decision result;
        if (limit <= 0 || limit > MaxTurns || stop(0)) return result;
        Line child;
        std::array<Move, MAX_MOVES> ordered;
        const auto begin = ordered.data();
        const auto end = std::copy(defenses.begin(), defenses.end(), begin);
        DefenseOrder order;
        const bool rank = limit >= 3 && limit <= 8;
        if (rank) order.prepare(pos, begin, end, limit, Move::none(), Move::none());
        for (auto it = begin; it != end; ++it) {
            if (rank) order.pick(begin, it, end);
            Move defense = *it;
            auto verdict = solveDefense(defense, limit, child);
            result.nodes = nodes;
            if (verdict == Verdict::Escape) {
                result.verdict = verdict;
                result.line.moves[0] = defense;
                result.line.length = 1;
                return result;
            }
            if (verdict == Verdict::Unknown) {
                result.line.length = 0;
                return result;
            }
            if (child.length + 1 > result.line.length) result.line.prepend(defense, child);
        }
        if (result.line.length) result.verdict = Verdict::Win;
        return result;
    }
};
} // namespace Stockfish::Puzzle
