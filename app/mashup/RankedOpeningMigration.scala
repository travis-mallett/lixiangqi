package lila.app
package mashup

import scala.concurrent.Await
import reactivemongo.api.{ AsyncDriver, DB, MongoConnection, WriteConcern }
import reactivemongo.api.bson.*

import lila.core.game.Game
import lila.core.rank.{ RankPerf, RankTrackId }
import lila.db.BSON
import lila.db.dsl.{ *, given }
import lila.game.{ BSONHandlers, Crosstable, Query }
import lila.threeKingdoms.KingdomGame
import lila.threeKingdoms.BSONHandlers.given
import lila.user.VariantStatsApi
import lila.rating.RankPolicy
import lila.rating.UserPerfs.rankPerfHandler

/** Offline repair. The deployment wrapper stops writers and verifies recovery archives before apply. */
object RankedOpeningMigration:
  private val marker = "ranked_openings_v1"
  private given Executor = scala.concurrent.ExecutionContext.global
  private def await[A](future: Fu[A]): A = Await.result(future, 90.seconds)

  def main(args: Array[String]): Unit =
    require(
      args.length == 3 && Set("preview", "apply")(args(0)),
      "Expected preview|apply, Mongo URI, database"
    )
    val driver = new AsyncDriver()
    try
      val conn = await(MongoConnection.fromString(args(1)).flatMap(driver.connect(_)))
      run(await(conn.database(args(2))), args(0) == "apply")
    finally await(driver.close())

  private case class Patch(collection: String, id: String, fields: Bdoc, remove: List[String] = Nil):
    def write(tx: DB): Unit =
      val coll: Coll = tx.collection(collection)
      val result = await(coll.update.one($id(id), $doc("$set" -> fields) ++ $unset(remove)))
      require(result.n == 1, s"Missing $collection/$id")
      val absent = $doc(remove.map(field => field -> $doc("$exists" -> false)))
      require(
        await(coll.find($id(id) ++ fields ++ absent, Some($doc("_id" -> true))).one[Bdoc]).isDefined,
        s"Verification failed for $collection/$id"
      )

  private val candidates =
    Query.finished ++ $doc("pgni".$exists(false), "tid".$exists(false), "iid".$exists(false)) ++ $doc(
      "$expr" -> $doc("$lt" -> $arr($doc("$subtract" -> $arr("$t", $doc("$ifNull" -> $arr("$st", 0)))), 2))
    )

  private def shortGames(games: Coll) =
    await(games.find(candidates).cursor[Bdoc]().listAll())
      .map(doc => BSONHandlers.gameHandler.readTry(doc).get -> doc)
      .filter(_._1.rankedNoStart)

  def run(db: DB, applyWrites: Boolean): Unit =
    val markers: Coll = db.collection("schema_migration")
    if await(markers.exists($id(marker) ++ $doc("state" -> "complete"))) then
      println("Ranked opening repair already complete")
      return
    require(!await(markers.exists($id(marker))), "Unexpected ranked opening migration state")
    val games: Coll = db.collection("game5")
    val openings = shortGames(games).map: (game, doc) =>
      require(
        game.rankedNoStart && game.finished && game.twoUserIds.isDefined && game.nonAi &&
          !game.isPgnImport && game.playedPlies.value == game.xiangqi.moves.size &&
          doc.int("t").contains(game.ply.value),
        s"Unexpected ranked opening ${game.id}"
      )
      require(doc.string("wid") == game.winnerUserId.map(_.value), s"Inconsistent winner ${game.id}")
      game
    val triples: Coll = db.collection("three_kingdoms_game")
    val kingdoms = await(
      triples
        .find($doc("finished" -> true, "tournamentId".$exists(false), "aborted" -> $doc("$ne" -> true)))
        .cursor[Bdoc]()
        .listAll()
    ).flatMap: doc =>
      val g = summon[BSONDocumentReader[KingdomGame]].readTry(doc).get
      Option.when(g.estimateOpening && g.missingMove)(g -> doc.getAsOpt[Boolean]("accounted").contains(true))
    val kingdomPatches = kingdoms.map: (g, _) =>
      Patch(
        "three_kingdoms_game",
        g.id.value,
        $doc(
          "aborted" -> true,
          "settled" -> true,
          "winners" -> $arr(),
          "losers" -> $arr(),
          "draws" -> $arr()
        ),
        List("accounted")
      )
    val kingdomCounts = kingdoms
      .filter(_._2)
      .flatMap: (g, _) =>
        g.userIds.map: user =>
          val k = g.playerOf(user).get
          user -> (if g.placement(k).contains(1d) then "win"
                   else if g.position.eliminated.exists(_.player == k) then "loss"
                   else "draw")
    val otherCounts = kingdomCounts.groupMap(_._1)(_._2)
    val facts = openings.flatMap(VariantStatsApi.duelResult) ::: kingdoms.map(_._1.variantResult)
    val (ledgerIds, estimates) = rebuildEstimates(db, facts)
    val excluded = openings.map(_.id).toSet
    val affected = openings.flatMap(g => g.userIds.map(_ -> g)).groupMap(_._1)(_._2)
    val players = affected.keySet ++ otherCounts.keySet
    val accounts = players.toList.flatMap: user =>
      val removed = affected.getOrElse(user, Nil)
      val counts = countPatch(db, user, removed, otherCounts.getOrElse(user, Nil))
      val ranks = removed
        .filter(_.ranked)
        .groupBy(_.rankTrack.get)
        .toList
        .flatMap: (track, results) =>
          replay(db, user, track, results, excluded)
      counts :: ranks
    val pairs = openings
      .groupBy(_.userIds.map(_.value).sorted.mkString("/"))
      .toList
      .flatMap: (key, removed) =>
        pairPatches(db, key, removed)
    val patches = openings.map(abortPatch) ::: accounts ::: pairs ::: kingdomPatches ::: estimates
    println(
      s"${openings.size + kingdoms.size} rated openings, ${players.size} players, ${patches.count(_.collection == "user_perf")} rank accounts, ${patches.size} updates"
    )
    if applyWrites then
      val session = await(db.startSession())
      try
        val tx = await(
          session.startTransaction(
            Some(WriteConcern(WriteConcern.Majority, j = true, fsync = false, wtimeout = Some(10000)))
          )
        )
        patches.foreach(_.write(tx))
        val ledger: Coll = tx.collection("variant_result")
        ledgerIds.foreach: id =>
          require(await(ledger.delete.one($id(id))).n == 1, s"Missing variant receipt $id")
        require(shortGames(tx.collection("game5")).isEmpty, "Uncorrected ranked openings remain")
        val completed: Coll = tx.collection("schema_migration")
        await(
          completed.insert.one(
            $id(marker) ++ $doc(
              "state" -> "complete",
              "games" -> (openings.size + kingdoms.size),
              "players" -> players.size,
              "at" -> nowInstant
            )
          )
        )
        await(tx.commitTransaction())
      catch
        case error: Throwable =>
          await(session.abortTransaction().recover { case _ => session })
          throw error
      finally await(session.endSession())

  private def rebuildEstimates(
      db: DB,
      facts: List[lila.core.variantStats.Result]
  ): (List[String], List[Patch]) =
    val ledger: Coll = db.collection("variant_result")
    val stats: Coll = db.collection("variant_stats")
    val plans = facts
      .groupBy(_.variant)
      .toList
      .map: (variant, removed) =>
        val ids = removed.map(VariantStatsApi.resultKey).toSet
        val selection = $doc("variant" -> variant.key)
        val rows = await(ledger.find(selection).sort($doc("at" -> 1, "_id" -> 1)).cursor[Bdoc]().listAll())
        val (discard, keep) = rows.partition(d => ids(d.string("_id").get))
        val counts = discard.flatMap: row =>
          val result = VariantStatsApi.readResult(row)
          require(result.participants.forall(!_.bot), s"Unexpected bot in ${result.id}")
          row.getAsOpt[List[UserId]]("humans").get
        val removedCounts = counts.groupMapReduce(identity)(_ => 1)(_ + _)
        val estimates =
          VariantStatsApi.replayEstimates(keep.filter(_.getAsOpt[Boolean]("eligible").contains(true)))
        val before = await(stats.find(selection).cursor[Bdoc]().listAll()).map(VariantStatsApi.readStats)
        require(
          (counts.toSet ++ estimates.keySet).subsetOf(before.map(_.userId).toSet),
          s"Missing statistics for ${variant.key}"
        )
        val changes = before.flatMap: old =>
          val human = old.human - removedCounts.getOrElse(old.userId, 0)
          require(human >= 0, s"Inconsistent human count for ${old.userId}")
          val next = estimates.getOrElse(old.userId, lila.core.variantStats.Estimate())
          Option.when(human != old.human || next != old.estimate)(
            Patch(
              "variant_stats",
              VariantStatsApi.key(old.userId, variant),
              $doc(
                "human" -> human,
                "mean" -> next.mean,
                "deviation" -> next.deviation,
                "games" -> next.games
              )
            )
          )
        discard.map(_.string("_id").get) -> changes
    plans.flatMap(_._1) -> plans.flatMap(_._2)

  private def abortPatch(g: Game): Patch =
    // Flagged clock histories omit the terminal zero. Re-encode them for the new status.
    val clocks = if g.flagged.isDefined && g.clockHistory.isDefined then
      val encoded = BSONHandlers.gameHandler.writeTry(g.copy(status = chess.Status.Aborted)).get
      $doc(encoded.elements.filter(e => e.name == "cw" || e.name == "cb").map(e => e.name -> e.value).toList)
    else $empty
    Patch(
      "game5",
      g.id.value,
      $doc("s" -> chess.Status.Aborted.id) ++ clocks,
      List("w", "wid", "ab", "p0.rk.d", "p0.rk.a", "p1.rk.d", "p1.rk.a", "p0.d", "p1.d")
    )

  private def countPatch(db: DB, user: UserId, removed: List[Game], other: List[String]): Patch =
    val users: Coll = db.collection("user4")
    val old = await(users.byId[Bdoc](user))
      .flatMap(_.child("count"))
      .getOrElse(sys.error(s"Missing counts for $user"))
    val outcomes = other ::: removed.map: g =>
      if g.drawn then "draw" else if g.winnerUserId.contains(user) then "win" else "loss"
    val fields = (List("game", "rated") ::: outcomes.distinct).map: name =>
      val n = if name == "game" then outcomes.size
      else if name == "rated" then removed.count(_.ranked)
      else outcomes.count(_ == name)
      val next = old.int(name).getOrElse(0) - n
      require(next >= 0, s"Inconsistent count.$name for $user")
      s"count.$name" -> BSONInteger(next)
    Patch("user4", user.value, $doc(fields))

  /** The score at game creation determines the stake, even for overlapping correspondence games. Only
    * previously settled games participate. Reapplying the policy accounts for the score floor.
    */
  private def replay(
      db: DB,
      user: UserId,
      track: RankTrackId,
      removed: List[Game],
      excluded: Set[GameId]
  ): List[Patch] =
    val perfs: Coll = db.collection("user_perf")
    val key = track.value
    val stored = await(perfs.byId[Bdoc](user))
      .flatMap(_.child("ranks"))
      .flatMap(_.child(key))
      .map(rankPerfHandler.readTry(_).get)
    removed.foreach: g =>
      val seats = g.players.all.flatMap(_.rank)
      require(
        seats.size == 2 && seats.forall(s => s.track == track && s.diff.isDefined == s.after.isDefined) &&
          seats.head.diff.isDefined == seats.last.diff.isDefined,
        s"Partial rank receipts for ${g.id}"
      )
      require(seats.head.diff.isEmpty || stored.isDefined, s"Missing rank account for $user/$key")
      require(
        seats.head.diff.isDefined || !stored.exists(_.hasSettled(g.id)),
        s"Missing settlement for ${g.id}"
      )
    if !removed.exists(_.whitePlayer.rank.exists(_.diff.isDefined)) then return Nil
    val prior = stored.get
    require(prior.restoredGames.isEmpty, s"Review fair-play refunds before replaying $user/$key")
    val games: Coll = db.collection("game5")
    val settled = Query.finished ++ $doc(
      "rt" -> key,
      "us" -> user,
      "$or" -> $arr($doc("p0.rk.d".$exists(true)), $doc("p1.rk.d".$exists(true)))
    )
    val projection = $doc(
      "is" -> true,
      "us" -> true,
      "s" -> true,
      "w" -> true,
      "p0.rk" -> true,
      "p1.rk" -> true,
      "co" -> true,
      "ua" -> true,
      "ca" -> true
    )
    val rows = await(
      games.find(settled, Some(projection)).sort($doc("co" -> 1, "_id" -> 1)).cursor[Bdoc]().listAll()
    )
    val policy = RankPolicy(track)
    var original = policy.initial
    var corrected = policy.initial
    var days = $empty
    val changes = rows.flatMap: row =>
      val r = new BSON.Reader(row)
      val game = BSONHandlers.lightGameReader.readTry(row).get
      val seats = chess.ByColor: color =>
        lila.game.Player.from(game, color, r.str("is"), r.get[Bdoc](color.fold("p0", "p1")))
      val color = seats.findColor(_.userId.contains(user)).get
      val snapshot = seats(color).rank.get
      val end = r.date("co")
      val at = r.dateD("ua", r.date("ca"))
      val delta = policy
        .settle(seats.white.rank.get, seats.black.rank.get, chess.Outcome(game.win))
        .fold(msg => sys.error(s"${game.id}: $msg"), s => color.fold(s.red, s.black))
      def applyResult(perf: RankPerf) =
        policy.applyResult(perf, delta, game.win.contains(color), game.win.isEmpty, at, game.id)
      original = applyResult(original)
      require(
        snapshot.track == track && snapshot.diff == original.settlement(game.id) &&
          snapshot.after.contains(policy.catalog.code(original.score)),
        s"Cannot reproduce settlement for ${game.id}/$user"
      )
      if excluded(game.id) then Nil
      else
        corrected = applyResult(corrected)
        val day = end.toString.take(10)
        days = (days -- day) ++ $doc(day -> corrected.score.value)
        val after = policy.catalog.code(corrected.score)
        val diff = corrected.settlement(game.id).get
        val field = color.fold("p0.rk", "p1.rk")
        Option
          .when(!snapshot.diff.contains(diff) || !snapshot.after.contains(after))(
            Patch("game5", game.id.value, $doc(s"$field.d" -> diff.value, s"$field.a" -> after.value))
          )
          .toList
    require(original.copy(latest = prior.latest) == prior, s"Cannot reproduce prior rank for $user/$key")
    val account = if corrected.games == 0 then
      Patch("user_perf", user.value, $empty, List(s"ranks.$key", s"rankHistory.$key"))
    else Patch("user_perf", user.value, $doc(s"ranks.$key" -> corrected, s"rankHistory.$key" -> days))
    account :: changes

  private def pairPatches(db: DB, key: String, removed: List[Game]): List[Patch] =
    val users = removed.head.userIds.sortBy(_.value)
    val table: Coll = db.collection("crosstable2")
    val matchup: Coll = db.collection("matchup")
    val games: Coll = db.collection("game5")
    val pair = Query.finished ++ $doc("us" -> $doc("$all" -> users), "pgni" -> $doc("$exists" -> false))
    val rows = await(
      games
        .find(pair, Some($doc("w" -> true, "us" -> true, "co" -> true)))
        .sort($doc("co" -> -1, "_id" -> -1))
        .cursor[Bdoc]()
        .listAll()
    )
    val excluded = removed.map(_.id.value).toSet
    def score(row: Bdoc) = row
      .getAsOpt[Boolean]("w")
      .fold(5): white =>
        if row.getAsOpt[List[UserId]]("us").get(if white then 0 else 1) == users.head then 10 else 0
    def rebuild(name: String, current: Bdoc): Patch =
      val total = current.int("s1").getOrElse(0) + current.int("s2").getOrElse(0)
      val history = if name == "matchup" then rows.take(total / 10) else rows
      require(
        history.size * 10 == total && history.map(score).sum == current.int("s1").getOrElse(0),
        s"Cannot reconcile $name/$key"
      )
      val kept = history.filterNot(row => excluded(row.string("_id").get))
      val s1 = kept.map(score).sum
      val values = $doc("s1" -> s1, "s2" -> (kept.size * 10 - s1))
      if name == "matchup" then
        Patch(name, key, values ++ $doc("d" -> kept.headOption.flatMap(_.getAsOpt[Instant]("co"))))
      else
        val recent = kept
          .take(Crosstable.maxGames)
          .reverse
          .map: row =>
            row.string("_id").get + (score(row) match
              case 10 => ""
              case 5 => "="
              case _ => "-")
        Patch(name, key, values ++ $doc("r" -> recent))
    List(
      await(table.byId[Bdoc](key)).map(rebuild("crosstable2", _)),
      await(matchup.byId[Bdoc](key)).map(rebuild("matchup", _))
    ).flatten
