// Original classical JungleFish engine. No network weights or opening book.
#include "endgame.hpp"

extern "C" {
__attribute__((import_module("env"), import_name("now"))) double now();
void *memset(void *dst, int c, __SIZE_TYPE__ size) {
  auto d = static_cast<volatile unsigned char *>(dst);
  for (__SIZE_TYPE__ i = 0; i < size; ++i)
    d[i] = static_cast<unsigned char>(c);
  return dst;
}
}

namespace {
struct Entry {
  U64 key;
  short score;
  Move move;
  signed char depth, bound, quiet;
};
extern "C" unsigned char __heap_base;
Entry *const table = reinterpret_cast<Entry *>(&__heap_base);
unsigned tableSize, tableMask;
Position pos;
// The handcrafted evaluation depends only on placement and side to move.
// Keep it across depths and games without evicting deep search bounds.
U64 evalKeys[4096];
short evalValues[4096];
constexpr int EvalBias = 16000; // Reserve zero for an unfilled slot.
int staticEvaluation() {
  unsigned i = unsigned(pos.hash >> 32) & 4095;
  if (evalValues[i] && evalKeys[i] == pos.hash) return evalValues[i] - EvalBias;
  int score = pos.evaluate();
  evalKeys[i] = pos.hash;
  evalValues[i] = static_cast<short>(score + EvalBias);
  return score;
}
int buffer[256], stats[MaxPly + 5], historyScore[2][64][64];
Move killer[MaxPly][2], pv[MaxPly][MaxPly];
int pvLength[MaxPly], historyLength;
U64 visited, limit;
U64 past[1024], path[MaxPly];
double deadline;
bool aborted, solvedEndgame;

// Most search nodes cannot be a third occurrence. A bucket count cheaply
// excludes them; hash collisions are always resolved by the exact path scan.
unsigned char seen[4096];
unsigned doubledBuckets;
unsigned char &bucket(U64 hash) { return seen[hash & 4095]; }
void remember(unsigned char &count) { if (++count == 2) ++doubledBuckets; }
void forget(unsigned char &count) { if (count-- == 2) --doubledBuckets; }
struct Ancestor {
  unsigned char &count;
  explicit Ancestor(int ply) : count(bucket(pos.hash)) {
    path[ply] = pos.hash;
    remember(count);
  }
  ~Ancestor() { forget(count); }
};
void forgetHistory() {
  while (historyLength) forget(bucket(past[--historyLength]));
}

bool repeated(int ply) {
  if (pos.quiet < 8 || bucket(pos.hash) < 2) return false;
  int count = 1, remaining = pos.quiet;
  for (int i = ply - 1; i >= 0 && remaining > 0; --i, --remaining)
    if (path[i] == pos.hash && ++count == 3)
      return true;
  for (int i = historyLength - 1; i >= 0 && remaining > 0; --i, --remaining)
    if (past[i] == pos.hash && ++count == 3)
      return true;
  return false;
}
// On a forced win the table distance strictly decreases on every ply. A
// previously visited position can only create a threefold on that proof if
// it has already occurred twice since the last capture.
bool duplicateHistory(int ply) {
  int start = historyLength + ply - pos.quiet;
  if (start < 0) start = 0; // FEN can supply a clock without a move history.
  auto at = [](int i) { return i < historyLength ? past[i] : path[i - historyLength]; };
  for (int i = start; i < historyLength + ply; ++i)
    for (int j = i + 4; j < historyLength + ply; j += 2)
      if (at(i) == at(j)) return true;
  return false;
}

void tableLine(int outcome, int ply) {
  if (absolute(outcome) <= 1 || ply >= MaxPly - 2) return;
  Move list[32];
  int n = pos.moves(list);
  for (int i = 0; i < n; ++i) {
    Move move = list[i];
    int victim = pos.board[target(move)], quiet = pos.quiet;
    bool wins = victim || target(move) == enemyDen(pos.side);
    pos.make(move);
    int child = wins ? -1 : endgame::outcome(pos);
    bool optimal = outcome > 0 ? child == 1 - outcome : child == -1 - outcome;
    if (optimal) {
      pvLength[ply + 1] = 0;
      if (!wins) tableLine(child, ply + 1);
      pv[ply][0] = move;
      for (int j = 0; j < pvLength[ply + 1]; ++j) pv[ply][1+j] = pv[ply + 1][j];
      pvLength[ply] = pvLength[ply + 1] + 1;
    }
    pos.unmake(move, victim, quiet);
    if (optimal) return;
  }
}
int tableScore(int score, int ply) {
  return score > Mate - MaxPly    ? score + ply
         : score < -Mate + MaxPly ? score - ply
                                  : score;
}
int ordering(Move m, Move best, int ply) {
  int f = source(m), t = target(m), a = absolute(pos.board[f]),
      v = absolute(pos.board[t]);
  if (t == enemyDen(pos.side))
    return 1000000;
  if (m == best)
    return 500000;
  if (v)
    return 50000 + 16 * value[v] - value[a];
  if (m == killer[ply][0] || m == killer[ply][1])
    return 25000;
  int si = sideIndex(pos.side);
  return historyScore[si][f][t] + pst[si][a][t] - pst[si][a][f];
}
void promote(Move *list, int *order, int i, int n) {
  int best = i;
  for (int j = i + 1; j < n; ++j)
    if (order[j] > order[best])
      best = j;
  Move m = list[i];
  list[i] = list[best];
  list[best] = m;
  int k = order[i];
  order[i] = order[best];
  order[best] = k;
}

int search(int depth, int alpha, int beta, int ply, bool principal, bool allowPass = true) {
  pvLength[ply] = 0;
  ++visited;
  if (visited >= limit || ((visited & 511) == 0 && deadline && now() >= deadline)) {
    aborted = true;
    return 0;
  }
  if (!pos.alive[sideIndex(pos.side)] ||
      pos.board[enemyDen(-pos.side)] * (-pos.side) > 0)
    return -Mate + ply;
  bool threat = pos.threatens(-pos.side);
  if (pos.quiet >= 100 || repeated(ply)) {
    return pos.hasMove() ? 0 : -Mate + ply;
  }
  if (pos.threatens(pos.side)) {
    int goal = enemyDen(pos.side);
    for (int f : Steps) {
      int q = goal + f;
      if (q >= 0 && q < Squares && pos.board[q] * pos.side > 0) {
        pv[ply][0] = pack(q, goal);
        pvLength[ply] = 1;
        return Mate - ply - 1;
      }
    }
  }
  if (pos.alive[0] == 1 && pos.alive[1] == 1) {
    int outcome = endgame::outcome(pos), distance = absolute(outcome) - 1;
    if (!outcome || pos.quiet + distance > 100) return 0;
    if (!duplicateHistory(ply)) {
      if (principal) tableLine(outcome, ply);
      return (outcome > 0 ? 1 : -1) * (Mate - ply - distance);
    }
    solvedEndgame = false;
  }
  if (ply >= MaxPly - 2)
    return staticEvaluation();
  if (alpha < -Mate + ply) alpha = -Mate + ply;
  if (beta > Mate - ply - 1) beta = Mate - ply - 1;
  if (alpha >= beta) return alpha;
  const U64 key = pos.hash;
  unsigned index = tableMask ? unsigned(key) & tableMask : unsigned(((key >> 32) * tableSize) >> 32);
  auto &entry = table[index];
  Move hashMove = 0;
  if (entry.key == key) {
    hashMove = entry.move;
    // Quiet-clock differences matter only if this search could reach a draw.
    // A quiescent den threat can add one quiet ply before a forced capture.
    bool sameClock = pos.quiet == entry.quiet ||
                     (pos.quiet + entry.depth + 2 < 100 && entry.quiet + entry.depth + 2 < 100);
    bool coversDepth = depth > 0 ? entry.depth >= depth : entry.depth == 0;
    if (!principal && sameClock && pos.alive[0] + pos.alive[1] > 2 && coversDepth) {
      int score = tableScore(entry.score, -ply);
      if (entry.bound == 0 || (entry.bound == 1 && score >= beta) ||
          (entry.bound == -1 && score <= alpha))
        return score;
    }
  }
  bool quietSearch = depth <= 0;
  int best = -Infinity, startAlpha = alpha;
  // Test a pass only in a populated middlegame with both den approaches
  // clear. A pass is unreliable in sparse opposition or a forced den race.
  if (allowPass && !principal && depth >= 4 && pos.quiet + depth < 85 &&
      absolute(beta) < Mate - MaxPly && pos.alive[0] >= 4 && pos.alive[1] >= 4 &&
      !(pos.occupied[0] & denZone[1]) && !(pos.occupied[1] & denZone[0]) &&
      staticEvaluation() >= beta && pos.hasMove()) {
    int reducedDepth = depth - 3 - depth / 4, quiet = pos.quiet;
    pos.side = -pos.side;
    pos.hash ^= turnKey;
    pos.quiet = 0; // Exclude real-game ancestors from the hypothetical branch.
    int passed = -search(reducedDepth, -beta, 1 - beta, ply + 1, false, false);
    pos.quiet = quiet;
    pos.hash ^= turnKey;
    pos.side = -pos.side;
    if (aborted) return 0;
    if (passed >= beta &&
        (depth < 8 || search(reducedDepth, beta - 1, beta, ply, false, false) >= beta))
      return beta;
  }
  if (!principal && !quietSearch && depth <= 4 && !threat && pos.quiet < 90 &&
      absolute(beta) < Mate - MaxPly && pos.alive[0] >= 3 && pos.alive[1] >= 3) {
    int staticScore = staticEvaluation();
    if (staticScore >= beta + 110 * depth && pos.hasMove())
      return staticScore;
  }
  if (quietSearch && !threat) {
    best = staticEvaluation();
    if (best >= beta) {
      return pos.hasMove() ? best : -Mate + ply;
    }
    if (best > alpha)
      alpha = best;
  }
  Move list[32];
  int order[32];
  bool forcedDefense = threat && pos.quiet < 99 && (pos.quiet < 7 || !doubledBuckets);
  int n = forcedDefense ? pos.denReplies(list) : pos.moves(list, quietSearch && !threat);
  if (n == 0) {
    if (forcedDefense && pos.hasMove()) return -Mate + ply + 2;
    if (!quietSearch || threat || !pos.hasMove())
      return -Mate + ply;
    return best;
  }
  Ancestor here(ply);
  for (int i = 0; i < n; ++i)
    order[i] = ordering(list[i], hashMove, ply);
  Move bestMove = 0;
  int explored = 0;
  // A scout that already found a legal continuation can omit low-ranked
  // quiets at its shallow frontier. Always examine captures and den races.
  int quietQuota = !principal && !threat && depth >= 1 && depth <= 3 &&
                   pos.quiet < 90 && absolute(alpha) < Mate - MaxPly
                     ? 2 + depth * depth : 32;
  for (int i = 0; i < n; ++i) {
    promote(list, order, i, n);
    Move m = list[i];
    int t = target(m), oldQuiet = pos.quiet, v = pos.board[t];
    if (explored >= quietQuota && !v && order[i] < 25000 &&
        openRoute[sideIndex(pos.side)][absolute(pos.board[source(m)])][0][t] > 2 &&
        distance(t, enemyDen(-pos.side)) > 2 &&
        distance(source(m), enemyDen(-pos.side)) > 2)
      continue;
    pos.make(m);
    // With a live invader the opponent wins in one, unless this move
    // already ended the game by drawing on the clock or by repetition.
    if (threat && !forcedDefense && pos.threatens(pos.side) && pos.quiet < 100 && !repeated(ply + 1)) {
      pos.unmake(m, v, oldQuiet);
      continue;
    }
    int score;
    if (!explored)
      score = -search(depth - 1, -beta, -alpha, ply + 1, principal);
    else {
      int reduce = depth >= 3 && explored >= 3 && !v && !threat &&
                           !pos.threatens(-pos.side)
                       ? (1 + (depth >= 5 && explored >= 5) + (depth >= 8 && explored >= 9) + (!principal && depth >= 6))
                       : 0;
      score = -search(depth - 1 - reduce, -alpha - 1, -alpha, ply + 1, false);
      if (reduce && score > alpha && !aborted)
        score = -search(depth - 1, -alpha - 1, -alpha, ply + 1, false);
      if (score > alpha && score < beta && !aborted)
        score = -search(depth - 1, -beta, -alpha, ply + 1, principal);
    }
    pos.unmake(m, v, oldQuiet);
    if (aborted)
      return 0;
    ++explored;
    if (score > best) {
      best = score;
      bestMove = m;
    }
    if (score > alpha) {
      alpha = score;
      pv[ply][0] = m;
      for (int j = 0; j < pvLength[ply + 1]; ++j)
        pv[ply][j + 1] = pv[ply + 1][j];
      pvLength[ply] = pvLength[ply + 1] + 1;
    }
    if (alpha >= beta) {
      if (!v && depth > 0) {
        if (killer[ply][0] != m) {
          killer[ply][1] = killer[ply][0];
          killer[ply][0] = m;
        }
        auto &h = historyScore[sideIndex(pos.side)][source(m)][t];
        h += depth * depth - (h * depth * depth) / 8192;
      }
      break;
    }
  }
  if (!explored)
    return -Mate + ply + 2;
  // Quiescence results are bounds on the tactical search only. Keep a deep
  // entry on collision and never use a tactical bound for positive depth.
  bool replace = quietSearch ? !entry.depth : entry.key != key || entry.depth <= depth || principal;
  if (replace)
    entry = {key, static_cast<short>(tableScore(best, ply)), bestMove,
             static_cast<signed char>(quietSearch ? 0 : depth),
             static_cast<signed char>(best >= beta         ? 1
                                      : best <= startAlpha ? -1
                                                           : 0), static_cast<signed char>(pos.quiet)};
  return best;
}
bool gameOver(int ply) {
  return pos.board[enemyDen(-pos.side)] || pos.quiet >= 100 || repeated(ply);
}
// Validation borrows the search path so repetition includes the real game
// history. Every speculative move is undone, even when a suffix is illegal.
bool validateSuffix(int ply, int count) {
  if (ply == count) return true;
  if (gameOver(ply)) return false;
  Move moves[32];
  int n = pos.moves(moves);
  int supplied = buffer[ply];
  for (int i = 0; i < n; ++i) {
    if (moves[i] != supplied) continue;
    int quiet = pos.quiet, victim = pos.board[target(supplied)];
    Ancestor here(ply);
    pos.make(moves[i]);
    bool ok = validateSuffix(ply + 1, count);
    pos.unmake(moves[i], victim, quiet);
    return ok;
  }
  return false;
}
} // namespace

