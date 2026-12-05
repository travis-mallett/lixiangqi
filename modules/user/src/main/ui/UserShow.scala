package lila.user
package ui

import lila.core.perf.UserWithPerfs
import lila.core.rank.RankCode.*
import lila.core.user.Flag
import lila.rating.UserPerfsExt.*
import lila.ui.*

import ScalatagsTemplate.{ *, given }

final class UserShow(helpers: Helpers, bits: UserBits):
  import helpers.{ *, given }

  def mini(
      u: UserWithPerfs,
      playing: Option[Frag],
      blocked: Boolean,
      ping: Option[Int],
      relation: Frag,
      crosstable: UserId => Option[Frag],
      flag: Option[Flag],
      realName: Option[Frag],
      userMarks: => Frag
  )(using ctx: Context) =
    frag(
      div(cls := "upt__info")(
        div(cls := "upt__info__top")(
          userLink(u, withPowerTip = false),
          flag.map: c =>
            val titleNameSize = u.title.fold(0)(_.value.length + 1) + u.username.value.length
            val hasRoomForNameText = titleNameSize + c.shortName.length < 21
            span(
              cls := "upt__info__top__flag",
              title := (!hasRoomForNameText).option(c.name)
            )(
              img(cls := "flag", src := assetUrl(s"flags/${c.code}.webp")),
              hasRoomForNameText.option(c.shortName)
            )
          ,
          ping.map(bits.signalBars)
        ),
        realName.map(div(cls := "upt__info__realname")(_)),
        if u.lame && ctx.isnt(u) && !Granter.opt(_.AccountInfo)
        then div(cls := "upt__info__warning")(trans.site.thisAccountViolatedTos())
        else
          div(cls := "upt__info__ranks")(
            lila.xiangqi.VariantPolicy.main
              .map(lila.core.rank.RankTrackId.of)
              .flatMap: track =>
                u.perfs
                  .rank(track)
                  .filter(_.established)
                  .map: perf =>
                    span(cls := "upt__rank")(
                      span(
                        dataIcon := VariantIcon(lila.core.rank.RankTrackId.variant(track)),
                        aria.hidden := true
                      ),
                      span(cls := "upt__rank__name")(
                        lila.core.i18n.I18nKey(lila.core.rank.RankTrackId.variant(track).nameKey)()
                      ),
                      strong(lila.rating.RankPolicy(track).catalog.code(perf.score).value)
                    )
          )
      ),
      ctx.userId.map: myId =>
        frag(
          (myId.isnt(u.id) && u.enabled.yes).option(
            div(cls := "upt__actions btn-rack")(
              a(
                dataIcon := Icon.AnalogTv,
                cls := "btn-rack__btn",
                title := trans.site.watchGames.txt(),
                href := routes.User.tv(u.username)
              ),
              (!blocked).option(
                frag(
                  a(
                    dataIcon := Icon.BubbleSpeech,
                    cls := "btn-rack__btn",
                    title := trans.site.chat.txt(),
                    href := routes.Msg.convo(u.username)
                  ),
                  a(
                    dataIcon := SvgIcon.Challenge,
                    cls := "btn-rack__btn",
                    title := trans.challenge.challengeToPlay.txt(),
                    href := s"${routes.Lobby.home}?user=${u.username}#friend"
                  )
                )
              ),
              relation
            )
          ),
          crosstable(myId)
        ),
      div(cls := "upt__details")(
        span(trans.site.nbGames.plural(u.count.game, u.count.game.localize)),
        span(trans.site.joinedX(momentFromNow(u.createdAt))),
        (Granter.opt(_.AccountInfo) && (u.lameOrTroll || u.enabled.no || u.marks.rankban))
          .option(span(cls := "upt__details__marks")(userMarks))
      ),
      playing
    )

  def newPlayer(u: User)(using Translate) =
    import trans.onboarding as tro
    div(cls := "new-player")(
      h2(tro.welcomeToLichess()),
      p(tro.thisIsYourProfilePage()),
      p(
        if u.kid.yes then trans.site.kidModeIsEnabled()
        else
          tro.enabledKidModeSuggestion:
            a(href := routes.Account.kid)(trans.site.kidMode())
      ),
      p(tro.whatNowSuggestions()),
      ul(
        li(a(href := routes.Learn.index)(tro.learnChessRules())),
        li(a(href := routes.Puzzle.home)(tro.improveWithChessTacticsPuzzles())),
        li(a(href := s"${routes.Lobby.home}#ai")(tro.playTheArtificialIntelligence())),
        li(a(href := s"${routes.Lobby.home}#hook")(tro.playOpponentsFromAroundTheWorld())),
        li(a(href := routes.User.list)(tro.followYourFriendsOnLichess())),
        li(a(href := routes.Tournament.home)(tro.playInTournaments())),
        li(
          tro.learnFromXAndY(
            a(href := routes.Study.allDefault())(trans.site.toStudy()),
            a(href := routes.Video.index)(trans.learn.videos())
          )
        ),
        li(a(href := routes.Pref.form("game-display"))(tro.configureLichess())),
        li(tro.exploreTheSiteAndHaveFun())
      )
    )

  def transLocalize(key: lila.core.i18n.I18nKey, number: Int)(using Translate) =
    key.pluralSameTxt(number)

  def describeUser(user: lila.core.perf.UserWithPerfs)(using @annotation.unused translate: Translate) =
    val name = user.titleUsername
    val nbGames = user.count.game
    val createdAt = showEnglishDate(user.createdAt)
    val currentRank = user.perfs.xiangqiRankCode.so(code => s" Current Xiangqi rank: ${code.value}.")
    s"$name played $nbGames games since $createdAt.$currentRank"

  val dataUsername = attr("data-username")
