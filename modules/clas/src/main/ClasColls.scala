package lila.clas

import lila.db.dsl.{ *, given }
import lila.core.config.CollName
import lila.core.id.ClasId

private final class ClasColls(db: lila.db.Db):
  val clas = db(CollName("clas_clas"))
  val student = db(CollName("clas_student"))
  val invite = db(CollName("clas_invite"))
  val login = db(CollName("clas_login"))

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
