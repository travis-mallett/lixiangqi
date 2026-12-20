// SPDX-License-Identifier: GPL-3.0-or-later
// Audit submitted deviations against the *fully checked* distance function.
// Only children representable without dropping even a single piece qualify.
#include "DefenseCase.h"
#include "FortressBoard.h"

#include <cctype>
#include <optional>

namespace {
using namespace Stockfish;
using namespace FortressProof;
using namespace std;

// Re-orient without the production recognizer. The full FEN round trip
// rejects unsupported placements as well as additional pieces.
optional<int> remaining(const Position& p, const RankTable& ranks) {
    if (p.count<ALL_PIECES>() > 8) return nullopt;
    string layout = p.fen();
    layout.resize(layout.find(' '));
    if (p.side_to_move() == BLACK) {
        string flipped;
        for (size_t i = layout.size();;) {
            auto prev = layout.rfind('/', i - 1);
            auto first = prev == string::npos ? 0 : prev + 1;
            if (!flipped.empty()) flipped += '/';
            for (size_t j = first; j < i; ++j) {
                auto ch = static_cast<unsigned char>(layout[j]);
                flipped += char(isupper(ch) ? tolower(ch) : toupper(ch));
            }
            if (prev == string::npos) break;
            i = prev;
        }
        layout = flipped;
    }
    for (char c : layout)
        if (string("KBRPkar123456789/").find(c) == string::npos) return nullopt;
    if (count(layout.begin(), layout.end(), 'B') > 2) return nullopt;
    const string fen = layout + " w - - 0 1";
    Position candidate;
    StateInfo initial;
    if (candidate.set(fen, &initial)) throw runtime_error("invalid normalized board");
    const auto key = Board::read(candidate);
    if (key.fen() != fen) return nullopt;
    return ranks.get(key, WHITE);
}
} // namespace

int main(int argc, char** argv) {
    if (argc != 2) throw std::invalid_argument("expected distance-lookup RANKS < cases.tsv");
    FortressProof::initIndex();
    FortressProof::RankTable table(argv[1]);
    return DefenseStudy::run([&](DefenseStudy::Case& c, std::ostream& out) {
        auto& pos = c.pos;
        const MoveList<LEGAL> legal(pos);
        StateInfo state;
        out << ",\"distances\":{";
        bool comma = false;
        for (Move d : legal) {
            if (pos.count<ALL_PIECES>() - int(pos.capture(d)) > 8) continue;
            pos.do_move(d, state);
            auto value = remaining(pos, table);
            pos.undo_move(d);
            if (!value) continue;
            if (comma) out << ',';
            comma = true;
            out << '"' << DefenseStudy::uci(d) << "\":" << *value;
        }
        out << "},\"replies\":" << legal.size();
    });
}
