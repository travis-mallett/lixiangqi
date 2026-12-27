package lila.study

import play.api.libs.json.{ Json, JsObject, JsValue }
import play.api.libs.ws.{ JsonBodyReadables, JsonBodyWritables, StandaloneWSClient }

import lila.common.String.urlencode
import lila.xiangqi.UciPath
import lila.xiangqi.XiangqiJson.given

import chess.format.pgn.{ Tag, Tags, Comment as CommentStr }

import lila.tree.Node.{ Comment, Comments }
import lila.tree.{ Branch, Branches, Node, Root }
import lila.xiangqi.{ Xiangqi, XiangqiRules }

private object ExplorerGameApi:
  def post(ws: StandaloneWSClient)(url: String, payload: JsObject)(using Executor): Fu[Option[JsValue]] =
    import JsonBodyReadables.*
    import JsonBodyWritables.*
    ws.url(url)
      .withRequestTimeout(8.seconds)
      .post(payload)
      .map: response =>
        Option.when(response.status == 200)(response.body[JsValue])

  def continuation(from: Node, game: Root): List[Branch] =
    val line = game.mainline
    val position = from.fen.simple
    def matches(node: Node) = node.state.variant == from.state.variant && node.fen.simple == position
    // A final match has no continuation, even when the same position occurred earlier.
    val index = line.lastIndexWhere(matches)
    if index >= 0 then line.drop(index + 1)
    else if matches(game) then line
    else Nil

final private class ExplorerGameApi(
    explorer: lila.core.game.Explorer,
    playerName: Pov => String,
    baseUrl: lila.core.config.BaseUrl,
    endpoint: String,
    post: (String, JsObject) => Fu[Option[JsValue]]
)(using Executor):

  // Defer replay until a contributor inserts the line.
  private case class Source(comment: Comment, root: () => Option[Root]):
    def cite(comments: Comments): Comments = comments ++ Comments(List(comment))

  private def source(id: ExplorerGameId): Fu[Option[Source]] = id match
    case ExplorerGameId.Local(localId) =>
      explorer(localId).map2: game =>
        Source(
          comment(gameTitle(game), s"$baseUrl/${game.id}"),
          () => Some(GameToRoot(game, none, withClocks = false))
        )
    case ExplorerGameId.Catalog(catalogId) =>
      post(endpoint.stripSuffix("/") + "/games/game", Json.obj("id" -> catalogId)).map:
        _.flatMap: data =>
          for
            returned <- (data \ "id").asOpt[String] if returned == catalogId
            red <- (data \ "red" \ "name").asOpt[String]
            black <- (data \ "black" \ "name").asOpt[String]
            winner <- (data \ "winner").validateOpt[Xiangqi.Side].asOpt
            fen <- (data \ "initialFen").validateOpt[String].asOpt
            moves <- (data \ "moves").asOpt[Vector[Xiangqi.Uci]]
          yield
            val result =
              winner.fold(Xiangqi.Result.Draw)(_.fold(Xiangqi.Result.RedWin, Xiangqi.Result.BlackWin))
            val event = (data \ "event")
              .asOpt[String]
              .filter(_.nonEmpty)
              .orElse((data \ "metadata" \ "event").asOpt[String])
              .orElse((data \ "metadata" \ "title").asOpt[String])
            val title = gameTitle(red, black, result, event, (data \ "year").asOpt[Int].map(_.toString))
            val url = s"$baseUrl/analysis?game=${urlencode(catalogId)}"
            val position = Xiangqi.Position(fen.filter(_.nonEmpty).getOrElse(Xiangqi.startFen), moves)
            Source(comment(title, url), () => Root.fromPosition(position).toOption)

  def quote(gameId: ExplorerGameId, comments: Comments): Fu[Option[(Comments, Comment)]] =
    source(gameId).mapz: game =>
      val updated = game.cite(comments)
      Option.when(updated != comments)(updated -> game.comment)

  def insert(position: Position, gameId: ExplorerGameId): Fu[Option[(Chapter, UciPath, Branch)]] =
    val remaining = Chapter.maxNodes - position.chapter.root.children.countRecursive
    if remaining <= 0 then
      logger.error(s"Overweight chapter ${position.chapter.studyId}/${position.chapter.id}")
      fuccess(none)
    else
      source(gameId).mapz: game =>
        for
          fromNode <- position.node
          root <- game.root()
          (newNode, path) <- merge(fromNode, position.path, root)
          // Only the new subtree consumes space. A stored study must remain readable.
          if path.depth + 1 + newNode.children.maxDepth <= UciPath.maxDepth
          if 1 + newNode.children.countRecursive <= remaining
          history <- position.chapter.root.gameAt(path).toOption
          replayed <- replayBranch(newNode, history).toOption
          branch = replayed.updateMainlineLast(n => n.copy(comments = game.cite(n.comments)))
          chapter <- position.chapter.addNode(branch, path)
        yield (chapter, path, branch)

  private def replayBranch(node: Branch, game: Xiangqi.Game): Either[String, Branch] =
    for
      moved <-
        if game.isBanqi then lila.xiangqi.Banqi.advance(game, node.move.uci, node.state.reveal)
        else XiangqiRules.move(game, node.move.uci)
      next <- game.applyMove(moved)
      children <- node.children.toList.traverse(replayBranch(_, next))
    yield node.copy(
      state = moved.state,
      move = Xiangqi.Move(moved.move, moved.notation, moved.chineseNotation),
      children = Branches(children)
    )

  private def merge(fromNode: Node, fromPath: UciPath, game: Root): Option[(Branch, UciPath)] =
    val (path, foundGameNode) = ExplorerGameApi
      .continuation(fromNode, game)
      .foldLeft((UciPath.root, none[Branch])):
        case ((path, None), gameNode) =>
          val nextPath = path + gameNode.id
          if fromNode.children.nodeAt(nextPath).isDefined then (nextPath, none)
          else (path, gameNode.some)
        case (found, _) => found
    foundGameNode.map { _ -> UciPath.fromIds(fromPath.steps ++ path.steps) }

  private def comment(title: String, url: String) =
    Comment(Comment.Id.make, CommentStr(s"$title, $url"), Comment.Author.Site)

  private def gameTitle(g: Game): String =
    val tags = g.pgnImport
      .map(pgni =>
        lila.xiangqi.XiangqiNotation
          .parseHeaders(pgni.pgn.value)
          .fold(
            error => throw IllegalArgumentException(error),
            headers => StudyPgnTags(Tags(headers.toList.map((name, value) => Tag(name, value))))
          )
      )
      .getOrElse(Tags.empty)
    gameTitle(
      tags("Red") | playerName(g.pov(chess.White)),
      tags(_.Black) | playerName(g.pov(chess.Black)),
      g.recordedResult,
      tags(_.Event),
      tags.year.map(_.toString)
    )

  private def gameTitle(
      red: String,
      black: String,
      result: Xiangqi.Result,
      eventName: Option[String],
      year: Option[String]
  ): String =
    val event: Option[String] =
      (eventName, year) match
        case (Some(event), Some(year)) if event.contains(year) => event.some
        case (Some(event), Some(year)) => s"$event, $year".some
        case (eventO, yearO) => eventO.orElse(yearO)
    s"$red - $black, ${result.key}, ${event | "-"}"
