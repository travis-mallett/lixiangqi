// SPDX-License-Identifier: GPL-3.0-or-later
// Differential checks for the last attacking turn. The reference path uses
// normal moves and every pseudo-legal candidate, including quiet moves and
// evasions. It never calls the proof search, its filters or its table.
#include "puzzle_solver.h"

#include <algorithm>
#include <cstdint>
#include <fstream>
#include <iostream>
#include <sstream>
#include <stdexcept>
#include <string>
#include <vector>

namespace Stockfish::Puzzle {

struct LastTurnChecks {
    struct Stop {
        const Position* pos = nullptr;
        const StateInfo* root = nullptr;
        bool operator()(uint64_t) const { return pos && pos->state() != root; }
    };

    Position pos;
    Solver<Stop> solver{pos, {}};
    uint64_t boards = 0, defenses = 0, attacks = 0, quiet = 0, escapes = 0;
    uint64_t stalemates = 0, counterMates = 0, captures = 0, cannon = 0, horse = 0;
    uint64_t flights = 0, filtered = 0;
    size_t widest = 0;
    bool interrupted = false;

    static std::string uci(Move m) {
        std::string name;
        for (Square s : {m.from_sq(), m.to_sq()}) {
            name += char('a' + file_of(s));
            name += char('0' + rank_of(s));
        }
        return name;
    }

    // Generate every move even in check. Do not reuse the candidate filters
    // under test, including the evasion generator.
    Move* legal(Move* list) const {
        auto end = generate<PSEUDO_LEGAL>(pos, list);
        return std::remove_if(list, end, [&](Move m) { return !pos.legal(m); });
    }

    // Compare the projection on the pre-move board with real moves on the
    // resulting board. Continue checking after the first winning attack.
    bool survives(Move defense) {
        StateInfo afterDefense, afterAttack;
        pos.do_move(defense, afterDefense);
        const bool checked = bool(pos.checkers());
        const auto targets = solver.stalemateTargets();
        Move moves[MAX_MOVES], replies[MAX_MOVES];
        auto end = legal(moves);
        widest = std::max(widest, size_t(end - moves));
        bool holds = true;
        for (auto it = moves; it != end; ++it) {
            ++attacks;
            const Move attack = *it;
            const bool predicted = solver.hasFlightAfter(attack);
            const auto piece = type_of(pos.moved_piece(attack));
            pos.do_move(attack, afterAttack);
            auto last = legal(replies);
            const auto king = [&](Move m) { return type_of(pos.moved_piece(m)) == KING; };
            const bool flight = std::any_of(replies, last, king);
            if (predicted != flight)
                throw std::runtime_error("incorrect king exit after " + uci(defense) + " " + uci(attack));
            flights += flight;
            if (last - replies == 1 && flight) {
                captures += pos.capture(*replies);
                cannon += pos.checkers() && piece == CANNON;
                horse += pos.checkers() && piece == KNIGHT;
            }
            if (!pos.checkers()) {
                ++quiet;
                if (!(targets & attack.to_sq())) {
                    ++filtered;
                    if (last == replies)
                        throw std::runtime_error("excluded stalemate after " + uci(defense) + " " + uci(attack));
                }
            }
            if (last == replies) {
                holds = false;
                stalemates += !pos.checkers();
                counterMates += checked && pos.checkers();
            }
            pos.undo_move(attack);
        }
        pos.undo_move(defense);
        return holds;
    }

    // At depth two the fast path defers pin and check-square tables.
    // Check with deliberately wrong tables in both directions, including
    // a stale suggestion and a hint that may or may not actually check.
    void deferred(const std::string& id, Move attack) {
        StateInfo reference;
        pos.do_move(attack, reference);
        Board after;
        after.save(pos);
        Move moves[MAX_MOVES];
        auto end = legal(moves);
        std::vector<Move> safe;
        for (Move* it = moves; it != end; ++it)
            if (survives(*it)) safe.push_back(*it);
        pos.undo_move(attack);
        for (Move hint : {Move::none(), attack, moves == end ? attack : *moves}) {
            for (bool light : {true, false}) {
                StateInfo leaf;
                const Bitboard poison = light ? ~Bitboard(0) : Bitboard(0);
                std::fill(std::begin(leaf.blockersForKing), std::end(leaf.blockersForKing), poison);
                std::fill(std::begin(leaf.pinners), std::end(leaf.pinners), poison);
                std::fill(std::begin(leaf.checkSquares), std::end(leaf.checkSquares), poison);
                pos.do_mate_move(attack, leaf, true);
                solver.hintChecked = light;
                const Move answer = solver.lastDefense(hint, true);
                if (pos.state() != &leaf || pos.state()->key != reference.key || !after.matches(pos))
                    throw std::runtime_error(id + " deferred state not restored");
                if (answer ? std::find(safe.begin(), safe.end(), answer) == safe.end() : !safe.empty())
                    throw std::runtime_error(id + " incorrect defense with deferred tables");
                pos.undo_move(attack);
            }
        }
    }

