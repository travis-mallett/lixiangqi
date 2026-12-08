package lila.appeal
package ui

import lila.core.userId.ModId
import lila.ui.*
import lila.ui.ScalatagsTemplate.{ *, given }

final class AppealQueueUi(helpers: Helpers):
  import helpers.{ *, given }

  def apply(
      appeals: List[Appeal],
      inquiries: Map[UserId, ModId],
      topic: Option[AppealTopic],
      markedByMe: Set[UserId]
  )(using Context)(using me: Me) =
    table(cls := "slist slist-pad see appeal-queue")(
      thead(
        tr(
          th(topicFilter(topic)),
          th,
          th(
            Granter(_.Presets).option(a(href := routes.Mod.presets("appeal"))(trans.web.appealPresets.txt()))
          )
        )
      ),
      tbody(
        appeals.map { appeal =>
          val mine = appeal.participated(me.userId)
          tr(cls := List("new" -> appeal.isUnread, "mine" -> mine))(
            td(
              userIdLink(appeal.user.some, params = "?mod"),
              br,
              span(cls := "appeal-topic")(appeal.topic.key),
              mine.option(
                span(dataIcon := Icon.BubbleSpeech, cls := "participated text")(
                  trans.web.appealParticipated.txt()
                )
              ),
              markedByMe
                .contains(appeal.user)
                .option(
                  span(
                    dataIcon := Icon.CautionTriangle,
                    cls := "marked-by-me text"
                  )(trans.web.appealMyMark.txt())
                )
            ),
            td(appeal.msgs.lastOption.map: msg =>
              frag(
                userIdLink(msg.by.some),
                " ",
                momentFromNowOnce(msg.at),
                p(shorten(msg.text, 200))
              )),
            td(
              a(href := appeal.modShowUrl, cls := "button button-empty")(trans.web.appealView.txt()),
              for modId <- inquiries.get(appeal.user)
              yield frag(userIdLink(modId.some), nbsp, "is handling this")
            )
          )
        }
      )
    )

  private def topicFilter(current: Option[AppealTopic]) =
    form3.selectLowLevel(
      "appeal-filters",
      AppealForm.topicFilterChoices,
      selected = current.map(_.key)
    )(cls := "appeal-filters")
