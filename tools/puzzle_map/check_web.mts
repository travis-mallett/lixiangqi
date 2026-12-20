// Run at the website root with node --no-warnings --loader ./ui/.test/resolve.mts --conditions=source --import tsx --import ./ui/.test/setup.mts tools/puzzle_map/check_web.mts [raw-payloads.jsonl]
import assert from 'node:assert/strict';
import { createReadStream } from 'node:fs';
import { resolve } from 'node:path';
import { createInterface } from 'node:readline';
import ts from 'typescript';

import { mainlineNodeList } from '../../ui/lib/src/tree/ops.ts';
import { fromNodeList } from '../../ui/lib/src/tree/path.ts';
import { makeTree } from '../../ui/lib/src/tree/tree.ts';
import type { PuzzleData } from '../../ui/puzzle/src/interfaces.ts';
import { PuzzleSolutions } from '../../ui/puzzle/src/solutions.ts';
import { parsePuzzleVariant } from '../../ui/puzzle/src/variant.ts';
import { buildSolutionTree, buildXiangqiTree, splitXiangqiUci } from '../../ui/puzzle/src/xiangqi.ts';
import { terminalDecision, playerMoveAllowance } from '../../ui/puzzle/src/xiangqiAdjudication.ts';

// Read the actual web interfaces and check required fields, literal unions and tuples.
// Keep extra fields used by native clients, as TS structural assignability does.
const src = resolve('ui/puzzle/src/interfaces.ts');
const program = ts.createProgram([src], {
  strict: true,
  noEmit: true,
  skipLibCheck: true,
  module: ts.ModuleKind.ESNext,
  target: ts.ScriptTarget.ES2021,
  moduleResolution: ts.ModuleResolutionKind.Bundler,
  types: ['lichess'],
  allowImportingTsExtensions: true,
});
const sf = program.getSourceFile(src)!;
const checker = program.getTypeChecker();
for (const diagnostic of program.getSemanticDiagnostics(sf))
  throw Error(ts.flattenDiagnosticMessageText(diagnostic.messageText, ' '));
const decl = sf.statements.find(
  (s): s is ts.InterfaceDeclaration => ts.isInterfaceDeclaration(s) && s.name.text === 'PuzzleData',
);
assert(decl);
const type = checker.getTypeAtLocation(decl);
const F = ts.TypeFlags;
type Check = (value: unknown, path: string) => void;
const checks = new Map<ts.Type, Check>();
function validator(t: ts.Type): Check {
  if (checks.has(t)) return checks.get(t)!;
  const test = compile(t);
  checks.set(t, test);
  return test;
}
function compile(t: ts.Type): Check {
  if (t.flags & F.Unknown) return () => {};
  if (t.flags & F.String) return (v, p) => assert.equal(typeof v, 'string', p);
  if (t.flags & F.Number) return (v, p) => assert(Number.isFinite(v), p);
  if (t.flags & F.Boolean) return (v, p) => assert.equal(typeof v, 'boolean', p);
  if (t.flags & F.BooleanLiteral) return (v, p) => assert.equal(v, checker.typeToString(t) === 'true', p);
  if (t.flags & F.Null) return (v, p) => assert.equal(v, null, p);
  if (t.flags & F.Undefined) return (v, p) => assert.equal(v, undefined, p);
  if (t.isLiteral()) return (v, p) => assert.equal(v, t.value, p);
  if (t.isUnion()) {
    const literals = new Set<unknown>(
      t.types.flatMap((x): unknown[] =>
        x.isLiteral() ? [x.value] : x.flags & F.BooleanLiteral ? [checker.typeToString(x) === 'true'] : [],
      ),
    );
    const others = t.types
      .filter(x => !x.isLiteral() && !(x.flags & (F.Undefined | F.BooleanLiteral)))
      .map(validator);
    return (v, p) => {
      if (literals.has(v)) return;
      if (others.length === 1) return others[0](v, p);
      for (const check of others)
        try {
          return check(v, p);
        } catch {}
      throw Error(p + ' invalid union value ' + String(v));
    };
  }
  if (checker.isTupleType(t)) {
    const subs = checker.getTypeArguments(t as ts.TypeReference).map(validator);
    return (v, p) => {
      assert(Array.isArray(v), p);
      assert.equal(v.length, subs.length, p);
      subs.forEach((check, i) => check(v[i], p + '[' + i + ']'));
    };
  }
  if (checker.isArrayType(t)) {
    const sub = validator(checker.getTypeArguments(t as ts.TypeReference)[0]);
    return (v, p) => {
      assert(Array.isArray(v), p);
      for (const x of v) sub(x, p + '[]');
    };
  }
  if (t.flags & F.Object) {
    const members = t
      .getProperties()
      .map(
        s =>
          [
            s.name,
            !!(s.flags & ts.SymbolFlags.Optional),
            checker.getTypeOfSymbolAtLocation(s, s.valueDeclaration ?? sf),
          ] as const,
      );
    return (v, p) => {
      assert(v && typeof v === 'object' && !Array.isArray(v), p);
      for (const [key, optional, child] of members) {
        if (optional && !Object.hasOwn(v, key)) continue;
        const path = p + '.' + key;
        assert(Object.hasOwn(v, key), 'Missing ' + path);
        validator(child)((v as Record<string, unknown>)[key], path);
      }
    };
  }
  throw Error('Unsupported TS type ' + checker.typeToString(t));
}
const checkType = validator(type);
const stats = {
  payloads: 0,
  distinctIds: 0,
  distinctStarts: 0,
  solutionLines: 0,
  canonicalPlies: 0,
  solverMoves: 0,
  checkmate: 0,
  stalemate: 0,
  tactic: 0,
};
const ids = new Set<string>(),
  starts = new Set<string>();
