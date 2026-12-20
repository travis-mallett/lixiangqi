import com.fasterxml.jackson.annotation.JsonFormat;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.*;
import java.nio.file.*;
import java.util.*;
import lila.xiangqi.Xiangqi.*;
import static java.nio.charset.StandardCharsets.UTF_8;
import static lila.xiangqi.XiangqiRules.*;
import static scala.jdk.javaapi.CollectionConverters.asJava;

/**
 * Board facts only. Use the staged site's Standard rules, with no game history,
 * engine, application startup or network access. Called by replay.py.
 */
class Trace {
    // One compact array per legal move. Keep the field order in sync with Candidate in model.py.
    @JsonFormat(shape = JsonFormat.Shape.ARRAY)
    record Candidate(String move, int value, int captured, boolean check, boolean exposed,
                     boolean discovered, int advance, int approach) {}
    record Branch(String move, int replies, String reply, int captured,
                  int direct, int elsewhere, Turn next) {}
    record Turn(boolean checked, List<Candidate> choices, List<Branch> branches) {}
    record Result(Turn root, int counterchecks) {}

    // Validate even the off-line branches. Share work between lines with the same prefix.
    static class Node {
        final Map<String, Node> next = new LinkedHashMap<>();
        boolean end;

        void add(JsonNode line) {
            var node = this;
            for (var move : line) {
                if (node.end) throw new IllegalArgumentException("Solution continues beyond another line");
                node = node.next.computeIfAbsent(move.asText(), k -> new Node());
            }
            if (!node.next.isEmpty()) throw new IllegalArgumentException("Truncated solution prefix");
            node.end = true;
        }
    }

    static Square origin(String move) {
        return Square.fromKey(move.substring(0, move.startsWith("10", 1) ? 3 : 2)).get();
    }

    static Square target(String move) {
        return Square.fromKey(move.substring(move.startsWith("10", 1) ? 3 : 2)).get();
    }

    static int value(Board board, Square at) {
        var piece = board.pieceAt(at);
        return piece.isDefined() ? piece.get().role().material() : 0;
    }

    static int distance(Square a, Square b) {
        return Math.abs(a.file() - b.file()) + Math.abs(a.rank() - b.rank());
    }

    static Square general(Board board, Side side) {
        for (var entry : asJava(board.pieces()).entrySet()) {
            var piece = entry.getValue();
            if (piece.side() == side && piece.role().forsyth() == 'k') return entry.getKey();
        }
        throw new IllegalArgumentException("Missing general");
    }

    // If the attacker spent a tempo, how many checks could interrupt the plan?
    // This is board geometry only. No pass is played in the solution.
    static int counterchecks(Board board, Side side) {
        if (isChecked(board, side)) return 0;
        int count = 0;
        for (var move : asJava(boardMoves(board, side.unary_$bang()))) {
            if (isChecked(movedBoard(board, move), side)) count++;
        }
        return count;
    }

    static List<Candidate> choices(Board board, Side side, List<String> legal, Node node) {
        var opponent = side.unary_$bang();
        var king = general(board, opponent);
        var choices = new ArrayList<Candidate>(legal.size());
        for (var move : legal) {
            var from = origin(move);
            var to = target(move);
            var after = movedBoard(board, move);
            boolean check = isChecked(after, opponent);
            boolean exposed = canCaptureAt(after, opponent, to);
            boolean discovered = false;
            if (check) {
                var attackers = checkingPieces(after, side);
                discovered = attackers.size() > 1 || !attackers.contains(to.key());
                // A second immediate mate should never be counted as a distracting check.
                if (!node.next.containsKey(move) && !exposed && boardMoves(after, opponent).isEmpty())
                    node.next.put(move, new Node());
            }
            choices.add(new Candidate(
                move, value(board, from), value(board, to), check, exposed, discovered,
                (side.red() ? 1 : -1) * (to.rank() - from.rank()),
                distance(from, king) - distance(to, king)));
        }
        return choices;
    }

    static void validate(List<String> legal, Node node, int ply) {
        for (var move : node.next.keySet()) {
            if (!legal.contains(move))
                throw new IllegalArgumentException("Illegal move " + move + " at solution ply " + (ply + 1));
        }
    }

