#pragma once
#include "position.hpp"

constexpr int SearchTableSize = 2048;
enum Bound { Exact = 1, Lower, Upper };
struct __attribute__((packed)) Entry {
    Key key;
    int16_t score;
    uint8_t depth, bound;
    Move best;
};

constexpr int8_t Unproved = 2;
struct Candidate {
    Move move;
    uint8_t original;
    int8_t outcome = Unproved;
    int score = 0, depth = 0;
    bool active = true, principal = true;
};
