package lila.analyse

import com.softwaremill.macwire.*

import lila.core.config.{ CollName, NetConfig }
import lila.core.misc.analysis.MyEnginesAsJson

@Module
final class Env(
    db: lila.db.Db,
    gameRepo: lila.core.game.GameRepo,
    cacheApi: lila.memo.CacheApi,
    net: NetConfig
)(using
    Executor,
    lila.core.config.RateLimit,
    Scheduler,
    org.apache.pekko.stream.Materializer,
    play.api.libs.ws.StandaloneWSClient
):

  lazy val repo = AnalysisRepo(db(CollName("analysis2")))
  lazy val gameNotebook = GameNotebook(db(CollName("game_notebook")))

  lazy val requesterApi = RequesterApi(db(CollName("analysis_requester")))

  lazy val analyser = wire[Analyser]
  lazy val gameAnalysisImport = wire[GameAnalysisImport]

  lazy val annotator = Annotator(net.domain)

  lazy val externalEngine = ExternalEngineApi(db(CollName("external_engine")), cacheApi)
  lazy val externalEngineBroker = ExternalEngineBroker(externalEngine)
  lazy val xiangqiBook = XiangqiBook(summon[play.api.libs.ws.StandaloneWSClient], cacheApi)

  val enginesAsJson = MyEnginesAsJson(externalEngine.myExternalEnginesAsJson)

  val jsonView = JsonView

  lila.common.Bus.sub[lila.core.misc.oauth.TokenRevoke]: token =>
    externalEngine.onTokenRevoke(token.id)
