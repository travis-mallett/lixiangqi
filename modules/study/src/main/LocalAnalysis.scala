package lila.study

import chess.eval.Eval.{ Cp, Mate }
import play.api.libs.json.*
import lila.tree.{ Advice, Branch, Branches, Eval, Info, Root }
import lila.xiangqi.{ Banqi, Jieqi, UciPath, Xiangqi, XiangqiRules }
import lila.xiangqi.XiangqiGlyph.{ Glyph, Glyphs }

/** Contributor-supplied browser evaluations are chapter annotations, never trusted cloud analysis. */
object LocalAnalysis:
  case class Evaluation(cp: Option[Int], mate: Option[Int], depth: Int, variation: List[String]):
    def score = Eval(cp.map(Cp(_)), mate.map(Mate(_)), None)
  case class NodeEvaluation(path: String, evaluation: Evaluation)
  case class Data(
      initialFen: String,
      ruleset: String,
      nodes: List[NodeEvaluation],
      includeAdviceBranches: Option[Boolean] = None
  )
  private val maxVariation = 12
  given Reads[Evaluation] =
    given Reads[List[String]] = lila.common.Json.boundedListReads(maxVariation)
    Json.reads[Evaluation]
  given Reads[NodeEvaluation] = Json.reads[NodeEvaluation]
  given Reads[Data] =
    given Reads[List[NodeEvaluation]] = lila.common.Json.boundedListReads(Chapter.maxNodes + 1)
    Json.reads[Data]

  def merge(root: Root, data: Data): Either[String, Root] = scala.util
    .Try {
      require(
        data.initialFen == root.fen.value && data.ruleset == root.ruleset.key,
        "Chapter position changed"
      )
      require(data.nodes.nonEmpty, "Incomplete chapter analysis")
      require(data.nodes.size <= Chapter.maxNodes + 1, "Analysis is too large")

      val parsed: List[(UciPath, Evaluation)] = data.nodes.map { entry =>
        val path = UciPath.from(entry.path).fold(error => throw IllegalArgumentException(error), identity)
        val e = entry.evaluation
        require(e.cp.isDefined != e.mate.isDefined, "Expected one evaluation score")
        require(e.cp.forall(n => n >= -100000 && n <= 100000), "Invalid centipawn score")
        require(e.mate.forall(n => n >= -1000 && n <= 1000), "Invalid mate score")
        require(e.depth >= 0 && e.depth <= 128 && e.variation.size <= maxVariation, "Invalid analysis depth")
        if path.nonEmpty then require(root.children.nodeAt(path).isDefined, "Chapter tree changed")
        path -> e
      }

      val evalByPath = parsed.toMap
      require(evalByPath.size == parsed.size, "Duplicate analysis path")

      // Validate every principal variation against the current native history before writing anything.
      val variationBranches: Map[UciPath, Option[Branch]] = parsed.map { (path, evaluation) =>
        val game = root.gameAt(path).fold(error => throw IllegalArgumentException(error), identity)
        val moves = evaluation.variation.map(s =>
          Xiangqi.Uci.from(s).fold(error => throw IllegalArgumentException(error), identity)
        )
        val branch =
          if game.isBanqi then
            require(
              moves.size <= 1 && moves.forall(game.state.legalMoves.contains),
              "Illegal Banqi variation"
            )
            moves.headOption.filter(m => m.orig != m.dest).map { uci =>
              val move = Banqi.advance(game, uci, None).fold(e => throw IllegalArgumentException(e), identity)
              Branch(move.state, Xiangqi.Move(uci, move.notation, move.chineseNotation), comp = true)
            }
          else if game.isJieqi then
            require(
              moves.size <= 1 && moves.forall(game.state.legalMoves.contains),
              "Illegal Jieqi variation"
            )
            val board = Xiangqi.Fen
              .board(game.state.fen)
              .getOrElse(throw IllegalArgumentException("Invalid Jieqi board"))
            moves.headOption
              .filter { uci =>
                !Xiangqi.Square.fromKey(uci.orig).exists(board.concealed) &&
                !Xiangqi.Square.fromKey(uci.dest).exists(board.concealed)
              }
              .map { uci =>
                val move =
                  Jieqi.analysisMove(game, uci, None).fold(e => throw IllegalArgumentException(e), identity)
                Branch(move.state, Xiangqi.Move(uci, move.notation, move.chineseNotation), comp = true)
              }
          else
            val line = XiangqiRules
              .variation(game, moves.toVector)
              .fold(error => throw IllegalArgumentException(error), identity)
            line.moves.foldRight(Option.empty[Branch]) { (move, child) =>
              Some(
                Branch(
                  move.state,
                  Xiangqi.Move(move.move, move.notation, move.chineseNotation),
                  children = Branches(child.toList),
                  comp = true
                )
              )
            }
        path -> branch
      }.toMap

      var updated = evalByPath.get(UciPath.root).fold(root) { first =>
        root.copy(eval = Some(first.score), evaluationDepth = Some(first.depth))
      }

      parsed.foreach { (path, evaluation) =>
        if path.nonEmpty then
          updated = updated
            .withChildren(
              _.updateAt(
                path,
                current =>
                  current.copy(
                    eval = Some(evaluation.score),
                    evaluationDepth = Some(evaluation.depth)
                  )
              )
            )
            .get
      }

      val addAdviceBranches = data.includeAdviceBranches.getOrElse(true)
      val mainline = root.mainline
      var parentPath = UciPath.root
      mainline.foreach { node =>
        val nodePath = parentPath + node.id
        for
          prev <- evalByPath.get(parentPath)
          next <- evalByPath.get(nodePath)
        do
          val best = prev.variation.flatMap(s => Xiangqi.Uci.from(s).toOption)
          val advice = Option
            .when(best.headOption.exists(_ != node.move.uci))(
              Advice(Info(node.ply - 1, prev.score, Nil), Info(node.ply, next.score, best))
            )
            .flatten
          if advice.isDefined then
            if addAdviceBranches then
              variationBranches.get(parentPath).flatten.foreach { branch =>
                updated = updated.withChildren(_.addNodeAt(branch, parentPath)).get
              }
            updated = updated
              .withChildren(
                _.updateAt(
                  nodePath,
                  current =>
                    current.copy(
                      glyphs = if current.glyphs.toList.isEmpty then
                        advice.fold(current.glyphs)(a =>
                          Glyphs.fromList(List(Glyph.fromId(a.judgment.glyph.id)))
                        )
                      else current.glyphs
                    )
                )
              )
              .get
        parentPath = nodePath
      }

      require(updated.children.countRecursive <= Chapter.maxNodes, "Analysis exceeds chapter node limit")
      require(updated.children.maxDepth <= UciPath.maxDepth, "Analysis exceeds chapter depth limit")
      updated
    }
    .toEither
    .left
    .map(_.getMessage)