    void verify(const std::string& id, const std::string& fen) {
        StateInfo state;
        if (pos.set(fen + " - - 0 1", &state)) throw std::invalid_argument(id + " invalid FEN");
        ++boards;
        Board original;
        original.save(pos);
        const auto key = state.key;
        auto restored = [&] {
            if (pos.state() != &state || state.key != key || !original.matches(pos))
                throw std::runtime_error(id + " position changed");
        };
        Move moves[MAX_MOVES];
        auto end = legal(moves);
        std::vector<Move> safe;
        for (auto it = moves; it != end; ++it) {
            ++defenses;
            const Move m = *it;
            const bool predicted = solver.survivesLast(m);
            restored();
            const bool actual = survives(m);
            restored();
            if (predicted != actual)
                throw std::runtime_error(id + " incorrect defense " + uci(m));
            if (actual) {
                safe.push_back(m);
                ++escapes;
            }

            // Force cancellation inside the probe, never on entry. Shift
            // the poll phase between attempts so it cannot lock to entry.
            if (!interrupted) {
                solver.stop = {&pos, &state};
                for (int i = 0; i < 128 && !interrupted; ++i) {
                    if (i & 1) solver.expired();
                    const bool result = solver.survivesLast(m);
                    restored();
                    interrupted = solver.aborted;
                    if (interrupted && result)
                        throw std::runtime_error(id + " partial proof on cancellation");
                }
                solver.stop = {};
                solver.aborted = false;
            }
        }

        const auto us = pos.side_to_move();
        const Move stale(pos.king_square(~us), pos.king_square(us));
        for (Move hint : {Move::none(), stale, moves == end ? stale : *moves}) {
            const Move m = solver.lastDefense(hint);
            restored();
            if (m ? std::find(safe.begin(), safe.end(), m) == safe.end() : !safe.empty())
                throw std::runtime_error(id + " incorrect last-turn choice");
        }
        if (end != moves) {
            deferred(id, moves[boards % (end - moves)]);
            restored();
        }
    }

    void fixtures() {
        // Post-submission positions from the regular development corpus.
        verify("llPev-1", "4k4/9/4R4/9/9/2B6/9/3A4B/9/5K3 b");
        verify("Ez20T-1", "2bk1a3/7R1/r3c1n1b/p3p3p/9/3C2P2/c3P4/2r1B1N2/4A4/1C2KAB2 b");
        verify("PtGJu-1", "2N2ab2/9/1R1ak2R1/p1p3p1p/4Cr3/8P/P1c1P4/2N1B4/9/2BAKA3 b");
        verify("GRIoe-1", "2ba1abr1/2N1k4/nC2c4/p1p1p3p/5np2/9/P3P1P1P/4B4/5N3/R1BAKA1R1 b");
        verify("ApS3o-1", "3k1ab2/4a4/2N1b4/5N2p/3Cc4/p1Bn5/8P/B2A5/4K4/3A5 b");
        verify("9Gt4b-0", "5k3/5n3/b2C1a2r/8p/2P3P2/5C3/R3P3P/2N3N2/9/2BAKABR1 b");
        if (!interrupted || !stalemates || !counterMates || !captures || !horse || !cannon
            || !filtered || !escapes || widest < 69)
            throw std::runtime_error("missing last-turn regression coverage");
    }
};

} // namespace Stockfish::Puzzle

int main(int argc, char** argv) {
    using namespace Stockfish;
    if (argc > 2) throw std::invalid_argument("usage: last-turn [positions.checked.tsv]");
    Attacks::init();
    Position::init();
    Puzzle::LastTurnChecks test;
    test.fixtures();
    if (argc == 2) {
        std::ifstream input(argv[1]);
        if (!input) throw std::runtime_error("cannot open checked positions");
        std::string line;
        size_t count = 0;
        while (std::getline(input, line)) {
            std::istringstream fields(line);
            std::string id, layout, side;
            if (!(fields >> id >> layout >> side) || (side != "w" && side != "b"))
                throw std::invalid_argument("invalid checked position");
            test.verify(id, layout + " " + side);
            ++count;
        }
        if (!count || input.bad()) throw std::runtime_error("empty or unreadable positions");
    }
    std::cout << "Verified " << test.boards << " boards, " << test.defenses << " defenses, "
              << test.escapes << " escapes and " << test.attacks << " attacks, including "
              << test.quiet << " non-checks, " << test.stalemates << " stalemates, "
              << test.counterMates << " countercheck mates and " << test.flights << " king exits.\n";
}
