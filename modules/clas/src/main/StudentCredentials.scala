package lila.clas

import lila.core.id.ClasId
import scalalib.SecureRandom

/** Carry credentials across a single redirect to the same teacher and class. */
final class StudentCredentials(cacheApi: lila.memo.CacheApi):
  enum View:
    case Single, Many
    case Reset(student: UserId)

  private val pending = cacheApi
    .notLoadingSync[(UserId, ClasId, View, String), List[Student.WithPassword]](64, "clas.credentials"):
      _.maximumSize(1024).expireAfterWrite(2.minutes).build()

  def remember(id: ClasId, view: View, created: List[Student.WithPassword])(using
      me: MyId
  ): (String, String) =
    val nonce = SecureRandom.nextString(32)
    pending.put((me.userId, id, view, nonce), created)
    "receipt" -> nonce

  def take(id: ClasId, view: View, nonce: Option[String])(using me: MyId): List[Student.WithPassword] =
    nonce.flatMap(n => Option(pending.underlying.asMap().remove((me.userId, id, view, n)))).getOrElse(Nil)
