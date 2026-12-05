// JNI adapter to the Fairy-Stockfish rules used by PyChess (pyffish 0.0.91).
#include <jni.h>
#include <sstream>
#include "piece.h"
#include "thread.h"
#include "uci.h"
#include "apiutil.h"

using namespace Stockfish;

namespace {
const Variant* rules() {
    static const Variant* variant = [] {
        pieceMap.init();
        variants.init();
        UCI::init(Options);
        Bitboards::init();
        Position::init();
        const Variant* v = variants.at("janggi");
        UCI::init_variant(v);
        Threads.set(1);
        return v;
    }();
    return variant;
}

std::string input(JNIEnv* env, jstring value) {
    const char* chars = env->GetStringUTFChars(value, nullptr);
    if (!chars) throw std::bad_alloc();
    std::string result(chars);
    env->ReleaseStringUTFChars(value, chars);
    return result;
}

// Return one tab-delimited row per requested snapshot. The Scala adapter maps
// first/second player to the site's existing two-seat storage contract.
bool snapshot(std::ostream& out, Position& pos, const std::string& san, bool capture) {
    MoveList<LEGAL> legal(pos);
    Value score = VALUE_ZERO;
    const char* reason = "";
    bool whiteInsufficient = has_insufficient_material(WHITE, pos);
    bool blackInsufficient = has_insufficient_material(BLACK, pos);
    if (pos.is_immediate_game_end(score)) reason = "janggi-points";
    else if (!legal.size()) {
        reason = pos.checkers() ? "checkmate" : "stalemate";
        score = pos.checkers() ? pos.checkmate_value() : pos.stalemate_value();
    } else if (whiteInsufficient && blackInsufficient) reason = "insufficientMaterial";
    else if (pos.is_optional_game_end(score, 0, 0)) reason = "adjudication";

    out << pos.fen() << '\t' << bool(checked(pos)) << '\t' << whiteInsufficient << '\t'
        << blackInsufficient << '\t' << reason << '\t' << int(score) << '\t' << san
        << '\t' << capture << '\t';
    if (!*reason)
        for (auto m : legal) out << UCI::move(pos, m) << ' ';
    out << '\n';
    return *reason;
}
}

extern "C" JNIEXPORT jstring JNICALL
Java_lila_xiangqi_JanggiNative_evaluate(JNIEnv* env, jobject, jstring fen, jstring moves, jboolean timeline, jboolean labels) {
    try {
        const auto* variant = rules();
        auto initial = input(env, fen);
        if (FEN::validate_fen(initial, variant) != FEN::FEN_OK)
            throw std::invalid_argument("Invalid Janggi position");
        std::deque<StateInfo> states(1);
        Position pos;
        pos.set(variant, initial, false, &states.back(), Threads.main());
        std::istringstream history(input(env, moves));
        std::ostringstream out;
        if (labels) {
            for (auto m : MoveList<LEGAL>(pos))
                out << UCI::move(pos, m) << '\t' << SAN::move_to_san(pos, m, NOTATION_JANGGI) << '\n';
            return env->NewStringUTF(out.str().c_str());
        }
        std::string token, san;
        bool capture = false;
        bool ended = timeline && snapshot(out, pos, "", false);
        while (history >> token) {
            Move m = UCI::to_move(pos, token);
            if (ended || m == MOVE_NONE) throw std::invalid_argument("Illegal Janggi move: " + token);
            san = SAN::move_to_san(pos, m, NOTATION_JANGGI);
            capture = !is_pass(m) && pos.capture(m);
            states.emplace_back();
            pos.do_move(m, states.back());
            if (timeline) ended = snapshot(out, pos, san, capture);
        }
        if (!timeline) snapshot(out, pos, san, capture);
        return env->NewStringUTF(out.str().c_str());
    } catch (const std::exception& e) {
        env->ThrowNew(env->FindClass("java/lang/IllegalArgumentException"), e.what());
        return nullptr;
    }
}
