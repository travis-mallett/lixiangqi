package lila.openingTrainer

import play.api.libs.json.*
import lila.xiangqi.Xiangqi
import lila.xiangqi.XiangqiRules

private[openingTrainer] type Trail = Vector[Ply]

private[openingTrainer] object Position:
  val root = Xiangqi.startFen
  def key(fen: String): String = fen.split(' ').take(2).mkString(" ")
  def at(path: Trail): String = path.lastOption.fold(root)(_.fen)
  def side(fen: String): String = if fen.split(' ')(1) == "w" then "red" else "black"
  def state(fen: String): Xiangqi.State =
    XiangqiRules.position(Xiangqi.Position(fen)).fold(msg => throw IllegalArgumentException(msg), identity)
  def play(fen: String, move: String): Ply =
    val result = (for
      uci <- Xiangqi.Uci.from(move)
      result <- XiangqiRules.move(Xiangqi.Position(fen), uci)
    yield result).fold(msg => throw IllegalArgumentException(msg), identity)
    Ply(move, result.notation, result.chineseNotation, result.fen)

private[openingTrainer] case class Ply(
    move: String,
    wxf: String,
    chinese: String,
    fen: String,
    frequency: Double = 1
):
  def label(useChinese: Boolean) = if useChinese then chinese else wxf

private[openingTrainer] case class Decision(path: Trail, answer: Ply):
  val fen = Position.at(path)
  val position = Position.key(fen)
  val id = position + ":" + answer.move

private[openingTrainer] case class Repertoire(
    id: String,
    side: String,
    name: String = "",
    lines: Vector[Trail] = Vector.empty,
    notes: Map[String, String] = Map.empty,
    excluded: Set[String] = Set.empty,
    goal: Int = 150,
    generated: Vector[Trail] = Vector.empty,
    paused: Set[String] = Set.empty,
    folder: String = ""
):
  lazy val allLines = lines ++ generated
  lazy val steps = allLines.flatMap(line => line.indices.map(i => Decision(line.take(i), line(i))))
  lazy val routes = allLines
    .flatMap(line => line.indices.map(i => line.take(i + 1)))
    .distinctBy(_.map(_.move))
    .groupBy(p => Position.key(Position.at(p)))
  def otherOrders(path: Trail): Vector[Trail] =
    routes
      .getOrElse(Position.key(Position.at(path)), Vector.empty)
      .filterNot(_.map(_.move) == path.map(_.move))
  lazy val moves = steps.distinctBy(_.id)
  lazy val from = moves.groupBy(_.position)
  def chance(path: Trail): Double = path.indices.foldLeft(1d): (probability, i) =>
    val pos = Position.at(path.take(i))
    if Position.side(pos) == side then
      probability / from.getOrElse(Position.key(pos), Vector.empty).count(d => !paused(d.id)).max(1)
    else probability * path(i).frequency
  lazy val cards =
    val reached = scala.collection.mutable.Set.empty[String]
    def follow(pos: String): Unit =
      if reached.add(pos) then
        from
          .getOrElse(pos, Vector.empty)
          .filterNot(d => paused(d.id) || excluded(d.id))
          .foreach(d => follow(Position.key(d.answer.fen)))
    follow(Position.key(Position.root))
    moves.filter(d => Position.side(d.fen) == side && reached(d.position) && !paused(d.id))
  def cardsFrom(position: String): Vector[Decision] =
    val active = cards.iterator.map(_.id).toSet
    allLines
      .flatMap: line =>
        line.indices
          .find(i => Position.key(Position.at(line.take(i))) == position)
          .toVector
          .flatMap: i =>
            (i until line.size).map(j => Decision(line.take(j), line(j))).filter(d => active(d.id))
      .distinctBy(_.id)
  def save(path: Trail): Repertoire =
    copy(lines = Repertoire.appendTrail(lines, path))

  def deleteMove(posKey: String, uci: String): Repertoire =
    def prune(source: Vector[Trail]): Vector[Trail] =
      val trimmed = source.flatMap: line =>
        line.indices.find(i => Position.key(Position.at(line.take(i))) == posKey && line(i).move == uci) match
          case None => Vector(line)
          case Some(i) =>
            val prefix = line.take(i)
            val hasOwn = prefix.indices.exists(j => Position.side(Position.at(prefix.take(j))) == side)
            if hasOwn then Vector(prefix) else Vector.empty
      trimmed.foldLeft(Vector.empty[Trail])(Repertoire.appendTrail)
    val decisionId = posKey + ":" + uci
    copy(
      lines = prune(lines),
      generated = prune(generated),
      paused = paused - decisionId,
      excluded = excluded - decisionId
    )

private[openingTrainer] object Repertoire:
  def appendTrail(lines: Vector[Trail], path: Trail): Vector[Trail] =
    val sequence = path.map(_.move)
    if path.isEmpty || lines.exists(_.map(_.move).startsWith(sequence)) then lines
    else lines.filterNot(p => sequence.startsWith(p.map(_.move))) :+ path

