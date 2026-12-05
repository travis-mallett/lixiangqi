// BanqiFish. Squares are a1, b1, c1, d1, a2, ... d8 in the public diagram.
#pragma once
#include <stdint.h>

using Mask = uint32_t;
using Key = uint64_t;
constexpr int Squares = 32, Roles = 7, Empty = 14, Cover = 15, Unassigned = 2;
enum Role { General, Advisor, Elephant, Chariot, Horse, Cannon, Soldier };
constexpr int army(int piece) { return piece / Roles; }
constexpr int role(int piece) { return piece % Roles; }
constexpr Mask bit(int square) { return Mask{1} << square; }
constexpr Mask neighbors(Mask m) {
    return (m << 4) | (m >> 4) | ((m & 0x77777777u) << 1) | ((m & 0xeeeeeeeeu) >> 1);
}
inline int pop(Mask &mask) {
    int square = __builtin_ctz(mask);
    mask &= mask - 1;
    return square;
}
constexpr int absInt(int n) { return n < 0 ? -n : n; }
constexpr int distance(int a, int b) {
    return absInt(a % 4 - b % 4) + absInt(a / 4 - b / 4);
}
constexpr bool ordinary(int a, int v) {
    if (a == Cannon) return false;
    if (a == Soldier) return v == Soldier || v == General;
    return a <= v && !(a == General && v == Soldier);
}

struct Geometry {
    Mask adjacent[Squares]{}, spread[256]{};
    uint8_t beyondScreen[8][256]{};
    uint8_t separation[Squares][Squares]{};
    constexpr Geometry() {
        for (int s = 0; s < Squares; ++s) {
            for (int t = 0; t < Squares; ++t) {
                separation[s][t] = uint8_t(distance(s, t));
                if (s == t) continue;
                if (distance(s, t) == 1) adjacent[s] |= bit(t);
            }
        }
        for (int occ = 0; occ < 256; ++occ)
            for (int origin = 0; origin < 8; ++origin) {
                if (occ & (1 << origin)) spread[occ] |= bit(4 * origin);
                for (int step = -1; step <= 1; step += 2) {
                    bool screen = false;
                    for (int i = origin + step; i >= 0 && i < 8; i += step) {
                        if (screen) beyondScreen[origin][occ] |= uint8_t(1 << i);
                        if (occ & (1 << i)) {
                            if (screen) break;
                            screen = true;
                        }
                    }
                }
            }
    }
};
inline constexpr Geometry board{};

constexpr Key mix(Key x) {
    x = (x ^ (x >> 30)) * 0xbf58476d1ce4e5b9ULL;
    x = (x ^ (x >> 27)) * 0x94d049bb133111ebULL;
    return x ^ (x >> 31);
}
struct HashKeys {
    Key piece[16][Squares]{}, stock[14][6]{}, side[3]{};
    constexpr HashKeys() {
        for (int p = 0; p < 16; ++p)
            for (int s = 0; s < Squares; ++s)
                if (p != Empty) piece[p][s] = mix(1 + p * Squares + s);
        for (int p = 0; p < 14; ++p)
            for (int n = 1; n <= 5; ++n) stock[p][n] = mix(600 + 6 * p + n);
        for (int c = 0; c < 3; ++c) side[c] = mix(800 + c);
    }
};
inline constexpr HashKeys zob{};

// The two public armies fit in 28 bits, including their covered pieces.
constexpr int stockShift(int code) {
    constexpr int shift[Roles] = {0, 1, 3, 5, 7, 9, 11};
    return 14 * army(code) + shift[role(code)];
}

struct Move {
    uint8_t from, to;
    bool flip() const { return from == to; }
    bool operator==(Move m) const { return from == m.from && to == m.to; }
};

// At most one step per edge endpoint, one jump per cannon ray, and one flip per cover.
// The 4x8 board has 52 edges, at most two moving cannons and 32 covers.
struct Moves {
    Move items[96];
    int size = 0;
    void add(int f, int t) { items[size++] = {uint8_t(f), uint8_t(t)}; }
};

struct Position {
    uint8_t cell[Squares]{}, bag[14]{}, alive[2]{};
    uint8_t turn = Unassigned, quiet = 0;
    Mask pieces[2]{}, kinds[Roles]{}, covers = 0;
    Key key = 0;
    uint32_t stock = 0;

    Mask occupied() const { return pieces[0] | pieces[1] | covers; }

