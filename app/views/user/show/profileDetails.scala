package views.user.show

import lila.app.UiEnv.{ *, given }
import lila.app.mashup.UserInfo
import lila.user.PlayTime.*
import lila.user.Profile.*

object profileDetails:

  def apply(u: User, info: UserInfo)(using ctx: Context): Frag =
    val profile = u.profileOrDefault
    val muted = u.marks.troll && ctx.isnt(u)
    val possibleSeoBot = !u.isVerified && !u.hasTitle && u.count.game < 5 && profile.hasLinks
    val showLinks = !possibleSeoBot || isGranted(_.Shadowban)
    val showProfile =
      ctx.kid.no && u.kid.no && !muted && (showLinks || !profile.hasLinks) || isGranted(_.AccountInfo)
    val bio = (showLinks && showProfile || isGranted(_.AccountInfo)).so(profile.nonEmptyBio)
    frag(
      (u.lame && ctx.isnt(u)).option(
        div(cls := "warning tos_warning profile-details-warning")(
          span(dataIcon := Icon.CautionCircle, cls := "is4"),
          trans.site.thisAccountViolatedTos()
        )
      ),
      details(cls := "profile-details")(
        summary(
          span(cls := "profile-details__preview")(
            bio.fold[Frag](frag(trans.site.memberSince(), " ", showDate(u.createdAt)))(frag(_))
          ),
          span(cls := "profile-details__more")(trans.site.more(), "…"),
          span(cls := "profile-details__less")(trans.site.profileShowLess())
        ),
        div(cls := "user-infos")(
          showProfile
            .so(profile.nonEmptyRealName)
            .map(strong(cls := List("name" -> true, "muted" -> muted))(_)),
          info.publicPlayerId.map: id =>
            p(a(href := routes.PlayerDirectory.show(id, u.username.value))("Xiangqi player " + id)),
          bio.map: value =>
            p(cls := List("bio" -> true, "muted" -> muted))(richText(value, nl2br = true)),
          div(cls := "stats")(
            profile.tiantianRank.map(r => div(trans.site.tiantianRank(), ": ", strong(r))),
            profile.xiangqiComRating.map(r => div(trans.site.xiangqiComRating(), ": ", strong(r))),
            profile.shogiRank.map(r => div(trans.site.amateurShogiRank(), ": ", strong(r))),
            profile.officialRating.map: r =>
              div(r.name.toUpperCase, " rating: ", strong(r.rating)),
            div(cls := "location")(
              profile.nonEmptyLocation
                .ifTrue(showProfile)
                .map: l =>
                  span(cls := List("muted" -> muted))(l),
              profile.flagInfo.map: c =>
                frag(img(cls := "flag", src := assetUrl(s"flags/${c.code}.webp")), c.name)
            ),
            p(cls := "thin")(trans.site.memberSince(), " ", showDate(u.createdAt)),
            u.seenAt.map: seen =>
              p(cls := "thin")(trans.site.lastSeenActive(momentFromNow(seen))),
            ctx
              .is(u)
              .option(
                a(href := routes.Account.profile, title := trans.site.editProfile.txt())(
                  trans.site.profileCompletion(s"${profile.completionPercent}%")
                )
              ),
            u.playTime.map: playTime =>
              frag(
                p(title := translator.duration(playTime.totalDuration, None, true))(
                  trans.site.tpTimeSpentPlaying(translator.duration(playTime.totalDuration))
                ),
                playTime.nonEmptyTvDuration.map: tvDuration =>
                  p(title := translator.duration(tvDuration, None, true))(
                    trans.site.tpTimeSpentOnTV(translator.duration(tvDuration))
                  )
              ),
            (!muted && u.kid.no).option(
              div(cls := "social_links col2")(
                showLinks
                  .option(profile.actualLinks)
                  .filter(_.nonEmpty)
                  .map: links =>
                    frag(
                      strong(trans.site.socialMediaLinks()),
                      links.map: link =>
                        a(href := link.url, targetBlank, noFollow, relMe)(link.site.name)
                    )
              )
            ),
            (ctx.is(u) || u.kid.no).option(
              div(cls := "teams col2")(
                info.teamIds.nonEmpty.option(strong(trans.team.teams())),
                info.teamIds.sorted(using stringOrdering).map(t => teamLink(t, withIcon = false))
              )
            )
          )
        )
      )
    )
