package controllers
package openings

import play.api.mvc.Result
import scalalib.model.Language
import lila.app.*
import lila.i18n.LangPicker
import lila.core.userId.UserId
import lila.openingTrainer.FinishedOpening

final class OpeningTrainer(env: Env) extends LilaController(env):
  def home = Open(serve)
  def homeLang(lang: Language) = LangPage(routes.OpeningTrainer.home)(serve)(lang)

  private def serve(using Context): Fu[Result] =
    Ok.page(views.openingTrainer(env.fishnet.explorerEndpoint)).map(_.enforceCrossSiteIsolation)

  private val recentOpenings =
    env.memo.cacheApi[UserId, Vector[FinishedOpening]](32, "openingTrainer.recentGames"):
      _.maximumSize(256).expireAfterWrite(1.minute).buildAsyncFuture(recentGames)

  def action = OpenOrScopedBody(parse.json(maxLength = 8192))(_.Mobile.OpeningTrainer): ctx ?=>
    val json = ctx.body.body
    val guest = (json \ "guest").asOpt[String].getOrElse("")
    val command = (json \ "action").asOpt[String].getOrElse("view")
    val value = (json \ "value").asOpt[String].getOrElse("")
    val revision = (json \ "revision").asOpt[Int].getOrElse(0)
    // Anonymous language URLs apply to the page only. Keep its locale for the unprefixed studio API too.
    val lang =
      if ctx.isOAuth then LangPicker.bestFromRequestHeaders(ctx.req).getOrElse(ctx.lang)
      else if ctx.isAnon then (json \ "language").asOpt[String].flatMap(LangPicker.byStr).getOrElse(ctx.lang)
      else ctx.lang
    val chinese = (json \ "notation")
      .asOpt[String]
      .fold(
        ctx.pref.xiangqiNotationStyle(lang) == lila.xiangqi.Xiangqi.NotationStyle.Chinese
      )(_ == "chinese")
    if !guest.matches("[0-9a-f]{64}") || value.length > 1500 then BadRequest
    else
      val recent = ctx.userId.map(id => () => recentOpenings.get(id))
      val studio = (json \ "studio").asOpt[Boolean].contains(true)
      env.openingTrainer
        .action(ctx.userId, guest, revision, command, value, chinese, studio, recent)(using
          lila.i18n.Translator.to(lang)
        )
        .map(result => Ok(result).withHeaders("Cache-Control" -> "no-store"))
        .recover:
          case _: lila.openingTrainer.ConcurrentEdit => Conflict
          case _: IllegalArgumentException => BadRequest

  private def recentGames(user: UserId): Fu[Vector[FinishedOpening]] =
    env.game.gameRepo
      .recentPovsByUserFromSecondary(user, 12, lila.game.Query.finished ++ lila.game.Query.variantStandard)
      .map: games =>
        games.iterator
          .filter(_.game.xiangqi.initialFen == lila.xiangqi.Xiangqi.startFen)
          .map { pov =>
            FinishedOpening(
              pov.gameId.value,
              pov.opponent.userId.fold("")(_.value),
              if pov.color.white then "red" else "black",
              pov.game.xiangqi.moves.take(32).map(_.value).toVector
            )
          }
          .toVector