    // Both cannon movement and square safety use the same two line lookups.
    // Gather a file's eight bits from the four-file board into one byte.
    Mask cannonRay(int square) const {
        unsigned file = unsigned(square) % 4, row = unsigned(square) & ~3u;
        Mask occ = occupied(), column = (occ >> file) & 0x11111111u;
        column = (column | (column >> 3)) & 0x03030303u;
        column = (column | (column >> 6)) & 0x000f000fu;
        column = (column | (column >> 12)) & 255u;
        Mask vertical = board.spread[board.beyondScreen[row / 4][column]] << file;
        Mask horizontal = board.beyondScreen[file][(occ >> row) & 15] & 15u;
        return vertical | (horizontal << row);
    }
    Mask jumps(int square) const { return cannonRay(square) & occupied(); }
    Mask victims(int r, int enemy) const {
        Mask targets = pieces[enemy];
        switch (r) {
        case General: return targets & ~kinds[Soldier];
        case Advisor: return targets & ~kinds[General];
        case Elephant: return targets & ~(kinds[General] | kinds[Advisor]);
        case Chariot: return targets & (kinds[Chariot] | kinds[Horse] | kinds[Cannon] | kinds[Soldier]);
        case Horse: return targets & (kinds[Horse] | kinds[Cannon] | kinds[Soldier]);
        case Soldier: return targets & (kinds[Soldier] | kinds[General]);
        default: return targets;
        }
    }
    Mask captures(int square, int r, int enemy) const {
        return r == Cannon ? jumps(square) & pieces[enemy] : board.adjacent[square] & victims(r, enemy);
    }
    Mask contactHunters(int victim, int side) const {
        Mask contact = 0;
        switch (victim) {
        case General: contact = kinds[General] | kinds[Soldier]; break;
        case Advisor: contact = kinds[General] | kinds[Advisor]; break;
        case Elephant: contact = kinds[General] | kinds[Advisor] | kinds[Elephant]; break;
        case Chariot: contact = ~(kinds[Horse] | kinds[Cannon] | kinds[Soldier]); break;
        case Soldier: contact = ~(kinds[General] | kinds[Cannon]); break;
        default: contact = ~(kinds[Cannon] | kinds[Soldier]); break;
        }
        return pieces[side] & contact;
    }
    Mask attackers(int sq, int victim, int side) const {
        Mask guns = pieces[side] & kinds[Cannon];
        return (board.adjacent[sq] & contactHunters(victim, side)) | (guns ? jumps(sq) & guns : 0);
    }
    Mask cannonControl(int side) const {
        Mask control = 0;
        for (Mask guns = pieces[side] & kinds[Cannon]; guns;) control |= cannonRay(pop(guns));
        return control;
    }
    Moves moves(bool quietMoves, bool flips) const {
        Moves out;
        Mask mine = turn == Unassigned ? 0 : pieces[turn];
        while (mine) {
            int from = pop(mine);
            Mask dest = captures(from, role(cell[from]), turn ^ 1);
            if (quietMoves) dest |= board.adjacent[from] & ~occupied();
            while (dest) out.add(from, pop(dest));
        }
        if (flips)
            for (Mask down = covers; down;) { int sq = pop(down); out.add(sq, sq); }
        return out;
    }
    bool canCapture() const {
        for (Mask men = pieces[turn]; men;) {
            int from = pop(men);
            if (captures(from, role(cell[from]), turn ^ 1)) return true;
        }
        return false;
    }
    bool mobile() const {
        if (covers) return true;
        if (neighbors(pieces[turn]) & ~occupied()) return true;
        return canCapture();
    }
    void play(Move m, int reveal) {
        int next = turn ^ 1;
        if (m.flip()) {
            covers ^= bit(m.to);
            key ^= zob.piece[Cover][m.to] ^ zob.stock[reveal][bag[reveal]];
            --bag[reveal];
            key ^= zob.stock[reveal][bag[reveal]];
            if (turn == Unassigned) next = army(reveal) ^ 1;
            cell[m.to] = uint8_t(reveal);
            quiet = 0;
        } else {
            int attacker = cell[m.from], target = cell[m.to];
            cell[m.from] = Empty;
            pieces[turn] ^= bit(m.from);
            kinds[role(attacker)] ^= bit(m.from);
            key ^= zob.piece[attacker][m.from];
            if (target != Empty) {
                pieces[next] ^= bit(m.to);
                kinds[role(target)] ^= bit(m.to);
                key ^= zob.piece[target][m.to];
                --alive[next];
                stock -= uint32_t{1} << stockShift(target);
                quiet = 0;
            } else ++quiet;
            cell[m.to] = uint8_t(attacker);
        }
        int p = cell[m.to];
        pieces[army(p)] |= bit(m.to);
        kinds[role(p)] |= bit(m.to);
        key ^= zob.piece[p][m.to] ^ zob.side[turn] ^ zob.side[next];
        turn = uint8_t(next);
    }
};
