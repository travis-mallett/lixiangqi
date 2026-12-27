package lila.study

import chess.format.Fen
import lila.xiangqi.UciPath
import lila.xiangqi.XiangqiJson.given

import lila.tree.Branch

private enum ExplorerGameId:
  case Local(id: GameId)
  case Catalog(id: String)

private object ExplorerGameId:
  private val canonical = "g:[a-f0-9]{32}".r

  def parse(value: String): Option[ExplorerGameId] =
    if GameId.validate(GameId(value)) then Some(Local(GameId(value)))
    else Option.when(canonical.matches(value))(Catalog(value))

private case class ExplorerGame(ch: StudyChapterId, path: UciPath, gameId: ExplorerGameId, insert: Boolean):
  def chapterId = ch
  val position = Position.Ref(chapterId, path)

case class Who(u: UserId, sri: lila.core.socket.Sri):
  def myId = u.into(MyId)
case class RelayToggle(studyId: StudyId, v: Boolean, who: Who)
case class Kick(studyId: StudyId, userId: UserId, who: MyId)
case class IsOfficialRelay(studyId: StudyId, promise: Promise[Boolean])

case class AddNode(
    studyId: StudyId,
    positionRef: Position.Ref,
    node: lila.tree.Root => Either[chess.ErrorStr, Branch],
    opts: MoveOpts,
    relay: Option[Chapter.Relay] = None
)(using val who: Who)

enum StudyGroup:
  case all, mine, mineMember, minePublic, minePrivate, mineLikes, byOwner, staffPicks, search
  case topic(name: Option[StudyTopic])
  def isTopic: Boolean = this match
    case StudyGroup.topic(_) => true
    case _ => false
  def isPersonal: Boolean = this match
    case StudyGroup.mine | StudyGroup.mineMember | StudyGroup.minePublic | StudyGroup.minePrivate => true
    case _ => false
