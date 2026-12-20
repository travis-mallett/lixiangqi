export interface PuzzlePlayback {
  objective: 'mate' | 'tactic';
  startingCp?: number;
  solutions: string[][];
}

export interface SolutionNode {
  children: Map<string, SolutionNode>;
  readonly published: boolean;
  complete: boolean;
  remaining: number;
}

// Prefixes, rather than board positions, preserve the rules history of each line.
export class PuzzleSolutions {
  readonly shortestPublished: number;
  readonly root: SolutionNode = {
    children: new Map(),
    published: true,
    complete: false,
    remaining: Infinity,
  };

  constructor(lines: string[][]) {
    lines.forEach(line => this.add(line, true));
    // Later engine continuations can lower root.remaining during the attempt.
    this.shortestPublished = this.root.remaining;
  }

  // Engine continuations extend the same index, without becoming published solutions.
  add(line: string[], published = false): void {
    let node = this.root;
    for (let ply = 0; ply <= line.length; ply++) {
      node.remaining = Math.min(
        node.remaining,
        Math.floor((line.length - ply + (ply % 2 === 0 ? 1 : 0)) / 2),
      );
      if (ply === line.length) {
        node.complete = true;
        break;
      }
      let child = node.children.get(line[ply]);
      if (!child) {
        child = { children: new Map(), published, complete: false, remaining: Infinity };
        node.children.set(line[ply], child);
      }
      node = child;
    }
  }

  at(played: string[]): SolutionNode | undefined {
    let node: SolutionNode | undefined = this.root;
    for (const move of played) node = node?.children.get(move);
    return node;
  }

  next(played: string[]): string | undefined {
    return this.at(played)?.children.keys().next().value;
  }
}

export function solveFeedback(
  objective: PuzzlePlayback['objective'],
  played: number,
  shortestPublished: number,
): [string, string] {
  const t = i18n.puzzle;
  if (played > shortestPublished) return [t.solvedInMoves(played), t.bestSolutionMoves(shortestPublished)];
  return [t.bestSolution, objective === 'mate' ? t.mateInMoves(played) : t.solvedInMoves(played)];
}

export const puzzleReplyMs = 1000;
export const puzzleMateDeadlineMs = 2000;
export const defenderDelay = (animation: number, elapsed = 0, due = puzzleReplyMs): number =>
  Math.max(0, Math.ceil(Math.max(due, animation + 100) - elapsed));
