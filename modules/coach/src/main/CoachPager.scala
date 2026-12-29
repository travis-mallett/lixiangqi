package lila.coach

import play.api.i18n.Lang
import reactivemongo.api.*
import scalalib.paginator.Paginator

import lila.coach.CoachPager.Order.{ Alphabetical, LichessRating, Login }
import lila.core.perf.UserWithPerfs
import lila.core.perm.Permission
import lila.core.user.{ Flag, UserMark }
import lila.core.i18n.I18nKey
import lila.db.dsl.{ *, given }

final class CoachPager(
    userRepo: lila.core.user.UserRepo,
    perfsRepo: lila.core.user.PerfsRepo,
    coll: Coll
)(using Executor):

  private val maxPerPage = MaxPerPage(10)
  val maxPage = Max(Int.MaxValue / maxPerPage.value)

  import CoachPager.*
  import BsonHandlers.given

  def apply(
      lang: Option[Lang],
      order: Order,
      country: Option[Flag],
      page: Int
  ): Fu[Paginator[Coach.WithUser]] =
    val selector = listableSelector ++ lang.so { l => $doc("languages" -> l.code) }
    val size = maxPerPage.value
    val offset = (page - 1) * size
    // Only joined users can satisfy permissions and country. Look one visible row ahead.
    val limit = size + 1
    coll
      .aggregateList(limit, _.sec): framework =>
        import framework.*
        val sort = order match
          case Alphabetical => Sort(Ascending("_id"))
          case LichessRating => Sort(Descending("user.rating"), Ascending("_id"))
          case Login => Sort(Descending("user.seenAt"), Ascending("_id"))
        Match(selector) -> List(
          sort,
          PipelineOperator:
            $doc:
              "$lookup" -> $doc(
                "from" -> userRepo.coll.name,
                "localField" -> "_id",
                "foreignField" -> "_id",
                "as" -> "_user"
              )
          ,
          UnwindField("_user"),
          Match(
            $doc(
              s"_user.${lila.core.user.BSONFields.roles}" -> Permission.Coach.dbKey,
              s"_user.${lila.core.user.BSONFields.enabled}" -> true,
              s"_user.${lila.core.user.BSONFields.marks}"
                .$nin(List(UserMark.engine, UserMark.boost, UserMark.troll))
            ) ++ country.so: c =>
              $doc("_user.profile.country" -> c.code)
          ),
          Skip(offset),
          Limit(limit),
          PipelineOperator(perfsRepo.aggregateLookup)
        )
      .map: docs =>
        import userRepo.userHandler
        val coaches = for
          doc <- docs.take(size)
          coach <- doc.asOpt[Coach]
          user <- doc.getAsOpt[User]("_user")
          perfs = perfsRepo.aggregateReadFirst(doc, user)
        yield coach.withUser(UserWithPerfs(user, perfs))
        Paginator.fromResults(coaches, offset + docs.size, page, maxPerPage)

  private val listableSelector = $doc(
    "listed" -> Coach.Listed.Yes,
    "available" -> Coach.Available.Yes
  )

object CoachPager:

  enum Order(val key: String, val i18nKey: I18nKey):
    case Login extends Order("login", I18nKey.coach.lastLogin)
    case LichessRating extends Order("rating", I18nKey.coach.lichessRating)
    case Alphabetical extends Order("alphabetical", I18nKey.study.alphabetical)

  object Order:
    val default = Login
    val list = values.toList
    def apply(key: String): Order = list.find(_.key == key) | default
