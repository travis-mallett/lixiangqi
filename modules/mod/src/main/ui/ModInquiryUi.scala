package lila.mod
package ui

import lila.core.config.NetDomain
import lila.report.Report
import lila.ui.*
import lila.ui.ScalatagsTemplate.{ *, given }
import lila.core.chat.PublicSource
import lila.core.i18n.Translate
import lila.core.perm.Permission
import lila.common.ClientName

final class ModInquiryUi(helpers: Helpers)(
    sourceOf: PublicSource => (Translate, ClientName) ?=> Tag,
    getPmPresets: Me ?=> PmPresets,
    highlightBad: String => Frag
)(using NetDomain):
  import helpers.{ *, given }

  def apply(in: Inquiry)(using Context, Me, ClientName) =
    val presets = getPmPresets.byTags
    div(id := "inquiry", data("username") := in.user.user.username)(
      iconTag(title := trans.web.modCostelloTheInquiryOctopus.txt(), cls := "costello"),
      div(cls := "meat")(
        userLink(in.user.user, withPerfRating = in.user.perfs.some, params = "?mod"),
        div(cls := "docs reports")(
          div(cls := "expendable")(in.allReports.map(renderReport(renderAtomText)))
        ),
        modLog(in.history),
        noteZone(in.user.user, in.notes)
      ),
      links(in),
      div(cls := "actions")(
        markButtons(in, presets),
        dropperButtons(in)
      ),
      closeInquiry(in)
    )

  def noteZone(u: User, notes: List[lila.user.Note])(using Context, NetDomain) = div(
    cls := List(
      "dropper counter notes" -> true,
      "empty" -> notes.isEmpty
    )
  )(
    span(
      countTag(notes.size),
      "Notes"
    ),
    div(
      postForm(cls := "note", action := s"${routes.User.writeNote(u.username)}?inquiry=1")(
        form3.textarea(lila.user.UserForm.note("text"))(
          placeholder := trans.web.modWriteAModNote.txt()
        ),
        div(cls := "submission")(
          submitButton(cls := "button", name := "noteType", value := "mod")(trans.site.save.txt()),
          button(
            cls := "button",
            name := "noteType",
            value := "copy-url",
            title := trans.web.modCopyCurrentURLToNote.txt()
          )(trans.web.modAddURL.txt()),
          Granter
            .opt(_.Admin)
            .option:
              submitButton(cls := "button", name := "noteType", value := "dox"):
                "Save dox"
        )
      ),
      notes.map: note =>
        (!note.dox || Granter.opt(_.Admin)).option(
          div(cls := "doc note")(
            h3(
              "by ",
              userIdLink(note.from.some, withOnline = false),
              ", ",
              momentFromNow(note.date)
            ),
            p(richText(note.text))
          )
        )
    )
  )

  private def renderReport(renderAtomText: (Report.Atom, Boolean) => Frag)(r: Report)(using Translate) =
    div(cls := "doc report"):
      r.bestAtoms(10)
        .map: atom =>
          div(cls := "atom")(
            h3(
              lila.report.ui.ReportUi.reportScore(atom.score),
              userIdLink(atom.by.userId.some, withOnline = false, params = "?mod"),
              " for ",
              if r.is(_.Comm)
              then a(href := routes.Mod.communicationPublic(r.user))(strong(atom.reason.name))
              else strong(atom.reason.name),
              " ",
              momentFromNow(atom.at)
            ),
            p(renderAtomText(atom, r.is(_.Comm)))
          )

  private def modLog(history: List[Modlog])(using Context) = Granter
    .opt(_.ModLog)
    .option(
      div(
        cls := List(
          "dropper counter history" -> true,
          "empty" -> history.isEmpty
        )
      )(
        span(
          countTag(history.size),
          "Mod log"
        ),
        history.nonEmpty.option(
          div(
            ul(
              history.map: e =>
                li(
                  userIdLink(e.mod.userId.some, withOnline = false),
                  " ",
                  b(e.showAction),
                  " ",
                  e.details,
                  " ",
                  momentFromNow(e.date)
                )
            )
          )
        )
      )
    )

  private def links(in: Inquiry)(using Me, Translate) = div(cls := "links")(
    Granter(_.MarkBooster).option:
      val searchUrl = routes.User.games(in.user.username, "search")
      div(cls := "dropper view-games")(
        a(href := routes.GameMod.index(in.user.username))(trans.web.modView.txt(), br, "Games"),
        div(cls := "view-games-dropdown")(
          a(
            cls := "fbt",
            href := s"$searchUrl?turnsMax=5&mode=1&players.loser=${in.user.id}&sort.field=d&sort.order=desc"
          )("Quick rated losses"),
          a(
            cls := "fbt",
            href := s"$searchUrl?turnsMax=5&mode=1&players.winner=${in.user.id}&sort.field=d&sort.order=desc"
          )("Quick rated wins"),
          boostOpponents(in.report, in.allReports, in.user.user).map { opponents =>
            a(
              cls := "fbt",
              href := s"${routes.GameMod.index(in.user.id)}?opponents=${opponents.toList.mkString(",")}"
            )("With these opponents")
          }
        )
      )
    ,
    Granter(_.Shadowban).option:
      a(href := routes.Mod.communicationPublic(in.user.id))(
        trans.web.modView.txt(),
        br,
        "Comms"
      )
    ,
    in.report.appealTopic.map: topic =>
      a(href := routes.Appeal.modShow(in.user.id, topic))(trans.web.modView.txt(), br, "Appeal")
  )

  private def markButtons(in: Inquiry, presets: Map[Permission, List[PmPreset]])(using Me, Translate) = frag(
    Granter(_.MarkEngine).option:
      val url = routes.Mod.engine(in.user.username, !in.user.marks.engine).url
      div(cls := "dropper engine buttons")(
        postForm(action := url, cls := "main", title := trans.web.modMarkAsCheat.txt())(
          markButton(in.user.marks.engine, Left(Icon.Cogs)),
          autoNextInput
        ),
        thenForms(url, markButton(false, Left(Icon.Cogs)))(
          presets.get(Permission.CheatHunter).map(presetForms(in))
        )
      )
    ,
    Granter(_.MarkBooster).option:
      val url = routes.Mod.booster(in.user.username, !in.user.marks.boost).url
      div(cls := "dropper booster buttons")(
        postForm(action := url, cls := "main", title := trans.web.modMarkAsBoosterOrSandbagger.txt())(
          markButton(in.user.marks.boost, Left(Icon.LineGraph)),
          autoNextInput
        ),
        thenForms(url, markButton(false, Left(Icon.LineGraph)))(
          presets.get(Permission.BoostHunter).map(presetForms(in))
        )
      )
    ,
    Granter(_.Shadowban).option:
      val url = routes.Mod.troll(in.user.username, !in.user.marks.troll).url
      div(cls := "dropper shadowban buttons")(
        postForm(
          action := url,
          title := (if in.user.marks.troll then "Un-shadowban" else "Shadowban"),
          cls := "main"
        )(
          markButton(in.user.marks.troll, Left(Icon.BubbleSpeech)),
          autoNextInput
        ),
        thenForms(url, markButton(false, Left(Icon.BubbleSpeech)))(
          presets.get(Permission.Shusher).map(presetForms(in))
        )
      )
    ,
    Granter(_.CloseAccount).option:
      val url = routes.Mod.alt(in.user.username, !in.user.marks.alt).url
      div(cls := "dropper alt buttons")(
        postForm(action := url, cls := "main", title := trans.web.modCloseAltAccount.txt())(
          markButton(in.user.marks.alt, Right("A")),
          autoNextInput
        ),
        thenForms(url, markButton(false, Right("A")))(presets.get(Permission.Admin).map(presetForms(in)))
      )
  )

  private def dropperButtons(in: Inquiry)(using Me) =
    div(cls := "dropper more buttons")(
      iconTag(Icon.MoreTriangle),
      div(
        Granter(_.SendToZulip).option:
          val url =
            in.report.appealTopic match
              case Some(topic) => routes.Appeal.sendToZulip(in.user.username, topic)
              case None => routes.Mod.inquiryToZulip
          postForm(action := url)(submitButton(cls := "fbt")("Send to Zulip"))
        ,
        Granter(_.SendToZulip).option:
          postForm(action := routes.Mod.askUsertableCheck(in.user.username)):
            submitButton(cls := "fbt")("Ask for usertable check")
        ,
        Granter(_.SendToZulip).option:
          postForm(action := routes.Mod.createNameCloseVote(in.user.username)):
            submitButton(cls := "fbt")("Create name-close vote")
        ,
        postForm(action := routes.Report.xfiles(in.report.id))(
          submitButton(cls := List("fbt" -> true, "active" -> (in.report.room.key == "xfiles"))):
            "Move to X-Files"
          ,
          autoNextInput
        ),
        div(cls := "separator"),
        lila.memo.Snooze.Duration.values.map: snooze =>
          postForm(action := snoozeUrl(in.report, snooze.toString))(
            submitButton(cls := "fbt")(s"Snooze ${snooze.name}"),
            autoNextInput
          )
      )
    )

  private def closeInquiry(in: Inquiry)(using Translate) =
    div(cls := "actions close")(
      form3.cmnToggle("auto-next", "auto-next", checked = true)(
        title := trans.web.modAutomaticallyOpenNextReport.txt()
      ),
      postForm(
        action := routes.Report.process(in.report.id),
        title := trans.web.modDismissThisReportAsProcessedHotkeyD.txt(),
        cls := "process"
      )(
        submitButton(dataIcon := Icon.Checkmark, cls := "fbt"),
        autoNextInput
      ),
      postForm(
        action := routes.Report.inquiry(in.report.id.value),
        title := trans.web.modCancelTheInquiryReInstoreTheReport.txt(),
        cls := "cancel"
      ):
        submitButton(dataIcon := Icon.X, cls := "fbt")(in.alreadyMarked.option(disabled))
    )

  private def autoNextInput = form3.hidden("next", "1")(cls := "auto-next")

  private def snoozeUrl(report: Report, duration: String): Call =
    report.appealTopic match
      case Some(topic) => routes.Appeal.snooze(report.user, topic, duration)
      case None => routes.Report.snooze(report.id, duration)

  private def boostOpponents(
      report: Report,
      allReports: List[Report],
      reportee: User
  ): Option[NonEmptyList[UserId]] =
    (report.is(_.Boost) || reportee.marks.boost).so:
      allReports
        .filter(_.is(_.Boost))
        .flatMap(_.atoms.toList)
        .withFilter(_.byLichess)
        .flatMap(_.text.linesIterator)
        .collect:
          case farmWithRegex(userId) => List(userId)
          case sandbagWithRegex(userIds) => userIds.split(' ').toList.map(_.replace("@", ""))
        .flatten
        .flatMap(UserStr.read)
        .flatMap(_.validateId)
        .distinct
        .take(6)
        .toNel

  private def renderAtomText(atom: Report.Atom, highlight: Boolean)(using Translate, ClientName): Frag =
    val evidence = """\[FLAG\] evidence/([a-f0-9]{64}) ([^\n]*)""".r.findAllMatchIn(atom.text).toList
    if evidence.nonEmpty then
      return frag(evidence.map(m => p(a(href := s"/report/evidence/${m.group(1)}")(m.group(2)))))
    val (link, text) = atom.parseFlag.match
      case Some(flag) => sourceOf(flag.source).some -> flag.quotes.mkString("\n")
      case None => None -> atom.text
    frag(
      link,
      " ",
      if highlight then highlightBad(text) else frag(text),
      " "
    )

  private val farmWithRegex =
    ("^Boosting: farms rating points from @(" + UserName.historicalRegex.pattern + ")").r.unanchored
  private val sandbagWithRegex =
    "^Sandbagging: throws games to (.+)".r.unanchored

  private def markButton(active: Boolean, icon: Either[Icon, String]) = submitButton(
    cls := List("fbt icon" -> true, "active" -> active, "text" -> icon.isLeft),
    dataIcon := icon.left.toOption
  )(icon.toOption.map(str => frag(iconTag(str), " ")))

  private def presetForms(in: Inquiry)(presets: List[PmPreset])(using Me) =
    (Granter(_.ModMessage) && presets.nonEmpty).option:
      frag(
        div(cls := "separator"),
        presets.map: preset =>
          postForm(action := routes.Mod.warn(in.user.username, preset.name))(
            submitButton(cls := "fbt text", title := preset.text, dataIcon := Icon.Envelope)(preset.name),
            autoNextInput
          )
      )

  private def thenForms(url: String, button: Tag)(using Translate) =
    div(
      postForm(
        action := url,
        button(trans.web.modAndStayOnThisReport.txt()),
        form3.hidden("next", "0")
      ),
      postForm(
        action := url,
        button(trans.web.modThenOpenProfile.txt()),
        form3.hidden("then", "profile")
      )
    )
