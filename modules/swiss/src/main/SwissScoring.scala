package lila.swiss

import java.nio.charset.StandardCharsets.UTF_8
import reactivemongo.api.bson.*

import lila.core.chess.Rank
import lila.core.swiss.Ranking

import lila.db.dsl.{ *, given }
import lila.mon.extensions.*

final private class SwissScoring(mongo: SwissMongo)(using Executor):

  import BsonHandlers.given

  def compute(id: SwissId, finishing: Boolean = false): Fu[Option[SwissScoring.Result]] =
    mongo.swiss
      .byId[Swiss](id)
      .dmap(_.filter(s => s.isNotFinished && s.isFinishing == finishing))
      .flatMapz: swiss =>
        for
          // During finalization read the roster first. If erasure intervenes, the
          // old roster fails the commit guard instead of scoring new IDs against old pairings.
          (prevPlayers, pairings) <-
            if finishing then fetchPlayers(swiss).flatMap(players => fetchPairings(swiss).map(players -> _))
            else fetchPlayers(swiss).zip(fetchPairings(swiss))
          pairingMap = SwissPairing.toMap(pairings)
          sheets = SwissSheet.many(swiss, prevPlayers, pairingMap)
          withSheets = prevPlayers.zip(sheets).map(SwissSheet.OfPlayer.withSheetPoints)
          players = SwissScoring.computePlayers(swiss.round, withSheets, pairingMap)
          // Final scores are written once, in the same transaction as placements.
          _ <- (!finishing).so:
            prevPlayers.zip(players).withFilter(_ != _).map((_, player) => saveLiveScore(player)).parallelVoid
        yield SwissScoring
          .Result(
            swiss,
            SwissScoring.leaderboard(players.zip(sheets)),
            players.mapBy(_.userId),
            pairingMap
          )
          .some
      .monSuccess(lila.mon.swiss.scoringRecompute)

  // A refresh that began while the game was live can finish after its event queue timed out.
  def saveLiveScore(player: SwissPlayer): Funit =
    mongo.player.update
      .one(
        $id(player.id) ++ $doc(SwissPlayer.Fields.finalRank.$exists(false)),
        SwissScoring.scoreUpdate(player, None)
      )
      .void

  private def fetchPlayers(swiss: Swiss) =
    SwissPlayer.fields: f =>
      mongo.player
        .find($doc(f.swissId -> swiss.id))
        .cursor[SwissPlayer]()
        .listAll()

  private def fetchPairings(swiss: Swiss) =
    (!swiss.isCreated).so:
      SwissPairing.fields: f =>
        mongo.pairing.list[SwissPairing]($doc(f.swissId -> swiss.id))

private object SwissScoring:

  def scoreUpdate(player: SwissPlayer, rank: Option[Int]): Bdoc =
    import BsonHandlers.given
    SwissPlayer.fields: f =>
      val fields = $doc(
        f.points -> player.points,
        f.tieBreak -> player.tieBreak,
        f.score -> player.score,
        f.finalRank -> rank
      )
      player.performance match
        case Some(performance) => $set(fields ++ $doc(f.performance -> performance))
        case None => $set(fields) ++ $unset(f.performance)

  // Match the simple BSON string order used by Fields.rankingSort, including non-BMP names.
  def leaderboard(entries: List[(SwissPlayer, SwissSheet)]) =
    entries.sortWith:
      case ((a, _), (b, _)) =>
        if a.score != b.score then a.score.value > b.score.value
        else
          java.util.Arrays.compareUnsigned(a.userId.value.getBytes(UTF_8), b.userId.value.getBytes(UTF_8)) < 0

  case class Result(
      swiss: Swiss,
      leaderboard: List[(SwissPlayer, SwissSheet)],
      playerMap: SwissPlayer.PlayerMap,
      pairings: SwissPairing.PairingMap
  ):
    lazy val ranking: Ranking = leaderboard.mapWithIndex { case ((player, _), i) =>
      player.userId -> Rank(i + 1)
    }.toMap

    def countOngoingPairings: Int = leaderboard
      .collect:
        case (player, _) if player.present => player.userId
      .flatMap(pairings.get)
      .flatMap(_.get(swiss.round))
      .filter(_.isOngoing)
      .map(_.gameId)
      .distinct
      .size

  def computePlayers(
      rounds: SwissRoundNumber,
      playerSheets: List[SwissSheet.OfPlayer],
      pairingMap: SwissPairing.PairingMap
  ) =
    val playerMap = playerSheets.map(_.player).mapBy(_.userId)
    playerSheets.map:
      case SwissSheet.OfPlayer(player, playerSheet) =>
        val playerPairings: Map[SwissRoundNumber, SwissPairing] =
          (~pairingMap.get(player.userId)).values.mapBy(_.round)
        val pairingsAndByes: List[(SwissRoundNumber, Option[SwissPairing | SwissPairing.Bye])] =
          SwissRoundNumber
            .from((1 to rounds.value).toList)
            .map: round =>
              round -> {
                if player.byes(round) then SwissPairing.Bye(player.userId).some
                else playerPairings.get(round)
              }
        val (tieBreak, perfSum) = pairingsAndByes.foldLeft(0f -> 0f):
          case ((tieBreak, perfSum), (_, Some(pairing: SwissPairing))) =>
            val opponent = playerMap.get(pairing.opponentOf(player.userId))
            val opponentPoints = opponent.so(_.points.value)
            val result = pairing.resultFor(player.userId)
            val newTieBreak = tieBreak + result.fold(opponentPoints / 2)(_.so(opponentPoints))
            val newPerf = perfSum + opponent.so(_.rating.value) + result.so:
              if _ then 500 else -500
            newTieBreak -> newPerf
          case ((tieBreak, perfSum), (round, Some(_: SwissPairing.Bye))) =>
            /* https://handbook.fide.com/files/handbook/C02Standards.pdf
            For tie-break purposes a player who has no opponent will be
            considered as having played against a virtual opponent who has
            the same number of points at the beginning of the round and
            who draws in all the following rounds. For the round itself the
            result by forfeit will be considered as a normal result. */
            val virtualOpponentOutcomes = SwissSheet.Outcome.ForfeitLoss ::
              List.fill((rounds - round).value)(SwissSheet.Outcome.Draw)
            val pointsOfVirtualOpponent =
              playerSheet.pointsAfterRound(round - 1) + SwissSheet.pointsFor(virtualOpponentOutcomes)
            val newTieBreak = tieBreak + pointsOfVirtualOpponent.value
            newTieBreak -> perfSum
          case ((tieBreak, perfSum), (_, None)) =>
            tieBreak -> perfSum

        player
          .copy(
            tieBreak = Swiss.TieBreak(tieBreak),
            performance = playerPairings.nonEmpty.option(Swiss.Performance(perfSum / playerPairings.size))
          )
          .recomputeScore
