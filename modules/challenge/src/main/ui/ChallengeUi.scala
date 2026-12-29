package lila.challenge
package ui

import play.api.libs.json.{ JsObject, Json }

import lila.challenge.Challenge.Status
import lila.core.LightUser
import lila.core.game.GameRule
import lila.core.rank.RankCode.*
import lila.core.user.WithPerf
import lila.core.relation.Relation
import lila.ui.*

import ScalatagsTemplate.{ *, given }

final class ChallengeUi(helpers: Helpers):
  import helpers.{ *, given }

  def page(c: Challenge, json: JsObject, owner: Boolean, color: Option[Color] = None)(using
      ctx: Context
  ) =
    val title = challengeTitle(c)
    Page(title)
      .flag(_.noRobots)
      .graph(
        title = title,
        url = routeUrl(routes.Round.watcher(c.gameId, Color.white)),
        description = trans.web.challengeJoinTheChallengeOrWatchTheGame.txt()
      )
      .js(Esm("bits.qrcode"))
      .js(
        PageModule(
          "bits.challengePage",
          Json.obj(
            "xhrUrl" -> routes.Challenge.show(c.id, color).url,
            "owner" -> owner,
            "data" -> json
          )
        )
      )
      .css("challenge.page")

  private def challengeTitle(c: Challenge)(using ctx: Context) =
    val clockDescription = c.clock.fold(chess.Speed.Correspondence.name) { clock =>
      clock.moveTimeLimit.fold(clock.config.show): limit =>
        s"${clock.config.show} · ${shortMoveTimeLimitName(limit)}"
    }
    val challenger = c.challengerUser.fold(trans.site.anonymous.txt()): reg =>
      s"${titleNameOrId(reg.id)} (${reg.rank.fold("Unranked")(_.value)})"
    val players =
      if c.isOpen then "Open challenge"
      else
        c.destUser.fold(s"Challenge from $challenger"): dest =>
          s"$challenger challenges ${titleNameOrId(dest.id)} (${dest.rank.fold("Unranked")(_.value)})"
    val mode =
      c.daysPerTurn.isEmpty.option(if c.rated.yes then trans.site.rated.txt() else trans.site.casual.txt())
    (List(clockDescription) ++ mode ++ List(c.gameVariant.name)).mkString(" ") + s" • $players"

  private def details(c: Challenge, requestedColor: Option[Color])(using ctx: Context) =
    div(cls := "details-wrapper")(
      div(cls := "content")(
        div(
          cls := "variant",
          dataIcon := (if c.initialFen.isDefined then Icon.Feather else c.perfType.icon)
        )(
          div(
            nativeVariantLink(c.gameVariant, c.variant, c.perfType.key, c.initialFen),
            br,
            span(cls := "clock"):
              c.daysPerTurn
                .fold(
                  c.clock.fold(shortClockName(none[chess.Clock.Config])): clock =>
                    shortClockName(clock.config, clock.moveTimeLimit)
                ): days =>
                  if days.value == 1 then trans.site.oneDay()
                  else trans.site.nbDays.pluralSame(days.value)
          )
        ),
        div(cls := "mode")(
          c.open.fold(c.colorChoice.some)(_.colorFor(requestedColor)).map { colorChoice =>
            frag(colorChoice.trans(), br)
          },
          c.daysPerTurn.isEmpty
            .option(frag(if c.rated.yes then trans.site.rated() else trans.site.casual(), br)),
          span(cls := "ruleset")(c.effectiveRuleset.label)
        )
      ),
      c.rules.nonEmpty.option(
        div(cls := "rules")(
          h2(trans.web.challengeCustomRules.txt()),
          div(fragList(c.rules.toList.map(showRule), "/"))
        )
      )
    )

  private def showRule(r: GameRule) =
    val (text, flair) = getRuleStyle(r);
    div(cls := "challenge-rule")(
      iconFlair(flair),
      text
    )

  private def getRuleStyle(r: GameRule): (String, Flair) =
    r match
      case GameRule.noAbort => ("No abort", Flair("symbols.cross-mark"));
      case GameRule.noRematch => ("No rematch", Flair("symbols.recycling-symbol"));
      case GameRule.noGiveTime => ("No giving of time", Flair("objects.alarm-clock"));
      case GameRule.noClaimWin => ("No claiming of win", Flair("objects.hourglass-done"));
      case GameRule.noEarlyDraw => ("No early draw", Flair("people.handshake-light-skin-tone"));

  def mine(
      c: Challenge,
      json: JsObject,
      friends: Seq[LightUser],
      error: Option[String],
      color: Option[Color]
  )(using ctx: Context) =

    val cancelForm =
      postForm(action := routes.Challenge.cancel(c.id), cls := "cancel xhr"):
        submitButton(cls := "button button-red text", dataIcon := Icon.X)(trans.site.cancel())

    page(c, json, owner = true):
      val challengeLink = routeUrl(routes.Round.watcher(c.gameId, Color.white))
      main(cls := s"page-small challenge-page box box-pad challenge--${c.status.name}")(
        c.status match
          case Status.Created | Status.Offline =>
            div(id := "ping-challenge")(
              h1(cls := "box__top")(
                if c.isOpen then c.name | "Open challenge" else trans.challenge.challengeToPlay.txt()
              ),
              details(c, color),
              c.destUserId
                .map { destId =>
                  div(cls := "waiting")(
                    userIdLink(destId.some, cssClass = "target".some),
                    if c.clock.isEmpty then
                      div(cls := "correspondence-waiting text", dataIcon := Icon.Checkmark):
                        "Challenge sent"
                    else spinner,
                    p(trans.site.waitingForOpponent())
                  )
                }
                .getOrElse {
                  if c.isOpen then
                    div(cls := "waiting")(
                      spinner,
                      p(trans.site.waitingForOpponent())
                    )
                  else
                    div(cls := "invite")(
                      button(cls := "mobile-instructions button none")(
                        trans.web.challengeTapHereToShare.txt()
                      ),
                      div(cls := "invite__url")(
                        h2(cls := "ninja-title", trans.site.toInviteSomeoneToPlayGiveThisUrl()),
                        br,
                        copyMeInput(challengeLink.value),
                        br,
                        p(trans.site.theFirstPersonToComeOnThisUrlWillPlayWithYou())
                      ),
                      ctx.isAuth.option(
                        div(cls := "invite__user")(
                          h2(cls := "ninja-title", trans.challenge.inviteLichessUser()),
                          friends.nonEmpty.option(
                            div(cls := "invite__user__recent")(
                              friends.map: user =>
                                button(cls := "button button-metal", dataUser := user.name):
                                  lightUserSpan(user, withOnline = true)
                            )
                          ),
                          br,
                          postForm(
                            cls := "user-invite complete-parent",
                            action := routes.Challenge.toFriend(c.id)
                          )(
                            input(
                              name := "username",
                              cls := "friend-autocomplete",
                              placeholder := trans.search.search.txt()
                            ),
                            error.map { p(cls := "error")(_) }
                          )
                        )
                      ),
                      div(cls := "invite__qrcode")(
                        h2(cls := "ninja-title", trans.site.orLetYourOpponentScanQrCode()),
                        qrcode(challengeLink, width = 150)
                      ),
                      genericUrl(c).map: url =>
                        div(cls := "invite__url")(
                          h2(cls := "ninja-title", trans.site.reusableChallengeUrl()),
                          br,
                          copyMeInput(url.value),
                          br,
                          p(trans.site.permanentLinkForAnyoneToChallengeYou())
                        )
                    )
                },
              c.notableInitialFen.map: fen =>
                frag(
                  br,
                  div(cls := "board-preview", chessgroundMini(fen.board, c.finalColor)(div))
                ),
              (!c.isOpen).option(cancelForm)
            )
          case Status.Declined =>
            div(cls := "follow-up")(
              h1(cls := "box__top")(trans.challenge.challengeDeclined()),
              blockquote(cls := "challenge-reason pull-quote")(
                p(c.anyDeclineReason.trans()),
                footer(userIdLink(c.destUserId))
              ),
              details(c, color),
              a(cls := "button button-fat", href := routes.Lobby.home)(trans.site.newOpponent())
            )
          case Status.Accepted =>
            div(cls := "follow-up")(
              h1(cls := "box__top")(trans.challenge.challengeAccepted()),
              details(c, color),
              a(
                id := "challenge-redirect",
                href := routes.Round.watcher(c.gameId, Color.white),
                cls := "button button-fat"
              ):
                trans.site.joinTheGame()
            )
          case Status.Canceled =>
            div(cls := "follow-up")(
              h1(cls := "box__top")(trans.challenge.challengeCanceled()),
              details(c, color),
              a(cls := "button button-fat", href := routes.Lobby.home)(trans.site.newOpponent())
            )
      )

  def theirs(
      c: Challenge,
      json: JsObject,
      user: Option[WithPerf],
      color: Option[Color],
      relation: Option[Relation]
  )(using ctx: Context) =
    page(c, json, owner = false, color):
      main(cls := "page-small challenge-page challenge-theirs box box-pad"):
        c.status match
          case Status.Created | Status.Offline =>
            frag(
              boxTop:
                h1:
                  if c.isOpen then c.name | "Open challenge"
                  else
                    user.fold[Frag]("Anonymous"): u =>
                      frag(
                        userLink(u.user),
                        " (",
                        u.rank.fold("Unranked")(_.code.value),
                        ")"
                      )
              ,
              details(c, color),
              c.notableInitialFen.map: fen =>
                div(cls := "board-preview", chessgroundMini(fen.board, !c.finalColor)(div)),
              failureFlash,
              if relation.has(Relation.Block) then badTag(trans.web.challengeYouHaveBlockedThisPlayer.txt())
              else if c.open.exists(!_.canJoin) then
                div(
                  "Waiting for ",
                  fragList((~c.open.flatMap(_.userIdList)).map(uid => userIdLink(uid.some)), " and "),
                  " to start the game."
                )
              else if color.map(Challenge.ColorChoice.apply).has(c.colorChoice) then
                badTag(
                  // very rare message, don't translate
                  s"You have the wrong color link for this open challenge. The ${color.so(_.name)} player has already joined."
                )
              else
                postForm(cls := "accept", action := routes.Challenge.accept(c.id, color))(
                  submitButton(cls := "text button button-fat", dataIcon := Icon.PlayTriangle)(
                    trans.site.joinTheGame()
                  )
                )
            )
          case Status.Declined =>
            div(cls := "follow-up")(
              h1(cls := "box__top")(trans.challenge.challengeDeclined()),
              details(c, color),
              a(cls := "button button-fat", href := routes.Lobby.home)(trans.site.newOpponent())
            )
          case Status.Accepted =>
            div(cls := "follow-up")(
              h1(cls := "box__top")(trans.challenge.challengeAccepted()),
              details(c, color),
              a(
                id := "challenge-redirect",
                href := routes.Round.watcher(c.gameId, Color.white),
                cls := "button button-fat"
              )(
                trans.site.joinTheGame()
              )
            )
          case Status.Canceled =>
            div(cls := "follow-up")(
              h1(cls := "box__top")(trans.challenge.challengeCanceled()),
              details(c, color),
              a(cls := "button button-fat", href := routes.Lobby.home)(trans.site.newOpponent())
            )

  private def genericUrl(c: Challenge): Option[Url] =
    c.challengerUser.map: user =>
      import c.{ initialFen, timeControl, variant, colorChoice }
      val params: Map[String, String] = List(
        List(
          "user" -> user.id.value,
          "variant" -> (if c.gameVariant == lila.xiangqi.GameVariant.Xiangqi then variant.key.value
                        else c.gameVariant.key),
          "gameMode" -> (if c.rated.yes then "rated" else "casual")
        ),
        timeControl.match
          case Challenge.TimeControl.Clock(config, moveTimeLimit) =>
            List(
              "minutesPerSide" -> config.limitInMinutes.toString,
              "increment" -> config.increment.roundSeconds.toString
            ) ::: moveTimeLimit.toList.flatMap: limit =>
              List("moveTime" -> limit.seconds.toString) ::: limit.first.toList.flatMap: first =>
                List(
                  "moveTimeFirstMoves" -> first.moves.toString,
                  "moveTimeFirstSeconds" -> first.seconds.toString
                )
          case Challenge.TimeControl.Correspondence(days) => List("days" -> days.value.toString)
          case Challenge.TimeControl.Unlimited => List("time" -> "unlimited"),
        initialFen.map(f => "fen" -> f.value),
        colorChoice.match
          case Challenge.ColorChoice.Random => Nil
          case choice => List("color" -> choice.trans.value)
      ).flatten.toMap
      val setup =
        if c.rated.yes then params.view.filterKeys(Set("user", "variant", "gameMode")).toMap else params
      Url(addQueryParams(routeUrl(routes.Lobby.home).value, setup) + "#friend")
