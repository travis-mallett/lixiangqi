package lila.title

import reactivemongo.api.bson.*

import lila.core.playerDirectory.PlayerId
import lila.core.config.BaseUrl
import lila.core.id.TitleRequestId
import lila.core.i18n.{ Translate, Translator }
import lila.core.i18n.I18nKey.web as tr
import lila.core.msg.SystemMsg
import lila.db.dsl.{ *, given }
import lila.memo.CacheApi
import lila.memo.CacheApi.invalidate
import lila.core.user.UserApi
import lila.core.LightUser

final class TitleApi(
    coll: Coll,
    cacheApi: CacheApi,
    baseUrl: BaseUrl,
    userApi: UserApi
)(using Executor)(using translator: Translator):

  private given Translate = translator.toDefault

  import TitleRequest.*

  val image = new TitleDocuments(coll)
  private given BSONDocumentHandler[Picture] = Macros.handler
  private given BSONDocumentHandler[FormData] = Macros.handler
  given lila.db.BSON[Status] with
    def reads(r: lila.db.BSON.Reader) =
      r.str("n") match
        case "pending" => Status.pending(r.strD("t"))
        case "approved" => Status.approved
        case "rejected" => Status.rejected
        case "feedback" => Status.feedback(r.str("t"))
        case "imported" => Status.imported
        case _ => Status.building
    def writes(w: lila.db.BSON.Writer, s: Status) =
      s.textOpt match
        case Some(t) => $doc("n" -> s.name, "t" -> t)
        case None => $doc("n" -> s.name)
  private given BSONDocumentHandler[StatusAt] = Macros.handler
  private given BSONDocumentHandler[TitleRequest] = Macros.handler
  private val statusField = "history.0.status"
  private val updatedAtField = "history.0.at"

  def getCurrent(using me: Me): Fu[Option[TitleRequest]] =
    coll
      .find($doc("userId" -> me.userId), image.metadata.some)
      .sort($sort.desc(updatedAtField))
      .one[TitleRequest]

  def getOwnedBy(id: TitleRequestId)(using Me): Fu[Option[TitleRequest]] =
    coll.one[TitleRequest](image.owned(id), image.metadata)

  def getForMe(id: TitleRequestId)(using Me): Fu[Option[TitleRequest]] =
    coll.one[TitleRequest](image.readable(id), image.metadata)

  def allOf(u: User): Fu[List[TitleRequest]] =
    coll.find($doc("userId" -> u.id), image.metadata.some).cursor[TitleRequest]().list(Int.MaxValue)

  def findSimilar(req: TitleRequest): Fu[List[TitleRequest]] =
    val search = List(
      ("data.realName" -> BSONString(req.data.realName)).some,
      req.data.fideId.map(id => "data.fideId" -> BSONInteger(id.value)),
      req.data.playerId.map(id => "data.playerId" -> BSONString(id.value))
    ).flatten.map: (k, v) =>
      $doc(k -> v)
    coll
      .find(
        $or(search*) ++ $doc("userId".$ne(req.userId), statusField -> $nin(Status.building)),
        image.metadata.some
      )
      .sort($sort.desc(updatedAtField))
      .cursor[TitleRequest]()
      .list(30)

  def create(data: FormData)(using me: Me): Fu[TitleRequest] =
    val req = TitleRequest.make(me.userId, data)
    coll.insert.one(req).inject(req)

  def update(req: TitleRequest, data: FormData)(using Me): Fu[TitleRequest] =
    val newReq = req.update(data)
    save(req, newReq, image.owned(req.id))

  def delete(req: TitleRequest)(using Me): Funit = image.cancel(req.id)

  def onUserDelete(del: lila.core.user.UserDelete): Funit =
    image.erase(del).map(_ => publicPlayerIdOf.invalidate(del.id))

  // Preserve embedded documents when the applicant or reviewer updates the form.
  private def save(previous: TitleRequest, next: TitleRequest, selector: Bdoc): Fu[TitleRequest] =
    val current = selector ++ $doc(updatedAtField -> previous.history.head.at)
    val fields = $set("data" -> next.data, "history" -> next.history, "awardedTitle" -> next.awardedTitle)
    coll.update
      .one(current, fields)
      .flatMap: result =>
        if result.n == 1 then fuccess(next) else fufail("Title request changed")

  def countPending: Fu[Int] =
    coll.countSel($doc(s"$statusField.n" -> Status.pending.toString))

  def queue(nb: Int): Fu[List[TitleRequest]] =
    coll
      .find($doc(s"$statusField.n" -> Status.pending.toString), image.metadata.some)
      .sort($sort.asc(updatedAtField))
      .cursor[TitleRequest]()
      .list(nb)

  def process(req: TitleRequest, data: TitleForm.ProcessData): Fu[TitleRequest] =
    val newReq = req.reviewed(data)
    save(req, newReq, $id(req.id)).map: saved =>
      saved.status match
        case Status.feedback(feedback) => sendFeedback(req.userId, feedback)
        case _ =>
      saved

  def tryAgain(req: TitleRequest)(using Me): Funit =
    req.tryAgain.so(next => save(req, next, image.owned(req.id)).void)

  def publicUserOf(playerId: PlayerId): Fu[Option[User]] = for
    ids <- coll.secondary.primitive[UserId](
      $doc("data.playerId" -> playerId, s"$statusField.n" -> Status.approved.toString, "data.public" -> true),
      $sort.desc(updatedAtField),
      "userId"
    )
    users <- userApi.enabledByIds(ids)
  yield users.sortBy(u => u.seenAt | u.createdAt).lastOption

  object publicPlayerIdOf:

    private val cache = cacheApi[UserId, Option[PlayerId]](8_192, "title.publicPlayerIdOf"):
      _.expireAfterWrite(1.hour).buildAsyncFuture: id =>
        coll.secondary
          .find(
            $doc(
              "userId" -> id,
              s"$statusField.n" -> Status.approved.toString
            ),
            $doc("data.playerId" -> true, "data.public" -> true).some
          )
          .sort($sort.desc("createdAt"))
          .one[Bdoc]
          .dmap: docOpt =>
            for
              doc <- docOpt
              data <- doc.child("data")
              playerId <- data.getAsOpt[PlayerId]("playerId")
              if ~data.booleanLike("public")
            yield playerId

    private[title] def invalidate(id: UserId): Unit = cache.invalidate(id)

    def apply(user: LightUser): Fu[Option[PlayerId]] =
      (user.title.isDefined && !user.isBot).so(cache.get(user.id))

  private def sendFeedback(to: UserId, feedback: String): Unit =
    lila.common.Bus.pub(
      SystemMsg(to, tr.titleRequestFeedbackMessage.txt(feedback, s"$baseUrl/verify-title"))
    )

  private[title] def cleanupOldPics: Funit = image.expire(nowInstant.minusDays(31))
