// SPDX-License-Identifier: GPL-3.0-or-later
// Run inside a test Android instance against the APK's actual native bridge.
// Each input row is ID, initial FEN, submitted history, legal defenses, turns.
#include <chrono>
#include <dlfcn.h>
#include <iostream>
#include <sstream>
#include <stdexcept>
#include <string>
#include <thread>

template<class F>
F symbol(void* handle, const char* name) {
    auto address = dlsym(handle, name);
    if (!address) throw std::runtime_error(dlerror());
    return reinterpret_cast<F>(address);
}

int main(int argc, char** argv) {
    using namespace std::chrono;
    const bool lifecycle = argc == 6 && std::string(argv[5]) == "--lifecycle";
    const bool standard = argc == 6 && std::string(argv[5]) == "--standard";
    if (argc != 5 && !lifecycle && !standard) {
        std::cerr << "Expected bridge.so network.nnue threads milliseconds [--lifecycle|--standard]\n";
        return 2;
    }
    void* lib = dlopen(argv[1], RTLD_NOW | RTLD_LOCAL);
    if (!lib) throw std::runtime_error(dlerror());
    const auto create = symbol<void* (*)(const char*, int)>(lib, "lq_create");
    const auto error = symbol<const char* (*)()>(lib, "lq_error");
    const auto start = symbol<int (*)(void*, const char*, const char*, const char*, int, int, int, int)>(lib, "lq_start");
    const auto poll = symbol<const char* (*)(void*)>(lib, "lq_poll");
    const auto stop = symbol<void (*)(void*)>(lib, "lq_stop");
    const auto resize = symbol<int (*)(void*, int)>(lib, "lq_configure_threads");
    const auto destroy = symbol<void (*)(void*)>(lib, "lq_destroy");
    const int threads = std::stoi(argv[3]), ms = std::stoi(argv[4]);
    if (threads < 1 || threads > 32 || ms < 500 || ms > 4000) return 2;
    auto engine = create(argv[2], threads);
    if (!engine) throw std::runtime_error(error());
    std::string row;
    while (std::getline(std::cin, row)) {
        std::istringstream input(row);
        std::string id, fen, history, legal, limit;
        if (!std::getline(input, id, '\t') || !std::getline(input, fen, '\t')
            || !std::getline(input, history, '\t') || !std::getline(input, legal, '\t')
            || !std::getline(input, limit))
            throw std::runtime_error("Incomplete input row");
        int turns = std::stoi(limit);
        if (lifecycle) {
            // A stopped hint must not publish into a new bounded request
            // or race the resize of its pool. No second NNUE load.
            if (!resize(engine, threads == 1 ? 2 : 1)
                || !start(engine, fen.c_str(), history.c_str(), legal.c_str(), 1, 0, ms, 0))
                throw std::runtime_error("Cannot launch hint");
            stop(engine);
            if (!resize(engine, threads)) throw std::runtime_error("Resize failed");
        }
        auto begin = steady_clock::now();
        if (!start(engine, fen.c_str(), history.c_str(), legal.c_str(), 1, 0, ms, standard ? 0 : turns))
            throw std::runtime_error(error());
        for (;;) {
            std::string response = poll(engine);
            auto elapsed = duration_cast<microseconds>(steady_clock::now() - begin).count();
            auto best = response.find("\nbestmove ");
            if (best != std::string::npos) {
                std::cout << id << '\t' << elapsed << '\t' << response.substr(best + 10)
                          << '\t' << response.substr(0, response.find('\n')) << std::endl;
                break;
            }
            if (elapsed > 10000000) throw std::runtime_error("Bridge stalled at " + id);
            std::this_thread::sleep_for(milliseconds(16));
        }
    }
    destroy(engine);
    dlclose(lib);
}
