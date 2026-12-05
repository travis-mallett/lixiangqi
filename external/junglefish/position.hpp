// JungleFish · LiXiangQi. Square 0 is a1. Positive pieces are Red.
#pragma once
using U64 = unsigned long long;
using Move = unsigned short;
constexpr int Squares = 63, Mate = 30000, Infinity = 31000, MaxPly = 80;
enum Animal { Rat = 1, Cat, Dog, Wolf, Leopard, Tiger, Lion, Elephant };
inline int absolute(int n) { return n < 0 ? -n : n; }
inline int sideIndex(int side) { return side < 0; }
inline int enemyDen(int side) { return side > 0 ? 59 : 3; }
inline int distance(int a, int b) {
  return absolute(a % 7 - b % 7) + absolute(a / 7 - b / 7);
}
inline Move pack(int from, int to) { return Move(from * 64 + to); }
inline int source(Move m) { return m >> 6; }
inline int target(Move m) { return m & 63; }
inline bool pond(int q) {
  return q / 7 >= 3 && q / 7 <= 5 &&
         (q % 7 == 1 || q % 7 == 2 || q % 7 == 4 || q % 7 == 5);
}

static U64 keys[17][Squares], turnKey;
static U64 destinations[2][9][Squares], blockedLeap[Squares + 1][Squares];
static U64 ponds, traps[2], denZone[2];
constexpr U64 BoardMask = (1ULL << Squares) - 1;
constexpr U64 FileA = BoardMask / 127, FileG = FileA << 6;
inline U64 bit(int q) { return 1ULL << q; }
inline int first(U64 mask) { return __builtin_ctzll(mask); }
static int pst[2][9][Squares];
// For each set of covered den entrances, distance (in moves) to the den
// through one of the other entrances. Three independent gates fit in 3 bits.
static unsigned char openRoute[2][9][8][Squares];
static U64 gateGuards[2][3];
constexpr int Sides[] = {1, -1}, Steps[] = {-7, 7, -1, 1};
static constexpr int value[] = {0, 288, 212, 249, 284, 335, 513, 640, 555};

static U64 randomKey(U64 &s) {
  s ^= s >> 12;
  s ^= s << 25;
  s ^= s >> 27;
  return s * 2685821657736338717ULL;
}

// Reverse breadth-first searches give exact empty-board distances via each
// gate. An attacking route cannot pass through the den to reach another gate.
static void prepareRoutes(int side, int animal) {
  int si = sideIndex(side), goal = enemyDen(side);
  int gates[] = {goal - 1, goal + 1, goal - side * 7};
  U64 incoming[Squares]{};
  for (int q = 0; q < Squares; ++q)
    if (q != goal)
      for (U64 edges = destinations[si][animal][q]; edges; edges &= edges - 1)
        incoming[first(edges)] |= bit(q);

  unsigned char via[3][Squares];
  for (int g = 0; g < 3; ++g) {
    auto &d = via[g];
    for (auto &distance : d) distance = 32;
    int queue[Squares], tail = 1;
    queue[0] = gates[g];
    d[gates[g]] = 1;
    for (int head = 0; head < tail; ++head) {
      int q = queue[head];
      for (U64 edges = incoming[q]; edges; edges &= edges - 1) {
        int prev = first(edges);
        if (d[prev] != 32) continue;
        d[prev] = d[q] + 1;
        queue[tail++] = prev;
      }
    }
  }
  for (int mask = 0; mask < 8; ++mask)
    for (int q = 0; q < Squares; ++q) {
      int best = q == goal ? 0 : 32;
      for (int g = 0; g < 3; ++g)
        if (!(mask & (1 << g)) && via[g][q] < best) best = via[g][q];
      openRoute[si][animal][mask][q] = best;
    }
}

