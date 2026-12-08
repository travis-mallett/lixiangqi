package lila.title

import play.api.data.*
import play.api.data.Forms.*

import lila.common.Form.{ cleanNonEmptyText, directoryPlayerId, playerTitle, stringIn, url }

object TitleForm:

  private val professionalTitle =
    playerTitle.field.verifying("validation:invalidXiangqiTitle", availableTitles.contains)

  val create = Form:
    mapping(
      "realName" -> cleanNonEmptyText(minLength = 3, maxLength = 120),
      "title" -> professionalTitle,
      "fideId" -> ignored(Option.empty[chess.FideId]),
      "federationUrl" -> optional(url.field),
      "public" -> boolean,
      "coach" -> boolean,
      "comment" -> optional(cleanNonEmptyText(maxLength = 2000)),
      "playerId" -> optional(directoryPlayerId.field)
    )(TitleRequest.FormData.apply)(unapply)
      .verifying(
        "validation:missingXiangqiPlayerIdOrFederationUrl",
        d => d.playerId.isDefined || d.federationUrl.isDefined
      )
      .verifying(
        "validation:theCoachProfileRequiresAPublicTitle",
        d => !d.coach || d.public
      )

  def edit(data: TitleRequest.FormData) = create.fill(data)

  val process = Form:
    mapping(
      "text" -> optional(nonEmptyText(maxLength = 2000)),
      "action" -> stringIn(Set("approve", "reject", "feedback")),
      "award" -> optional(professionalTitle)
    )(ProcessData.apply)(unapply)
      .verifying("validation:selectTheVerifiedTitle", d => d.action != "approve" || d.award.isDefined)

  case class ProcessData(text: Option[String], action: String, award: Option[lila.core.AccountTitle]):
    def status =
      import TitleRequest.Status
      action match
        case "approve" => Status.approved
        case "reject" => Status.rejected
        case _ => Status.feedback(text | "?")
