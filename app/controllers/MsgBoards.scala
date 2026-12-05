package controllers.inbox

import java.net.URI
import java.nio.charset.StandardCharsets.UTF_8
import scala.util.Try

import play.api.libs.json.*

import lila.app.*
import lila.core.id.PuzzleId
import lila.msg.{ MsgActionError, MsgBoard }
import lila.xiangqi.{ Xiangqi, XiangqiAnnotations, XiangqiNotation, XiangqiRules }

private[inbox] final class MsgBoards(env: Env):
  import MsgBoards.*

  private given Executor = env.executor
  private val limit = lila.memo.RateLimit[UserId](40, 5.minutes, "msg.boards")(using env.net.rateLimit)

  def preview(value: JsValue)(using me: Me): Fu[MsgBoard] =
    requireValid(value.asOpt[Source].filter(validSource)).flatMap: source =>
      limit(me.userId, invalid[MsgBoard]("limited")):
        load(source, None).map(_.copy(code = Option.unless(source.kind == "link")(source.value)))

  def resolve(value: JsValue, body: String)(using me: Me): Fu[Vector[MsgBoard]] =
    requireValid(
      value
        .asOpt[Vector[Draft]]
        .filter: drafts =>
          drafts.nonEmpty && drafts.size <= 3 &&
            drafts.map(_.source.value.getBytes(UTF_8).length).sum <= 24_000 &&
            drafts.forall: draft =>
              validSource(draft.source) && (!draft.source.inline || body.contains(draft.source.bodyValue)) &&
                draft.marks.size <= 64 && draft.marks.map(_.shapes.size).sum <= 128 &&
                draft.marks.map(_.ply).distinct.size == draft.marks.size &&
                draft.marks.forall(mark => mark.fen.length <= 10000 && validShapes(mark.shapes, mark.fen))
    ).flatMap: drafts =>
      limit(me.userId, invalid[Vector[MsgBoard]]("limited"), cost = drafts.size):
        drafts.traverse: draft =>
          load(draft.source, draft.end).flatMap: board =>
            val frames = board.frames.map(frame => frame.ply -> frame).toMap
            val start = draft.start.getOrElse(board.start)
            requireValid(
              Option.when(
                frames.contains(start) && draft.marks.forall(mark =>
                  frames.get(mark.ply).exists(_.fen == mark.fen)
                )
              ):
                val marks = draft.marks.map(mark => mark.ply -> mark.shapes).toMap
                val inline =
                  Option.when(draft.source.inline)(lila.common.String.softCleanUp(draft.source.bodyValue))
                board.copy(
                  start = start,
                  code = Option.when(draft.source.kind != "link" && !inline.contains(draft.source.value))(
                    draft.source.value
                  ),
                  inline = inline,
                  frames = board.frames.map(frame =>
                    frame.copy(shapes = (frame.shapes ++ marks.getOrElse(frame.ply, Vector.empty)).distinct)
                  )
                )
            )

  private def load(source: Source, end: Option[Int]): Fu[MsgBoard] =
    loadSupported(source, end).flatMap: result =>
      requireValid(
        Option.when(
          result.frames.forall(f =>
            Xiangqi.Fen.board(f.fen).exists(b => lila.xiangqi.VariantPolicy.communityContent(b.variant))
          )
        )(result)
      )

  private def loadSupported(source: Source, end: Option[Int]): Fu[MsgBoard] =
    val text = source.value.trim.stripPrefix("\ufeff")
    source.kind match
      case "fen" if text.startsWith("TK1;") => invalid()
      case "fen" =>
        requireValid(
          XiangqiRules
            .position(Xiangqi.Position(initialFen = text))
            .toOption
            .map: state =>
              board(Vector(frame(state))).copy(title =
                lila.xiangqi.GameVariant.fromKey(state.variant).toOption.map(v => s"${v.name} · FEN")
              )
        )
      case "pgn" =>
        requireValid(
          XiangqiNotation
            .importTree(Xiangqi.NotationImport(notation = text))
            .toOption
            .map: tree =>
              @annotation.tailrec
              def line(
                  previous: Xiangqi.State,
                  children: Vector[Xiangqi.ImportedTreeNode],
                  frames: Vector[MsgBoard.Frame]
              ): Vector[MsgBoard.Frame] =
                children.find(node => !node.annotations.study.exists(_.forceVariation)) match
                  case None => frames
                  case Some(node) =>
                    line(
                      node.state,
                      node.children,
                      frames :+ frame(node.state, Some(node.move -> previous), node.annotations.shapes)
                    )
              board(
                line(tree.state, tree.children, Vector(frame(tree.state, shapes = tree.annotations.shapes)))
              ).copy(title =
                val players = for
                  red <- tree.headers.get("red").orElse(tree.headers.get("white"))
                  black <- tree.headers.get("black")
                yield s"$red vs. $black"
                players.orElse(tree.headers.get("event")).filterNot(_ == "?").map(_.take(180)))
        )
      case "link" =>
        link(text) match
          case Some(Puzzle(id)) =>
            env.puzzle.api.puzzle
              .find(id)
              .flatMap: puzzle =>
                requireValid(
                  puzzle
                    .filterNot(_.retired)
                    .flatMap(_.stateAfterInitialMove)
                    .map(state => board(Vector(frame(state)), state.turn.key, Some(s"/training/${id.value}")))
                )
          case Some(Kingdoms(_, _)) => invalid()
          case Some(Game(id, orientation, ply, analysis)) =>
            env.game.gameRepo
              .game(id)
              .flatMap: game =>
                requireValid(
                  game
                    .filter(g => g.started && lila.xiangqi.VariantPolicy.communityContent(g.nativeVariant))
                    .flatMap: game =>
                      val history = game.xiangqi
                      val states = game.visibleStates.takeWhile(state => end.forall(state.ply <= _))
                      Option.when(states.nonEmpty && end.forall(states.last.ply == _) && states.size <= 601):
                        val frames = frame(states.head) +: states.tail
                          .zip(history.moves.zip(states))
                          .map: (state, transition) =>
                            frame(state, Some(transition))
                        val color = if orientation == "black" then "black" else "white"
                        val first = ply.getOrElse(frames.last.ply).max(frames.head.ply).min(frames.last.ply)
                        val destination =
                          if analysis then s"/${id.value}/$color/analysis" else s"/${id.value}/$color"
                        def playerName(p: lila.core.game.Player) =
                          lila.game.Namer
                            .recordedPlayerText(
                              p,
                              p.userId.map(env.user.lightUserApi.syncFallback(_)),
                              game.nativeVariant
                            )
                        val players = s"${playerName(game.whitePlayer)} vs. ${playerName(game.blackPlayer)}"
                        val title = (List(players, game.nativeVariant.name) ++ game.clock.map(_.config.show))
                          .mkString(" · ")
                        board(frames, orientation, Some(s"$destination#$first"), Some(first))
                          .copy(title = Some(title))
                )
          case _ => invalid()
      case _ => invalid()

