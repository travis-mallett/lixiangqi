package lila.round

import chess.{ Color, MoveMetrics }

import lila.core.socket.SocketVersion
import lila.xiangqi.Xiangqi

private class HumanPlay(
    val playerId: GamePlayerId,
    val uci: Xiangqi.Uci,
    val expectedRevision: Int,
    val blur: Boolean,
    val moveMetrics: chess.MoveMetrics = chess.MoveMetrics(),
    val promise: Option[Promise[Unit]] = None
):
  val receivedAt: Long = nowMillis
  def isCurrent(game: Game): Boolean = game.moveRevision == expectedRevision

private case class ByePlayer(playerId: GamePlayerId)
private case class GetSocketStatus(promise: Promise[SocketStatus])
private case class GetGameAndSocketStatus(val promise: Promise[GameAndSocketStatus])
final class SocketStatus(
    val version: SocketVersion,
    whiteOnGame: Boolean,
    whiteIsGone: Boolean,
    blackOnGame: Boolean,
    blackIsGone: Boolean
):
  def onGame(color: Color) = color.fold(whiteOnGame, blackOnGame)
  def isGone(color: Color) = color.fold(whiteIsGone, blackIsGone)
  def colorsOnGame: Set[Color] = Color.all.filter(onGame).toSet
private object SocketStatus:
  val default = SocketStatus(SocketVersion(0), false, false, false, false)
final class GameAndSocketStatus(val game: Game, val socket: SocketStatus)
private case class RoomCrowd(val white: Boolean, val black: Boolean)
