import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.Map;
import lila.xiangqi.Xiangqi.Fen$;
import lila.xiangqi.Xiangqi.Side;
import lila.xiangqi.XiangqiRules;
import scala.jdk.javaapi.CollectionConverters;

/** Exhaustive one-ply terminal move sets under standard unrestricted Xiangqi rules. */
class Nearest {
    record Result(int moves, Map<String, String> wins) {}

    static Result evaluate(JsonNode request) {
        String fen = request.get("fen").asText();
        var board = Fen$.MODULE$.board(fen).get();
        var side = Side.valueOf(fen.split(" ")[1].equals("w") ? "Red" : "Black");
        var defender = side.unary_$bang();
        var wins = new LinkedHashMap<String, String>();
        var moves = XiangqiRules.boardMoves(board, side);
        for (var move : CollectionConverters.asJava(moves)) {
            var after = XiangqiRules.movedBoard(board, move);
            if (XiangqiRules.boardMoves(after, defender).isEmpty()) {
                wins.put(move, XiangqiRules.isChecked(after, defender) ? "checkmate" : "stalemate");
            }
        }
        for (var move : request.get("expect")) {
            if (!wins.containsKey(move.asText())) {
                throw new IllegalArgumentException(request + " " + wins);
            }
        }
        return new Result(moves.size(), wins);
    }

    public static void main(String[] args) throws Exception {
        var json = new ObjectMapper();
        int positions = 0, moves = 0, multiple = 0, limit = Integer.parseInt(args[2]);
        try (var src = Files.newBufferedReader(Path.of(args[0]));
             var out = Files.newBufferedWriter(Path.of(args[1]))) {
            while (positions < limit) {
                String row;
                var batch = new ArrayList<JsonNode>();
                int size = Math.min(500, limit - positions);
                while (batch.size() < size && (row = src.readLine()) != null) {
                    batch.add(json.readTree(row));
                }
                if (batch.isEmpty()) break;
                for (var result : batch.parallelStream().map(Nearest::evaluate).toList()) {
                    moves += result.moves();
                    if (result.wins().size() > 1) multiple++;
                    out.write(json.writeValueAsString(result.wins()));
                    out.newLine();
                    positions++;
                }
                out.flush();
                System.out.println("Positions checked: " + positions);
            }
        }
        System.out.println(positions + " positions, " + moves + " legal moves, " + multiple + " multiple wins");
    }
}
