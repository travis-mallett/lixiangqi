// SPDX-License-Identifier: GPL-3.0-or-later
// Verify attack and counter-mate strategies against the reference move generator.
// The verifier never calls the search or uses a position score.
#include "DefenseCase.h"
#include "bitboard.h"

#include <algorithm>
#include <array>
#include <chrono>
#include <fstream>
#include <stdexcept>
#include <string_view>

namespace {
using namespace Stockfish;
using namespace DefenseStudy;

constexpr std::size_t MaxBoards = 20000000;

void require(bool ok, const char* reason) {
    if (!ok) throw std::runtime_error(reason);
}

std::string engineMove(std::string_view site) {
    std::string result;
    for (int i = 0; i < 2; ++i) {
        require(site.size() >= 2 && site[0] >= 'a' && site[0] <= 'i', "bad file");
        result += site[0];
        site.remove_prefix(1);
        if (site.substr(0, 2) == "10") {
            result += '9';
            site.remove_prefix(2);
        } else {
            require(site[0] >= '1' && site[0] <= '9', "bad rank");
            result += char(site[0] - 1);
            site.remove_prefix(1);
        }
    }
    require(site.empty(), "extra coordinate");
    return result;
}

std::string siteMove(Move m) {
    std::string result;
    for (Square s : {m.from_sq(), m.to_sq()}) {
        result += char('a' + file_of(s));
        result += std::to_string(rank_of(s) + 1);
    }
    return result;
}

std::string normalized(const std::vector<std::string>& row, bool counter) {
    std::istringstream moves(row[2]);
    std::string token, prefix;
    unsigned count = 0;
    while (moves >> token) {
        if (count++) prefix += ' ';
        prefix += engineMove(token);
    }
    require(count >= 2 && bool(count & 1) == counter, "unexpected side to move");
    return row[0] + '\t' + row[1] + '\t' + prefix + '\t' + row[3];
}

void root(Case& c, std::ostream& out) {
    std::vector<std::string> legal;
    for (Move m : MoveList<LEGAL>(c.pos)) legal.push_back(siteMove(m));
    std::sort(legal.begin(), legal.end());
    out << c.id << '\t' << c.pos.fen() << '\t';
    for (std::size_t i = 0; i < legal.size(); ++i) out << (i ? " " : "") << legal[i];
    out << "\t0\n";
}

struct Entry {
    static_assert(SQUARE_NB == 90 && PIECE_NB <= 16);
    std::array<unsigned char, 45> squares;
    unsigned char turn;
    signed char height = -1;  // Visiting a pending record would introduce a cycle.

    explicit Entry(const Position& p) : turn(p.side_to_move()) {
        const auto& board = p.piece_array();
        for (int i = 0; i < 45; ++i)
            squares[i] = static_cast<unsigned char>(board[2 * i] | (board[2 * i + 1] << 4));
    }
    bool same(const Entry& other) const { return turn == other.turn && squares == other.squares; }
};

// Store each expanded board once. A collision only probes another slot.
// A transposition's completed distance must fit the new path's allowance.
struct Replay {
    Position& pos;
    std::string_view stream;
    std::vector<uint32_t> slots;
    std::vector<Entry> states;
    const std::size_t expected;
    uint64_t defenses = 0, leaves = 0;

    Replay(Position& p, std::string_view text, std::size_t count) : pos(p), stream(text), expected(count) {
        std::size_t n = 4;
        while (n < expected + expected / 2) n *= 2;
        slots.resize(n);
        states.reserve(expected);
    }

