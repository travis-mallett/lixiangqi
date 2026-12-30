package lila.db

import reactivemongo.api.{ DB, WriteConcern }
import reactivemongo.core.errors.DatabaseException

/** The body may be retried in a fresh snapshot. Keep delivery, cache changes and other side effects outside.
  */
object Transaction:
  final class CommitUnknown(cause: Throwable)
      extends RuntimeException("Cannot confirm transaction commit", cause)

  // Only these failures are known to have aborted the transaction. A lost commit reply is different.
  private def contention(error: Throwable) = error match
    case e: DatabaseException => e.code.exists(code => code == 24 || code == 112)
    case _ => false

  def apply[A](database: DB, writeTimeout: FiniteDuration)(
      work: DB => Fu[A]
  )(using Executor, Scheduler): Fu[A] =
    val concern = WriteConcern(
      WriteConcern.Majority,
      j = true,
      fsync = false,
      wtimeout = Some(writeTimeout.toMillis.toInt)
    )
    def attempt(retry: Int): Fu[A] =
      database
        .startSession()
        .flatMap: session =>
          val result = session
            .startTransaction(Some(concern))
            .flatMap: db =>
              work(db).flatMap: value =>
                db.commitTransaction()
                  .inject(value)
                  .recoverWith:
                    case error if !contention(error) => fufail(new CommitUnknown(error))
          result.transformWith:
            case scala.util.Success(value) => session.endSession().inject(value).recover(_ => value)
            case scala.util.Failure(error) =>
              session
                .abortTransaction()
                .recover(_ => session)
                .flatMap(_.endSession())
                .recover(_ => session)
                .flatMap: _ =>
                  if retry < 6 && contention(error) then
                    lila.common.LilaFuture.delay((10L << retry).millis)(attempt(retry + 1))
                  else fufail(error)
    attempt(0)
