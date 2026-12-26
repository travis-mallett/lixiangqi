package lila.game
package ui

import play.api.libs.json.Json

import lila.core.game.{ Game, Player }
import lila.core.i18n.I18nKey
import lila.core.rank.RankCode.value
import lila.game.GameExt.*
import lila.ui.*
import lila.ui.ScalatagsTemplate.{ *, given }
import lila.game.Player.nameSplit

final class GameUi(helpers: Helpers):
  import helpers.{ *, given }

  private def isBlindfold(pov: Pov)(using me: Option[Me]): Boolean =
    pov.game.playable && me.flatMap(pov.game.player).exists(_.blindfold)

  private def miniatureFen(pov: Pov)(using Option[Me]): String =
    if isBlindfold(pov) then
      val variant = pov.game.nativeVariant
      val placement = List.fill(variant.ranks)(variant.files.toString).mkString("/")
      if pov.game.isBanqi then s"$placement w banqi - 0 1 -" else s"$placement w - - 0 1"
    else pov.game.position.fen

  object mini:
    private val dataState = attr("data-state")
    private val dataLive = attr("data-live")
    private val dataTime = attr("data-time")
    private val dataTimeControl = attr("data-tc")
    private val dataReplayMoves = attr("data-replay-moves")
    private val dataReplayPositions = attr("data-replay-positions")
    private val dataReplayChecks = attr("data-replay-checks")
    private val dataReplayMate = attr("data-replay-mate")
    private val dataReplayInitialFen = attr("data-replay-initial-fen")
    private val dataReplayAnimation = attr("data-replay-animation")
    private val dataReplayDelays = attr("data-replay-delays")
    private val dataRecordedClock = attr("data-recorded-clock")
    val cgWrap = span(cls := "cg-wrap xiangqi9x10")(cgWrapContent)

    def apply(
        pov: Pov,
        ownerLink: Boolean = false,
        tvChannel: Option[String] = None,
        replayFinished: Boolean = false,
        showClocks: Boolean = true
    )(using ctx: Context): Tag =
      renderMini(
        pov,
        tvChannel.fold(gameLink(pov.game, pov.color, ownerLink))(channel => tvLink(channel.some)),
        showRatings = ctx.pref.showRatings,
        replayFinished = replayFinished,
        showClocks = showClocks,
        animationMillis = ctx.pref.animationMillis.some
      )

    def many(games: List[Game])(using Context): Frag =
      val color = chess.White
      games.map: g =>
        renderMini(g.pov(color), gameLink(g, color))

    private def tvLink(channel: Option[String]): String =
      channel
        .filterNot(_ == lila.xiangqi.GameVariant.Xiangqi.key)
        .fold(routes.Tv.index)(routes.Tv.onChannel)
        .url

    def tvEmbed(pov: Pov, channel: Option[String]): Tag =
      renderMini(
        pov,
        tvLink(channel),
        replayFinished = true,
        openInNewTab = true
      )(using transDefault, None)

    def renderState(pov: Pov)(using me: Option[Me]) =
      Seq(
        dataState := s"${miniatureFen(pov)},${pov.color.name},${~pov.game.lastMoveKeys}",
        attr("data-blindfold") := isBlindfold(pov).option("1")
      )

    private def showTimeControl(c: chess.Clock.Config) = s"${c.limitSeconds}+${c.incrementSeconds}"

    private def renderMini(
        pov: Pov,
        link: String,
        showRatings: Boolean = true,
        replayFinished: Boolean = false,
        showClocks: Boolean = true,
        animationMillis: Option[Int] = None,
        openInNewTab: Boolean = false
    )(using Translate, Option[Me]): Tag =
      import pov.game
      val recordedClock =
        (replayFinished && game.finished).so(RecordedClockTimeline(game))
      val replay = replayFinished && game.finished && game.xiangqi.moves.nonEmpty
      val replayDelays = (replay && recordedClock.isEmpty)
        .so(game.moveTimes)
        .filter(_.size >= game.xiangqi.moves.size)
        .map(_.take(game.xiangqi.moves.size).map(_.centis).mkString(","))
      val replayChecks = game.xiangqi.states
        .drop(1)
        .zipWithIndex
        .collect:
          case (state, index) if state.check => index
      a(
        href := link,
        openInNewTab.option(targetBlank),
        cls := s"mini-game mini-game-${game.id} mini-game--init ${game.variant.key} is2d",
        dataLive := game.isBeingPlayed.option(game.id),
        dataTimeControl := game.clock.map(_.config).fold("correspondence")(showTimeControl),
        dataReplayMoves := replay.option(game.xiangqi.moves.map(_.value).mkString(" ")),
        dataReplayPositions := (replay && game.xiangqi.hasReveals).option(
          game.visibleStates.tail
            .map { state =>
              if state.reveal.isDefined || (game.isBanqi && state.captures.lastOption
                  .exists(_.ply == state.ply))
              then state.fen
              else "-"
            }
            .mkString("|")
        ),
        dataRecordedClock := recordedClock.map(timeline => Json.stringify(timeline.json)),
        dataReplayDelays := replayDelays,
        dataReplayChecks := replay.option(replayChecks.mkString(",")),
        dataReplayMate := replay.option(game.xiangqi.state.mate),
        dataReplayInitialFen := replay.option(game.xiangqi.initialFen),
        dataReplayAnimation := replay.option(animationMillis).flatten,
        renderState(pov)
      )(
        renderPlayer(!pov, withRating = showRatings, recordedClock, showClocks),
        cgWrap,
        renderPlayer(pov, withRating = showRatings, recordedClock, showClocks)
      )

    private def renderPlayer(
        pov: Pov,
        withRating: Boolean,
        recordedClock: Option[RecordedClockTimeline],
        showClocks: Boolean
    )(using Translate) =
      span(cls := "mini-game__player")(
        span(cls := "mini-game__user")(
          playerUsername(
            pov.player.light,
            pov.player.userId.flatMap(lightUserSync),
            withRating = false,
            variant = pov.game.nativeVariant
          ),
          withRating.option(span(cls := "rank")(lila.game.Namer.rankString(pov.player)))
        ),
        if showClocks && recordedClock.isDefined then renderRecordedClock(pov.color, recordedClock.get)
        else if pov.game.finished then renderResult(pov)
        else if showClocks then pov.game.clock.map(renderClock(_, pov.color))
        else None
      )

    private def renderRecordedClock(color: Color, timeline: RecordedClockTimeline) =
      val centis = timeline.positions.head(color).centis
      span(
        cls := s"mini-game__clock mini-game__clock--${color.name}",
        dataTime := centis / 100d
      ):
        f"${centis / 6000}:${(centis / 100) % 60}%02d"

    private def renderResult(pov: Pov) =
      span(cls := "mini-game__result"):
        pov.game.winnerColor.fold("½"): c =>
          if c == pov.color then "1" else "0"

    private def renderClock(clock: chess.Clock, color: Color) =
      val s = clock.remainingTime(color).roundSeconds.value
      span(
        cls := s"mini-game__clock mini-game__clock--${color.name}",
        dataTime := s
      ):
        f"${s / 60}:${s % 60}%02d"
  end mini

  def gameIcon(game: Game): Icon =
    if game.fromPosition then Icon.Feather
    else if game.nativeVariant != lila.xiangqi.GameVariant.Xiangqi then
      lila.ui.VariantIcon(game.nativeVariant)
    else if game.sourceIs(_.Import) then Icon.UploadCloud
    else if game.variant.exotic then game.perfType.icon
    else if game.hasAi then Icon.Cogs
    else game.perfType.icon

  def abortReason(game: Game): I18nKey =
    game.abortedBy match
      case Some(chess.White) => trans.site.whiteAborted
      case Some(chess.Black) => trans.site.blackAborted
      case None if game.turnColor.white => trans.site.whiteDidntMove
      case None => trans.site.blackDidntMove

  def gameEndStatus(game: Game)(using Translate): String =
    import chess.{ White, Black, Status as S }
    import lila.game.GameExt.drawReason
    if game.position.termination.contains("janggi-points") then return trans.site.janggiPoints.txt()
    if game.nativeVariant == lila.xiangqi.GameVariant.Janggi then
      game.status match
        case S.Resign =>
          return game.loser.fold(trans.site.banqiResignation.txt()): player =>
            trans.site.sideResigned.txt(
              player.color.fold(trans.site.janggiCho.txt(), trans.site.janggiHan.txt())
            )
        case S.Outoftime | S.Timeout => return trans.site.banqiTimeout.txt()
        case S.Aborted | S.NoStart => return trans.site.gameAborted.txt()
        case _ => ()
    if game.nativeVariant == lila.xiangqi.GameVariant.Jungle then
      game.position.termination match
        case Some("den-occupied") => return trans.site.jungleDenWin.txt()
        case Some("elimination") => return trans.site.banqiElimination.txt()
        case Some("immobilization") => return trans.site.banqiImmobilization.txt()
        case Some("threefold-repetition") => return trans.site.banqiThreefold.txt()
        case Some("jungle-quiet-limit") => return trans.site.jungleQuietDraw.txt()
        case _ => ()
    if game.isBanqi then
      game.position.termination match
        case Some("elimination") => return trans.site.banqiElimination.txt()
        case Some("immobilization") => return trans.site.banqiImmobilization.txt()
        case Some("noProgress") => return trans.site.banqiQuietDraw.txt()
        case Some("threefold-repetition") => return trans.site.banqiThreefold.txt()
        case _ =>
          game.status match
            case S.Resign => return trans.site.banqiResignation.txt()
            case S.Outoftime | S.Timeout => return trans.site.banqiTimeout.txt()
            case S.Aborted | S.NoStart => return trans.site.gameAborted.txt()
            case _ => ()
    game.status match
      case S.VariantEnd if game.position.termination.contains("forced-variation") =>
        trans.web.gameNoContinuationAfterForcedVariation.txt()
      case S.Mate if game.position.termination.contains("stalemate") => trans.site.stalemate.txt()
      case S.Aborted => abortReason(game).txt()
      case S.Mate => trans.site.checkmate.txt()
      case S.Resign =>
        (if game.loser.exists(_.color.white) then trans.site.whiteResigned else trans.site.blackResigned)
          .txt()
      case S.UnknownFinish => trans.site.finished.txt()
      case S.Stalemate => trans.site.stalemate.txt()
      case S.Timeout =>
        (game.loser, game.turnColor) match
          case (Some(p), _) if p.color.white => trans.site.whiteLeftTheGame.txt()
          case (Some(_), _) => trans.site.blackLeftTheGame.txt()
          case (None, White) => trans.site.whiteLeftTheGame.txt() + " • " + trans.site.draw.txt()
          case (None, Black) => trans.site.blackLeftTheGame.txt() + " • " + trans.site.draw.txt()
      case S.Draw =>
        import lila.game.DrawReason.*
        game.drawReason match
          case Some(MutualAgreement) => trans.site.drawByMutualAgreement.txt()
          case Some(InsufficientMaterial) =>
            trans.site.insufficientMaterial.txt() + " • " + trans.site.draw.txt()
          case _ =>
            game.position.termination match
              case Some("repetition") => trans.web.gameDrawByFivefoldRepetition.txt()
              case Some("mutual-check") => trans.web.gameDrawByMutualPerpetualCheck.txt()
              case Some("mutual-chase") => trans.web.gameDrawByMutualPerpetualChase.txt()
              case Some("no-capture") => trans.web.gameDrawByNaturalMoveLimit.txt()
              case Some("move-limit") => trans.web.gameDrawByTotalMoveLimit.txt()
              case _ => trans.site.draw.txt()
      case S.InsufficientMaterialClaim =>
        trans.site.drawClaimed.txt() + " • " + trans.site.insufficientMaterial.txt()
      case S.Outoftime =>
        (game.turnColor, game.loser) match
          case (White, Some(_)) => trans.site.whiteTimeOut.txt()
          case (White, None) => trans.site.whiteTimeOut.txt() + " • " + trans.site.draw.txt()
          case (Black, Some(_)) => trans.site.blackTimeOut.txt()
          case (Black, None) => trans.site.blackTimeOut.txt() + " • " + trans.site.draw.txt()
      case S.NoStart =>
        if game.loser.exists(_.color.white) then trans.site.whiteDidntMove.txt()
        else trans.site.blackDidntMove.txt()
      case S.Cheat => trans.site.cheatDetected.txt()
      case S.VariantEnd => trans.site.gameOver.txt()
      case _ => ""

  def gameWinnerText(game: Game, winner: Color)(using Translate): Frag =
    if game.isBanqi then
      trans.site.banqiWinner(winner.fold(trans.site.banqiFirstSeat.txt(), trans.site.banqiSecondSeat.txt()))
    else if game.nativeVariant == lila.xiangqi.GameVariant.Janggi then
      trans.site.banqiWinner(winner.fold(trans.site.janggiCho.txt(), trans.site.janggiHan.txt()))
    else winner.fold(trans.site.whiteIsVictorious(), trans.site.blackIsVictorious())

  object crosstable:

    def option(cross: Option[lila.game.Crosstable.WithMatchup], game: Game)(using ctx: Context) =
      cross.map: c =>
        apply(ctx.userId.fold(c)(c.fromPov), game.id.some)

    def apply(ct: Crosstable.WithMatchup, currentId: Option[GameId])(using Context): Tag =
      apply(ct.crosstable, ct.matchup, currentId)

    def apply(ct: Crosstable, trueMatchup: Option[Crosstable.Matchup], currentId: Option[GameId])(using
        Context
    ): Tag =
      val matchup = trueMatchup.filter(_.users != ct.users)
      val matchupSepAt: Option[Int] = matchup.map: m =>
        (ct.nbGames.min(Crosstable.maxGames)) - m.users.nbGames

      div(cls := "crosstable")(
        (ct.fillSize > 0).option(raw(s"""<fill style="flex:${ct.fillSize * 0.75} 1 auto"></fill>""")),
        ct.results.mapWithIndex: (r, i) =>
          tag("povs")(
            cls := List(
              "sep" -> matchupSepAt.has(i),
              "current" -> currentId.has(r.gameId)
            )
          ):
            ct.users.toList.map: u =>
              val (linkClass, text) = r.winnerId match
                case Some(w) if w == u.id => "glpt win" -> "1"
                case None => "glpt" -> "½"
                case _ => "glpt loss" -> "0"
              a(href := s"""${routes.Round.watcher(r.gameId, Color.white)}?pov=${u.id}""", cls := linkClass)(
                text
              )
        ,
        matchup.map: m =>
          div(cls := "crosstable__matchup force-ltr", title := trans.site.currentMatchScore.txt()):
            ct.users.toList.map: u =>
              span(cls := m.users.winnerId.map(w => if w == u.id then "win" else "loss"))(
                m.users.showScore(u.id)
              )
        ,
        div(cls := "crosstable__users"):
          ct.users.toList.map: u =>
            userIdLink(u.id.some, withOnline = false)
        ,
        div(cls := "crosstable__score force-ltr", title := trans.site.lifetimeScore.txt()):
          ct.users.toList.map: u =>
            span(cls := ct.users.winnerId.map(w => if w == u.id then "win" else "loss"))(ct.showScore(u.id))
      )

  object importer:

    private def analyseHelp(using ctx: Context) =
      (!ctx.isAuth).option:
        a(cls := "blue", href := s"${routes.Auth.login.url}?referrer=${routes.Importer.importGame.url}")(
          trans.site.youNeedAnAccountToDoThat()
        )

    def apply(form: play.api.data.Form[?])(using ctx: Context) =
      Page(trans.site.importGame.txt())
        .css("bits.importer")
        .js(esmInitBit("importer"))
        .graph(
          title = trans.web.gamePastePGNChessGame.txt(),
          url = routeUrl(routes.Importer.importGame),
          description = trans.site.importGameExplanation.txt()
        ):
          main(cls := "importer page-small box box-pad")(
            h1(cls := "box__top")(trans.site.importGame()),
            p(cls := "explanation")(
              trans.site.importGameExplanation(),
              br,
              a(cls := "text", dataIcon := Icon.InfoCircle, href := routes.Study.allDefault(1)):
                trans.site.importGameDataPrivacyWarning()
            ),
            standardFlash,
            postForm(cls := "form3 import", action := routes.Importer.sendGame)(
              form3.group(form("pgn"), trans.site.pasteThePgnStringHere())(form3.textarea(_)()),
              form3.group(form("pgnFile"), trans.site.orUploadPgnFile(), klass = "upload"): f =>
                form3.file.pgn(f.name),
              form3.checkboxGroup(
                form("analyse"),
                trans.site.requestAComputerAnalysis(),
                help = analyseHelp,
                disabled = !ctx.isAuth
              ),
              form3.action(form3.submit(trans.site.importGame(), Icon.UploadCloud.some))
            )
          )

  object widgets:

    val separator = " • "

    def apply(g: Game, user: Option[User], ownerLink: Boolean)(
        contextLink: Option[Tag]
    )(using ctx: Context): Frag =
      val fromPlayer = user.flatMap(g.player)
      val firstPlayer = fromPlayer | g.player(g.naturalOrientation)
      st.article(cls := "game-row paginated")(
        a(cls := "game-row__overlay", href := gameLink(g, firstPlayer.color, ownerLink)),
        div(cls := "game-row__board")(miniBoard(Pov(g, firstPlayer))(span)),
        div(cls := "game-row__infos")(
          div(cls := "header", dataIcon := gameIcon(g))(
            div(cls := "header__text")(
              source(g),
              g.pgnImport.flatMap(_.date).fold[Frag](pastMomentWithPreload(g.createdAt))(frag(_)),
              contextLink.map(l => frag(separator, l))
            )
          ),
          div(cls := "versus")(
            gamePlayer(g.whitePlayer, g.nativeVariant),
            div(cls := "swords", dataIcon := Icon.Swords),
            gamePlayer(g.blackPlayer, g.nativeVariant)
          ),
          result(g, fromPlayer),
          if g.playedPlies > 0 && ctx.isAuth then opening(g) else frag(br, br),
          g.metadata.analysed.option(
            div(cls := "metadata text", dataIcon := Icon.BarChart)(trans.site.computerAnalysisAvailable())
          ),
          g.pgnImport.flatMap(_.user).map { user =>
            div(cls := "metadata")("PGN import by ", userIdLink(user.some))
          }
        )
      )

    def miniBoard(pov: Pov)(using ctx: Context): Tag => Tag =
      xiangqiGroundMini(
        miniatureFen(pov)(using ctx.me),
        pov.player.color,
        pov.game.lastMoveKeys
      )

    def source(g: Game)(using Context) =
      strong(
        if g.sourceIs(_.Import) then
          frag(
            span("IMPORT"),
            g.pgnImport.flatMap(_.user).map { user =>
              frag(" ", trans.site.by(userIdLink(user.some, None, withOnline = false)))
            },
            separator,
            nativeVariantLink(g, g.perfType)
          )
        else
          frag(
            showClock(g),
            separator,
            if g.isJieqi then trans.site.jieqi()
            else if g.nativeVariant == lila.xiangqi.GameVariant.Banqi then trans.site.banqi()
            else if g.nativeVariant == lila.xiangqi.GameVariant.Janggi then trans.site.janggi()
            else if g.nativeVariant == lila.xiangqi.GameVariant.Jungle then trans.site.jungleChess()
            else if g.nativeVariant == lila.xiangqi.GameVariant.Manchu then trans.site.manchu()
            else if g.nativeVariant == lila.xiangqi.GameVariant.MiniXiangqi then trans.site.miniXiangqi()
            else if g.fromPosition then g.variant.name
            else "Xiangqi",
            g.daysPerTurn.isEmpty.option(frag(separator, rankedName(g.ranked)))
          )
      )

    private def gamePlayer(player: Player, variant: lila.xiangqi.GameVariant)(using ctx: Context) =
      div(cls := s"player ${player.color.name}"):
        player.userId
          .map: userId =>
            frag(
              userIdLink(userId.some, withOnline = false),
              br,
              player.berserk.option(berserkIconSpan),
              ctx.pref.showRatings.option(player.rank.flatMap(_.publicCode).map(_.value))
            )
          .getOrElse:
            player.aiLevel
              .map: level =>
                span(aiNameFrag(level, variant))
              .getOrElse:
                player.nameSplit.fold(span(cls := "anon")(UserName.anonymous)): (name, rating) =>
                  frag(
                    span(name),
                    rating.map:
                      frag(br, _)
                  )

    private def opening(g: Game)(using ctx: Context) =
      div(cls := "opening")(
        div(cls := "pgn")(
          g.xiangqi
            .notations(ctx.pref.xiangqiNotationStyle(ctx.lang))
            .take(6)
            .grouped(2)
            .zipWithIndex
            .map:
              case (Vector(w, b), i) => s"${i + 1}. $w $b"
              case (Vector(w), i) => s"${i + 1}. $w"
              case _ => ""
            .mkString(" "),
          (g.ply > 6).option(s" ... ${1 + (g.ply.value - 1) / 2} moves ")
        )
      )

    private def result(g: Game, as: Option[Player])(using Context) = div(cls := "result")(
      if g.isBeingPlayed then trans.site.playingRightNow()
      else if g.finishedOrAborted then
        span(cls := g.winner.flatMap(w => as.map(p => if p == w then "win" else "loss")))(
          gameEndStatus(g),
          g.winner.map: winner =>
            frag(" • ", gameWinnerText(g, winner.color))
        )
      else if g.nativeVariant == lila.xiangqi.GameVariant.Janggi then
        g.turnColor.fold(trans.site.janggiChoPlays(), trans.site.janggiHanPlays())
      else g.turnColor.fold(trans.site.whitePlays(), trans.site.blackPlays())
    )

    def showClock(game: Game)(using Context) =
      game.clock
        .map: clock =>
          shortClockName(clock.config, game.moveTimeLimit)
        .getOrElse:
          game.daysPerTurn
            .map: days =>
              span(title := trans.site.correspondence.txt()):
                if days.value == 1 then trans.site.oneDay()
                else trans.site.nbDays.pluralSame(days.value)
            .getOrElse:
              span(title := trans.site.unlimited.txt())("∞")
