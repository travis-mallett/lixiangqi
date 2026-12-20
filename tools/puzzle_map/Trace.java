import com.fasterxml.jackson.databind.ObjectMapper;
import java.nio.file.*;
import java.nio.charset.StandardCharsets;
import java.util.*;
import lila.xiangqi.Xiangqi.Game;
import lila.xiangqi.Xiangqi.State;
import lila.xiangqi.Xiangqi.Position;
import lila.xiangqi.XiangqiRules;
import lila.xiangqi.adjudication.Ruleset;
import scala.jdk.javaapi.CollectionConverters;
import scala.util.Either;

/** Offline replay with the same standard unrestricted rules as Puzzle.initialGame. */
class Trace {
    static <T> T checked(Either<String,T> result) {
        if (result.isLeft()) throw new IllegalArgumentException(result.swap().toOption().get());
        return result.toOption().get();
    }

    static Map<String,Object> state(State s) {
        var row = new LinkedHashMap<String,Object>();
        row.put("variant",s.variant());
        row.put("fen",s.fen());
        row.put("ply",s.ply());
        row.put("turn",s.turn().key());
        row.put("legalMoves",CollectionConverters.asJava(s.legalMoves()));
        row.put("check",s.check());
        row.put("redInsufficientMaterial",s.redInsufficientMaterial());
        row.put("blackInsufficientMaterial",s.blackInsufficientMaterial());
        row.put("insufficientMaterial",s.insufficientMaterial());
        row.put("gameResult",s.gameResult().key());
        row.put("immediateEnd",Map.of("ended",s.immediateEnd().ended(),"result",s.immediateEnd().result()));
        row.put("optionalEnd",Map.of("ended",s.optionalEnd().ended(),"result",s.optionalEnd().result()));
        if (s.termination().isDefined()) row.put("termination",s.termination().get());
        return row;
    }

    public static void main(String[] args) throws Exception {
        var json = new ObjectMapper();
        int lines=0;
        try (var src=Files.newBufferedReader(Path.of(args[0]), StandardCharsets.UTF_8);
             var out=Files.newBufferedWriter(Path.of(args[1]), StandardCharsets.UTF_8)) {
            String row;
            while ((row=src.readLine())!=null) {
                var r=json.readTree(row);
                var fen=r.get("fen").asText();
                var id=r.get("id").asText();
                var states=new ArrayList<Map<String,Object>>();
                var labels=new ArrayList<Map<String,String>>();
                Game game=checked(XiangqiRules.game(new Position(fen,
                    CollectionConverters.asScala(List.<String>of()).toVector(),
                    Ruleset.valueOf("Unrestricted"),
                    CollectionConverters.asScala(List.<scala.Option<String>>of()).toVector(),
                    scala.collection.immutable.Map$.MODULE$.<String,String>empty())));
                states.add(state(game.state()));
                for (var move : r.get("line")) {
                    var value=move.asText();
                    if (!game.state().legalMoves().contains(value)) throw new IllegalArgumentException(id+" "+value);
                    var m=checked(XiangqiRules.move(game,value));
                    labels.add(Map.of("notation",m.notation(),"chineseNotation",m.chineseNotation()));
                    game=checked(game.applyMove(m));
                    states.add(state(game.state()));
                }
                out.write(json.writeValueAsString(Map.of("id",id,"states",states,"labels",labels)));
                out.newLine();
                if (++lines%5000==0) {out.flush(); System.out.println(lines);}
            }
        }
        System.out.println("Replayed "+lines+" lines.");
    }
}