object MsgBoards:
  private case class Source(kind: String, value: String, inline: Boolean):
    def bodyValue = value.replace("\r\n", "\n")
  private case class Marks(ply: Int, fen: String, shapes: Vector[MsgBoard.Shape])
  private case class Draft(source: Source, start: Option[Int], end: Option[Int], marks: Vector[Marks])
  private given Reads[Source] = Json.reads
  private given Reads[Marks] = Json.reads
  private given Reads[Draft] = Json.reads

  private def invalid[A](code: String = "invalidBoard"): Fu[A] = fufail(MsgActionError(code))
  private def requireValid[A](value: Option[A]): Fu[A] = value.fold(invalid[A]())(fuccess)
  private def validSource(source: Source) =
    source.value.trim.nonEmpty && (source.kind match
      case "fen" => source.value.length <= 200
      case "pgn" => source.value.getBytes(UTF_8).length <= 16_000
      case "link" => source.inline && source.value.length <= 2048
      case _ => false)

  private val brushes = Set("green", "red", "blue", "yellow")
  private def validShapes(shapes: Vector[MsgBoard.Shape], fen: String) =
    lazy val variant = Xiangqi.Fen.board(fen).map(_.variant)
    def valid(key: String) =
      Xiangqi.Square
        .fromKey(key)
        .exists(square => variant.exists(v => square.file < v.files && square.rank <= v.ranks))
    shapes.forall(shape =>
      brushes(shape.brush) && valid(shape.orig) && shape.dest.forall(dest =>
        dest != shape.orig && valid(dest)
      )
    )

  private def frame(
      state: Xiangqi.State,
      transition: Option[(Xiangqi.Uci, Xiangqi.State)] = None,
      shapes: Vector[XiangqiAnnotations.Shape] = Vector.empty
  ): MsgBoard.Frame =
    MsgBoard.Frame(
      state.fen,
      state.ply,
      state.turn.key,
      transition.map(_._1.value),
      state.check,
      transition.exists((move, before) =>
        Xiangqi.Fen.board(before.fen).exists(_.pieceAt(move.dest).isDefined)
      ),
      state.mate,
      shapes
        .take(32)
        .map:
          case XiangqiAnnotations.Shape.Circle(brush, orig) => MsgBoard.Shape(orig.key, None, brush)
          case XiangqiAnnotations.Shape.Arrow(brush, orig, dest) =>
            MsgBoard.Shape(orig.key, Some(dest.key), brush)
      ,
      state.captures.lastOption
        .filter(_.ply == state.ply)
        .map(c => MsgBoard.Capture(c.side.key, c.square, c.role, c.concealed, c.ply))
    )

  private def board(
      frames: Vector[MsgBoard.Frame],
      orientation: String = "red",
      path: Option[String] = None,
      start: Option[Int] = None
  ) = MsgBoard(frames, orientation, start.getOrElse(frames.head.ply), path, None)

  private sealed trait Link
  private case class Kingdoms(id: GameId, index: Option[Int]) extends Link
  private val kingdomsPath = """/three-kingdoms/game/([a-zA-Z0-9]{8})""".r
  private case class Puzzle(id: PuzzleId) extends Link
  private case class Game(id: GameId, orientation: String, ply: Option[Int], analysis: Boolean) extends Link

  private val puzzlePath = """/(?:[a-z]{2,3}/)?training/(?:[\w-]+/)?([a-zA-Z0-9]{5}|[0-9]{6,})""".r
  private val gamePath =
    """/(?:embed/(?:game/)?)?([a-zA-Z0-9]{8})(?:[a-zA-Z0-9]{4})?(?:/(white|black)(?:/analysis)?)?""".r

  private def link(text: String): Option[Link] =
    val normalized =
      if text.startsWith("http://") || text.startsWith("https://") then text else s"https://$text"
    Try(URI.create(normalized)).toOption
      .filter(uri =>
        Set("http", "https")(uri.getScheme) && uri.getUserInfo == null && uri.getPort == -1 &&
          Option(uri.getHost).exists(host =>
            Set("lixiangqi.com", "www.lixiangqi.com")(host.toLowerCase(java.util.Locale.ROOT))
          )
      )
      .flatMap: uri =>
        uri.getRawPath match
          case kingdomsPath(id) => Some(Kingdoms(GameId(id), Option(uri.getFragment).flatMap(_.toIntOption)))
          case puzzlePath(id) =>
            (if id.length == 5 then Some(PuzzleId(id))
             else id.toLongOption.flatMap(lila.puzzle.Puzzle.numericalId.apply)).map(Puzzle.apply)
          case gamePath(id, color) =>
            Some(
              Game(
                GameId(id),
                if color == "black" then "black" else "red",
                Option(uri.getFragment).flatMap(_.toIntOption),
                uri.getRawPath.endsWith("/analysis")
              )
            )
          case _ => None
