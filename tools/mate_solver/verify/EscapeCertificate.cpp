// SPDX-License-Identifier: GPL-3.0-or-later
// Offline escape certificates for unrestricted-v1 mate puzzles.
// Compile the producer with the playback solver and the checker separately
// with the original move generator. No solver source enters the checker.
#include "attacks.h"
#include "movegen.h"
#include "position.h"

#include <algorithm>
#include <array>
#include <cstdint>
#include <deque>
#include <fstream>
#include <iostream>
#include <sstream>
#include <stdexcept>
#include <string>
#include <unordered_map>
#include <unordered_set>
#include <vector>

using namespace Stockfish;

namespace {

std::string uci(Move move) {
    std::string result;
    for (Square s : {move.from_sq(), move.to_sq()}) {
        result += char('a' + file_of(s));
        result += char('0' + rank_of(s));
    }
    return result;
}

Move legal(const Position& pos, const std::string& code) {
    for (Move m : MoveList<LEGAL>(pos))
        if (uci(m) == code) return m;
    throw std::runtime_error("illegal move " + code);
}

std::vector<std::string> fields(std::string line, size_t count) {
    if (!line.empty() && line.back() == '\r') line.pop_back();
    std::vector<std::string> out;
    size_t begin = 0;
    for (;;) {
        auto tab = line.find('\t', begin);
        out.push_back(line.substr(begin, tab - begin));
        if (tab == std::string::npos) break;
        begin = tab + 1;
    }
    if (out.size() != count || out.front().empty()) throw std::runtime_error("invalid TSV record");
    return out;
}

// Both tables are entered only on the original defender's turn. The
// unrestricted rules make board identity independent of game history.
std::string board(const Position& pos) {
    static_assert(sizeof(Piece) == 1);
    return std::string(reinterpret_cast<const char*>(pos.piece_array().data()), SQUARE_NB);
}

struct Case {
    std::string id;
    Position pos;
    int turns;
    Move defense;
    std::deque<StateInfo> history;

    explicit Case(const std::vector<std::string>& row) : id(row[0]), turns(std::stoi(row[3])) {
        if (turns < 1 || turns > 48 || std::to_string(turns) != row[3])
            throw std::runtime_error("invalid remaining allowance");
        std::string layout, side;
        std::istringstream fen(row[1]);
        if (!(fen >> layout >> side) || (side != "w" && side != "b")
            || pos.set(layout + " " + side + " - - 0 1", &history.emplace_back()))
            throw std::runtime_error("invalid FEN");
        std::istringstream moves(row[2]);
        std::string code;
        while (moves >> code) pos.do_move(legal(pos, code), history.emplace_back());
        defense = legal(pos, row[4]);
    }
};

#ifdef LXQ_EXPORT_POLICY
// An observed move is a hint for the certificate writer only. The checker
// regenerates and validates the complete strategy using independent code.
struct Choice {
    Move move = Move::none();
    int turns = 0;
};
std::unordered_map<std::string, Choice> choices;
Color defender;
void remember(const Position& pos, Move m, int turns) {
    if (!m || turns <= 0 || pos.side_to_move() != defender) return;
    auto& found = choices[board(pos)];
    if (found.turns <= turns) found = {m, turns};
}
#endif

} // namespace

#ifdef LXQ_EXPORT_POLICY
namespace Stockfish {
void collectEscape(const Position& pos, Move m, int turns) { remember(pos, m, turns); }
}
#include "puzzle_solver.h"
#endif

namespace {

// The stream contains just one four-character move per first visit to a
// defender board at a given allowance. All attack edges are implicit.
struct Replay {
    Case& test;
    Position& pos;
    std::unordered_set<std::string> visited;
    std::string stream;
    size_t cursor = 0;
    uint64_t attacks = 0, live = 0, shared = 0;

    explicit Replay(Case& c) : test(c), pos(c.pos) {}

    bool walk(int turns) {
        if (!turns) {
            // A terminal position on the last allowed attack wins even
            // without check. At least one legal defense must still exist.
            ++live;
            Move moves[MAX_MOVES];
            auto end = pos.checkers() ? generate<EVASIONS>(pos, moves) : generate<PSEUDO_LEGAL>(pos, moves);
            return std::any_of(moves, end, [&](Move m) { return pos.legal(m); });
        }
        const auto key = board(pos);
        if (!visited.insert(key + char(turns)).second) {
            ++shared;
            return true;
        }

#ifdef LXQ_EXPORT_POLICY
        Move move = test.defense;
        if (turns != test.turns) {
            auto it = choices.find(key);
            if (it == choices.end() || it->second.turns < turns) return false;
            move = it->second.move;
        }
        if (!MoveList<LEGAL>(pos).contains(move)) return false;
        stream += uci(move);
#else
        if (cursor + 4 > stream.size()) throw std::runtime_error("incomplete certificate");
        const Move move = legal(pos, stream.substr(cursor, 4));
        cursor += 4;
        if (turns == test.turns && move != test.defense)
            throw std::runtime_error("certificate starts with a different defense");
#endif
        StateInfo next, reply;
        pos.do_move(move, next);
        Move moves[MAX_MOVES];
        auto end = generate<LEGAL>(pos, moves);
        std::sort(moves, end, [](Move a, Move b) { return a.raw() < b.raw(); });
        bool valid = true;
        for (auto it = moves; it != end; ++it) {
            ++attacks;
            pos.do_move(*it, reply);
            valid = walk(turns - 1);
            pos.undo_move(*it);
            if (!valid) break;
        }
        pos.undo_move(move);
        return valid;
    }
};

#ifdef LXQ_EXPORT_POLICY
struct Writer {
    Case& test;
    uint64_t cap, work = 0;

