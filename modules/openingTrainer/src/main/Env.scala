package lila.openingTrainer

import java.security.MessageDigest
import play.api.Configuration
import play.api.libs.json.*
import play.api.libs.ws.StandaloneWSClient
import lila.core.config.CollName
import lila.core.i18n.Translate
import lila.db.dsl.{ *, given }

final class Env(
    db: lila.db.Db,
    appConfig: Configuration,
    ws: StandaloneWSClient,
    cacheApi: lila.memo.CacheApi
)(using Executor):
  private val coll = db(CollName("opening_trainer"))
  private val master = MasterBook(ws, appConfig.get[String]("explorer.internal_endpoint"), cacheApi)
  private val models = ModelGames(ws, appConfig.get[String]("explorer.internal_endpoint"), cacheApi)
  // Overview screens share this traversal. Editing a repertoire changes the key.
  private val coverage = cacheApi[Repertoire, Coverage](32, "openingTrainer.coverage"):
    _.maximumSize(128)
      .expireAfterWrite(10.minutes)
      .buildAsyncFuture: b =>
        Coverage.inspect(b, Vector.empty, master.apply)
  private val trainer = Trainer(master.apply)
  private case class Record(revision: Int = 0, data: Workbook = Workbook())
  import Workbook.given

  lila.common.Bus.sub[lila.core.user.UserDelete]: del =>
    coll.delete.one($id("u:" + del.id.value)).void

  private def read(id: String): Fu[Record] = coll
    .byId[Bdoc](id)
    .map:
      _.fold(Record())(doc =>
        Record(doc.int("revision").get, Json.parse(doc.getAsOpt[String]("data").get).as[Workbook])
      )

  private def write(id: String, old: Record, next: Workbook): Fu[Boolean] =
    val revision = old.revision + 1
    val payload =
      $doc("revision" -> revision, "data" -> Json.stringify(Json.toJson(next)), "updatedAt" -> nowInstant)
    if old.revision == 0 then
      coll.insert.one(payload ++ $id(id)).inject(true).recover(lila.db.recoverDuplicateKey(_ => false))
    else coll.update.one($doc("_id" -> id, "revision" -> old.revision), $set(payload)).map(_.n == 1)

  private def adopt(account: String, guest: String): Fu[Unit] =
    read(guest).flatMap: g =>
      if g.revision == 0 then fuccess(())
      else
        read(account).flatMap: u =>
          write(account, u, u.data.merge(g.data)).flatMap: saved =>
            if saved then coll.delete.one($doc("_id" -> guest, "revision" -> g.revision)).void
            else fufail(ConcurrentEdit())

  def action(
      user: Option[UserId],
      guestToken: String,
      expected: Int,
      action: String,
      value: String,
      chinese: Boolean,
      studio: Boolean,
      recent: Option[() => Fu[Vector[FinishedOpening]]]
  )(using Translate): Fu[JsObject] =
    require(guestToken.matches("[0-9a-f]{64}"), "Invalid guest session")
    val guest = "g:" + java.util.HexFormat.of.formatHex(
      MessageDigest
        .getInstance("SHA-256")
        .digest(guestToken.getBytes(java.nio.charset.StandardCharsets.US_ASCII))
    )
    val id = user.fold(guest)(u => "u:" + u.value)
    val claim = if user.isDefined && action == "view" then adopt(id, guest) else fuccess(())
    claim
      .flatMap(_ => read(id))
      .flatMap: record =>
        if action != "view" && record.revision != expected then fufail(ConcurrentEdit())
        else
          val now = System.currentTimeMillis
          val modelCommand =
            (record.data.screen == "modelPlay" &&
              Set("view", "model", "modelPrev", "modelNext", "modelHint", "move")(action)) ||
              (record.data.screen == "model" && action == "modelOpen")
          val update =
            if modelCommand
            then models.transition(record.data, action, value, master.examples).map(TrainerResult(_))
            else trainer.act(record.data, action, value, now, recent)
          update
            .flatMap: result =>
              val next = result.workbook
              TrainerView(next, master.apply, coverage.get, master.examples, models.get, recent, chinese, now)
                .render(studio)
                .flatMap: view =>
                  val changed = next != record.data
                  (if changed then write(id, record, next) else fuccess(true)).flatMap: ok =>
                    if !ok then fufail(ConcurrentEdit())
                    else
                      val response =
                        view ++ Json.obj("revision" -> (record.revision + (if changed then 1 else 0)))
                      fuccess(
                        result.outcome.fold(response)(o => response ++ Json.obj("moveOutcome" -> o.toString))
                      )

final case class ConcurrentEdit() extends RuntimeException("Opening repertoire changed")