static void prepareGeometry() {
  if (turnKey)
    return;
  U64 seed = 0x7dc39f2478a351b9ULL;
  turnKey = randomKey(seed);
  for (auto &row : keys)
    for (auto &key : row)
      key = randomKey(seed);
  for (int q = 0; q < Squares; ++q) {
    if (pond(q)) ponds |= bit(q);
    for (int s : Sides) {
      if (distance(q, enemyDen(-s)) == 1) traps[sideIndex(s)] |= bit(q);
      if (distance(q, enemyDen(-s)) <= 2) denZone[sideIndex(s)] |= bit(q);
    }
  }
  for (int s : Sides) {
    int home = enemyDen(-s), gates[] = {home - 1, home + 1, home + s * 7};
    for (int i = 0; i < 3; ++i)
      for (int q = 0; q < Squares; ++q)
        if (distance(q, gates[i]) == 1 && !pond(q)) gateGuards[sideIndex(s)][i] |= bit(q);
  }
  for (int s : Sides)
    for (int a = Rat; a <= Elephant; ++a) {
      int si = sideIndex(s);
      for (int q = 0; q < Squares; ++q) {
        if (pond(q) && a != Rat)
          continue;
        for (int delta : Steps) {
          int to = q + delta;
          U64 path = 0;
          if (to < 0 || to >= Squares || distance(q, to) != 1)
            continue;
          if (pond(to) && a != Rat) {
            if (a != Tiger && a != Lion)
              continue;
            while (pond(to)) {
              path |= 1ULL << to;
              to += delta;
            }
          }
          if (to == enemyDen(-s))
            continue;
          destinations[si][a][q] |= bit(to);
          for (; path; path &= path - 1)
            blockedLeap[first(path) + 1][q] |= bit(to);
        }
      }
      prepareRoutes(s, a);
      const auto &d = openRoute[si][a][0];
      for (int q = 0; q < Squares; ++q) {
        int advance = s > 0 ? q / 7 : 8 - q / 7;
        int bonus = (10 - d[q]) * 8 + advance * 4 - absolute(3 - q % 7) * 2;
        if (d[q] <= 3)
          bonus += (4 - d[q]) * (4 - d[q]) * 11;
        if (a == Rat && pond(q))
          bonus += 12;
        pst[si][a][q] = value[a] + bonus;
      }

    }
}

