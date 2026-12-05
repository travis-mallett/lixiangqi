package lila.app
package mashup

import scala.collection.mutable
import scala.concurrent.Await
import reactivemongo.api.{ AsyncDriver, DB, MongoConnection, WriteConcern }
import reactivemongo.api.bson.*
import lila.db.dsl.{ *, given }
import lila.core.variantStats.{ Result, Stats }
import lila.user.VariantStatsApi
import lila.xiangqi.{ GameVariant, VariantPolicy }

/** Offline, writer-gated replay. The shell wrapper verifies recovery archives before apply. */
object VariantProductMigration:
  val marker = "variant_product_v1"
  private given Executor = scala.concurrent.ExecutionContext.global
  private def await[A](f: Fu[A]): A = Await.result(f, 120.seconds)
  def main(args: Array[String]): Unit =
    require(
      args.length == 3 && Set("preview", "apply")(args(0)),
      "Expected preview|apply, Mongo URI, database"
    )
    val driver = new AsyncDriver()
    try
      val connection = await(MongoConnection.fromString(args(1)).flatMap(driver.connect(_)))
      run(await(connection.database(args(2))), args(0) == "apply")
    finally await(driver.close())

  def run(db: DB, applyWrites: Boolean): Unit =
    import lila.game.BSONHandlers.gameHandler
    import lila.threeKingdoms.BSONHandlers.given
    import lila.study.BSONHandlers.given
    def coll(name: String): Coll = db.collection(name)
    def docs(name: String, selector: Bdoc = $empty) = await(
      coll(name).find(selector).cursor[Bdoc]().listAll()
    )
    if await(coll("schema_migration").exists($id(marker) ++ $doc("state" -> "complete"))) then
      println("Variant product migration already complete")
      return
    val minorKeys = VariantPolicy.catalogue.map(_.key)
    require(
      !await(coll("tournament2").exists($doc("gameVariant" -> $doc("$in" -> minorKeys)))),
      "Unexpected catalogue-variant tournament; preserve and review it before migration"
    )
    docs("study_chapter_flat").foreach: d =>
      val chapter = summon[BSONDocumentReader[lila.study.Chapter]].readTry(d).get
      require(
        GameVariant.fromKey(chapter.root.state.variant).toOption.exists(VariantPolicy.communityContent),
        "Unexpected catalogue-variant study"
      )
    // Inspect all saved frames, including edits and drafts, instead of trusting a cached variant label.
    def checkFrames(value: BSONValue): Unit = value match
      case d: BSONDocument =>
        d.getAsOpt[String]("fen")
          .foreach: fen =>
            require(
              !fen.startsWith("TK1;") && lila.xiangqi.Xiangqi.Fen
                .board(fen)
                .exists(b => VariantPolicy.communityContent(b.variant)),
              "Unexpected catalogue-variant rich message board"
            )
        d.elements.foreach(e => checkFrames(e.value))
      case a: BSONArray => a.values.foreach(checkFrames)
      case _ => ()
    docs("msg_msg", $doc("card.boards" -> $doc("$exists" -> true))).foreach(d => checkFrames(d))
    val duelDocs = docs("game5", $doc("xg.ruleset" -> "manchu-v1"))
    val kingdomDocs = docs("three_kingdoms_game")
    val duels = duelDocs.map(gameHandler.readTry(_).get)
    val kingdoms = kingdomDocs.map(summon[BSONDocumentReader[lila.threeKingdoms.KingdomGame]].readTry(_).get)
    val facts =
      (duels.flatMap(VariantStatsApi.duelResult) ++ kingdoms.filter(_.position.finished).map(_.variantResult))
        .sortBy(r => (r.at, VariantStatsApi.resultKey(r)))
    require(
      facts.size <= 100000,
      "Replay exceeds the audited transaction size; use a separately reviewed staged migration"
    )
    require(facts.map(VariantStatsApi.resultKey).distinct.size == facts.size, "Duplicate variant result")
    val userRepo = new lila.user.UserRepo(coll("user4"))
    val accounts = await(userRepo.byIds(facts.flatMap(_.users).distinct)).map(u => u.id -> u).toMap
    val eligibleUsers = accounts.values.filter(u => u.rankable && !u.lame && u.noBot).map(_.id).toSet
    val output = mutable.Map.empty[(UserId, GameVariant), Stats]
    var eligibleCount = 0
    val receipts = facts.map: original =>
      val fact = original.copy(participants =
        original.participants.map(p => p.copy(bot = p.bot || p.userId.flatMap(accounts.get).exists(_.isBot)))
      )
      val humans = fact.participants.filterNot(_.bot).flatMap(_.userId).filter(accounts.contains).toList
      val eligible = fact.eligible && fact.users.forall(eligibleUsers.contains)
      if eligible then eligibleCount += 1
      val before = humans.flatMap(id => output.get(id -> fact.variant).map(id -> _)).toMap
      VariantStatsApi
        .settle(fact, humans, before, eligibleUsers)
        .foreach(s => output(s.userId -> s.variant) = s)
      VariantStatsApi.writeResult(fact) ++ $doc(
        "eligible" -> eligible,
        "humans" -> humans,
        "model" -> lila.rating.EstimatedElo.version
      )
    println(
      s"${facts.size} completed results, $eligibleCount eligible, ${output.size} player/variant statistics"
    )
    if !applyWrites then return
    val session = await(db.startSession())
    try
      val tx = await(
        session.startTransaction(
          Some(WriteConcern(WriteConcern.Majority, j = true, fsync = false, wtimeout = Some(10000)))
        )
      )
      def target(name: String): Coll = tx.collection(name)
      def count(name: String, selector: Bdoc = $empty): Int =
        val collection = target(name)
        await(collection.aggregateOne(): framework =>
          import framework.*
          Match(selector) -> List(Count("n")))
          .flatMap(_.getAsOpt[Int]("n"))
          .getOrElse(0)
      require(
        count("variant_result") == 0 && count("variant_stats") == 0,
        "Existing estimates without migration marker; restore the verified originals before retrying"
      )
      receipts.foreach(d => await(target("variant_result").insert.one(d)))
      output.values.foreach(s => await(target("variant_stats").insert.one(VariantStatsApi.writeStats(s))))
      val oldTracks = minorKeys.flatMap(k => List(k, k + "Correspondence"))
      val retired = $doc(
        oldTracks.flatMap(k => List(s"ranks.$k" -> BSONBoolean(true), s"rankHistory.$k" -> BSONBoolean(true)))
      )
      await(target("user_perf").update.one($empty, $doc("$unset" -> retired), multi = true))
      await(
        target("game5").update.one(
          $doc("xg.ruleset" -> "manchu-v1"),
          $set("ra" -> false) ++ $unset("rt", "p0.rk", "p1.rk"),
          multi = true
        )
      )
      await(
        target("game5").update.one(
          $doc("xg.ruleset" -> "manchu-v1") ++ lila.game.Query.finished,
          $set("variantStats" -> 1),
          multi = true
        )
      )
      await(target("three_kingdoms_game").update.one($empty, $unset("rated", "seats.$[].rank"), multi = true))
      await(target("three_kingdoms_challenge").update.one($empty, $unset("ranked"), multi = true))
      val affected = (duels.flatMap(_.userIds) ++ kingdoms.flatMap(_.userIds)).distinct
      affected.foreach: id =>
        val n = count(
          "game5",
          lila.game.Query.ranked(id) ++ $doc("s" -> $doc("$gte" -> chess.Status.Mate.id))
        )
        await(target("user4").update.one($id(id), $set("count.rated" -> n)))
      require(count("variant_result") == facts.size, "Result count mismatch")
      output.values.foreach: expected =>
        val stored = await(
          target("variant_stats").byId[Bdoc](VariantStatsApi.key(expected.userId, expected.variant))
        ).get
        require(VariantStatsApi.readStats(stored) == expected, "Replayed statistic mismatch")
      await(
        target("schema_migration").insert.one(
          $id(marker) ++ $doc(
            "state" -> "complete",
            "at" -> nowInstant,
            "results" -> facts.size,
            "eligible" -> eligibleCount,
            "model" -> lila.rating.EstimatedElo.version
          )
        )
      )
      await(tx.commitTransaction())
    catch
      case error: Throwable =>
        await(session.abortTransaction().recover { case _ => session })
        throw error
    finally await(session.endSession())
