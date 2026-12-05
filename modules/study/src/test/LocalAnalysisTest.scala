package lila.study

import chess.format.pgn.PgnStr
import lila.tree.Node.{ Comment, Comments }
import lila.xiangqi.UciPath

class LocalAnalysisTest extends munit.FunSuite:
  private def root = StudyPgnImport.result(PgnStr("1. i1i2 i10i9 *"), Nil).toOption.get.root
  private def branchingRoot =
    StudyPgnImport.result(PgnStr("1. i1i2 i10i9 (1... a10a9 2. a1a2) *"), Nil).toOption.get.root

  private def data = LocalAnalysis.Data(
    root.fen.value,
    root.ruleset.key,
    List(
      LocalAnalysis.NodeEvaluation("", LocalAnalysis.Evaluation(Some(20), None, 15, List("i1i2"))),
      LocalAnalysis.NodeEvaluation("i1i2", LocalAnalysis.Evaluation(Some(10), None, 16, List("i10i9"))),
      LocalAnalysis.NodeEvaluation("i1i2/i10i9", LocalAnalysis.Evaluation(Some(15), None, 17, Nil))
    )
  )

  test("browser scores and depth survive native persistence and preserve annotations"):
    import reactivemongo.api.bson.*
    import BSONHandlers.given
    val original = root.copy(comments =
      Comments(
        List(Comment(Comment.Id("keep"), chess.format.pgn.Comment("Keep my comment"), Comment.Author.Unknown))
      )
    )
    val updated = LocalAnalysis.merge(original, data).toOption.get
    assertEquals(updated.comments, original.comments)
    assertEquals(updated.mainline.map(_.eval.get.cp.get.value), List(10, 15))
    assertEquals(updated.mainline.map(_.evaluationDepth), List(Some(16), Some(17)))
    val handler = summon[BSONHandler[lila.tree.Root]]
    assertEquals(handler.readTry(handler.writeTry(updated).get).get, updated)

  test("multi-branch evaluations persist across mainline and variations"):
    import reactivemongo.api.bson.*
    import BSONHandlers.given
    val branchData = LocalAnalysis.Data(
      branchingRoot.fen.value,
      branchingRoot.ruleset.key,
      List(
        LocalAnalysis.NodeEvaluation("", LocalAnalysis.Evaluation(Some(20), None, 15, List("i1i2"))),
        LocalAnalysis.NodeEvaluation("i1i2", LocalAnalysis.Evaluation(Some(10), None, 16, List("i10i9"))),
        LocalAnalysis.NodeEvaluation("i1i2/i10i9", LocalAnalysis.Evaluation(Some(15), None, 17, Nil)),
        LocalAnalysis
          .NodeEvaluation("i1i2/a10a9", LocalAnalysis.Evaluation(Some(-35), None, 16, List("a1a2"))),
        LocalAnalysis.NodeEvaluation("i1i2/a10a9/a1a2", LocalAnalysis.Evaluation(Some(-20), None, 17, Nil))
      ),
      includeAdviceBranches = Some(false)
    )
    val updated = LocalAnalysis.merge(branchingRoot, branchData).toOption.get
    assertEquals(
      updated.children.nodeAt(UciPath("i1i2/i10i9")).flatMap(_.eval).flatMap(_.cp).map(_.value),
      Some(15)
    )
    assertEquals(
      updated.children.nodeAt(UciPath("i1i2/a10a9")).flatMap(_.eval).flatMap(_.cp).map(_.value),
      Some(-35)
    )
    assertEquals(
      updated.children.nodeAt(UciPath("i1i2/a10a9/a1a2")).flatMap(_.eval).flatMap(_.cp).map(_.value),
      Some(-20)
    )
    val handler = summon[BSONHandler[lila.tree.Root]]
    assertEquals(handler.readTry(handler.writeTry(updated).get).get, updated)

  test("current-line re-analysis updates target branch without erasing sibling variation scores"):
    val allData = LocalAnalysis.Data(
      branchingRoot.fen.value,
      branchingRoot.ruleset.key,
      List(
        LocalAnalysis.NodeEvaluation("", LocalAnalysis.Evaluation(Some(20), None, 15, Nil)),
        LocalAnalysis.NodeEvaluation("i1i2", LocalAnalysis.Evaluation(Some(10), None, 16, Nil)),
        LocalAnalysis.NodeEvaluation("i1i2/i10i9", LocalAnalysis.Evaluation(Some(15), None, 17, Nil)),
        LocalAnalysis.NodeEvaluation("i1i2/a10a9", LocalAnalysis.Evaluation(Some(-35), None, 16, Nil))
      ),
      includeAdviceBranches = Some(false)
    )
    val populated = LocalAnalysis.merge(branchingRoot, allData).toOption.get
    val partial = LocalAnalysis.Data(
      populated.fen.value,
      populated.ruleset.key,
      List(
        LocalAnalysis.NodeEvaluation("", LocalAnalysis.Evaluation(Some(25), None, 18, Nil)),
        LocalAnalysis.NodeEvaluation("i1i2", LocalAnalysis.Evaluation(Some(12), None, 18, Nil)),
        LocalAnalysis.NodeEvaluation("i1i2/a10a9", LocalAnalysis.Evaluation(Some(-42), None, 19, Nil))
      ),
      includeAdviceBranches = Some(false)
    )
    val updated = LocalAnalysis.merge(populated, partial).toOption.get
    assertEquals(
      updated.children.nodeAt(UciPath("i1i2/a10a9")).flatMap(_.eval).flatMap(_.cp).map(_.value),
      Some(-42)
    )
    assertEquals(
      updated.children.nodeAt(UciPath("i1i2/i10i9")).flatMap(_.eval).flatMap(_.cp).map(_.value),
      Some(15)
    )

  test(
    "stale sources, duplicate paths, missing paths and illegal principal variations are rejected atomically"
  ):
    assert(
      LocalAnalysis
        .merge(
          root,
          data.copy(nodes = List(LocalAnalysis.NodeEvaluation("a1a2", data.nodes.head.evaluation)))
        )
        .isLeft
    )
    assert(LocalAnalysis.merge(root, data.copy(ruleset = "wrong")).isLeft)
    assert(LocalAnalysis.merge(root, data.copy(nodes = Nil)).isLeft)
    assert(LocalAnalysis.merge(root, data.copy(nodes = data.nodes.head :: data.nodes)).isLeft)
    val illegal =
      data.nodes.head.copy(evaluation = data.nodes.head.evaluation.copy(variation = List("i1i10")))
    assert(LocalAnalysis.merge(root, data.copy(nodes = illegal :: data.nodes.tail)).isLeft)

  test("invalid scores cannot enter chapter storage"):
    val invalid = data.nodes.head.copy(
      evaluation = data.nodes.head.evaluation.copy(cp = Some(Int.MaxValue), mate = Some(1))
    )
    assert(LocalAnalysis.merge(root, data.copy(nodes = invalid :: data.nodes.tail)).isLeft)
