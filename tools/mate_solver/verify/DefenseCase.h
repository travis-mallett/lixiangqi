// SPDX-License-Identifier: GPL-3.0-or-later
// Shared, label-free input for the independent referee and candidate measurements.
#pragma once

#include "attacks.h"
#include "movegen.h"
#include "position.h"

#include <algorithm>
#include <array>
#include <charconv>
#include <cstdint>
#include <csignal>
#include <deque>
#include <iostream>
#include <sstream>
#include <stdexcept>
#include <string>
#include <unordered_set>
#include <vector>

namespace DefenseStudy {
using namespace Stockfish;

constexpr int MaxTurns = 48;
constexpr uint64_t MaxEffort = uint64_t(1) << 60;
inline volatile std::sig_atomic_t cancelled = 0;

inline void cancel(int) { cancelled = 1; }

inline uint64_t positive(const std::string& text, uint64_t maximum) {
    uint64_t value = 0;
    const auto end = text.data() + text.size();
    const auto result = std::from_chars(text.data(), end, value);
    if (result.ec != std::errc() || result.ptr != end || !value || value > maximum)
        throw std::invalid_argument("expected a positive integer at most " + std::to_string(maximum));
    return value;
}

inline std::string uci(Move move) {
    std::string result;
    for (Square square : {move.from_sq(), move.to_sq()}) {
        result += char('a' + file_of(square));
        result += char('0' + rank_of(square));
    }
    return result;
}

struct Case {
    std::string id, fen;
    std::vector<std::string> moves;
    int turns;
    Position pos;
    std::deque<StateInfo> history;

    explicit Case(const std::string& row) {
        // Neither a previous engine suggestion nor an expected verdict is accepted.
        if (std::count(row.begin(), row.end(), '\t') != 3)
            throw std::invalid_argument("expected four TSV columns");
        std::istringstream input(row);
        std::string prefix, limit;
        std::getline(input, id, '\t');
        std::getline(input, fen, '\t');
        std::getline(input, prefix, '\t');
        std::getline(input, limit);
        const auto invalid = [](unsigned char c) {
            return c < ' ' || c > '~' || c == '"' || c == '\\';
        };
        if (id.empty() || id.find(' ') != std::string::npos
            || std::any_of(id.begin(), id.end(), invalid) || std::any_of(fen.begin(), fen.end(), invalid))
            throw std::invalid_argument("invalid identifier or FEN");
        turns = static_cast<int>(positive(limit, MaxTurns));
        // Ignore counters in unrestricted play, but keep the supplied FEN in the record.
        std::istringstream board(fen);
        std::string layout, side, marker, rights, halfmove, fullmove, extra;
        const auto decimal = [](const std::string& value) {
            return !value.empty() && value.find_first_not_of("0123456789") == std::string::npos;
        };
        if (!(board >> layout >> side >> marker >> rights >> halfmove >> fullmove) || board >> extra
            || (side != "w" && side != "b") || marker != "-" || rights != "-"
            || !decimal(halfmove) || !decimal(fullmove)
            || pos.set(layout + " " + side + " - - 0 1", &history.emplace_back()))
            throw std::invalid_argument("invalid FEN");
        std::istringstream stream(prefix);
        for (std::string text; stream >> text;) {
            const MoveList<LEGAL> legal(pos);
            auto it = std::find_if(legal.begin(), legal.end(), [&](Move m) { return uci(m) == text; });
            if (it == legal.end()) throw std::invalid_argument("illegal history move");
            pos.do_move(*it, history.emplace_back());
            moves.push_back(text);
        }
        if (moves.empty()) throw std::invalid_argument("missing submitted move");
        if (!MoveList<LEGAL>(pos).size()) throw std::invalid_argument("terminal root");
    }

    void begin(std::ostream& out) const {
        out << "{\"id\":\"" << id << "\",\"fen\":\"" << fen << "\",\"moves\":[";
        for (size_t i = 0; i < moves.size(); ++i)
            out << (i ? ",\"" : "\"") << moves[i] << '"';
        out << "],\"remaining\":" << turns;
    }
};

// Never emit a partial row. A cancellation cannot create a statistical label.
template<class Process>
int run(Process process) {
    std::ios::sync_with_stdio(false);
    std::signal(SIGINT, cancel);
    std::signal(SIGTERM, cancel);
    Attacks::init();
    Position::init();
    std::unordered_set<std::string> seen;
    size_t line = 0;
    try {
        for (std::string row; !cancelled && std::getline(std::cin, row);) {
            ++line;
            if (!row.empty() && row.back() == '\r') row.pop_back();
            Case test(row);
            if (!seen.insert(test.id).second) throw std::invalid_argument("duplicate identifier");
            std::ostringstream record;
            test.begin(record);
            process(test, record);
            if (cancelled) break;
            std::cout << record.str() << '}' << std::endl;
            if (!std::cout) throw std::runtime_error("output failure");
        }
        if (cancelled) return 130;
        if (!line || !std::cin.eof()) throw std::runtime_error("missing input or read failure");
        return 0;
    } catch (const std::exception& e) {
        std::cerr << "row " << line << " " << e.what() << '\n';
        return 1;
    }
}
} // namespace DefenseStudy
