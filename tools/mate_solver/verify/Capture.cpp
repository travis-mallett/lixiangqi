// SPDX-License-Identifier: GPL-3.0-or-later
// Offline proposal extraction. No estimate, principal line or unverified
// candidate is authoritative. Use the separate referee on every record.
#include "DefenseCase.h"
#include "Strategy.h"
#include "engine.h"
#include "tune.h"
#include <chrono>
#include <fstream>
#include <memory>
#include <stdexcept>
#include <string>
#include <unordered_set>

using namespace Stockfish;
using Clock = std::chrono::steady_clock;
using Millis = std::chrono::duration<double, std::milli>;

struct SearchTrace {
    uint64_t budget;
    int turns;
    Clock::time_point from;
    std::ostringstream out;
    int depth = 0;
    bool signaled = false;

    bool update(const Engine::InfoFull& info) {
        if (info.nodes > budget || info.depth <= depth || !info.bound.empty()
            || info.multiPV != 1 || info.pv.empty()) return false;
        if (depth) out << ',';
        depth = info.depth;
        out << '[' << info.nodes << ',' << info.depth << ',' << info.selDepth << ','
            << info.timeMs << ',' << Millis(Clock::now() - from).count() << ',';
        int plies = 0;
        if (info.score.is<Score::Mate>()) {
            plies = info.score.get<Score::Mate>().plies;
            out << "null," << (plies > 0 ? plies + 1 : plies) / 2;
        } else out << info.score.get<Score::InternalUnits>().value << ",null";
        out << ",\"";
        int chars = 0;
        for (char c : info.pv)
            if (c != ' ') {
                out << c;
                ++chars;
            }
        out << "\"]";
        if (plies < 0 && -plies <= 2 * turns && !((-plies) & 1) && chars == -4 * plies) signaled = true;
        return signaled;
    }
};

int main(int argc, char** argv) {
    if ((argc != 5 && argc != 6) || (argc == 6 && std::string(argv[5]) != "first")) {
        std::cerr << "usage: capture NNUE cases.tsv proposals.jsonl nodes [first]\n";
        return 1;
    }
    std::ios::sync_with_stdio(false);
    Attacks::init();
    Position::init();
    std::ifstream input(argv[2]);
    if (!input || std::ifstream(argv[3])) throw std::runtime_error("Missing input or output already exists");
    std::ofstream output(argv[3]);
    if (!output) throw std::runtime_error("Cannot open output");
    const auto cap = DefenseStudy::positive(argv[4], 1000000000);
    const bool early = argc == 6;
    auto engine = std::make_unique<Engine>();
    auto& options = engine->get_options();
    Tune::init(options);
    options.add_info_listener([](const auto&) {});
    for (auto s : {std::string("name EvalFile value ") + argv[1], std::string("name Hash value 16"),
                   std::string("name Threads value 1")}) {
        std::istringstream in(s);
        options.setoption(in);
    }
    SearchTrace* trace = nullptr;
    engine->set_on_update_full([&](const auto& i) {
        if (trace && trace->update(i) && early) engine->stop();
    });
    engine->set_on_update_no_moves([](const auto&) {});
    engine->set_on_iter([](const auto&) {});
    engine->set_on_start([]() {});
    engine->set_on_bestmove([](auto, auto) {});
    engine->set_on_verify_network([](auto s) {
        if (s.find("ERROR:") != std::string_view::npos) std::cerr << s << '\n';
    });
    engine->verify_network();
    std::unordered_set<std::string> ids;
    for (std::string row; std::getline(input, row);) {
        if (!row.empty() && row.back() == '\r') row.pop_back();
        DefenseStudy::Case c(row);
        if (!ids.insert(c.id).second) throw std::runtime_error("Duplicate case " + c.id);
        engine->search_clear();
        SearchTrace current{cap, c.turns, Clock::now()};
        trace = &current;
        const auto fen = c.fen.substr(0, c.fen.find(" - ")) + " - - 0 1";
        if (engine->set_position(fen, c.moves)) throw std::runtime_error("Position rejected " + c.id);
        Search::LimitsType limits;
        limits.startTime = now();
        limits.nodes = cap + 1;
        limits.depth = 64;
        limits.puzzleTurns = c.turns;
        engine->go(limits);
        engine->wait_for_search_finished();
        trace = nullptr;
        const auto searched = Clock::now();
        std::ostringstream result;
        c.begin(result);
        result << ",\"mode\":1,\"budget\":" << cap << ",\"first\":" << (early ? "true" : "false")
               << ",\"ms\":" << Millis(searched - current.from).count() << ",\"trace\":[" << current.out.str()
               << "],\"suggestions\":" << Audit::choices.size() << ",\"signal\":" << int(current.signaled);
        Audit::Strategy().emit(c.pos, c.turns, result);
        result << ",\"replayMs\":" << Millis(Clock::now() - searched).count() << '}';
        output << result.str() << std::endl;
        if (!output) throw std::runtime_error("Output failure");
    }
    if (input.bad() || ids.empty()) throw std::runtime_error("Empty or unreadable input");
}
