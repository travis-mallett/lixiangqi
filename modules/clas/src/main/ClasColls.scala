package lila.clas

import lila.db.dsl.{ *, given }
import lila.core.config.CollName
import lila.core.id.{ ClasId, ClasInviteId }
import reactivemongo.api.indexes.{ Index, IndexType }

private final class ClasColls(db: lila.db.Db):
  val clas = db(CollName("clas_clas"))
  val student = db(CollName("clas_student"))
  val invite = db(CollName("clas_invite"))
  val login = db(CollName("clas_login"))

  import BsonHandlers.given

  def ensureTeacherInviteIndex()(using Executor): Funit =
    clas.indexesManager.ensure(Index(Seq("teacherInvites._id" -> IndexType.Ascending), sparse = true)).void

  def teacherInvite(id: ClasInviteId, user: UserId)(using Executor): Fu[Option[(ClasInvite, Clas)]] =
    clas
      .one[Clas]($doc("teacherInvites".$elemMatch("_id" -> id, "userId" -> user)))
      .map:
        _.flatMap(c => c.pendingTeachers.find(i => i.id == id && i.userId == user).map(_ -> c))

  def acceptTeacher(i: ClasInvite, user: UserId)(using Executor): Fu[Option[Clas]] =
    clas.findAndUpdateSimplified[Clas](
      selector = $id(i.clasId) ++ selectArchived(false) ++ $doc(
        "teachers" -> i.created.by,
        "teachers.9".$exists(false),
        "teacherInvites".$elemMatch("_id" -> i.id, "userId" -> user)
      ),
      update = $addToSet("teachers" -> user) ++ $pull("teacherInvites" -> $id(i.id)),
      fetchNewObject = true
    )

  def decline(id: ClasInviteId, user: UserId)(using Executor): Fu[Option[ClasInvite]] =
    invite.findAndUpdateSimplified[ClasInvite](
      selector = $id(id) ++ $doc("userId" -> user, "accepted".$ne(true)),
      update = $set("accepted" -> false)
    )

  def countOf(teacher: UserId, activeOnly: Boolean)(using Executor): Fu[Int] =
    clas.countSel($doc("teachers" -> teacher) ++ (if activeOnly then selectArchived(false) else $empty))

  // works for clas & student
  def selectArchived(v: Boolean) = $doc("archived".$exists(v))

  def lookupClasOfTeacher(teacher: UserId) =
    $lookup.simple(
      from = clas,
      as = "clasId",
      local = "clasId",
      foreign = "_id",
      pipe = List(
        $doc("$match" -> ($doc("teachers" -> teacher) ++ selectArchived(false))),
        $doc("$limit" -> 1),
        $doc("$project" -> $id(true))
      )
    )

  def isTeacherOf(teacher: UserId, student: UserId)(using Executor): Fu[Boolean] =
    this.student
      .aggregateExists(_.sec): framework =>
        import framework.*
        Match($doc("userId" -> student) ++ selectArchived(false)) -> List(
          Project($doc("clasId" -> true)),
          PipelineOperator(lookupClasOfTeacher(teacher)),
          Match("clasId".$ne($arr())),
          Limit(1),
          Project($id(true))
        )

  def clasIdsOfStudent(userId: UserId)(using Executor): Fu[List[ClasId]] =
    student.distinctEasy[ClasId, List]("clasId", $doc("userId" -> userId) ++ selectArchived(false), _.sec)