    static Turn visit(Board board, Side side, Node node, int ply, boolean active) {
        var legal = asJava(boardMoves(board, side));
        if (node.next.isEmpty()) {
            if (legal.isEmpty()) throw new IllegalArgumentException("Solution ends with the solver losing");
            return null;
        }
        validate(legal, node, ply);
        var options = active ? choices(board, side, legal, node) : List.<Candidate>of();
        var branches = new ArrayList<Branch>();
        for (var entry : node.next.entrySet()) {
            var move = entry.getKey();
            var after = movedBoard(board, move);
            var defense = entry.getValue();
            var opponent = side.unary_$bang();
            var replies = asJava(boardMoves(after, opponent));
            validate(replies, defense, ply + 1);

            // As in PuzzleSolutions.next, automatic defense plays the first
            // reply for this prefix. Other listed defenses still get validated.
            String reply = null;
            Turn next = null;
            for (var choice : defense.next.entrySet()) {
                var child = visit(movedBoard(after, choice.getKey()), side, choice.getValue(),
                                  ply + 2, active && reply == null);
                if (reply == null) {
                    reply = choice.getKey();
                    next = child;
                }
            }
            if (!active) continue;

            // A solver must consider a sacrifice even if the chosen defense
            // declines it. Credit one immediately legal same-square recapture.
            int direct = 0, elsewhere = 0;
            var offered = target(move);
            for (var alternative : replies) {
                var to = target(alternative);
                int gain = value(after, to);
                if (gain == 0) continue;
                if (canCaptureAt(movedBoard(after, alternative), side, to))
                    gain -= value(after, origin(alternative));
                if (to.equals(offered)) direct = Math.max(direct, gain);
                else elsewhere = Math.max(elsewhere, gain);
            }
            branches.add(new Branch(move, replies.size(), reply,
                reply == null ? 0 : value(after, target(reply)), direct, elsewhere, next));
        }
        return active ? new Turn(isChecked(board, side), options, branches) : null;
    }

    static Result replay(JsonNode row) {
        var fen = row.get("fen").asText();
        var validation = validateStandardPosition(fen);
        if (validation.isLeft()) throw new IllegalArgumentException("Invalid Standard FEN " + validation);
        var board = Fen$.MODULE$.board(fen).get();
        var side = Side.valueOf(fen.split(" ")[1].equals("w") ? "Red" : "Black");
        if (row.has("setup")) {
            var setup = row.get("setup").asText();
            if (!boardMoves(board, side).contains(setup))
                throw new IllegalArgumentException("Illegal setup " + setup);
            board = movedBoard(board, setup);
            side = side.unary_$bang();
        }
        var root = new Node();
        for (var line : row.get("solutions")) root.add(line);
        var turn = visit(board, side, root, 0, true);
        boolean plan = turn.branches().stream().anyMatch(b -> b.next() != null);
        return new Result(turn, plan ? counterchecks(board, side) : 0);
    }

    public static void main(String[] args) throws IOException {
        var json = new ObjectMapper();
        try (var input = Files.newBufferedReader(Path.of(args[0]), UTF_8);
             var output = new BufferedWriter(new OutputStreamWriter(System.out, UTF_8))) {
            var lines = input.lines().iterator();
            int index = 0;
            while (lines.hasNext()) {
                var batch = new ArrayList<String>();
                while (lines.hasNext() && batch.size() < 128) batch.add(lines.next());
                var stream = Runtime.getRuntime().availableProcessors() == 1 ? batch.stream() : batch.parallelStream();
                var results = stream.map(line -> {
                    try {
                        return json.writeValueAsString(replay(json.readTree(line)));
                    } catch (IllegalArgumentException e) {
                        return "error " + e.getMessage();
                    } catch (IOException e) {
                        throw new UncheckedIOException(e);
                    }
                }).toList();
                for (var result : results) {
                    index++;
                    if (result.startsWith("error ")) {
                        throw new IllegalArgumentException("Puzzle " + index + " - " + result.substring(6));
                    }
                    output.write(result);
                    output.newLine();
                }
            }
        } catch (IllegalArgumentException error) {
            // Close the buffered JSON stream before publishing the error. Exiting
            // mid-buffer can truncate an earlier row and mask the actual problem.
            System.err.println(error.getMessage());
            System.exit(1);
        }
    }
}
