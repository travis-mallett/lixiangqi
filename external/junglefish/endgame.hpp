// Lazy two-animal distance-to-win tables. A capture ends these games, so the
// distance also gives the exact number of quiet plies needed before a win.
#pragma once
#include "position.hpp"

namespace endgame {
constexpr int States = 2 * Squares * Squares;
struct Material {
  bool ready;
  signed char outcome[States]; // zero = draw; otherwise +/- (distance + 1)
};
static Material tables[8][8];
static int index(int red, int black, int side) {
  return (sideIndex(side) * Squares + red) * Squares + black;
}

static void solve(Material &table, int red, int black) {
  // All predecessors enter from one of four orthogonal directions. The
  // forward generator owns rank, trap, leap and bank legality.
  static unsigned short parents[States][4], queue[States];
  static unsigned char degree[States], remaining[States];
  for (auto &n : degree) n = 0;
  Position board;
  for (int r = 0; r < Squares; ++r) {
    if (r == 3 || r == 59 || (pond(r) && red != Rat)) continue;
    for (int b = 0; b < Squares; ++b) {
      if (r == b || b == 3 || b == 59 || (pond(b) && black != Rat)) continue;
      board.clear();
      board.place(r, red);
      board.place(b, -black);
      for (int side : Sides) {
        board.side = side;
        int id = index(r, b, side);
        Move moves[4];
        int n = board.moves(moves);
        remaining[id] = n;
        if (!n) table.outcome[id] = -1;
        for (int i = 0; i < n; ++i) {
          int t = target(moves[i]);
          if (t == enemyDen(side) || board.board[t]) {
            table.outcome[id] = 2;
          } else {
            int child = side > 0 ? index(t, b, -side) : index(r, t, -side);
            parents[child][degree[child]++] = id;
          }
        }
      }
    }
  }
  int head = 0, tail = 0;
  constexpr int seeds[] = {-1, 2};
  for (int seed : seeds)
    for (int id = 0; id < States; ++id)
      if (table.outcome[id] == seed) queue[tail++] = id;
  while (head < tail) {
    int child = queue[head++], result = table.outcome[child];
    for (int i = 0; i < degree[child]; ++i) {
      int parent = parents[child][i];
      if (table.outcome[parent]) continue;
      if (result < 0) table.outcome[parent] = 1 - result;
      else if (--remaining[parent] == 0) table.outcome[parent] = -1 - result;
      else continue;
      queue[tail++] = parent;
    }
  }
  table.ready = true;
}

static int outcome(const Position &p) {
  int r = first(p.occupied[0]), b = first(p.occupied[1]);
  int red = p.board[r], black = -p.board[b];
  auto &table = tables[red-1][black-1];
  if (!table.ready) solve(table, red, black);
  return table.outcome[index(r, b, p.side)];
}
} // namespace endgame
