// SPDX-License-Identifier: GPL-3.0-or-later
// Included in search.cpp, inside namespace Stockfish. Workers share the
// existing deadline, cancellation flag, mechanism for joining and UCI output.
namespace Puzzle {
// Unrestricted puzzles have no 60-move clock or ban on perpetual checks.
// Keep separate table entries for normal analysis, each defender and
// each distance from a hard cutoff. Reaching a board two turns later
// can change whether a win is still possible.
inline Key key(const Position& pos, Color defender, int left = -1) {
    return pos.state()->key ^ make_key(20261218 + int(defender) + 2 * (left + 1));
}

inline Key search_key(const Position& pos, Color defender, int limit, int ply) {
    return key(pos, defender, limit ? limit - ply : -1);
}

// Only a decisive bound that fits the remaining plies can transfer to
// the shorter search. Table mate distances are relative to this board.
inline void import_mate(const TranspositionTable& tt, const Position& pos, Color defender,
                        int left, bool& hit, TTData& entry) {
    if (hit && is_valid(entry.value) && is_decisive(entry.value))
        return;
    auto [found, other, writer] = tt.probe(key(pos, defender));
    if (found && is_valid(other.value) && is_decisive(other.value)
        && std::abs(other.value) >= mate_in(left)
        && (other.bound & (is_win(other.value) ? BOUND_LOWER : BOUND_UPPER))) {
        entry = other;
        hit   = true;
    }
}

// An attack that works before the cutoff also works without it. Share
// only that lower bound. A shorter winning strategy might still exist.
inline void remember_attack(const TranspositionTable& tt, const Position& pos, Color defender,
                            Move move, int length, Depth depth) {
    const Key address = key(pos, defender);
    auto [hit, data, writer] = tt.probe(address);
    if (hit && is_valid(data.value) && data.value >= mate_in(length) && (data.bound & BOUND_LOWER))
        return;
    writer.write(address, mate_in(length), false, BOUND_LOWER, depth, move, VALUE_NONE, tt.generation());
}

inline Value at_limit(const Position& pos, int ply) {
    // In Xiangqi stalemate wins too. A surviving board is neutral only
    // inside this worker's search and never proves an escape at the root.
    return MoveList<LEGAL>(pos).size() ? VALUE_DRAW : mated_in(ply);
}

inline void copy_line(Search::PVMoves& target, const Search::PVMoves& source) {
    target.length = source.length;
    std::copy_n(source.moves, source.length, target.moves);
}

template<bool FirstOnly>
int king_exits(const Position& pos, Color side) {
    const Square king = pos.king_square(side);
    Bitboard exits = Attacks::attacks_bb<KING>(king) & ~pos.pieces(side);
    int safe = 0;
    while (exits) {
        const Square to = pop_lsb(exits);
        if (!pos.checkers_to(~side, to, (pos.pieces() ^ king) | to)) {
            if (FirstOnly) return 1;
            ++safe;
        }
    }
    return safe;
}

// At a quiescence leaf a quiet check can win immediately. A short forced
// suffix is meaningful only after every legal evasion has been covered.
template<bool Attack>
bool checks(Position& pos, int turns, int& budget, Search::PVMoves& line) {
    if (--budget < 0) return false;
    if (!Attack && !turns && king_exits<true>(pos, pos.side_to_move())) return false;
    Move moves[MAX_MOVES];
    auto end = pos.checkers() ? generate<EVASIONS>(pos, moves)
             : Attack ? generate<CHECK_CANDIDATES>(pos, moves) : generate<PSEUDO_LEGAL>(pos, moves);
    StateInfo state;
    Search::PVMoves child;
    line.clear();
    for (auto it = moves; it != end; ++it) {
        Move m = *it;
        if (Attack && !pos.gives_check(m)) continue;
        if (!pos.legal(m)) continue;
        if (!turns) return false;
        // A checked side already requires the full legality test. It
        // needs no tables for generating checks of its own in this probe.
        pos.do_mate_move(m, state, Attack);
        bool won = checks<!Attack>(pos, turns - int(Attack), budget, child);
        pos.undo_move(m);
        if (budget < 0 || (!won && !Attack)) return false;
        if (won && child.size() + 1 > line.size()) line.update(m, &child);
        if (won && Attack) return true;
    }
    return !Attack;
}

// A negative entry only skips a repeated check-extension probe. The engine
// still searches the position normally. Successful probes go into the TT.
template<bool Attack>
bool probe(Position& pos, int turns, int budget, Search::PVMoves& line, std::array<Key, 8192>& misses) {
    const Key tag = pos.state()->key ^ make_key(2 * turns + int(Attack));
    auto& previous = misses[tag % misses.size()];
    if (tag && previous == tag) return false;
    if (checks<Attack>(pos, turns, budget, line)) return true;
    if (budget >= 0) previous = tag;
    return false;
}

inline bool checking_threat(Position& pos, std::array<Key, 8192>& misses) {
    StateInfo state;
    Search::PVMoves line;
    pos.do_null_move(state);
    bool threat = probe<true>(pos, 2, 100, line, misses);
    pos.undo_null_move();
    return threat;
}
// The search table often holds a different counterattack for each answer
// to the same defense. Read only moves from it. A collision or a race may
// suggest a bad move, so check its legality on the actual board. Cache only
// completed survival proofs, using full position equality.
template<class Stop>
class CounterStrategy {
    struct Entry : Board { int turns = 0; };

