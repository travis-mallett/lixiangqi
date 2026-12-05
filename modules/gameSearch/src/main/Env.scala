package lila.gameSearch

import com.softwaremill.macwire.*
import play.api.Configuration

import lila.common.autoconfig.{ *, given }

@Module
private class GameSearchConfig(
    @ConfigName("paginator.max_per_page") val paginatorMaxPerPage: MaxPerPage
)

@Module
final class Env(
    appConfig: Configuration,
    gameRepo: lila.core.game.GameRepo,
    userApi: lila.core.user.UserApi
)(using Executor, lila.core.i18n.Translator):

  private val config = appConfig.get[GameSearchConfig]("gameSearch")(using AutoConfig.loader)

  lazy val api = GameSearchApi(gameRepo, userApi, config.paginatorMaxPerPage)

  lazy val forms = wire[GameSearchForm]

  lazy val userGameSearch = wire[UserGameSearch]