const filename = process.argv[2] ?? '.tools/map-course/delivered.jsonl';
for await (const raw of createInterface({ input: createReadStream(filename), crlfDelay: Infinity })) {
  if (!raw.trim()) continue;
  const data: PuzzleData = JSON.parse(raw);
  try {
    checkType(data, 'PuzzleData');
    assert.equal(parsePuzzleVariant(data.variant), 'xiangqi');
    const { puzzle: p, game: g } = data;
    const plays = p.playback.solutions;
    const line = plays[0];
    assert.equal(p.ruleset, g.ruleset);
    assert.equal(g.initialFen, g.states[0].fen);
    assert(g.moves?.length);
    assert.equal(g.states.at(-2)!.ply, p.initialPly);
    const game = makeTree(buildXiangqiTree(data));
    const initial = game.nodeAtPath(fromNodeList(mainlineNodeList(game.root)));
    assert.deepEqual(initial.state, p.solutionStates[0]);
    assert.deepEqual(initial.state, p.state);
    assert.equal(initial.fen, p.displayFen);
    assert.equal(initial.ply, p.initialPly + 1);
    assert.equal(initial.uci, g.moves.at(-1));
    for (let i = 0; i < g.moves.length; i++) assert(g.states[i].legalMoves.includes(g.moves[i]));
    const solved = buildSolutionTree(data);
    const nodes = mainlineNodeList(solved.root);
    assert.equal(nodes.length, line.length + 1);
    assert.equal(p.solutionLabels?.length, line.length);
    const solutions = new PuzzleSolutions(plays);
    assert.equal(solutions.root.remaining, Math.min(...plays.map(l => Math.ceil(l.length / 2))));
    for (const branch of plays) {
      assert(branch.length && p.solutionStates[0].legalMoves.includes(branch[0]));
      assert(solutions.at(branch)?.complete);
      for (let i = 0; i < branch.length; i++) {
        assert(splitXiangqiUci(branch[i]));
        // Several defensive replies can be saved. Auto-play chooses the first at each prefix.
        const prefix = branch.slice(0, i);
        assert(solutions.at(prefix)?.children.has(branch[i]));
        if (i % 2 === 1) assert(solutions.at(prefix)?.children.has(solutions.next(prefix)!));
      }
    }
    const allowance = playerMoveAllowance(line, p.playback.objective === 'mate');
    for (let i = 0; i < line.length; i++) {
      const uci = line[i],
        before = p.solutionStates[i],
        after = p.solutionStates[i + 1],
        node = nodes[i + 1];
      assert.equal(solutions.next(line.slice(0, i)), uci);
      assert(before.legalMoves.includes(uci), uci + ' not in solutionState legal moves');
      assert.equal(before.ply + 1, after.ply);
      assert.notEqual(before.turn, after.turn);
      assert.equal(node.uci, uci);
      assert.equal(node.fen, after.fen);
      assert.equal(node.notation, p.solutionLabels[i].notation);
      assert.equal(node.chineseNotation, p.solutionLabels[i].chineseNotation);
      const decision = terminalDecision(after, p.solutionStates[0].turn, Math.ceil((i + 1) / 2), allowance);
      if (i + 1 < line.length) assert.equal(decision, undefined);
      else if (p.playback.objective === 'mate') assert.equal(decision?.result, 'win');
      else assert.notEqual(decision?.result, 'fail');
    }
    const last = p.solutionStates.at(-1)!;
    if (p.playback.objective === 'mate') {
      assert.equal(last.legalMoves.length, 0);
      assert.equal(last.termination, last.check ? 'checkmate' : 'stalemate');
      assert.equal(last.gameResult, p.solutionStates[0].turn === 'red' ? '1-0' : '0-1');
      stats[last.check ? 'checkmate' : 'stalemate']++;
    } else {
      assert((p.playback.startingCp ?? 0) > 0);
      stats.tactic++;
    }
    ids.add(p.id);
    starts.add(initial.fen.split(' ').slice(0, 2).join(' '));
    stats.payloads++;
    stats.solutionLines += plays.length;
    stats.canonicalPlies += line.length;
    stats.solverMoves += Math.ceil(line.length / 2);
  } catch (error) {
    console.error('Failed row ' + (stats.payloads + 1) + ' puzzle ' + data.puzzle?.id);
    throw error;
  }
}
assert(stats.payloads > 0);
stats.distinctIds = ids.size;
stats.distinctStarts = starts.size;
console.log(JSON.stringify(stats));
