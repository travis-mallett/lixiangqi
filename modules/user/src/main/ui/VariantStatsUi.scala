package lila.user.ui

import lila.core.variantStats.Stats
import lila.ui.*
import ScalatagsTemplate.{ *, given }

final class VariantStatsUi(helpers: Helpers):
  import helpers.{ *, given }

  def variantLink(variant: lila.xiangqi.GameVariant)(using Context): Frag =
    a(cls := "variant-label", href := s"/variants#${variant.key}")(
      span(dataIcon := VariantIcon(variant), aria.hidden := true),
      span(lila.core.i18n.I18nKey(variant.nameKey)())
    )

  def estimateLabel(helpId: String)(using Context): Frag = frag(
    trans.site.estimatedElo(),
    " ",
    infoButton(helpId, trans.site.estimatedElo.txt(), trans.site.estimatedEloInfo())
  )

  def leaderboardHelp(using Context): Frag =
    infoButton(
      "other-variants-help",
      trans.site.otherVariants.txt(),
      trans.site.otherVariantsLeaderboardInfo()
    )

  private def infoButton(helpId: String, label: String, content: Frag): Frag = frag(
    button(
      cls := "site-tooltip-trigger text",
      tpe := "button",
      dataIcon := Icon.InfoCircle,
      attr("popovertarget") := helpId,
      attrData("tooltip-id") := helpId,
      attrData("tooltip-class") := "info-popover-content",
      attrData("pt-pos") := "n",
      aria.label := label,
      attr("aria-describedby") := helpId
    ),
    span(id := helpId, cls := "info-popover info-popover-content", attr("popover") := "auto")(
      content
    )
  )

  def compact(s: Stats)(using ctx: Context): Frag =
    def metric(key: String, label: Frag, value: Frag) =
      div(dt(label), dd(attr("data-stat") := key)(value))
    dl(cls := "variant-catalogue__stats", attr("data-variant-stats") := s.variant.key)(
      metric("human", trans.site.humanGames(), frag(s.human)),
      metric("computer", trans.site.computerGames(), frag(s.computer)),
      metric("mixed", trans.site.mixedGames(), frag(s.mixed)),
      ctx.pref.showRatings.option(
        metric("estimate", estimateLabel(s"estimate-help-${s.variant.key}"), estimate(s))
      ),
      metric("bestBot", trans.site.highestBotBeaten(), botLevel(s))
    )

  private def estimate(s: Stats): Frag = s.estimate.displayed.fold[Frag]("—")(n => frag(n))

  private def botLevel(s: Stats): Frag =
    s.bestBot.fold[Frag]("—")(n => frag(s"$n/${s.variant.maxBotLevel}"))

  def table(rows: List[Stats])(using ctx: Context): Frag =
    if rows.isEmpty then p(cls := "no-data")(trans.site.noGamesPlayed())
    else
      div(cls := "overflow-auto")(
        st.table(cls := "slist variant-stats")(
          thead(
            tr(
              th(trans.site.variant()),
              th(trans.site.humanGames()),
              th(trans.site.computerGames()),
              th(trans.site.mixedGames()),
              ctx.pref.showRatings.option(th(estimateLabel(s"estimate-help-${rows.head.variant.key}"))),
              th(trans.site.highestBotBeaten())
            )
          ),
          tbody(
            rows
              .filter(_.total > 0)
              .sortBy(_.variant.ordinal)
              .map: s =>
                tr(attr("data-variant-stats") := s.variant.key)(
                  td(variantLink(s.variant)),
                  td(attr("data-stat") := "human")(s.human),
                  td(attr("data-stat") := "computer")(s.computer),
                  td(attr("data-stat") := "mixed")(s.mixed),
                  ctx.pref.showRatings.option(
                    td(attr("data-stat") := "estimate")(estimate(s))
                  ),
                  td(
                    attr("data-stat") := "bestBot",
                    attr("data-level") := s.bestBot,
                    attr("data-max-level") := s.variant.maxBotLevel
                  )(botLevel(s))
                )
          )
        )
      )