    int visit(bool attacker, int left) {
        require(left >= 0, "negative allowance");
        const Entry current(pos);
        const auto mask = slots.size() - 1;
        std::size_t slot = pos.state()->key & mask;
        while (slots[slot]) {
            const Entry& earlier = states[slots[slot] - 1];
            if (earlier.same(current)) {
                require(earlier.height >= 0 && earlier.height <= left, "cycle or overlong reuse");
                return earlier.height;
            }
            slot = (slot + 1) & mask;
        }
        require(states.size() < expected, "more boards than reported");
        states.push_back(current);
        slots[slot] = static_cast<uint32_t>(states.size());
        Entry& entry = states.back(); // reserve(expected) keeps this stable across visits.

        StateInfo child;
        Move moves[MAX_MOVES];
        auto end = attacker ? (pos.checkers() ? generate<EVASIONS>(pos, moves) : generate<PSEUDO_LEGAL>(pos, moves))
                            : generate<LEGAL>(pos, moves);
        int height = 0;
        if (attacker) {
            require(left && stream.size() >= 4, "missing attack or turn limit");
            auto square = [&](int i) {
                const int file = stream[i] - 'a', rank = stream[i + 1] - '0';
                require(file >= 0 && file < 9 && rank >= 0 && rank < 10, "bad coordinate");
                return make_square(File(file), Rank(rank));
            };
            // Upstream generate<LEGAL> tests pos.legal on these same candidates.
            // Only the selected action at the attacker's OR node is required.
            const Move move(square(0), square(2));
            const auto found = std::find(moves, end, move);
            require(found != end && pos.legal(move), "illegal attack");
            stream.remove_prefix(4);
            pos.do_move(*found, child);
            height = 1 + visit(false, left - 1);
            pos.undo_move(*found);
        } else if (moves == end) {
            // Both checkmate and stalemate are terminal in Xiangqi.
            ++leaves;
        } else {
            defenses += end - moves;
            // File-major lexical ordering of zero-based UCI strings.
            auto order = [](Move m) {
                return 900 * file_of(m.from_sq()) + 90 * rank_of(m.from_sq())
                     + 10 * file_of(m.to_sq()) + rank_of(m.to_sq());
            };
            std::sort(moves, end, [&](Move m, Move n) { return order(m) < order(n); });
            for (auto it = moves; it != end; ++it) {
                pos.do_move(*it, child);
                height = std::max(height, visit(true, left));
                pos.undo_move(*it);
            }
        }
        entry.height = static_cast<signed char>(height);
        return height;
    }
};

void verify(const std::vector<std::string>& row, std::ostream& out, bool counter) {
    require(row.size() == 7 || (row.size() == 5 && row.back().empty()), "bad record shape");
    Case c(normalized(row, counter));
    if (row.size() == 5) return root(c, out);
    auto height = positive(row[4], c.turns);
    auto count = positive(row[5], MaxBoards);
    const Entry before(c.pos);
    Replay check(c.pos, row[6], count);
    const auto actual = check.visit(false, c.turns);
    require(before.same(Entry(c.pos)), "root changed");
    require(actual == int(height) && check.leaves && check.states.size() == count && check.stream.empty(),
            "unmatched strategy graph");
    out << c.id << '\t' << height << '\t' << count << '\t' << check.defenses << '\t' << check.leaves << '\n';
}
} // namespace

int main(int argc, char** argv) {
    std::ios::sync_with_stdio(false);
    std::size_t line = 0;
    try {
        const bool counter = argc == 4 && std::string_view(argv[3]) == "--counter";
        require(argc == 3 || counter, "usage: strategy-check requests.tsv checked.tsv [--counter]");
        std::ifstream input(argv[1]);
        require(bool(input) && !std::ifstream(argv[2]), "missing input or output exists");
        std::ofstream output(argv[2]);
        require(bool(output), "output failure");
        const auto start = std::chrono::steady_clock::now();
        Attacks::init();
        Position::init();
        for (std::string data; std::getline(input, data);) {
            ++line;
            if (!data.empty() && data.back() == '\r') data.pop_back();
            std::vector<std::string> fields;
            std::size_t at = 0;
            for (;;) {
                const auto tab = data.find('\t', at);
                fields.push_back(data.substr(at, tab - at));
                if (tab == std::string::npos) break;
                at = tab + 1;
            }
            verify(fields, output, counter);
        }
        output.flush();
        require(bool(output) && line && !input.bad(), "I/O failure");
        const auto elapsed = std::chrono::duration<double>(std::chrono::steady_clock::now() - start);
        std::cerr << "Verified " << line << " rows in " << elapsed.count() << " s\n";
    } catch (const std::exception& e) {
        std::cerr << "row " << line << " failed: " << e.what() << '\n';
        return 1;
    }
}
