// SPDX-License-Identifier: GPL-3.0-or-later
// Compare the proof engine's temporary moves with ordinary Pikafish moves
// on post-deviation boards from PlaybackVerifier, then on every defense.
#include "attacks.h"
#include "movegen.h"
#include "position.h"

#include <algorithm>
#include <fstream>
#include <iostream>
#include <sstream>
#include <stdexcept>
#include <string>

using namespace Stockfish;

namespace {
uint64_t boards = 0, moves = 0, checks = 0;

void verify(Position& pos, bool root) {
    ++boards;
    const auto* initial = pos.state();
    const auto pieces = pos.piece_array();
    const auto us = pos.side_to_move();
    const MoveList<LEGAL> legal(pos);
    Move candidates[MAX_MOVES];
    const auto end = pos.checkers() ? generate<EVASIONS>(pos, candidates)
                                    : generate<CHECK_CANDIDATES>(pos, candidates);
    StateInfo regular, temporary;
    for (Move move : legal) {
        ++moves;
        const bool check = pos.gives_check(move);
        if (check) {
            ++checks;
            if (std::find(candidates, end, move) == end)
                throw std::runtime_error("checking move omitted");
        }
        pos.do_move(move, regular);
        if (root) verify(pos, false);
        const auto child = pos.piece_array();
        const auto checkers = pos.checkers_to(us, pos.king_square(~us));
        if (check != bool(checkers) || pos.checkers() != checkers)
            throw std::runtime_error("inconsistent check");
        const MoveList<LEGAL> replies(pos);
        pos.undo_move(move);
        for (bool leaf : {false, true}) {
            pos.do_mate_move(move, temporary, leaf);
            const MoveList<LEGAL> actual(pos);
            if (pos.side_to_move() != ~us || temporary.key != regular.key
                || pos.captured_piece() != regular.capturedPiece || pos.piece_array() != child
                || pos.checkers() != checkers
                || !std::equal(replies.begin(), replies.end(), actual.begin(), actual.end()))
                throw std::runtime_error("different board or legal replies");
            pos.undo_move(move);
            if (pos.state() != initial || pos.piece_array() != pieces || pos.side_to_move() != us)
                throw std::runtime_error("temporary move leaked state");
        }
    }
}
} // namespace

int main(int argc, char** argv) {
    if (argc != 2) throw std::invalid_argument("supply a checked positions TSV");
    std::ifstream input(argv[1]);
    if (!input) throw std::runtime_error("cannot open input");
    Attacks::init();
    Position::init();
    std::string row;
    while (std::getline(input, row)) {
        std::istringstream fields(row);
        std::string id, board, turn;
        fields >> id >> board >> turn;
        Position pos;
        StateInfo initial;
        if (pos.set(board + " " + turn + " - - 0 1", &initial))
            throw std::invalid_argument("invalid input " + id);
        try {
            verify(pos, true);
        } catch (const std::exception& error) {
            std::cerr << id << " " << board << " " << error.what() << '\n';
            return 1;
        }
    }
    if (!checks || !moves) throw std::runtime_error("empty check");
    std::cout << "Verified " << boards << " positions, " << moves << " legal moves and "
              << checks << " checks.\n";
}