    Position& pos;
    const TranspositionTable& tt;
    Color target;
    int limit, allowance;
    Stop stop;
    ProofTable<Entry, 4096> safe;
    uint64_t work = 0, nextCheck = 32;
    int repairs = 0;
    bool interrupted = false;

    bool expired() {
        if (++work >= nextCheck) {
            nextCheck = work + 32;
            if (stop(work)) interrupted = true;
        }
        return interrupted;
    }

    Move suggestion(Key address) const {
        auto [hit, data, writer] = tt.probe(address);
        return hit ? data.move : Move::none();
    }

    // Attacker to play. No legal attack means the defender has won.
    bool survives(int turns) {
        if (expired()) return false;
        const auto address = pos.state()->key;
        const auto& entry = safe.read(address);
        if (entry.turns >= turns && entry.matches(pos)) return true;
        StateInfo next;
        Move moves[MAX_MOVES];
        auto end = pos.checkers() ? generate<EVASIONS>(pos, moves) : generate<PSEUDO_LEGAL>(pos, moves);
        for (auto it = moves; it != end; ++it) {
            if (!pos.legal(*it)) continue;
            pos.do_mate_move(*it, next, turns == 1);
            bool ok = answer(turns - 1);
            pos.undo_move(*it);
            if (!ok) return false;
        }
        auto& saved = safe.write(address);
        saved.save(pos);
        saved.turns = turns;
        return true;
    }

    bool answer(int turns) {
        if (expired()) return false;
        if (!turns) return hasLegalReply(pos);
        const int ply = 2 * (allowance - turns);
        Move m = suggestion(search_key(pos, target, limit, ply));
        if (!m && limit) m = suggestion(key(pos, target));
        if (m && MoveList<LEGAL>(pos).contains(m) && follow(m, turns)) return true;
        // A missing or defeated hint can be repaired by a complete short
        // counter-mate. Exhaustion of either budget supplies no evidence.
        if (interrupted || ++repairs > 256) return false;
        int budget = 96;
        Search::PVMoves line;
        bool won = checks<true>(pos, 2, budget, line);
        work += 96 - budget;
        return won;
    }

    bool follow(Move defense, int turns) {
        StateInfo next;
        pos.do_mate_move(defense, next);
        bool ok = survives(turns);
        pos.undo_move(defense);
        return ok;
    }

  public:
    CounterStrategy(Position& p, const TranspositionTable& table, Color side, int plies, int turns, Stop deadline)
        : pos(p), tt(table), target(side), limit(plies), allowance(turns), stop(deadline) {}

    bool verify(Move root) {
        return allowance > 0 && MoveList<LEGAL>(pos).contains(root) && follow(root, allowance) && !stop(work);
    }
    uint64_t visited() const { return work; }
};

} // namespace Puzzle

