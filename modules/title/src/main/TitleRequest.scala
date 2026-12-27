package lila.title

import chess.FideId
import lila.core.AccountTitle
import io.mola.galimatias.URL
import reactivemongo.api.bson.Macros.Annotations.Key
import scalalib.SecureRandom

import lila.core.id.TitleRequestId

case class TitleRequest(
    @Key("_id") id: TitleRequestId,
    userId: UserId,
    data: TitleRequest.FormData,
    idDocument: Option[TitleRequest.Picture],
    selfie: Option[TitleRequest.Picture],
    history: NonEmptyList[TitleRequest.StatusAt], // newest first
    createdAt: Instant,
    awardedTitle: Option[AccountTitle] = None
):
  import TitleRequest.*

  def status = history.head.status

  def confirmedTitle = awardedTitle.getOrElse(data.title)

  def approved = status == Status.approved

  def isRejectedButCanTryAgain = status.is(_.rejected) &&
    history.head.at.isBefore(nowInstant.minus(14.days))

  def tryAgain: Option[TitleRequest] =
    Option.when(isRejectedButCanTryAgain)(pushStatus(Status.building))

  def pushStatus(s: TitleRequest.Status): TitleRequest = copy(
    history =
      if status != s then s.now :: history
      else history.copy(head = s.now)
  )

  def update(data: FormData): TitleRequest =
    copy(data = data.copy(fideId = this.data.fideId)).pushStatus:
      if !hasImages then Status.building
      else if status.is(_.building) || status.isFeedback then Status.pending(data.comment | "")
      else status

  def reviewed(decision: TitleForm.ProcessData): TitleRequest =
    val next = pushStatus(decision.status)
    if next.approved then next.copy(awardedTitle = decision.award) else next

  def hasImages = idDocument.isDefined && selfie.isDefined

  def picture(tag: Tag) = tag match
    case Tag.idDocument => idDocument
    case Tag.selfie => selfie

object TitleRequest:

  enum Tag:
    case idDocument, selfie
  object Tag:
    def parse(name: String): Option[Tag] = values.find(_.toString == name)

  // Ordinary request reads project out the embedded bytes.
  case class Picture(at: Instant)

  case class FormData(
      realName: String,
      title: AccountTitle,
      fideId: Option[FideId],
      federationUrl: Option[URL],
      public: Boolean,
      coach: Boolean,
      comment: Option[String],
      playerId: Option[lila.core.playerDirectory.PlayerId] = None
  )
  enum Status:
    case building // until idDocument and selfie are uploaded
    case pending(val comment: String) // needs moderator review
    case approved
    case feedback(val text: String)
    case rejected
    case imported
    def name = this match
      case pending(_) => "pending"
      case feedback(_) => "feedback"
      case s => s.toString
    def now: StatusAt = StatusAt(this, nowInstant)
    def is(s: Status.type => Status) = this == s(Status)
    def isPending = name == "pending"
    def isFeedback = name == "feedback"
    def textOpt = this match
      case pending(t) => t.some
      case feedback(t) => t.some
      case _ => none

  case class StatusAt(status: Status, at: Instant)

  def make(userId: UserId, data: FormData): TitleRequest =
    TitleRequest(
      id = TitleRequestId(SecureRandom.nextString(24)),
      userId = userId,
      data = data,
      idDocument = none,
      selfie = none,
      history = NonEmptyList.one(Status.building.now),
      createdAt = nowInstant
    )
