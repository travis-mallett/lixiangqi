package lila.xiangqi

import scala.collection.mutable
import Xiangqi.*
import XiangqiNotation.Token

/** Text records from DPXQ and Chinese game sharing tools. Coordinates count rows from the top. */
private object DhtmlXq:
  private val field = """\[DhtmlXQ_([A-Za-z0-9_]+)\]""".r
  private val variation = """move_(\d+)_(\d+)_(\d+)""".r
  private val comment = """comment(?:(\d+)_)?(\d+)""".r
  private val pieceOrder = "RNBAKABNRCCPPPPPrnbakabnrccppppp"

  def accepts(text: String): Boolean = text.startsWith("[DhtmlXQ]") || text.startsWith("[DhtmlXQ_")

  private def fields(input: String): Map[String, String] =
    val text = if input.startsWith("[DhtmlXQ]") then
      require(input.endsWith("[/DhtmlXQ]"), "Unclosed DhtmlXQ document")
      input.stripPrefix("[DhtmlXQ]").stripSuffix("[/DhtmlXQ]")
    else input
    val tags = mutable.LinkedHashMap.empty[String, String]
    var pos = 0
    while pos < text.length do
      if text(pos).isWhitespace then pos += 1
      else
        val matcher = field.pattern.matcher(text).region(pos, text.length)
        require(matcher.lookingAt(), "Invalid DhtmlXQ field")
        val name = matcher.group(1)
        val close = s"[/DhtmlXQ_$name]"
        val end = text.indexOf(close, matcher.end)
        require(end >= 0 && !tags.contains(name), s"Missing closing tag or duplicate DhtmlXQ field: $name")
        tags(name) = text.substring(matcher.end, end).trim
        pos = end + close.length
    tags.toMap

  private def square(pair: String): Square =
    require(pair.matches("[0-8][0-9]"), "Invalid DhtmlXQ square")
    Square(pair.head.asDigit, 10 - pair.last.asDigit)

  private def position(encoded: String, first: Option[String]): String =
    val init = encoded.filterNot(_.isWhitespace)
    val board = if init.isEmpty then Fen.board(startFen).get
    else
      require(init.length == 64, "DhtmlXQ setup must have 32 piece slots")
      val pieces = pieceOrder.iterator
        .zip(init.grouped(2))
        .collect:
          case (letter, pair) if pair != "99" =>
            square(pair) -> Piece(
              if letter.isUpper then Side.Red else Side.Black,
              Role.fromForsyth(letter).get
            )
      val entries = pieces.toVector
      require(entries.toMap.size == entries.size, "Duplicate square in DhtmlXQ setup")
      Board(entries.toMap)
    val side = first
      .flatMap(m => board.pieceAt(Uci.unsafe(m).orig))
      .fold(Side.Red)(_.side)
    XiangqiRules.diagramFen(board, side)

  def read(input: String, maxNodes: Int, maxDepth: Int): Either[String, Vector[Token]] =
    scala.util
      .Try:
        val tags = fields(input)
        val lines = mutable.Map.empty[Int, Vector[String]]
        val branches = mutable.Map.empty[(Int, Int), Vector[Int]]
        val comments = mutable.Map.empty[(Int, Int), String]
        var total = 0

        def line(id: Int, value: String): Unit =
          val digits = value.filterNot(_.isWhitespace)
          total += digits.length / 4
          require(
            total <= maxNodes && digits.length % 4 == 0 && !lines.contains(id),
            "Invalid DhtmlXQ move list"
          )
          require(id == 0 || digits.nonEmpty, "Empty DhtmlXQ variation")
          lines(id) = digits.grouped(4).map(m => square(m.take(2)).key + square(m.drop(2)).key).toVector

        line(0, tags.getOrElse("movelist", ""))
        require(lines(0).nonEmpty || tags.get("binit").exists(_.nonEmpty), "Missing DhtmlXQ moves or setup")
        tags.foreach:
          case (variation(parent, ply, id), value) =>
            line(id.toInt, value)
            val key = parent.toInt -> ply.toInt
            branches(key) = branches.getOrElse(key, Vector.empty) :+ id.toInt
          case (comment(id, ply), value) => comments(Option(id).fold(0)(_.toInt) -> ply.toInt) = value
          case (key, _) if key.startsWith("move_") || key.startsWith("comment") =>
            throw IllegalArgumentException(s"Invalid DhtmlXQ field: $key")
          case _ => ()

        val tokens = Vector.newBuilder[Token]
        tokens += Token.Header("fen", position(tags.getOrElse("binit", ""), lines(0).headOption))
        tokens += Token.Header("format", "PGN-1")
        for key <- List("red", "black", "event", "date", "round", "result") do
          tags
            .get(key + "name")
            .orElse(tags.get(key))
            .filter(_.nonEmpty)
            .foreach(value => tokens += Token.Header(key, value))
        tags.get("title").foreach(title => tokens += Token.Header("chaptername", title))
        def annotate(id: Int, ply: Int): Unit =
          comments.remove(id -> ply).foreach(text => tokens += Token.Comment(text))
        def render(id: Int, start: Int, depth: Int): Unit =
          require(depth <= maxDepth, "DhtmlXQ variations are nested too deeply")
          lines
            .remove(id)
            .get
            .zipWithIndex
            .foreach: (move, index) =>
              val ply = start + index
              tokens += Token.Word(move)
              annotate(id, ply)
              branches
                .getOrElse(id -> ply, Vector.empty)
                .sorted
                .foreach: child =>
                  tokens += Token.Open
                  render(child, ply, depth + 1)
                  tokens += Token.Close
        annotate(0, 0)
        render(0, 1, 0)
        require(lines.isEmpty && comments.isEmpty, "Unattached DhtmlXQ variation or comment")
        tokens.result()
      .toEither
      .left
      .map(_.getMessage)