struct Position {
  signed char board[Squares]{}, square[17]{};
  int side = 1, quiet = 0, balance = 0, alive[2]{};
  U64 hash = 0, occupied[2]{};
  void clear() {
    for (auto &p : board)
      p = 0;
    for (auto &q : square)
      q = -1;
    alive[0] = alive[1] = 0;
    side = 1;
    quiet = balance = 0;
    hash = occupied[0] = occupied[1] = 0;
  }
  void place(int q, int p) {
    ++alive[sideIndex(p)];
    board[q] = static_cast<signed char>(p);
    square[p + 8] = static_cast<signed char>(q);
    hash ^= keys[p + 8][q];
    balance += (p > 0 ? 1 : -1) * pst[sideIndex(p)][absolute(p)][q];
    occupied[sideIndex(p)] |= bit(q);
  }
  void remove(int q, int p) {
    --alive[sideIndex(p)];
    board[q] = 0;
    square[p + 8] = -1;
    hash ^= keys[p + 8][q];
    balance -= (p > 0 ? 1 : -1) * pst[sideIndex(p)][absolute(p)][q];
    occupied[sideIndex(p)] &= ~bit(q);
  }
  void relocate(int from, int to, int piece) {
    int si = sideIndex(piece), a = absolute(piece);
    board[from] = 0;
    board[to] = static_cast<signed char>(piece);
    square[piece + 8] = static_cast<signed char>(to);
    occupied[si] ^= bit(from) | bit(to);
    hash ^= keys[piece + 8][from] ^ keys[piece + 8][to] ^ turnKey;
    int delta = pst[si][a][to] - pst[si][a][from];
    balance += piece > 0 ? delta : -delta;
    side = -side;
  }
  void make(Move m) {
    int f = source(m), t = target(m), p = board[f], v = board[t];
    if (v)
      remove(t, v);
    relocate(f, t, p);
    quiet = v ? 0 : quiet + 1;
  }
  void unmake(Move m, int victim, int oldQuiet) {
    int f = source(m), t = target(m), p = board[t];
    relocate(t, f, p);
    if (victim)
      place(t, victim);
    quiet = oldQuiet;
  }
  int moves(Move *out, bool tactical = false, bool firstOnly = false) const {
    int count = 0, si = sideIndex(side);
    U64 enemy = occupied[1-si], candidates = ~occupied[si];
    // An uncontested move onto an enemy trap forces den entry next turn.
    if (tactical) candidates &= enemy | traps[1-si] | bit(enemyDen(side));
    for (int a = Rat; a <= Elephant; ++a) {
      int f = square[8 + side * a];
      if (f < 0) continue;
      U64 targets = destinations[si][a][f] & candidates;
      if (a == Tiger || a == Lion)
        targets &= ~(blockedLeap[square[8+Rat]+1][f] | blockedLeap[square[8-Rat]+1][f]);
      if (firstOnly && (targets & ~enemy)) return 1;
      for (; targets; targets &= targets - 1) {
        int t = first(targets), v = -board[t] * side;
        if (v) {
          if (bool(ponds & bit(f)) != bool(ponds & bit(t))) continue;
          if (!(traps[si] & bit(t)) && ((traps[1-si] & bit(f)) ||
              (a == Elephant && v == Rat) || (v > a && !(a == Rat && v == Elephant))))
            continue;
        }
        if (firstOnly) return 1;
        out[count++] = pack(f, t);
      }
    }
    return count;
  }
  bool threatens(int s) const {
    return occupied[sideIndex(s)] & traps[sideIndex(-s)];
  }
  int denReplies(Move *out) const {
    int si = sideIndex(side), home = enemyDen(-side);
    U64 invaders = occupied[1-si] & traps[si];
    if (invaders & (invaders - 1)) return 0;
    int target = first(invaders);
    int gate = target == home - 1 ? 0 : target == home + 1 ? 1 : 2;
    // All squares next to a home trap are dry. Any defending rank can
    // capture a trapped invader and no river jump can land on a trap.
    U64 replies = occupied[si] & gateGuards[si][gate];
    int n = 0;
    for (; replies; replies &= replies - 1) out[n++] = pack(first(replies), target);
    return n;
  }
  bool hasMove() const {
    const U64 pieces = occupied[sideIndex(side)];
    const U64 adjacent = (pieces << 7) | (pieces >> 7) |
                         ((pieces & ~FileG) << 1) | ((pieces & ~FileA) >> 1);
    // Any animal can step onto empty land, including a rat leaving a pond.
    if (adjacent & BoardMask & ~(ponds | occupied[0] | occupied[1] | bit(enemyDen(-side))))
      return true;
    return moves(nullptr, false, true);
  }
  int evaluate() const {
    int total = balance;
    for (int s : Sides) {
      int si = sideIndex(s), nearest = 16, next = 16;
      int opposing = 1 - si;
      const U64 defenders = occupied[opposing];
      const int coverage = bool(defenders & gateGuards[opposing][0]) |
                           (bool(defenders & gateGuards[opposing][1]) << 1) |
                           (bool(defenders & gateGuards[opposing][2]) << 2);
      int openDistance = 32;
      int opposingElephant = square[8 - s * Elephant],
          ownRat = square[8 + s * Rat];
      if (opposingElephant >= 0 && ownRat >= 0)
        total += s * (20 - 3 * distance(opposingElephant, ownRat));
      for (int a = Rat; a <= Elephant; ++a) {
        int q = square[8 + s * a];
        if (q < 0)
          continue;
        int d = openRoute[si][a][0][q];
        if (d < nearest) {
          next = nearest;
          nearest = d;
        } else if (d < next)
          next = d;
        int route = openRoute[si][a][coverage][q];
        if (route < openDistance) openDistance = route;
        // A lion or tiger cut off by a swimming rat cannot use that leap to
        // support an attack. The geometry is shared with move generation.
        if (a == Lion || a == Tiger) {
          U64 blocked = blockedLeap[square[8 + Rat] + 1][q] | blockedLeap[square[8 - Rat] + 1][q];
          total -= s * 12 * __builtin_popcountll(destinations[si][a][q] & blocked);
        }
        // A rat's special capture matters only while the opposing elephant
        // survives.
        if (a == Rat && opposingElephant < 0)
          total -= s * 100;
      }
      // A nominal defender on the far entrance cannot stop a river jumper
      // racing for the unguarded one. Both sides can race simultaneously.
      static constexpr int danger[] = {0, 220, 165, 110, 65, 32, 12};
      int exposure = openDistance <= 6 ? danger[openDistance] : 0;
      total += s * (100 - 15 * nearest - 7 * next - 18 * __builtin_popcount(coverage) + exposure);
      if (ownRat >= 0 && opposingElephant >= 0 && square[8-s*Lion] < 0)
        total += s * 45;
    }
    return total * side + 5;
  }
};
