package lila.study

import lila.xiangqi.XiangqiGlyph.{ Glyph, Glyphs }

import chess.format.pgn.Tags
import chess.format.Fen
import lila.xiangqi.UciPath
import lila.xiangqi.XiangqiJson.given
import lila.xiangqi.Xiangqi.Uci

import chess.{ Centis, Ply }
import lila.xiangqi.Xiangqi.{ Side, BySide }
import reactivemongo.api.bson.Macros.Annotations.Key

import lila.tree.Node.{ Comment, Gamebook, Shapes }
import lila.tree.{ Branch, Root, Clock }

case class Chapter(
    @Key("_id") id: StudyChapterId,
    studyId: StudyId,
    name: StudyChapterName,
    setup: Chapter.Setup,
    root: Root,
    tags: Tags,
    order: Chapter.Order,
    ownerId: UserId,
    conceal: Option[Ply] = None,
    practice: Option[Boolean] = None,
    gamebook: Option[Boolean] = None,
    description: Option[String] = None,
    relay: Option[Chapter.Relay] = None,
    serverEval: Option[Chapter.ServerEval] = None,
    denorm: Option[Chapter.LastPosDenorm] = None,
    createdAt: Instant
) extends Chapter.Like:

  import Chapter.BothClocks

  override def toString = s"Chapter $id $name"

  def updateDenorm: Chapter =
    val looksLikeGame = StudyPgnTags.names(tags).exists(_.isDefined) || StudyPgnTags.points(tags).isDefined
    val newDenorm = looksLikeGame.option:
      val node = relay.map(_.path).filterNot(_.isEmpty).flatMap(root.nodeAt) | root.lastMainlineNode
      val clocks = relay.so: r =>
        val path = r.path
        val parentPath = path.parent.some.filter(_ != path)
        val parentNode = parentPath.flatMap(root.nodeAt)
        val clockSwap = BySide(node.clock, parentNode.flatMap(_.clock).orElse(node.clock))
        if node.color.black then clockSwap else clockSwap.swap
      val uci = node.moveOption.map(_.uci)
      val check = if node.state.mate then Some(Chapter.Check.Mate)
      else Option.when(node.state.check)(Chapter.Check.Check)
      val nodePath =
        relay.map(_.path).filterNot(_.isEmpty).filter(root.pathExists).getOrElse(root.mainlinePath)
      val nativePosition = root.gameAt(nodePath).fold(error => throw IllegalStateException(error), _.position)
      Chapter.LastPosDenorm(node.fen, uci, check, clocks.map(_.map(_.centis)), nativePosition)
    copy(denorm = newDenorm)

  def updateRoot(f: Root => Option[Root]) =
    f(root).map: newRoot =>
      copy(root = newRoot)

  def addNode(node: Branch, path: UciPath, newRelay: Option[Chapter.Relay] = None): Option[Chapter] =
    updateRoot:
      _.withChildren(_.addNodeAt(node, path))
    .map:
      _.copy(relay = newRelay.orElse(relay)).updateDenorm

  def setShapes(shapes: Shapes, path: UciPath): Option[Chapter] =
    updateRoot(_.setShapesAt(shapes, path))

  def setComment(comment: Comment, path: UciPath): Option[Chapter] =
    updateRoot(_.setCommentAt(comment, path))

  def setGamebook(gamebook: Gamebook, path: UciPath): Option[Chapter] =
    updateRoot(_.setGamebookAt(gamebook, path))

  def deleteComment(commentId: Comment.Id, path: UciPath): Option[Chapter] =
    updateRoot(_.deleteCommentAt(commentId, path))

  def toggleGlyph(glyph: Glyph, path: UciPath): Option[Chapter] =
    updateRoot(_.toggleGlyphAt(glyph, path))

  def setClock(
      clock: Option[Clock],
      path: UciPath
  ): Option[(Chapter, Option[BothClocks])] =
    updateRoot(_.setClockAt(clock, path))
      .map(_.updateDenorm)
      .map: chapter =>
        chapter -> chapter.denorm.filter(denorm != _).map(_.clocks)

  def forceVariation(force: Boolean, path: UciPath): Option[Chapter] =
    updateRoot(_.forceVariationAt(force, path)).map(_.updateDenorm)

  // Relay slots can be named before the first game arrives. Compare all content,
  // including annotations on a root without moves, independently of the label.
  def hasBlankInitialContent: Boolean =
    this == Chapter(
      id,
      studyId,
      name,
      Chapter.Setup(None, Side.Red),
      Chapter.initialRoot,
      Tags.empty,
      1,
      ownerId,
      createdAt = createdAt
    )

  def cloneFor(study: Study) =
    copy(
      id = Chapter.makeId,
      studyId = study.id,
      ownerId = study.ownerId,
      createdAt = nowInstant
    )

  def isPractice = ~practice
  def isGamebook = ~gamebook
  def isConceal = conceal.isDefined

  def withoutChildren = copy(root = root.withoutChildren)

  // A broadcast can correct the initial position before anyone records a move or
  // annotates the board. Timing and game result metadata belong to the feed.
  def canResetRoot: Boolean =
    root == Root(root.state, root.ruleset, result = root.result, elapsed = root.elapsed, clock = root.clock)

  def withoutChildrenIfPractice = if isPractice then copy(root = root.withoutChildren) else this

  def isOverweight = root.children.countRecursive >= Chapter.maxNodes

  def tagsExport = tags

  def withTags(t: Tags) = copy(tags = t)

  def withOrientation(color: Side) = copy(setup = setup.copy(orientation = color))

