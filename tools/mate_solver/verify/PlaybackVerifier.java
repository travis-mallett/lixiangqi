// SPDX-License-Identifier: GPL-3.0-or-later
// Run with the xiangqi module's full test classpath. All coordinates use
// site ranks 1..10. This tool shares no code with the candidate engine.
import java.io.BufferedReader;
import java.io.BufferedWriter;
import java.io.InputStreamReader;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import lila.xiangqi.Xiangqi.Game;
import lila.xiangqi.XiangqiRules;
import lila.xiangqi.adjudication.Ruleset;
import scala.Option;

class PlaybackVerifier {
    private static final Ruleset RULES = Ruleset.fromKey("unrestricted-v1").toOption().get();

    private static Game play(Game game, String move) {
        if (game.state().ended()) throw new IllegalArgumentException("continued after game end");
        var found = XiangqiRules.move(game, move);
        if (found.isLeft()) throw new IllegalArgumentException("illegal move " + move);
        return game.applyMove(found.toOption().get()).toOption().get();
    }

    // The local browser test needs the same rules states used in playback.
    // All fields below are canonical squares, FENs and enum keys from the
    // rules implementation. No solution or reference evaluation is sent.
    private static String state(Game game) {
        var state = game.state();
        var moves = new ArrayList<String>();
        var it = state.legalMoves().iterator();
        while (it.hasNext()) moves.add("\"" + it.next() + "\"");
        return "{\"ply\":" + state.ply() + ",\"fen\":\"" + state.fen() + "\",\"turn\":\"" + state.turn().key()
            + "\",\"gameResult\":\"" + state.gameResult().key() + "\",\"check\":" + state.check()
            + ",\"legalMoves\":[" + String.join(",", moves) + "]}";
    }

    private static void serve() throws Exception {
        var input = new BufferedReader(new InputStreamReader(System.in));
        String row;
        while ((row = input.readLine()) != null) {
            var fields = row.split("\t", -1);
            var game = XiangqiRules.initialGame(Option.apply(fields[0]), RULES).toOption().get();
            if (!fields[1].isEmpty())
                for (String move : fields[1].split(" ")) game = play(game, move);
            if (fields.length == 2) {
                System.out.println(state(game));
                continue;
            }
            var variation = new ArrayList<String>();
            for (String move : fields[2].split(" ")) {
                game = play(game, move);
                variation.add("{\"move\":\"" + move + "\",\"state\":" + state(game) + "}");
            }
            System.out.println("{\"moves\":[" + String.join(",", variation) + "]}");
        }
    }

    // Build negative controls using only the application rules. One checking
    // defense must work against *every* player response. A cycle back to a
    // defended board suffices under unrestricted rules. Exceeding the work
    // limit omits the case and never counts as evidence of an escape.
    private static boolean holds(Game game, Set<String> path, int[] work) {
        return holds(game, path, work, null);
    }

    private static boolean holds(Game game, Set<String> path, int[] work, String[] witness) {
        if (game.state().ended()) return false;
        var fields = game.state().fen().split(" ");
        var key = fields[0] + " " + fields[1];
        if (path.contains(key)) return true;
        if (path.size() >= 5 || --work[0] < 0) return false;
        path.add(key);
        try {
            var defenses = game.state().legalMoves().iterator();
            while (defenses.hasNext() && work[0] >= 0) {
                String move = defenses.next();
                var child = play(game, move);
                if (child.state().mate()) {
                    if (witness != null) witness[0] = move;
                    return true;
                }
                if (child.state().ended() || !child.state().check()) continue;
                var replies = child.state().legalMoves().iterator();
                boolean forced = true;
                while (replies.hasNext()) {
                    if (!holds(play(child, replies.next()), path, work)) {
                        forced = false;
                        break;
                    }
                }
                if (forced) {
                    if (witness != null) witness[0] = move;
                    return true;
                }
            }
            return false;
        } finally {
            path.remove(key);
        }
    }

