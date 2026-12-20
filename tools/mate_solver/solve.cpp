// SPDX-License-Identifier: GPL-3.0-or-later
#include "parallel.h"
#include <sstream>

namespace mate {
std::string uci(Move m) {
    std::string s;
    for (auto square : {m.from_sq(), m.to_sq()}) {
        s += char('a' + file_of(square));
        s += char('0' + rank_of(square));
    }
    return s;
}

bool replay(Position& p, std::deque<StateInfo>& states, const char* history) {
    std::istringstream input(history);
    std::string token;
    while (input >> token) {
        MoveList<LEGAL> legal(p);
        auto found = std::find_if(legal.begin(), legal.end(), [&](Move m) { return uci(m) == token; });
        if (found == legal.end()) return false;
        p.do_move(*found, states.emplace_back());
    }
    return true;
}
} // namespace mate

// One synchronous, non-reentrant call per worker. The root is always the
// position after the puzzle player's move, so the defender moves first.
extern "C" const char* solve(const char* fen, const char* moves, int remaining, int threads, int ms) {
    using namespace mate;
    static std::once_flag init;
    std::call_once(init, [] { Attacks::init(); Position::init(); });
    static std::string output;
    constexpr auto invalid = R"({"status":"invalid","pv":[],"proof":[],"nodes":0,"ms":0})";
    if (!fen || !moves || remaining < 0 || remaining > MaxDepth || threads < 1 || threads > 32 ||
        ms < 1 || ms > 60000) return invalid;

    auto start = Clock::now();
    std::deque<StateInfo> states;
    Position p;
    if (p.set(fen, &states.emplace_back()) || !replay(p, states, moves)) return invalid;
    Scheduler scheduler(p, remaining, start + std::chrono::milliseconds(ms));
    Proof proof;
    Path pv;
    auto result = scheduler.run(threads, proof, pv);
    const char* status = result == Result::Win ? "win" : result == Result::Escape ? "loss" : "unknown";
    std::ostringstream json;
    json << "{\"status\":\"" << status << "\",\"pv\":[";
    for (size_t i = 0; i < pv.size(); ++i) json << (i ? ",\"" : "\"") << uci(pv[i]) << '"';
    json << "],\"proof\":[";
    for (size_t i = 0; i < proof.size(); ++i) {
        json << (i ? ",\"" : "\"");
        for (size_t j = 0; j < proof[i].size(); ++j)
            json << (j ? " " : "") << uci(proof[i][j]);
        json << '"';
    }
    json << "],\"nodes\":" << scheduler.visited() << ",\"workers\":" << scheduler.workers()
         << ",\"ms\":" << std::chrono::duration<double, std::milli>(Clock::now() - start).count() << '}';
    output = json.str();
    return output.c_str();
}
