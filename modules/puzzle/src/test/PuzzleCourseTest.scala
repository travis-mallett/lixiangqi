package lila.puzzle

import java.nio.file.{ Files, Path }
import play.api.libs.json.*

class PuzzleCourseTest extends munit.FunSuite:
  private val path = List(
    Path.of("modules/puzzle/curriculum/PuzzleMap.sqlite3"),
    Path.of("curriculum/PuzzleMap.sqlite3")
  ).find(p => Files.isRegularFile(p)).get

  test("released lessons check the exact solver and defensive line, assistance and first mistakes"):
    val lessons = (1 to PuzzleCourse.limit).map(PuzzleCourse.read(path, _))
    assertEquals(lessons.length, 675)
    assertEquals(lessons.map(_.id).distinct.size, lessons.length)
    val maps = lessons.grouped(45).toList
    assertEquals(
      maps.map(_.count(_.angle.key == "doubleCannons")),
      List(45, 45, 6, 12, 36, 12, 33, 15, 33, 23, 5, 8, 8, 7, 5)
    )
    assertEquals(
      maps.map(_.count(_.angle.key == "whiteFacedGeneral")),
      List(0, 0, 39, 33, 9, 33, 12, 30, 12, 22, 7, 7, 10, 5, 7)
    )
    assertEquals(
      maps.map(_.count(_.angle.key == "doubleChariotsMate")),
      List.fill(10)(0) ++ List(33, 30, 27, 33, 33)
    )
    lessons.foreach: item =>
      val line = item.lines.head
      assertEquals((item.lesson \ "map").as[Int], 1 + (item.no - 1) / 45)
      assertEquals((item.lesson \ "stone").as[Int], 1 + ((item.no - 1) % 45) / 3)
      assertEquals((item.lesson \ "slot").as[Int], 1 + (item.no - 1) % 3)
      def body(moves: List[String], hint: Boolean = false) =
        Json.obj(
          "line" -> moves,
          "id" -> item.id.value,
          "revision" -> item.revision,
          "rated" -> true,
          "hint" -> hint
        )
      assert(item.check(body(line)).exists(_.solved))
      assert(item.check(body(line) ++ Json.obj("revision" -> "old")).isEmpty)
      assert(item.check(body(Nil)).isEmpty)
      assert(item.check(body(List("z1z2"))).isEmpty)
      assert(item.check(body(line, true)).isEmpty)
      line.indices
        .filter(_ % 2 == 0)
        .foreach: i =>
          val prefix = line.take(i)
          assert(item.check(body(prefix, true)).exists(p => p.hint && !p.solved))
          val legal = (item.states(i) \ "legalMoves").as[List[String]]
          legal
            .find(_ != line(i))
            .foreach: other =>
              assert(item.check(body(prefix :+ other)).exists(p => !p.hint && !p.solved))
          if i + 1 < line.size then
            assert(item.check(body(line.take(i + 1))).isEmpty)
            assert(item.check(body(line.updated(i + 1, "a1a2x"))).isEmpty)
      List(true, false).foreach: provisional =>
        List(true, false).foreach: win =>
          assert((0 to 10000).contains(item.weight(provisional, win)))
