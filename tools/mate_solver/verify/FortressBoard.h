// SPDX-License-Identifier: GPL-3.0-or-later
// Translate between table indices and positions for independent verification.
#pragma once

#include "FortressIndex.h"
#include "attacks.h"
#include "movegen.h"
#include "position.h"
#include <fstream>
#include <stdexcept>
#include <vector>

namespace FortressProof {
using namespace Stockfish;
using std::runtime_error;
using std::string;

struct Board {
    int ix;
    Mask b;
    static Board read(const Position& p) {
        auto piece = [&](Color c, PieceType pt) {
            auto bits = p.pieces(c, pt);
            return bits ? int(lsb(bits)) : NO;
        };
        Core core{piece(WHITE, PAWN), piece(BLACK, ADVISOR), piece(WHITE, KING),
                  piece(BLACK, KING), piece(WHITE, ROOK),    piece(BLACK, ROOK)};
        auto elephants = p.pieces(WHITE, BISHOP);
        Mask m;
        if (!elephants)
            m = 1;
        else {
            m = bmask[pop_lsb(elephants)];
            if (elephants)
                m &= bmask[pop_lsb(elephants)];
            else
                m &= LITTLE;
        }
        if (!m || (m & (m - 1)) || elephants) throw runtime_error("out of domain");
        return {core.index(), m};
    }
    uint32_t packed() const { return uint32_t(ix) * 32 + __builtin_ctz(b); }
    // Return the empty string if two pieces occupy the same square.
    string fen() const {
        auto c = Core::decode(ix);
        char board[91] = {};
        bool collision = false;
        auto put = [&](int sq, char pc) {
            if (sq == NO) return;
            if (board[sq]) collision = true;
            board[sq] = pc;
        };
        put(c.ba, 'a');
        put(c.rp, 'P');
        put(c.rk, 'K');
        put(c.bk, 'k');
        put(c.rr, 'R');
        put(c.br, 'r');
        for (int s : els)
            if (bmask[s] & b) put(s, 'B');
        if (collision) return {};
        string out;
        for (int y = 9; y >= 0; --y) {
            int blanks = 0;
            auto skip = [&] {
                if (blanks) out += char('0' + blanks);
                blanks = 0;
            };
            for (int x = 0; x < 9; ++x)
                if (board[y * 9 + x]) {
                    skip();
                    out += board[y * 9 + x];
                } else
                    ++blanks;
            skip();
            if (y) out += '/';
        }
        return out + " w - - 0 1";
    }
};
inline string uci(Move m) { return name(m.from_sq()) + name(m.to_sq()); }

class RankTable {
    std::vector<Distances> data;

  public:
    explicit RankTable(const string& path) : data(LEN) {
        std::ifstream in(path, std::ios::binary);
        for (int i = 0; i < LEN; i += GROUP)
            if (!in.read(reinterpret_cast<char*>(&data[i]), GROUP * sizeof(Distances)))
                throw runtime_error("missing or truncated rank table");
        if (in.peek() != EOF) throw runtime_error("unexpected trailing distances");
    }

    int get(Board b, Color turn) const {
        auto& row = data[b.ix];
        return (turn == WHITE ? row.red : row.black)[__builtin_ctz(b.b)];
    }

    int get(const Position& p) const { return get(Board::read(p), p.side_to_move()); }
};
} // namespace FortressProof