    private static String control(String[] fields, Game before) {
        var choices = new ArrayList<String>();
        var published = List.of(fields[4].split(" "));
        var it = before.state().legalMoves().iterator();
        while (it.hasNext()) {
            var move = it.next();
            if (!published.contains(move)) choices.add(move);
        }
        if (choices.isEmpty()) return null;
        Collections.sort(choices);
        var played = choices.get(Integer.parseInt(fields[5]) % choices.size());
        var game = play(before, played);
        if (!holds(game, new HashSet<>(), new int[]{96})) return null;
        var legal = new ArrayList<String>();
        var replies = game.state().legalMoves().iterator();
        while (replies.hasNext()) legal.add(replies.next());
        return String.join("\t", fields[0], game.state().fen(), String.join(" ", legal), played);
    }

    // The strategy stream contains attacking moves only. Reconstruct the
    // complete game graph under the site's rules. A shared subtree must
    // already be proved and fit the budget on *this* path. Cycles fail.
    private static final class Strategy {
        private final HashMap<String, Integer> heights = new HashMap<>();
        private final String attacks;
        private int next, leaves, defenses;

        Strategy(String moves) {
            attacks = moves;
        }

        private static String toEngine(String m) {
            int mid = m.startsWith("10", 1) ? 3 : 2;
            return m.substring(0, 1) + (Integer.parseInt(m.substring(1, mid)) - 1)
                + m.charAt(mid) + (Integer.parseInt(m.substring(mid + 1)) - 1);
        }

        private int visit(Game game, boolean attack, int left) {
            if (left < 0) throw new IllegalArgumentException("strategy over budget");
            var state = game.state();
            var fields = state.fen().split(" ");
            String key = fields[0] + " " + fields[1];
            var cached = heights.putIfAbsent(key, -1);
            if (cached != null) {
                if (cached < 0 || cached > left) throw new IllegalArgumentException("cycle or late win");
                return cached;
            }
            int height = 0;
            if (state.ended()) {
                if (attack || !state.mate()) throw new IllegalArgumentException("missing board win");
                ++leaves;
            } else if (attack) {
                if (left == 0 || next + 4 > attacks.length())
                    throw new IllegalArgumentException("missing attacking move");
                String raw = attacks.substring(next, next + 4);
                next += 4;
                String m = raw.substring(0, 1) + (raw.charAt(1) - '0' + 1) +
                           raw.charAt(2) + (raw.charAt(3) - '0' + 1);
                height = 1 + visit(play(game, m), false, left - 1);
            } else {
                var legal = new ArrayList<String>();
                var it = state.legalMoves().iterator();
                while (it.hasNext()) legal.add(it.next());
                if (legal.isEmpty()) throw new IllegalArgumentException("no defense in live position");
                legal.sort(java.util.Comparator.comparing(Strategy::toEngine));
                defenses += legal.size();
                for (var m : legal) height = Math.max(height, visit(play(game, m), true, left));
            }
            heights.put(key, height);
            return height;
        }

        String check(String[] fields, Game game) {
            int height = visit(game, false, Integer.parseInt(fields[3]));
            if (next != attacks.length() || height != Integer.parseInt(fields[4])
                    || heights.size() != Integer.parseInt(fields[5]) || leaves == 0)
                throw new IllegalArgumentException("strategy graph mismatch");
            return String.join("\t", fields[0], fields[4], fields[5],
                Integer.toString(defenses), Integer.toString(leaves));
        }
    }

