package controllers

import java.time.{ DayOfWeek, Instant, ZoneId, ZonedDateTime }
import java.time.temporal.TemporalAdjusters
import play.api.libs.json.{ JsNull, JsValue, Json }
import play.api.libs.ws.{ JsonBodyReadables, JsonBodyWritables, StandaloneWSClient }
import play.api.mvc.Result

import lila.app.*
import lila.app.mashup.CatalogRecord
import lila.ui.Page

final class GameCatalog(env: Env, ws: StandaloneWSClient) extends LilaController(env):

  private val pacificTime = ZoneId.of("America/Los_Angeles")
  private val endpoint = env.config.get[String]("explorer.internal_endpoint").stripSuffix("/")

  private def record(kind: String, name: String)(view: CatalogRecord => Page)(using Context): Fu[Result] =
    import JsonBodyReadables.*, JsonBodyWritables.*
    ws.url(s"$endpoint/games/$kind")
      .withRequestTimeout(10.seconds)
      .post(Json.obj(kind -> name, "view" -> "identity"))
      .flatMap: response =>
        if response.status != 200 then fuccess(ServiceUnavailable)
        else
          val json = response.body[JsValue]
          if !(json \ "available").as[Boolean] then fuccess(ServiceUnavailable)
          else
            (json \ kind).get match
              case JsNull => notFound
              case value => Ok.page(view(value.as[CatalogRecord]))

  private def onCatalogUnavailable: PartialFunction[Throwable, Result] =
    case _: java.io.IOException | _: java.util.concurrent.TimeoutException => ServiceUnavailable

  private def currentWeekStart: Instant =
    ZonedDateTime
      .now(pacificTime)
      .toLocalDate
      .`with`(TemporalAdjusters.previousOrSame(DayOfWeek.SUNDAY))
      .atStartOfDay(pacificTime)
      .toInstant

  private val nativeWeeklyCount = env.memo.cacheApi[Instant, Int](2, "gameCatalog.nativeWeeklyCount"):
    _.expireAfterWrite(1.minute)
      .maximumSize(2)
      .buildAsyncFuture: start =>
        env.game.gameRepo.count(_.createdSince(start))

  def index = Open(serveIndex)
  def indexLang = LangPage(routes.GameCatalog.index)(serveIndex)

  private def serveIndex(using Context) =
    nativeWeeklyCount
      .get(currentWeekStart)
      .flatMap: count =>
        Ok.page(views.xiangqi.gamesDatabase(env.fishnet.explorerEndpoint, count))

  def player(player: String) = Open:
    val normalized = player.trim
    if normalized.isEmpty || normalized.length > 100 then BadRequest("Invalid database player")
    else
      env.playerDirectory.repo.player
        .resolve(normalized)
        .flatMap:
          case Some(player) =>
            fuccess(
              Redirect(
                routes.PlayerDirectory.show(player.id, player.slug).url,
                ctx.req.queryString - "player",
                301
              )
            )
          case None =>
            record("player", normalized): facts =>
              views.xiangqi.databasePlayer(env.fishnet.explorerEndpoint, normalized, facts)
        .recover(onCatalogUnavailable)

  def event(event: String) = Open:
    val normalized = event.trim
    if normalized.isEmpty || normalized.length > 100 then BadRequest("Invalid database event")
    else
      record("event", normalized)(facts =>
        views.xiangqi.databaseEvent(env.fishnet.explorerEndpoint, normalized, facts)
      )
        .recover(onCatalogUnavailable)
