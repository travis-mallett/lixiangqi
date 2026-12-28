package lila.puzzle

import reactivemongo.api.{ DB, MongoConnection, ReadPreference, WriteConcern }
import reactivemongo.core.errors.DatabaseException

import lila.common.LilaFuture
import lila.db.AsyncColl
import lila.db.dsl.{ *, given }

/** One immutable acknowledgement per caller, puzzle and attempt. The callbacks use the supplied transaction
  * for every mutable result, including the round, player performance and history, puzzle statistics, and
  * public play count.
  */
final class PuzzleMobileAttempts(
    attempts: AsyncColl,
    puzzles: AsyncColl,
    checkSignedStore: () => Funit = () => funit
)(using Executor, Scheduler):
  import PuzzleMobileAttempts.*

  def deliver[A](owner: Option[UserId], id: PuzzleId, token: String)(
      apply: DB => Fu[Option[(PuzzleWin, Int, A)]]
  ): Fu[Option[(Acknowledgement, Option[A])]] =
    val key = owner.fold("guest")(u => s"user:$u") + s":$id:$token"
    def save(): Fu[Option[(Acknowledgement, Option[A])]] = transaction(): db =>
      val ledger = db.collection[Coll](attempts.name.value)
      ledger
        .one[Bdoc]($id(key))
        .flatMap:
          case Some(saved) =>
            fuccess(
              Some(
                (Acknowledgement(PuzzleWin(saved.getAsOpt[Boolean]("win").get), saved.int("diff").get), None)
              )
            )
          case None =>
            apply(db).flatMap:
              case None => fuccess(None)
              case Some((win, diff, value)) =>
                ledger.insert
                  .one($doc("_id" -> key, "win" -> win.yes, "diff" -> diff, "at" -> nowInstant))
                  .inject(Some((Acknowledgement(win, diff), Some(value))))
    if owner.isEmpty then save() else checkSignedStore().flatMap(_ => save())

  def signedTransaction[A](work: DB => Fu[A]): Fu[A] =
    checkSignedStore().flatMap(_ => transaction()(work))

  def guest(id: PuzzleId, token: String, win: PuzzleWin): Fu[Boolean] =
    deliver(None, id, token): db =>
      db.collection[Coll](puzzles.name.value)
        .update
        .one($id(id), $inc(Puzzle.BSONFields.plays -> 1))
        .map(result => Option.when(result.n == 1)((win, 0, ())))
    .map(_.isDefined)

  private def transaction[A](retry: Int = 0)(work: DB => Fu[A]): Fu[A] = attempts: coll =>
    coll.db
      .startSession()
      .flatMap: session =>
        val result = session
          .startTransaction(
            Some(WriteConcern(WriteConcern.Majority, j = true, fsync = false, wtimeout = Some(10000)))
          )
          .flatMap(db => work(db).flatMap(value => db.commitTransaction().inject(value)))
        result.transformWith:
          case scala.util.Success(value) => session.endSession().inject(value)
          case scala.util.Failure(error) =>
            session
              .abortTransaction()
              .recover { case _ => session }
              .flatMap(_.endSession())
              .recover { case _ => session }
              .flatMap: _ =>
                error match
                  // LockTimeout and WriteConflict abort the transaction. Give the winner time to commit
                  // so a fresh snapshot can see its receipt. Never replay an ambiguous commit here:
                  // course and legacy submissions may have no attempt key.
                  case e: DatabaseException if retry < 5 && e.code.exists(c => c == 24 || c == 112) =>
                    LilaFuture.delay((25L << retry).millis)(transaction(retry + 1)(work))
                  case _ => fufail(error)

object PuzzleMobileAttempts:
  private[puzzle] def checkStores(uris: List[String])(databases: => Fu[List[DB]])(using Executor): Funit =
    Future
      .traverse(uris.distinct)(MongoConnection.fromString(_).map(_.hosts.toSet))
      .flatMap: seeds =>
        if seeds.reduce(_ intersect _).nonEmpty then funit
        else
          databases.flatMap: dbs =>
            Future
              .traverse(dbs)(topology)
              .map: deployments =>
                require(
                  deployments.reduce(_ intersect _).nonEmpty,
                  "Mobile puzzle scoring requires puzzle, account and history collections on one MongoDB deployment"
                )

  private def topology(db: DB)(using Executor): Fu[Set[String]] =
    db.runCommand($doc("hello" -> 1), db.failoverStrategy)
      .one[Bdoc](ReadPreference.primary)
      .flatMap: hello =>
        if hello.getAsOpt[String]("msg").contains("isdbgrid") then
          db.connection
            .database("config")
            .flatMap(_.collection[Coll]("version").byId[Bdoc](1))
            .map: config =>
              config
                .flatMap(_.getAsOpt[reactivemongo.api.bson.BSONObjectID]("clusterId"))
                .map(_.stringify)
                .toSet
        else
          fuccess:
            (for
              name <- hello.getAsOpt[String]("setName").toList
              host <- hello.getAsOpt[List[String]]("hosts").toList.flatten
            yield s"$name/$host").toSet

  case class Acknowledgement(win: PuzzleWin, diff: Int)
  private[puzzle] def readWrite[A](collection: AsyncColl, db: Option[DB])(work: Coll => Fu[A]): Fu[A] =
    db.fold(collection(work))(db => work(db.collection[Coll](collection.name.value)))
