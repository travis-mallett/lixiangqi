// SPDX-License-Identifier: GPL-3.0-or-later
#pragma once

#include "search.h"
#include <deque>
#include <mutex>
#include <pthread.h>

namespace mate {

// Offline only. Give each worker a disjoint set of defenses. Playback
// already owns a worker pool, so it never creates this second pool.
class Scheduler {
    struct Branch {
        Move defense;
        Result result = Result::Unknown;
        Proof paths;
    };
    Budget budget;
    const int limit;
    const std::string root;
    Move counter = Move::none();
    std::vector<Branch> branches;
    std::atomic<size_t> next{0};
    std::atomic<uint64_t> nodes{0};
    std::atomic<int> active{0};

    void worker() {
        Position pos;
        StateInfo state;
        if (pos.set(root, &state)) {
            budget.stop = true;
            return;
        }
        ++active;
        Certificate certificate(budget);
        auto record = [&](const Position& p, Move m, int length) { certificate.record(p, m, length); };
        Puzzle::Solver solver(pos, [&](uint64_t) { return budget.expired(); }, record);
        while (!budget.expired()) {
            auto i = next++;
            if (i >= branches.size()) break;
            auto& b = branches[i];
            Puzzle::Line line;
            b.result = solver.solveDefense(b.defense, limit, line);
            if (b.result == Result::Win &&
                !certificate.exportBranch(pos, b.defense, limit, line, b.paths))
                b.result = Result::Unknown;
            if (b.result != Result::Win) budget.stop = true;
        }
        nodes += solver.visited();
    }

  public:
    Scheduler(Position& pos, int remaining, Clock::time_point deadline)
        : budget{deadline}, limit(remaining),
          root(pos.fen().substr(0, pos.fen().find(' ')) +
               (pos.side_to_move() == WHITE ? " w" : " b") + " - - 0 1") {
        const MoveList<LEGAL> defenses(pos);
        counter = Puzzle::Counterplay().escape(pos, defenses, remaining);
        for (Move defense : defenses) branches.push_back({defense});
    }

    Result run(int threads, Proof& proof, Path& pv) {
        if (branches.empty()) {
            proof.emplace_back();
            return Result::Win;
        }
        if (counter || !limit) {
            pv.push_back(counter ? counter : branches.front().defense);
            return Result::Escape;
        }
        std::vector<pthread_t> helpers;
        for (int i = 1; i < std::min<int>(threads, branches.size()); ++i) {
            pthread_t thread;
            if (pthread_create(&thread, nullptr, [](void* self) -> void* {
                    static_cast<Scheduler*>(self)->worker();
                    return nullptr;
                }, this))
                break;
            helpers.push_back(thread);
        }
        worker();
        for (auto thread : helpers) pthread_join(thread, nullptr);

        for (const auto& b : branches)
            if (b.result == Result::Escape) {
                pv.push_back(b.defense);
                return Result::Escape;
            }
        if (budget.expired() ||
            std::any_of(branches.begin(), branches.end(),
                        [](const auto& b) { return b.result != Result::Win; }))
            return Result::Unknown;
        for (auto& b : branches)
            for (auto& path : b.paths) {
                if (path.size() > pv.size()) pv = path;
                proof.push_back(std::move(path));
            }
        return Result::Win;
    }

    uint64_t visited() const { return nodes; }
    int workers() const { return active; }
};
} // namespace mate
