package lila.puzzle

import java.nio.file.{ Files, Path }
import java.sql.DriverManager
import scala.util.Using
import play.api.libs.json.*

/** Read the pinned edition on demand. Cache only the released lessons. */
object PuzzleCourse:
  val limit = 15 * 45
  private val cache = new java.util.concurrent.ConcurrentHashMap[Int, Lesson]()
  private lazy val file =
    val staged = Path.of("puzzle-map/PuzzleMap.sqlite3")
    val checkout = Path.of("modules/puzzle/curriculum/PuzzleMap.sqlite3")
    val distribution = Path
      .of(getClass.getProtectionDomain.getCodeSource.getLocation.toURI)
      .resolveSibling("../puzzle-map/PuzzleMap.sqlite3")
    List(staged, checkout, distribution)
      .find(p => Files.isRegularFile(p))
      .getOrElse(sys.error("Missing PuzzleMap.sqlite3"))

  def lesson(no: Int)(using Executor): Fu[Option[Lesson]] =
    if no < 1 || no > limit then fuccess(None)
    else Future(scala.concurrent.blocking(Some(cache.computeIfAbsent(no, n => read(file, n)))))

  private[puzzle] def read(path: Path, no: Int): Lesson =
    Class.forName("org.sqlite.JDBC")
    Using.Manager { use =>
      val db =
        use(DriverManager.getConnection("jdbc:sqlite:" + path.toAbsolutePath.toUri + "?mode=ro&immutable=1"))
      val version = use(use(db.createStatement()).executeQuery("PRAGMA user_version"))
      require(version.next() && version.getInt(1) == 2)
      // Review exercises retain their original topic even on a later map.
      val q = use(
        db.prepareStatement(
          "SELECT p.payload, p.lesson, i.topic FROM player p JOIN items i ON i.no = p.no WHERE p.no = ?"
        )
      )
      q.setInt(1, no)
      val row = use(q.executeQuery())
      require(row.next())
      val topic = row.getString(3)
      val lesson = Lesson(
        Json.parse(row.getString(1)).as[JsObject],
        Json.parse(row.getString(2)).as[JsObject],
        PuzzleAngle.find(topic).getOrElse(sys.error(s"Unknown course topic $topic at $no"))
      )
      require((lesson.payload \ "puzzle" \ "id").as[String] == lesson.id.value)
      require(lesson.no == no && lesson.lines.size == 1 && lesson.lines.head.size + 1 == lesson.states.size)
      lesson
    }.get

  final case class Lesson(payload: JsObject, lesson: JsObject, angle: PuzzleAngle):
    val no = (lesson \ "no").as[Int]
    val id = PuzzleId((lesson \ "id").as[String])
    val revision = (lesson \ "revision").as[String]
    val lines = (payload \ "puzzle" \ "playback" \ "solutions").as[List[List[String]]]
    val states = (payload \ "puzzle" \ "solutionStates").as[Vector[JsObject]]
    def json = Json.obj("payload" -> payload, "lesson" -> lesson)
    def weight(provisional: Boolean, win: Boolean): Int =
      val key = if provisional then (if win then "provisionalWinBP" else "provisionalLossBP")
      else if win then "winBP"
      else "lossBP"
      (lesson \ "rating" \ key).as[Int]
    // Reject invented replies, illegal moves and incomplete answer submissions.
    def check(body: JsValue): Option[Play] =
      for
        submitted <- (body \ "id").asOpt[String] if submitted == id.value
        rev <- (body \ "revision").asOpt[String] if rev == revision
        rated <- (body \ "rated").asOpt[Boolean]
        hint <- (body \ "hint").asOpt[Boolean]
        moves <- (body \ "line").asOpt[List[String]]
        if moves.size <= lines.head.size
        index = if hint then moves.size else moves.size - 1
        if index >= 0 && index % 2 == 0 && index < lines.head.size
        if lines.head.startsWith(moves.take(index))
        if hint || (states(index) \ "legalMoves").as[List[String]].contains(moves.last)
        if hint || lines.contains(moves) || !lines.head.startsWith(moves)
      yield Play(
        this,
        hint,
        rated,
        lines.contains(moves),
        (moves.size + 1) / 2,
        (body \ "elapsedMillis").asOpt[Int].filter(_ >= 0)
      )

  final case class Play(
      item: Lesson,
      hint: Boolean,
      rated: Boolean,
      solved: Boolean,
      moves: Int,
      elapsed: Option[Int]
  )
  final case class Progress(completed: Int, hinted: Boolean, missed: Boolean):
    def json = Json.obj("completed" -> completed, "hinted" -> hinted, "missed" -> missed)
