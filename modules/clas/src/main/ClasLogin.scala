package lila.clas

import reactivemongo.api.bson.Macros.Annotations.Key
import reactivemongo.api.indexes.{ Index, IndexType }

import lila.core.id.ClasId
import lila.core.perm.Permission
import lila.db.dsl.{ *, given }

case class ClasLogin(@Key("_id") id: ClasId, created: Clas.Recorded, codes: List[ClasUserCode], version: Int):
  def expiresAt: Instant = created.at.plusMinutes(15)

case class ClasUserCode(user: UserId, code: String)

final class ClasLoginApi(colls: ClasColls, userRepo: lila.user.UserRepo)(using Executor):
  private val coll = colls.login
  import BsonHandlers.given

  private val version = 2

  // Old sheets may contain duplicate short codes. Only new, nonempty sheets take part in uniqueness.
  private[clas] val indexes = for
    _ <- coll.indexesManager.ensure(
      Index(Seq("created.at" -> IndexType.Ascending), expireAfterSeconds = Some(900))
    )
    _ <- coll.indexesManager.ensure(
      Index(
        Seq("codes.code" -> IndexType.Ascending),
        name = Some("unique_class_codes"),
        unique = true,
        partialFilter = Some($doc("version" -> version, "codes.code".$exists(true)))
      )
    )
  yield ()
  indexes.failed.foreach(e => lila.log.system.error("Could not prepare classroom login indexes", e))

  private def active = $doc("version" -> version, "created.at".$gt(nowInstant.minusMinutes(15)))

  def create(clas: Clas, students: List[Student])(using teacher: Me): Fu[ClasLogin] =
    def issue(attempts: Int): Fu[ClasLogin] =
      val login = ClasLogin(clas.id, Clas.Recorded(teacher.userId, nowInstant), makeCodes(students), version)
      coll.update
        .one($id(clas.id), login, upsert = true)
        .inject(login)
        .recoverWith:
          case e: reactivemongo.api.commands.WriteResult if attempts > 0 && lila.db.isDuplicateKey(e) =>
            issue(attempts - 1)
    indexes.flatMap(_ => issue(3))

  def get(clasId: ClasId) = coll.one[ClasLogin]($id(clasId) ++ active)

  def login(code: String): Fu[Option[(User, ClasId)]] =
    val normalized = code.filterNot(c => c.isWhitespace || c == '-').toLowerCase(java.util.Locale.ROOT)
    if normalized.length != 10 then fuccess(none)
    else
      indexes.flatMap: _ =>
        coll
          .findAndUpdateSimplified[ClasLogin](
            selector = active ++ $doc("codes.code" -> normalized),
            update = $pull("codes" -> $doc("code" -> normalized))
          )
          .flatMapz: login =>
            login.codes
              .find(_.code == normalized)
              .so: entry =>
                for
                  managed <- colls.student.exists(
                    $id(Student.makeId(entry.user, login.id)) ++
                      $doc("clasId" -> login.id, "userId" -> entry.user, "managed" -> true) ++ colls
                        .selectArchived(false)
                  )
                  open <- managed.so(colls.clas.exists($id(login.id) ++ colls.selectArchived(false)))
                  user <- open.so(userRepo.enabledById(entry.user))
                yield user
                  .filter(u => u.totpSecret.isEmpty && !Permission(u).exists(Permission.modPermissions))
                  .map(_ -> login.id)

  def revoke(user: UserId): Funit =
    coll.update.one($doc("codes.user" -> user), $pull("codes" -> $doc("user" -> user)), multi = true).void

  def revoke(clasId: ClasId, users: List[UserId]): Funit =
    users.nonEmpty.so(coll.update.one($id(clasId), $pull("codes" -> $doc("user".$in(users)))).void)

  private def makeCodes(students: List[Student]): List[ClasUserCode] =
    val codes = students.collect:
      case s if s.managed && s.isActive => ClasUserCode(s.userId, Student.password.generate(10).value)
    if codes.map(_.code).distinct.size != codes.size then makeCodes(students)
    else codes