private[openingTrainer] case class Session(
    selected: Vector[String],
    queue: Vector[String],
    missed: Set[String] = Set.empty,
    graded: Set[String] = Set.empty,
    shown: Set[String] = Set.empty,
    tutorial: Boolean = false,
    assist: Int = 0,
    feedback: String = "",
    lead: Vector[Int] = Vector.empty,
    led: Boolean = false,
    lastAnswer: String = "",
    lastAssisted: Boolean = false,
    bookId: String = "",
    branch: Trail = Vector.empty,
    additionalBooks: Set[String] = Set.empty,
    focused: Set[String] = Set.empty,
    onePerPosition: Boolean = false
):
  def correct = (graded -- missed).size
  def repeat = Session(
    selected,
    selected,
    bookId = bookId,
    branch = branch,
    additionalBooks = additionalBooks,
    focused = focused,
    onePerPosition = onePerPosition
  )

private[openingTrainer] case class Workbook(
    books: Vector[Repertoire] = Vector(Repertoire("red", "red"), Repertoire("black", "black")),
    memory: Map[String, Memory] = Map.empty,
    active: String = "red",
    screen: String = "welcome",
    path: Trail = Vector.empty,
    guided: Boolean = true,
    more: Boolean = false,
    statistics: Boolean = false,
    session: Option[Session] = None,
    dailyGoal: Int = 10,
    fill: Option[Fill] = None,
    practicePath: String = "autoReplay",
    feedbackMode: String = "auto",
    practiceDays: Set[Long] = Set.empty,
    model: Option[ModelCursor] = None,
    menuOrigin: String = "book",
    folders: Map[String, Vector[String]] = Map.empty,
    collapsedFolders: Set[String] = Set.empty,
    draftFolder: String = "",
    parkedFills: Map[String, Fill] = Map.empty
):
  def book = books.find(_.id == active).get
  def update(b: Repertoire) = copy(books = books.map(old => if old.id == b.id then b else old))
  lazy val cards = books.flatMap(_.cards).distinctBy(_.id)
  // A review identity is shared, but the route presented belongs to the
  // selected repertoire and branch, including after resuming on another device.
  lazy val reviewBook = session.flatMap(s => books.find(_.id == s.bookId)).getOrElse(book)
  lazy val reviewBooks = reviewBook +: books.filter(b => session.exists(_.additionalBooks(b.id)))
  def repertoireFor(card: Decision) =
    reviewBooks
      .find(_.cards.exists(_.id == card.id))
      .orElse(books.find(_.cards.exists(_.id == card.id)))
      .get
  lazy val byId =
    val preferred = session.toVector.flatMap: s =>
      // Follow the chosen prefix and then splice on saved suffixes at the
      // same position. Also keep the chosen move itself for "Practice here".
      if s.branch.isEmpty then Vector.empty
      else
        val prefix = s.branch.indices.iterator
          .map(i => Decision(s.branch.take(i), s.branch(i)))
          .filter(d =>
            (s.focused(d.id) || d.path.size == s.branch.size - 1) && reviewBook.cards.exists(_.id == d.id)
          )
          .toVector
        val start = Position.key(Position.at(s.branch))
        val suffix = reviewBook
          .cardsFrom(start)
          .flatMap: c =>
            (0 to c.path.size)
              .find(i => Position.key(Position.at(c.path.take(i))) == start)
              .map(i => c.copy(path = s.branch ++ c.path.drop(i)))
        prefix ++ suffix
    (preferred ++ reviewBooks.flatMap(_.cards) ++ cards).distinctBy(_.id).map(c => c.id -> c).toMap
  def merge(guest: Workbook): Workbook =
    if this == Workbook() then guest
    else
      val combined = guest.books.foldLeft(books): (all, incoming) =>
        all.find(_.id == incoming.id) match
          case None => all :+ incoming
          case Some(old) =>
            val b = incoming.lines.foldLeft(old)((b, line) => b.save(line))
            all.map(x =>
              if x.id == b.id then
                b.copy(
                  notes = incoming.notes ++ old.notes,
                  excluded = b.excluded ++ incoming.excluded,
                  generated = (b.generated ++ incoming.generated).distinct
                )
              else x
            )
      val histories =
        (guest.memory.toVector ++ memory.toVector).groupMap(_._1)(_._2).view.mapValues(_.maxBy(_.last)).toMap
      val combinedFolders = guest.folders.foldLeft(folders) { case (all, (side, names)) =>
        all.updated(side, (all.getOrElse(side, Vector.empty) ++ names).distinct)
      }
      copy(
        books = combined,
        folders = combinedFolders,
        memory = histories,
        practiceDays = practiceDays ++ guest.practiceDays
      )

private[openingTrainer] object Workbook:
  given OFormat[Ply] = Json.using[Json.WithDefaultValues].format
  given OFormat[Fill] = Json.format
  given OFormat[ModelCursor] = Json.using[Json.WithDefaultValues].format
  given OFormat[Memory] = Json.format
  given OFormat[Repertoire] = Json.using[Json.WithDefaultValues].format
  given OFormat[Session] = Json.using[Json.WithDefaultValues].format
  given OFormat[Workbook] = Json.using[Json.WithDefaultValues].format
