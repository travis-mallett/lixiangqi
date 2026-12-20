// Run from the web checkout with the sibling's pinned dart executable.
// Accepts one unmodified puzzle API payload per line. No Flutter app starts.
import 'dart:convert';
import 'dart:io';

import '../../../lixiangqi-mobile/lib/domain/puzzle/puzzle.dart' as adult;
import '../../../lixiangqi-mobile-kids/lib/domain/puzzle/puzzle.dart'
    as kids;

typedef Json = Map<String, dynamic>;

void require(bool condition, String reason) {
  if (!condition) throw StateError(reason);
}

// These objects have the same shape but belong to two independent libraries.
// Each comparison runs against the application's own BoardMove and BoardPosition.
void checkPlacement(dynamic before, dynamic move, dynamic after) {
  require(
    before.legalMoves.contains(move),
    'Move $move absent from legalMoves',
  );
  require(
    before.position.pieces[move.from]?.side == before.position.turn,
    'Source side for $move',
  );
  require(
    before.position.pieces[move.to]?.side != before.position.turn,
    'Friendly capture $move',
  );
  final expected = before.position.applyPlacement(move);
  final actual = after.position;
  require(
    before.ply + 1 == after.ply && expected.turn == actual.turn,
    'Wrong turn or ply after $move',
  );
  require(
    expected.pieces.length == actual.pieces.length,
    'Piece count after $move',
  );
  for (final piece in expected.pieces.entries) {
    require(
      actual.pieces[piece.key] == piece.value,
      'Placement at ${piece.key} after $move',
    );
  }
}

void checkPuzzle(dynamic puzzle, dynamic solutions) {
  final states = puzzle.solutionStates;
  final canonical = puzzle.solutions.first;
  final initial = puzzle.initial.state;
  require(
    initial.fen == states.first.fen && initial.ply == states.first.ply,
    'Initial states disagree',
  );
  require(
    initial.legalMoves.contains(canonical.first),
    'First move unavailable',
  );
  for (var i = 0; i < canonical.length; i++) {
    require(
      solutions.next(canonical.sublist(0, i)) == canonical[i],
      'Native hint does not match canonical ply $i',
    );
    checkPlacement(states[i], canonical[i], states[i + 1]);
  }
  for (final line in puzzle.solutions) {
    require(
      initial.legalMoves.contains(line.first),
      'Alternative root illegal',
    );
    require(solutions.complete(line), 'Native solver rejects published line');
  }
  if (puzzle.mating) {
    require(states.last.legalMoves.isEmpty, 'Mate ends with available replies');
    require(
      ['stalemate', 'checkmate'].contains(states.last.metadata['termination']),
      'Missing mate termination',
    );
  }
}

Stream<Json> rows(List<String> args) async* {
  if (args.length == 1 && args.first == '--fixtures') {
    for (final name in ['lixiangqi-mobile', 'lixiangqi-mobile-kids']) {
      final file = File('../$name/test/fixtures/puzzles/batch.json');
      yield* Stream.fromIterable(
        (jsonDecode(await file.readAsString())['puzzles'] as List).cast<Json>(),
      );
    }
    return;
  }
  final file = File(
    args.isEmpty ? '.tools/map-course/delivered.jsonl' : args.single,
  );
  await for (final line
      in file
          .openRead()
          .transform(utf8.decoder)
          .transform(const LineSplitter())) {
    if (line.trim().isEmpty) continue;
    yield jsonDecode(line) as Json;
  }
}

Future<void> main(List<String> args) async {
  var count = 0, lines = 0, plies = 0, solverMoves = 0;
  final ids = <String>{};
  final starts = <String>{};
  final endings = <String, int>{};
  await for (final data in rows(args)) {
    count++;
    try {
      final a = adult.Puzzle.fromJson(data);
      final b = kids.Puzzle.fromJson(data);
      require(
        a.id == b.id &&
            a.ruleset == b.ruleset &&
            a.initial.state.fen == b.initial.state.fen &&
            a.player.name == b.player.name &&
            a.mating == b.mating &&
            a.startingCp == b.startingCp &&
            a.referenceMoves == b.referenceMoves &&
            a.solutions.toString() == b.solutions.toString(),
        'Clients disagree',
      );
      checkPuzzle(a, adult.PuzzleSolutions(a.solutions));
      checkPuzzle(b, kids.PuzzleSolutions(b.solutions));
      require(
        a.canonicalLeaf.state.fen == b.solutionStates.last.fen,
        'Final native states disagree',
      );
      ids.add(a.id);
      starts.add(a.initial.state.fen.split(' ').take(2).join(' '));
      lines += a.solutions.length;
      plies += a.solutions.first.length;
      solverMoves += a.referenceMoves;
      final end = a.mating ? a.solutionStates.last.termination! : 'tactic';
      endings[end] = (endings[end] ?? 0) + 1;
    } catch (e) {
      stderr.writeln('Payload $count (${data["puzzle"]?["id"]}): $e');
      rethrow;
    }
  }
  require(count > 0, 'No payloads');
  stdout.writeln(
    jsonEncode({
      'clients': ['lixiangqi-mobile', 'lixiangqi-mobile-kids'],
      'payloadsPerClient': count,
      'distinctIds': ids.length,
      'distinctStarts': starts.length,
      'solutionLines': lines,
      'canonicalPlies': plies,
      'solverMoves': solverMoves,
      'objectives': endings,
    }),
  );
}
