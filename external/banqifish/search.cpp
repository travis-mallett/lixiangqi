#include "adjudication.hpp"
#include "reveal-policy.hpp"
#include "evaluation.hpp"
#include "utility.hpp"
#include "four-piece.hpp"
#ifdef BUILD_OPENING
constexpr bool buildOpening = true;
#else
#include "opening.inc"
constexpr bool buildOpening = false;
#endif

namespace {
constexpr int Infinity = 16000;
constexpr int FrameSize = 48;
constexpr int CrowdedRootCovers = 20;
Key path[MaxFrames + MaxDepth + 12];

int16_t value[14];
int16_t frames[MaxFrames][FrameSize];
struct Line { int from, to, score, depth; };
Line output[96];
int visited, limit, qLimit;
bool interrupted;

// Bounds are valid only for this position, draw history, remaining chance
// allowance and search ply (terminal values include distance from the root).
Entry cache[SearchTableSize], tactical[SearchTableSize];

struct ClockSalts {
    Key value[31]{};
    constexpr ClockSalts() {
        for (int quiet = 0; quiet <= 30; ++quiet)
            value[quiet] = mix(43000 + (quiet > 8 ? quiet : 0));
    }
};
constexpr ClockSalts clockSalts{};

bool readPosition(const int16_t *f, Position &p) {
    constexpr int stock[Roles] = {1, 2, 2, 2, 2, 2, 5};
    int counts[14]{};
    for (int sq = 0; sq < Squares; ++sq) {
        int code = f[sq];
        if (code < 0 || code > Cover) return false;
        p.cell[sq] = uint8_t(code);
        p.key ^= zob.piece[code][sq];
        if (code == Cover) p.covers |= bit(sq);
        if (code < Empty) {
            ++counts[code];
            p.pieces[army(code)] |= bit(sq);
            p.kinds[role(code)] |= bit(sq);
        }
    }
    int covered = 0;
    for (int code = 0; code < 14; ++code) {
        int n = f[32 + code];
        if (n < 0 || n + counts[code] > stock[role(code)]) return false;
        p.bag[code] = uint8_t(n);
        p.stock |= uint32_t(n + counts[code]) << stockShift(code);
        p.key ^= zob.stock[code][n];
        covered += n;
        p.alive[army(code)] += uint8_t(n + counts[code]);
    }
    int turn = f[46], quiet = f[47];
    if (turn < 0 || turn > Unassigned || quiet < 0 || quiet > 30 ||
        covered != __builtin_popcount(p.covers) || (turn == Unassigned) != (covered == 32))
        return false;
    p.turn = uint8_t(turn);
    p.quiet = uint8_t(quiet);
    p.key ^= zob.side[turn];
    return true;
}

RevealOrdering revealOrdering;

int priority(const Position &p, Move m, Move hint) {
    if (m == hint) return 30000;
    if (m.flip()) return 0;
    int victim = p.cell[m.to];
    if (victim != Empty) return 4000 + 6 * value[victim] - value[p.cell[m.from]];
    int kind = role(p.cell[m.from]), enemy = p.turn ^ 1;
    int pressure = 0;
    for (Mask targets = p.captures(m.to, kind, enemy); targets;) {
        int worth = value[p.cell[pop(targets)]];
        if (worth > pressure) pressure = worth;
    }
    bool escaping = p.attackers(m.from, kind, enemy);
    bool unsafe = p.attackers(m.to, kind, enemy);
    return 10 + pressure + (int(escaping) - int(unsafe)) * value[p.cell[m.from]]
              + __builtin_popcount(board.adjacent[m.to]);
}

void orderMoves(const Position &p, Moves &moves, Move hint) {
    if (moves.size < 2) return;
    int16_t ranks[96];
    for (int i = 0; i < moves.size; ++i) {
        Move move = moves.items[i];
        int rank = priority(p, move, hint), j = i;
        while (j && rank > ranks[j - 1]) {
            ranks[j] = ranks[j - 1];
            moves.items[j] = moves.items[j - 1];
            --j;
        }
        ranks[j] = int16_t(rank);
        moves.items[j] = move;
    }
}

template <typename T, typename Before>
void sort(T *items, int size, Before before) {
    for (int i = 1; i < size; ++i) {
        T item = items[i];
        int j = i;
        while (j && before(item, items[j - 1])) {
            items[j] = items[j - 1];
            --j;
        }
        items[j] = item;
    }
}

// At the selective horizon, average real public afterstates. Each occupied
// stratum contributes its entire inventory mass at its weighted median rank.
int estimateReveal(const Position &p, Move m, bool coarse) {
    Key key = p.key ^ mix(0x6b800000ULL + m.to + 32 * coarse);
    Entry &entry = cache[key & (SearchTableSize - 1)];
    if (entry.key == key && entry.bound == Exact) {
        if (visited == limit) { interrupted = true; return 0; }
        ++visited;
        return entry.score;
    }
    int sum = 0, total = 0;
    for (int side = 0; side < 2; ++side) {
        for (int group = 0; group < (coarse ? 1 : 2); ++group) {
            int weight = 0, first = side * Roles + (group ? Cannon : General);
            int end = side * Roles + (coarse || group ? Roles : Cannon);
            for (int i = first; i < end; ++i) weight += p.bag[i];
            if (!weight) continue;
            int rank = first, target = weight / 2;
            while (target >= p.bag[rank]) target -= p.bag[rank++];
            if (visited == limit) { interrupted = true; return 0; }
            ++visited;
            Position child = p;
            child.play(m, rank);
            sum -= weight * utility(child, evaluate(child));
            total += weight;
        }
    }
    int score = sum / total;
    entry = {key, int16_t(score), 0, Exact, m};
    return score;
}

int search(const Position &, History, int, int, int, int, int);

int actionValue(const Position &p, Move m, History history, int depth, int alpha, int beta,
                int ply, int chance) {
    if (!m.flip()) {
        Position child = p;
        child.play(m, 0);
        return -search(child, child.quiet ? history : history.reset(), depth - 1, -beta, -alpha, ply + 1, chance);
    }
    // A flip resets the clock and the entire reversible history. Cache the
    // value of the public action itself across reversible transpositions.
    Key key = p.key ^ mix(57000 + m.to + 32 * (ply + 32 * (qLimit + 9 * (depth + 17 * chance))));
    Entry &memo = cache[key & (SearchTableSize - 1)];
    if (memo.key == key && memo.bound &&
        (memo.bound == Exact || (memo.bound == Upper && memo.score <= alpha) ||
         (memo.bound == Lower && memo.score >= beta))) {
        if (visited == limit) { interrupted = true; return 0; }
        ++visited;
        return memo.score;
    }
    auto save = [&](int score, Bound bound) {
        memo = {key, int16_t(score), 0, uint8_t(bound), m};
        return score;
    };
    // Weighted Star1 window. Integer division truncates toward zero, so the
    // endpoints of the parent score bins differ on either side of zero.
    int sum = 0, total = __builtin_popcount(p.covers);
    int left = total;
    int lowSum = alpha * total + (alpha >= 0 ? total - 1 : 0);
    int highSum = beta * total - (beta <= 0 ? total - 1 : 0);
    // Opening colour assignment makes the two armies exact mirror outcomes.
    bool opening = p.turn == Unassigned;
    for (int code = 0; code < (opening ? Roles : 14); ++code) {
        int weight = p.bag[code] * (opening ? 2 : 1);
        if (!weight) continue;
        left -= weight;
        int lo = -Infinity, hi = Infinity;
        if (alpha > -Infinity) {
            int n = lowSum - sum - left * Win;
            lo = (n - (n < 0 ? weight - 1 : 0)) / weight;
            if (lo >= Win) return save(alpha, Upper);
            if (lo < -Win) lo = -Infinity;
        }
        if (beta < Infinity) {
            int n = highSum - sum + left * Win;
            hi = (n + (n > 0 ? weight - 1 : 0)) / weight;
            if (hi <= -Win) return save(beta, Lower);
            if (hi > Win) hi = Infinity;
        }
        Position child = p;
        child.play(m, code);
        int v = -search(child, history.reset(), depth - 1, -hi, -lo, ply + 1, chance - 1);
        if (interrupted) return 0;
        if (v <= lo) return save(alpha, Upper);
        if (v >= hi) return save(beta, Lower);
        sum += weight * v;
    }
    return save(sum / total, Exact);
}

int search(const Position &p, History h, int depth, int alpha, int beta, int ply, int chance) {
    if (visited == limit) { interrupted = true; return 0; }
    ++visited;
    int seen = p.quiet >= 2 ? h.occurrences(p.key) : 0;
    int score = terminal(p, ply, seen);
    if (score != Unknown) return score;
    score = endgame(p, ply, h.duplicate);
    if (score != Unknown) return score;
    if (p.covers && __builtin_popcount(p.covers) >= CrowdedRootCovers - 1 && depth == -qLimit) return utility(p, evaluate(p));
    bool quiescing = depth <= 0;
    int best = -Infinity, originalAlpha = alpha;
    int horizon = quiescing ? depth + qLimit : depth;
    // Restoring a quiet position needs at least four plies on this grid. With
    // unique ancestors, a new third occurrence needs a visit and a return.
    Key ancestors = !h.duplicate && depth < (seen ? 4 : 5) ? 0 : h.signature;
    int clock = p.quiet + depth <= 8 ? 0 : p.quiet;
    Key key = quiescing ? p.key ^ clockSalts.value[p.quiet] :
                         p.key ^ mix(ancestors + clock + 37 * (ply + 32 * (chance + 3 * qLimit)));
    Entry &entry = (quiescing ? tactical : cache)[key & (SearchTableSize - 1)];
    Move hint{255, 255};
    if (entry.bound && entry.key == key) {
        hint = entry.best;
        int cached = entry.score;
        if (quiescing && absInt(cached) > Win - 128) cached += cached > 0 ? -ply : ply;
        if ((entry.depth == horizon || (entry.depth == 255 && (quiescing || depth >= 2))) &&
            (entry.bound == Exact || (entry.bound == Lower && cached >= beta) ||
             (entry.bound == Upper && cached <= alpha))) return cached;
    }
    if (quiescing) {
        best = utility(p, evaluate(p));
        if (!horizon || best >= beta) {
            entry = {key, int16_t(best), uint8_t(horizon), uint8_t(!horizon ? Exact : Lower), hint};
            return best;
        }
        if (best > alpha) alpha = best;
    }
    Moves moves = p.moves(!quiescing, false);
    orderMoves(p, moves, hint);
    History next = h.append(p.key, seen);
    Move bestMove = hint;
    for (int i = 0; i < moves.size && !interrupted; ++i) {
        Move m = moves.items[i];
        int v;
        if (depth >= 3 && i >= 4 && p.quiet + depth < 30 && p.cell[m.to] == Empty) {
            v = actionValue(p, m, next, depth - 1, alpha, alpha + 1, ply, chance);
            if (v > alpha) v = actionValue(p, m, next, depth, alpha, beta, ply, chance);
        } else v = actionValue(p, m, next, depth, alpha, beta, ply, chance);
        if (v > best) { best = v; bestMove = m; }
        if (v > alpha) alpha = v;
        if (alpha >= beta) break;
    }
    if (!quiescing && p.covers && alpha < beta && !interrupted) {
        Mask down = p.covers;
        bool few = buildOpening || __builtin_popcount(down) <= 3;
        if (!few) down = bit(revealOrdering.bestSquare(p));
        while (down && alpha < beta && !interrupted) {
            int sq = pop(down);
            Move flip{uint8_t(sq), uint8_t(sq)};
            int v;
            if (few || chance > 0)
                v = actionValue(p, flip, next, few ? depth : 1, alpha, beta, ply, chance > 0 ? chance : 1);
            else
                v = estimateReveal(p, flip, depth <= 1);
            if (v > best) { best = v; bestMove = flip; }
            if (v > alpha) alpha = v;
        }
    }
    if (!interrupted) {
        int stored = best;
        if (quiescing && absInt(stored) > Win - 128) stored += stored > 0 ? ply : -ply;
        // With no ordinary reply the crowded-board reveal horizon is
        // fixed from depth two. Capture-only leaves also have a fixed value.
        bool stable = !moves.size && __builtin_popcount(p.covers) >= CrowdedRootCovers - 1 &&
                      (quiescing || (!buildOpening && depth >= 2));
        entry = {key, int16_t(stored), uint8_t(stable ? 255 : horizon),
                 uint8_t(best <= originalAlpha ? Upper : best >= beta ? Lower : Exact), bestMove};
    }
    return best;
}

// The first two bot passes examine the same root children. On a crowded
// board most have no capture: their static and quiescent scores coincide.
// Reserve one visit for every outstanding mandatory static observation.
bool seedCrowdedRoot(const Position &p, History h, Candidate *choices, int count, int captures, int16_t *tacticalScores) {
    int types = 0;
    for (int code = 0; code < 14; ++code) types += p.bag[code] != 0;
    int reserved = count + __builtin_popcount(p.covers) * (types - 1);
    int budget = limit;
    bool complete = true;
    qLimit = captures;
    for (int i = 0; i < count; ++i) {
        Move m = choices[i].move;
        int sum = 0, sumQ = 0, total = 0;
        for (int code = 0; code < (m.flip() ? 14 : 1); ++code) {
            int mass = m.flip() ? p.bag[code] : 1;
            if (!mass) continue;
            Position child = p;
            child.play(m, code);
            History next = child.quiet ? h : h.reset();
            int seen = child.quiet >= 2 ? next.occurrences(child.key) : 0;
            int v = terminal(child, 1, seen);
            --reserved;
            ++visited;
            int q = v;
            if (v == Unknown) {
                v = utility(child, evaluate(child));
                q = v;
                if (complete && child.canCapture()) {
                    limit = budget - reserved;
                    q = search(child, next, 0, -Infinity, Infinity, 1, 0);
                    complete = !interrupted;
                    interrupted = false;
                }
            }
            sum -= mass * v;
            sumQ -= mass * q;
            total += mass;
        }
        choices[i].score = sum / total;
        tacticalScores[i] = int16_t(sumQ / total);
        choices[i].depth = 1;
    }
    sort(choices, count, [](Candidate a, Candidate b) { return a.score > b.score; });
    limit = budget;
    return complete;
}

int selectExtraFlip(const Position &p, const Candidate *choices, int size) {
    int covers = __builtin_popcount(p.covers);
    const auto &w = flipWeights[covers < 12 ? 0 : covers < 20 ? 1 : 2];
    int winner = -1, best = -1000000;
    for (int i = 0; i < size; ++i) {
        if (!choices[i].move.flip() || choices[i].active) continue;
        int score = choices[i].score * w[46] / 100 + rankFlip(p, choices[i].move.to, w);
        if (score > best) { best = score; winner = i; }
    }
    return winner;
}
int openingClass(int s) {
    int f = s % 4, r = s / 4;
    return (f < 2 ? f : 3 - f) + 2 * (r < 4 ? r : 7 - r);
}
}

