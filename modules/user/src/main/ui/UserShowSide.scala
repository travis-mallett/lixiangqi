package lila.user
package ui

import lila.core.perf.UserWithPerfs
import lila.core.rank.RankTrackId
import lila.ui.*
import ScalatagsTemplate.{ *, given }

final class UserShowSide(helpers: Helpers):
  import helpers.{ *, given }

  def apply(u: UserWithPerfs)(using ctx: Context) =
    def tab(key: String, name: Frag, symbol: Frag, detail: Frag) =
      a(
        href := s"${routes.User.show(u.username).url}#rating-$key",
        role := "tab",
        id := s"rating-tab-$key",
        attr("data-profile-tab") := key,
        attr("aria-controls") := "profile-rating",
        attr("aria-selected") := (key == "xiangqi").toString,
        cls := List("xiangqi-rank" -> true, "active" -> (key == "xiangqi"))
      )(
        span(
          cls := (if key == "other" then "variant-icon variant-icon--unframed" else "variant-icon"),
          aria.hidden := true
        )(symbol),
        span(cls := "xiangqi-rank__details")(h3(name), detail)
      )
    div(cls := "side sub-ratings", role := "tablist", aria.label := trans.site.variant.txt())(
      (!u.lame || ctx.is(u) || Granter.opt(_.AccountInfo)).option(
        frag(
          lila.xiangqi.VariantPolicy.main.map: variant =>
            val track = RankTrackId.of(variant)
            val policy = lila.rating.RankPolicy(track)
            val perf = u.perfs.rank(track).filter(_.established)
            tab(
              variant.key,
              lila.core.i18n.I18nKey(variant.nameKey)(),
              variant.symbol,
              ctx.pref.showRatings.option(
                st.rating(
                  strong(perf.fold(trans.site.unranked.txt())(p => policy.catalog.code(p.score).value))
                )
              )
            )
          ,
          tab("other", trans.site.otherVariants(), iconTag(Icon.List), emptyFrag),
          u.noBot.option(
            frag(
              hr,
              tab(
                "puzzle",
                trans.site.puzzles(),
                iconTag(Icon.Target),
                ctx.pref.showRatings.option(st.rating(strong(u.perfs.puzzle.glicko.intRating)))
              )
            )
          )
        )
      )
    )