// A provisional counter-mate can suggest a defense. Only complete replay
// or a fresh proof against all replies can end the search on that basis.
void Search::Worker::prove_counter(TimePoint deadline) {
    const auto& pv = rootMoves[0].pv;
    auto stop = [&](uint64_t) { return threads.stop || now() >= deadline; };
    if (pv.empty() || stop(0)) return;
    bool proved = false;
    if (limits.puzzleTurns >= 4) {
        Puzzle::CounterStrategy strategy(rootPos, tt, puzzleDefender, puzzlePlyLimit, limits.puzzleTurns, stop);
        proved = strategy.verify(pv.front());
        nodes += strategy.visited();
    }
    if (!proved && !stop(0)) {
        Puzzle::Solver solver(rootPos, stop);
        proved = solver.counterMate(pv);
        nodes += solver.visited();
    }
    if (proved && !threads.stop) {
        puzzleLine.assign(1, pv.front());
        threads.stop = true;
    }
}

void Search::Worker::probe_puzzle(bool finish) {
    if (limits.movetime <= 0 || limits.puzzleTurns < 1 || limits.puzzleTurns > Puzzle::MaxTurns
        || int(options["MultiPV"]) != 1)
        return;
    const int r = limits.puzzleTurns;
    auto budget = limits.movetime;
    if (finish) {
        // The ordinary search reached its internal depth ceiling.
        if (is_win(rootMoves[0].score)) prove_counter(limits.startTime + budget);
        if (threads.stop) return;
    } else {
        if (is_mainthread()) {
            const MoveList<LEGAL> defenses(rootPos);
            if (const Move m = Puzzle::Counterplay().escape(rootPos, defenses, r)) {
                if (std::find(rootMoves.begin(), rootMoves.end(), m) != rootMoves.end()) {
                    puzzleLine.assign(1, m);
                    threads.stop = true;
                }
                return;
            }
            // With a pool, worker 1 owns the longer proof. A lone worker
            // first samples the position for the intermediate horizons.
            if (r > 3 && (threads.size() > 1 || (r >= 6 && r <= 8))) return;
        }
        if (r <= 3)
            budget = budget * 3 / 4;
        else if (r <= 5 && threads.size() == 1)
            budget = std::min<TimePoint>(840, budget / 4);
        else if (r > 8) {
            const bool narrow = rootMoves.size() <= 3;
            const int share = threads.size() == 1 ? (narrow ? 80 : 160) : (narrow ? 20 : 40);
            budget = std::min<TimePoint>(940, budget) / share;
        }
    }
    prove_defense(limits.startTime + budget);
}

void Search::Worker::prove_defense(TimePoint deadline) {
    auto stop = [&](uint64_t) { return threads.stop || now() >= deadline; };
    if (stop(0)) return;
    // Even if the whole search runs out of time, an attack proved against
    // every defense below it remains useful. Store the verified move as
    // a lower bound, since a shorter win may exist.
    auto remember = [&](const Position& pos, Move m, int length) {
        Puzzle::remember_attack(tt, pos, puzzleDefender, m, length, std::max(10, length));
    };
    auto outcome = Puzzle::Solver(rootPos, stop, remember).solveAll(limits.puzzleTurns, MoveList<LEGAL>(rootPos));
    nodes += outcome.nodes;
    if (outcome.verdict == Puzzle::Verdict::Unknown || threads.stop)
        return;
    auto& pv = outcome.line;
    if (std::find(rootMoves.begin(), rootMoves.end(), pv.moves[0]) == rootMoves.end())
        return;
    puzzleLine.assign(pv.moves, pv.moves + pv.length);
    threads.stop = true;
}

bool Search::Worker::publish_proof() {
    for (auto& thread : threads) {
        const auto& pv = thread->worker->puzzleLine;
        if (pv.empty())
            continue;
        const bool escape = pv.size() == 1;
        std::string moves;
        for (Move m : pv) {
            if (!moves.empty())
                moves += ' ';
            moves += UCIEngine::move(m);
        }
        InfoFull info{};
        info.multiPV = 1;
        info.depth = info.selDepth = escape ? 2 * limits.puzzleTurns : int(pv.size());
        info.pv = moves;
        info.proved = true;
        if (escape)
            info.noMate = limits.puzzleTurns;
        else
            info.score = {mated_in(int(pv.size())), rootPos};
        info.timeMs = std::max<TimePoint>(1, now() - limits.startTime);
        info.nodes = threads.nodes_searched();
        info.nps = info.nodes * 1000 / info.timeMs;
        main_manager()->updates.onUpdateFull(info);
        main_manager()->updates.onBestmove(UCIEngine::move(pv.front()), "");
        return true;
    }
    return false;
}
