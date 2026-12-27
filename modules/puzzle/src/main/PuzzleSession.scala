package lila.puzzle

import lila.memo.CacheApi
import chess.IntRating

private case class PuzzleSession(
    settings: PuzzleSettings,
    path: PuzzlePath.Id,
    positionInPath: Int,
    rating: IntRating,
    previousPaths: Set[PuzzlePath.Id] = Set.empty
):
  def switchTo(pathId: PuzzlePath.Id) = copy(
    path = pathId,
    previousPaths = previousPaths + pathId,
    positionInPath = 0
  )
  def forward(nb: Int) = copy(positionInPath = positionInPath + nb)
  def next = forward(1)

  def brandNew = positionInPath == 0

  // A solver side is explicit on every request. Only difficulty carries over when omitted.
  def renewal(
      angle: PuzzleAngle,
      color: Option[Color],
      difficulty: Option[PuzzleDifficulty],
      currentRating: IntRating
  ): Option[(String, PuzzleSettings)] =
    val requested = PuzzleSettings(difficulty | settings.difficulty, color)
    if path.angle != angle then Some("wrongAngle" -> requested)
    else if requested != settings then Some("settings" -> requested)
    else if !brandNew && Math.abs((currentRating - rating).value) > 100 then Some("flush" -> requested)
    else None

  override def toString = s"$path:$positionInPath($settings)"

case class PuzzleSettings(
    difficulty: PuzzleDifficulty,
    color: Option[Color]
)
object PuzzleSettings:
  val default = PuzzleSettings(PuzzleDifficulty.default, none)

final class PuzzleSessionApi(pathApi: PuzzlePathApi, cacheApi: CacheApi)(using Executor):

  def onComplete(userId: UserId, angle: PuzzleAngle, nb: Int = 1): Funit =
    sessions
      .getIfPresent(userId)
      .so:
        _.map: session =>
          // yes, even if the completed puzzle was not the current session puzzle
          // in that case we just skip a puzzle on the path, which doesn't matter
          if session.path.angle == angle then sessions.put(userId, fuccess(session.forward(nb)))

  def getDifficulty(user: User): Fu[PuzzleDifficulty] =
    sessions
      .getIfPresent(user.id)
      .fold[Fu[PuzzleDifficulty]](fuccess(PuzzleDifficulty.default))(_.dmap(_.settings.difficulty))

  private[puzzle] def set(session: PuzzleSession)(using me: Me) = sessions.put(me.userId, fuccess(session))

  private val sessions = cacheApi.notLoading[UserId, PuzzleSession](16_384, "puzzle.session"):
    _.expireAfterWrite(1.hour).buildAsync()

  private[puzzle] def continueOrCreateSessionFor(
      angle: PuzzleAngle,
      color: Option[Color],
      difficulty: Option[PuzzleDifficulty]
  )(using me: Me, perf: Perf): Fu[PuzzleSession] =
    sessions
      .getFuture(
        me.userId,
        _ => createSessionFor("miss")(angle, PuzzleSettings(difficulty | PuzzleDifficulty.default, color))
      )
      .flatMap: current =>
        current.renewal(angle, color, difficulty, perf.intRating) match
          case Some((reason, settings)) =>
            createSessionFor(reason)(angle, settings).tap { sessions.put(me.userId, _) }
          case None => fuccess(current)

  private def createSessionFor(reason: String)(angle: PuzzleAngle, settings: PuzzleSettings)(using
      me: Me,
      perf: Perf
  ): Fu[PuzzleSession] =
    pathApi
      .nextFor(s"session.$reason")(angle, PuzzleTier.top, settings.difficulty, Set.empty)
      .orFail(s"No puzzle path found for ${me.username}, angle: $angle")
      .map(pathId => PuzzleSession(settings, pathId, 0, perf.intRating))