    bool emit(const char* method) {
        Replay proof(test);
        if (!proof.walk(test.turns)) return false;
        std::cout << test.id << '\t' << method << '\t' << work << '\t' << proof.stream << std::endl;
        return true;
    }

    void run() {
        auto& pos = test.pos;
        defender = pos.side_to_move();
        choices.clear();
        // Another legal escape could finish first and hide the one the
        // timed engine actually returned. Case has validated this move.
        if (Puzzle::Counterplay().escape(pos, std::array{test.defense}, test.turns) == test.defense
            && emit("counter"))
            return;

        auto stop = [&](uint64_t n) { return n >= cap; };
        choices.clear();
        {
            Puzzle::Solver solver(pos, stop);
            Puzzle::Line line;
            auto result = solver.solveDefense(test.defense, test.turns, line);
            work += solver.visited();
            if (result == Puzzle::Verdict::Escape && emit("defense")) return;
        }

        // A full run can order moves differently and reuse bounds from
        // earlier defenses. It must still supply the observed first move.
        choices.clear();
        {
            Puzzle::Solver solver(pos, stop);
            auto result = solver.solveAll(test.turns, MoveList<LEGAL>(pos));
            work += solver.visited();
            if (result.verdict == Puzzle::Verdict::Escape && result.line.moves[0] == test.defense
                && emit("all")) return;
        }

        // A checkmate forced by the defending side also rules out the
        // attacker's mate. The root is the only hint supplied to this run.
        for (int turns = 0; turns <= std::min(7, test.turns); ++turns) {
            choices.clear();
            auto trace = [&](const Position& p, Move m, int) { remember(p, m, Puzzle::MaxTurns); };
            Puzzle::Solver solver(pos, stop, trace);
            std::vector<Move> hints(2 * turns + 1, Move::none());
            hints[0] = test.defense;
            const bool found = solver.counterMate(hints);
            work += solver.visited();
            if (found && emit("mate")) return;
            if (solver.visited() >= cap) break;
        }
        std::cout << test.id << "\tunknown\t" << work << "\t-\n" << std::flush;
    }
};
#endif

} // namespace

int main(int argc, char** argv) {
    std::ios::sync_with_stdio(false);
    Attacks::init();
    Position::init();
    std::string id;
    try {
#ifdef LXQ_EXPORT_POLICY
        if (argc > 2) throw std::runtime_error("usage: escape-export [nodes-per-search] < cases.tsv");
        const uint64_t cap = argc == 2 ? std::stoull(argv[1]) : 5000000;
        if (!cap) throw std::runtime_error("positive node cap required");
#else
        if (argc != 2) throw std::runtime_error("usage: escape-check certificates.tsv < cases.tsv");
        std::ifstream input(argv[1]);
        if (!input) throw std::runtime_error("cannot open certificates");
#endif
        std::unordered_set<std::string> ids;
        size_t unresolved = 0;
        std::string line;
        while (std::getline(std::cin, line)) {
            auto row = fields(line, 5);
            id = row.front();
            if (!ids.insert(id).second) throw std::runtime_error("duplicate case");
            Case test(row);
#ifdef LXQ_EXPORT_POLICY
            Writer{test, cap}.run();
#else
            std::string certificate;
            if (!std::getline(input, certificate)) throw std::runtime_error("missing certificate record");
            auto data = fields(std::move(certificate), 4);
            if (data[0] != id) throw std::runtime_error("certificate order or identity mismatch");
            if (data[1] == "unknown" && data[3] == "-") {
                ++unresolved;
                std::cout << id << "\tunknown\t" << row[4] << '\t' << test.turns << "\t0\t0\t0\t0\n";
                continue;
            }
            Replay proof(test);
            proof.stream = std::move(data[3]);
            if (!proof.walk(test.turns)) throw std::runtime_error("attack wins on the last turn");
            if (proof.cursor != proof.stream.size()) throw std::runtime_error("extra certificate moves");
            std::cout << id << "\tproved\t" << row[4] << '\t' << test.turns << '\t' << proof.visited.size()
                      << '\t' << proof.attacks << '\t' << proof.live << '\t' << proof.shared << std::endl;
#endif
        }
        if (std::cin.bad() || ids.empty()) throw std::runtime_error("case input failure");
#ifndef LXQ_EXPORT_POLICY
        if (std::getline(input, line) || input.bad()) throw std::runtime_error("extra or unreadable certificates");
        std::cerr << "Checked " << ids.size() << " cases, " << unresolved << " unresolved\n";
#endif
        if (!std::cout) throw std::runtime_error("output failure");
        return unresolved ? 2 : 0;
    } catch (const std::exception& e) {
        std::cerr << id << ": " << e.what() << std::endl;
        return 1;
    }
}