    // id, root FEN, setup and played prefix, remaining turns, proposed winning line (optional)
    private static String verify(String row, boolean counter) {
        String[] columns = row.split("\t", -1);
        try {
            Game game = XiangqiRules.initialGame(Option.apply(columns[1]), RULES).toOption().get();
            String[] prefix = columns[2].isEmpty() ? new String[0] : columns[2].split(" ");
            if (counter && (prefix.length < 3 || prefix.length % 2 != 1 ||
                    (columns.length != 7 && (columns.length != 5 || !columns[4].isEmpty()))))
                throw new IllegalArgumentException("expected a submission and a fixed defense");
            for (String m : prefix) game = play(game, m);
            if (columns.length == 3) return columns[0] + "\t" + game.state().fen();
            if (columns.length == 4 && columns[3].equals("candidates") && prefix.length % 2 == 1) {
                if (game.state().ended()) throw new IllegalArgumentException("terminal prefix");
                // Emit every live post-submission board before move selection.
                // This permits score-blind exclusions by actual board identity.
                var rowOut = new StringBuilder(columns[0]);
                var it = game.state().legalMoves().iterator();
                while (it.hasNext()) {
                    var move = it.next();
                    var next = play(game, move).state();
                    if (!next.ended()) rowOut.append('\t').append(move).append(' ').append(next.fen());
                }
                return rowOut.toString();
            }
            if (columns.length == 6 && prefix.length % 2 == 1) return control(columns, game);
            // A full source game can start on either side of the puzzle
            // setup. A board-only replay has no assumption about parity.
            if (columns.length == 4 && columns[3].equals("cycle")) {
                if (game.state().ended() || prefix.length % 2 != 0)
                    throw new IllegalArgumentException("expected a live defender turn");
                var witness = new String[1];
                boolean proved = holds(game, new HashSet<>(), new int[]{96}, witness);
                return String.join("\t", columns[0], game.state().fen(), proved ? witness[0] : "?");
            }
            boolean live = columns.length == 4 && columns[3].equals("live");
            if (!live && ((columns.length != 5 && columns.length != 7) || prefix.length % 2 != (counter ? 1 : 0)))
                throw new IllegalArgumentException("expected defender turn");
            if (game.state().ended()) throw new IllegalArgumentException("terminal submission");
            if (columns.length == 7) return new Strategy(columns[6]).check(columns, game);
            var position = game.state();
            var legal = new ArrayList<String>();
            var it = position.legalMoves().iterator();
            while (it.hasNext()) legal.add(it.next());
            int quiet = 0;
            if (!live && !columns[4].isEmpty()) {
                String[] moves = columns[4].split(" ");
                int limit = Integer.parseInt(columns[3]);
                if (moves.length % 2 != 0 || moves.length > 2 * limit)
                    throw new IllegalArgumentException("wrong side or turn limit");
                for (int i = 0; i < moves.length; ++i) {
                    game = play(game, moves[i]);
                    if (i % 2 == 1 && !game.state().check()) ++quiet;
                }
                if (!game.state().mate()) throw new IllegalArgumentException("no board win");
            }
            return String.join("\t", columns[0], position.fen(), String.join(" ", legal), Integer.toString(quiet));
        } catch (Exception | AssertionError failure) {
            throw new IllegalArgumentException(columns[0] + ": " + failure, failure);
        }
    }

    public static void main(String[] args) throws Exception {
        if (args.length == 1 && args[0].equals("--serve")) {
            serve();
            return;
        }
        boolean counter = args.length == 3 && args[2].equals("--counter");
        if (args.length != 2 && !counter)
            throw new IllegalArgumentException("expected input, output and optional --counter");
        List<String> rows = Files.readAllLines(Path.of(args[0]));
        try (BufferedWriter out = Files.newBufferedWriter(Path.of(args[1]))) {
            for (int i = 0; i < rows.size(); i += 250) {
                var part = rows.subList(i, Math.min(rows.size(), i + 250));
                for (String row : part.parallelStream().map(r -> verify(r, counter)).toList()) {
                    if (row == null) continue;
                    out.write(row);
                    out.newLine();
                }
                out.flush();
            }
        }
        System.out.println("Verified " + rows.size() + " cases with the independent puzzle referee.");
    }
}