extern "C" {
#ifdef EXTRACT_PRIOR
int priorRedEvaluation() {
    Position p;
    if (!readPosition(frames[0], p)) return Unknown;
    int score = boardValue<false>(p);
    return p.turn == 1 ? -score : score;
}
#endif
int scoreCp(int u) { return displayScore(u); }
int16_t *input() { return &frames[0][0]; }
const Line *lines() { return output; }
int nodes() { return visited; }

static Position analysisRoot;
static History analysisHistory;
static Moves analysisMoves;
static int rootIndices[96];
static bool preparedSearch;
int *rootInput() { return rootIndices; }
int rootSolved() {
    return !analysisRoot.covers && analysisRoot.alive[0] + analysisRoot.alive[1] <= 3 && !analysisHistory.duplicate;
}
int openingLines() {
#ifndef BUILD_OPENING
    const Position &p = analysisRoot;
    int covered = __builtin_popcount(p.covers);
    if (p.quiet || covered < 31 || p.alive[0] + p.alive[1] != 32) return 0;
    int mirror = 0, offset = 0;
    if (covered == 31) {
        if (p.pieces[p.turn]) return 0;
        int s = __builtin_ctz(~p.covers);
        mirror = (s & 2 ? 3 : 0) | (s & 16 ? 28 : 0);
        offset = (openingClass(s) * Roles + role(p.cell[s])) * 32;
    }
    int depth = covered == 32 ? 3 : 2;
    for (int i = 0; i < analysisMoves.size; ++i) {
        int sq = analysisMoves.items[i].to;
        int score = covered == 32 ? firstFlip[openingClass(sq)] : replyFlip[offset + (sq ^ mirror)];
        output[i] = {sq, sq, score, depth};
    }
    sort(output, analysisMoves.size, [](Line a, Line b) { return a.score > b.score; });
    visited = 1;
    return depth;
#else
    return 0;
#endif
}
int prepareRoot(int count) {
    if (count < 1 || count > MaxFrames) return -1;
    History h{path};
    Position root;
    visited = 0;
    for (int i = 0; i < count; ++i) {
        Position p;
        if (!readPosition(frames[i], p)) return -1;
        if (i + 1 == count) root = p;
        else h = h.append(p.key, h.occurrences(p.key));
    }
    int seen = h.occurrences(root.key);
    if (terminal(root, 0, seen) != Unknown) return 0;
    h = h.append(root.key, seen);
    Moves moves = root.moves(true, true);
    analysisRoot = root;
    analysisHistory = h;
    analysisMoves = moves;
    preparedSearch = false;
    for (int i = 0; i < moves.size; ++i) output[i] = {moves.items[i].from, moves.items[i].to, 0, 0};
    return moves.size;
}
static void prepareSearch() {
    if (!preparedSearch && !rootSolved()) {
        const auto &rootMaterial = material(analysisRoot);
        for (int code = 0; code < 14; ++code) value[code] = rootMaterial.price[code];
        revealOrdering.prepareFlips(analysisRoot, value);
        for (auto &e : cache) e.bound = 0;
        for (auto &e : tactical) e.bound = 0;
    }
    preparedSearch = true;
}
int searchGroup(int count, int depth, int budget, int captures) {
    if (count < 1 || count > analysisMoves.size || depth < 1 || depth > MaxDepth ||
        budget < 1 || captures < 0 || captures > 8) return -1;
    prepareSearch();
    visited = 0;
    interrupted = false;
    limit = budget;
    qLimit = captures;
    int chance = analysisRoot.turn == Unassigned || __builtin_popcount(analysisRoot.covers) <= 3 ? 2 : 1;
    for (int i = 0; i < count; ++i) {
        int index = rootIndices[i];
        if (index < 0 || index >= analysisMoves.size) return -1;
        Move move = analysisMoves.items[index];
        int score = actionValue(analysisRoot, move, analysisHistory, depth, -Infinity, Infinity, 0, chance);
        if (interrupted) return 0;
        output[i] = {move.from, move.to, score, depth};
    }
    return count;
}

int analyse(int count, int budget, int maxDepth, int qDepth, int multiPv) {
    if (count < 1 || count > MaxFrames || budget < 1 || budget > 1000000 ||
        maxDepth < 1 || maxDepth > MaxDepth || qDepth < 0 || qDepth > 8 || multiPv < 1 || multiPv > 5) return -1;
    int ready = prepareRoot(count);
    if (ready <= 0) return ready;
    if (qDepth == 6 && maxDepth >= 3 && budget <= 27000 && openingLines()) return ready;
    prepareSearch();
    const Position &root = analysisRoot;
    const History h = analysisHistory;
    const Moves moves = analysisMoves;
    Candidate choices[96];
    for (int i = 0; i < moves.size; ++i) {
        choices[i].move = moves.items[i];
        choices[i].original = uint8_t(i);
    }
    // A static first pass costs at most 32 * 14 + 60 child visits. Every
    // legal action therefore has a score even at the smallest supported level.
    limit = budget;
    interrupted = false;
    int chance = root.turn == Unassigned || __builtin_popcount(root.covers) <= 3 ? 2 : 1;
    // Only the deep single-line bot ranks a crowded root with these two
    // passes. Restricted analysis and MultiPV complete their own horizons.
    bool crowded = !buildOpening && multiPv == 1 && maxDepth >= 12 && qDepth && budget >= 600 &&
                 root.turn != Unassigned && __builtin_popcount(root.covers) >= CrowdedRootCovers;
    int16_t tacticalScores[96];
    int unchangedIterations = 0;
    bool tacticalComplete = !crowded || seedCrowdedRoot(root, h, choices, moves.size, qDepth, tacticalScores);
    for (int pass = crowded ? 1 : 0; tacticalComplete && pass <= maxDepth && (visited < limit || (crowded && pass == 1)); ++pass) {
        int depth = pass ? pass : 1;
        qLimit = !pass ? 0 : qDepth;
        if (pass == 1 && !qDepth) continue;
        int keep = multiPv;
        if (multiPv == 1 && pass >= 2)
            keep = pass == 2 ? 8 : pass == 3 ? 5 : 3;
        int scores[96], mirrored[8], leaders[8];
        bool exact[96]{};
        for (int &v : leaders) v = -Infinity;
        for (int &v : mirrored) v = Unknown;
        for (int i = 0; i < moves.size; ++i) {
            if (!choices[i].active) continue;
            Move m = choices[i].move;
            int &mirror = mirrored[openingClass(m.to)];
            int threshold = leaders[keep - 1];
            if (crowded && pass == 1) scores[i] = tacticalScores[choices[i].original];
            else if (root.turn == Unassigned && mirror != Unknown) scores[i] = mirror;
            else {
                // A result above the last principal action is exact with an
                // open upper bound. Screened moves retain their last exact score.
                int floor = depth >= 2 ? threshold : -Infinity;
                scores[i] = actionValue(root, m, h, depth, floor, Infinity, 0, chance);
                if (interrupted) break;
                if (floor > -Infinity && scores[i] <= floor) continue;
                if (root.turn == Unassigned) mirror = scores[i];
            }
            if (interrupted) break;
            exact[i] = true;
            if (scores[i] > threshold) {
                int j = keep - 1;
                while (j && scores[i] > leaders[j - 1]) { leaders[j] = leaders[j - 1]; --j; }
                leaders[j] = scores[i];
            }
        }
        if (interrupted) {
            // A fully searched challenger can refute the previous bot choice
            // even when the remaining, lower-ranked roots never finish.
            if (multiPv == 1 && depth >= 3 && exact[0]) {
                int leader = 0;
                for (int i = 1; i < moves.size; ++i)
                    if (exact[i] && scores[i] > scores[leader]) leader = i;
                if (leader) {
                    Candidate promoted = choices[leader];
                    promoted.score = scores[leader];
                    promoted.depth = depth;
                    choices[leader] = choices[0];
                    choices[0] = promoted;
                }
            }
            break;
        }
        // Stop confirmed flip shortlists after two successive unchanged
        // iterations. Any ordinary action, bound or score change keeps
        // deepening. This is a selective bot stopping rule.
        if (crowded && pass >= 5) {
            bool same = true;
            for (int i = 0; i < moves.size && choices[i].active; ++i)
                same &= choices[i].move.flip() && exact[i] && choices[i].score == scores[i];
            unchangedIterations = same ? unchangedIterations + 1 : 0;
        }
        for (int i = 0; i < moves.size; ++i) {
            choices[i].principal = exact[i] && scores[i] >= leaders[keep - 1];
            if (!exact[i]) continue;
            choices[i].score = scores[i];
            choices[i].depth = depth;
        }
        sort(choices, moves.size, [](Candidate a, Candidate b) {
            if (a.principal != b.principal) return a.principal;
            if (a.active != b.active) return a.active;
            return a.score > b.score;
        });
        int remaining = 30 - root.quiet;
        if (pass == 1 && multiPv == 1 && !root.covers && root.alive[0] + root.alive[1] == 4 &&
            remaining <= 12 && remaining <= maxDepth && proveConversion(root, h, choices, moves.size, remaining, tactical, visited, limit))
            break;
        if (pass == 1 && root.turn != Unassigned) {
            int flips = 0;
            for (int i = 0; i < moves.size; ++i)
                if (choices[i].move.flip() && ++flips > (multiPv > 4 ? multiPv : 4)) choices[i].active = false;
            if (multiPv == 1 && flips > 4) {
                int extra = selectExtraFlip(root, choices, moves.size);
                if (extra >= 0) choices[extra].active = true;
            }
        }
        if (pass >= 2 && multiPv == 1 && root.turn != Unassigned && (root.covers || root.alive[0] + root.alive[1] > 4)) {
            int width = keep;
            for (int i = width; i < moves.size; ++i)
                choices[i].active = false;
        }
        if (unchangedIterations >= 2 || rootSolved()) break;
        if (depth >= 2 && choices[0].score >= Win - depth) break;
    }
    if (choices[0].outcome == -1) {
        int best = 0;
        for (int i = 1; i < moves.size; ++i) {
            if (choices[i].outcome == 0) { best = i; break; }
            if (!best && choices[i].outcome == Unproved) best = i;
        }
        Candidate replacement = choices[best];
        choices[best] = choices[0];
        if (replacement.outcome == 0) {
            replacement.score = 0;
            replacement.depth = 30 - root.quiet;
        }
        choices[0] = replacement;
    }
    for (int i = 0; i < moves.size; ++i) {
        auto c = choices[i];
        output[i] = {c.move.from, c.move.to, c.score, c.depth};
    }
    return moves.size;
}
}