object Chapter:

  private lazy val initialRoot = Root.default

  type Order = Int

  // This limit is usually reached is when someone looks for it,
  // by making a chapter as big as possible.
  // Increasing it would not improve the experience on legit use cases.
  val maxNodes = 3_000

  trait Like:
    val id: StudyChapterId
    val name: StudyChapterName
    def initialPosition = Position.Ref(id, UciPath.root)

  case class Setup(
      gameId: Option[GameId],
      orientation: Side,
      fromFen: Option[Boolean] = None
  ):
    def isFromFen = ~fromFen

  case class Relay(
      path: UciPath,
      lastMoveAt: Option[Instant],
      playerIds: Option[PairOf[Option[lila.core.playerDirectory.PlayerId]]]
  ):
    def secondsSinceLastMove: Option[Int] = lastMoveAt.map: at =>
      (nowSeconds - at.toSeconds).toInt

  def relayInit = Relay(UciPath.root, none, none)

  case class ServerEval(path: UciPath, done: Boolean)

  type BothClocks = BySide[Option[Centis]]
  given alleycats.Zero[BothClocks] = alleycats.Zero(BySide.fill(None))

  enum Check:
    case Check, Mate

  /* Last position of the main line.
   * Used for chapter previews. */
  case class LastPosDenorm(
      fen: Fen.Full,
      uci: Option[Uci],
      check: Option[Check],
      clocks: BothClocks,
      position: lila.xiangqi.Xiangqi.Position
  )

  case class IdName(
      @Key("_id") id: StudyChapterId,
      name: StudyChapterName,
      variant: lila.xiangqi.GameVariant = lila.xiangqi.GameVariant.Xiangqi
  )

  def defaultName(order: Order) = StudyChapterName(s"Chapter $order")

  def fixName(n: StudyChapterName) = StudyChapterName(lila.common.String.softCleanUp(n.value).take(80))

  def nameFromPlayerTags(tags: Tags): Option[StudyChapterName] = StudyChapterName.from:
    (StudyPgnTags.names(tags).red, StudyPgnTags.names(tags).black)
      .mapN((r, b) => s"$r - $b")
      .orElse(tags.boardNumber.map(b => s"Board $b"))

  def makeId = StudyChapterId(scalalib.ThreadLocalRandom.nextString(8))

  def make(
      studyId: StudyId,
      name: StudyChapterName,
      setup: Setup,
      root: Root,
      tags: Tags,
      order: Int,
      ownerId: UserId,
      practice: Boolean,
      gamebook: Boolean,
      conceal: Option[Ply],
      relay: Option[Relay] = None
  ) =
    Chapter(
      id = makeId,
      studyId = studyId,
      name = fixName(name),
      setup = setup,
      root = root,
      tags = tags,
      order = order,
      ownerId = ownerId,
      practice = practice.option(true),
      gamebook = gamebook.option(true),
      conceal = conceal,
      relay = relay,
      createdAt = nowInstant
    )