extern "C" {
int *input() { return buffer; }
int *output() { return stats; }
int setup(int side, int quiet) {
  prepareGeometry();
  pos.clear();
  forgetHistory();
  if ((side != 1 && side != -1) || quiet < 0 || quiet > 100)
    return 0;
  for (int q = 0; q < Squares; ++q) {
    int p = buffer[q];
    if (!p)
      continue;
    if (p < -8 || p > 8 || pos.square[p + 8] >= 0 ||
        (pond(q) && absolute(p) != Rat) || q == enemyDen(p > 0 ? -1 : 1))
      return 0;
    pos.place(q, p);
  }
  pos.quiet = quiet;
  pos.side = side;
  if (side < 0)
    pos.hash ^= turnKey;
  return 1;
}
int resizeHash(int mb) {
  if (mb < 1 || mb > 256) return 0;
  unsigned bytes = unsigned(mb) << 20;
  unsigned pages = (reinterpret_cast<unsigned>(table) + bytes + 65535) >> 16;
  unsigned have = __builtin_wasm_memory_size(0);
  if (pages > have && __builtin_wasm_memory_grow(0, pages - have) == __SIZE_MAX__) return 0;
  tableSize = bytes / sizeof(Entry);
  tableMask = (tableSize & (tableSize - 1)) ? 0 : tableSize - 1;
  return 1;
}
void reset() {
  memset(table, 0, tableSize * sizeof(Entry));
  memset(historyScore, 0, sizeof(historyScore));
  memset(killer, 0, sizeof(killer));
}
int legal() {
  if (gameOver(0)) return 0;
  Move m[32];
  int n = pos.moves(m);
  for (int i = 0; i < n; ++i)
    buffer[i] = m[i];
  return n;
}
int validLine(int count) {
  return count >= 0 && count <= MaxPly && validateSuffix(0, count);
}
int play(int m) {
  int n = legal();
  for (int i = 0; i < n; ++i)
    if (buffer[i] == m) {
      if (pos.board[target(m)]) forgetHistory();
      else {
        past[historyLength++] = pos.hash;
        remember(bucket(pos.hash));
      }
      pos.make(m);
      return 1;
    }
  return 0;
}
// One completed iteration per call. The host can cancel between depths or
// impose a wall-clock deadline.
int iteration(int depth, double nodes, double ms, int count, int preferred, int alpha, int beta) {
  if (depth < 1 || depth > MaxPly / 2 || count < 1 || count > 32)
    return 0;
  Move list[32];
  int order[32];
  for (int i = 0; i < count; ++i) {
    list[i] = static_cast<Move>(buffer[i]);
    order[i] = ordering(list[i], preferred, 0);
  }
  visited = 0;
  aborted = false;
  limit = nodes > 0 ? static_cast<U64>(nodes) : ~0ULL;
  deadline = ms > 0 ? now() + ms : 0;
  solvedEndgame = pos.alive[0] == 1 && pos.alive[1] == 1;
  int best = -Infinity;
  Ancestor root(0);
  pvLength[0] = 0;
  for (int i = 0; i < count; ++i) {
    promote(list, order, i, count);
    Move m = list[i];
    int t = target(m), v = pos.board[t], quiet = pos.quiet;
    pos.make(m);
    int score = i ? -search(depth - 1, -alpha - 1, -alpha, 1, false)
                  : -search(depth - 1, -beta, -alpha, 1, true);
    if (i && score > alpha && score < beta && !aborted)
      score = -search(depth - 1, -beta, -alpha, 1, true);
    pos.unmake(m, v, quiet);
    if (aborted)
      break;
    if (score > best) {
      best = score;
      stats[3] = m;
      pvLength[0] = 1 + pvLength[1];
      for (int j = 0; j < pvLength[1]; ++j)
        stats[4 + j] = pv[1][j];
    }
    if (best > alpha) alpha = best;
    if (alpha >= beta || best == Mate - 1)
      break;
  }
  stats[MaxPly + 3] = solvedEndgame && !aborted;
  stats[MaxPly + 4] = static_cast<int>(visited >> 32);
  stats[0] = static_cast<int>(visited);
  stats[1] = best;
  stats[2] = pvLength[0];
  return !aborted;
}
}
