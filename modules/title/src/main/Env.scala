package lila.title

import com.softwaremill.macwire.*

import lila.core.config.CollName
import lila.core.lilaism.Lilaism.*
import lila.core.user.PublicPlayerIdOf

@Module
final class Env(
    db: lila.db.Db,
    cacheApi: lila.memo.CacheApi,
    baseUrl: lila.core.config.BaseUrl,
    userApi: lila.core.user.UserApi
)(using
    ec: Executor,
    scheduler: Scheduler
)(using lila.core.i18n.Translator):

  private val requestColl = db(CollName("title_request"))

  val api = wire[TitleApi]

  lila.common.Bus.sub[lila.core.user.UserDelete]: event =>
    api.image.erase(event)

  val playerIdOf: PublicPlayerIdOf = api.publicPlayerIdOf.apply

  val form = TitleForm

  scheduler.scheduleWithFixedDelay(25.minutes, 113.minutes)(() => api.cleanupOldPics)
