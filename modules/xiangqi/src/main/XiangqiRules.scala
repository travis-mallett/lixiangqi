package lila.xiangqi

import scala.util.Try

import lila.xiangqi.Xiangqi.*
import lila.xiangqi.adjudication.Ruleset

/** Native Standard Xiangqi rules and position transitions.
  *
  * Coordinate moves are the authoritative input. Legal move generation, FEN transitions, game termination,
  * and WXF rendering are derived in process so normal Lila game play has no engine or network dependency.
  */
object XiangqiRules:

  final case class Error(message: String) extends RuntimeException(message)

  private case class Decoded(
      board: Board,
      turn: Side,
      halfMove: Int,
      fullMove: Int
  ):
    def ply: Int = (fullMove - 1) * 2 + turn.fold(0, 1)

  private case class Transition(next: Decoded, capture: Boolean)

  private def bounded[A](input: Position, maxPlies: Int)(run: => Either[String, A]): Either[String, A] =
    if input.moves.length > maxPlies || input.reveals.length > maxPlies then
      Left(s"History exceeds $maxPlies plies")
    else run

  private def boardOnly(input: Position) =
    input.ruleset == Ruleset.Unrestricted && Fen
      .board(input.initialFen)
      .exists(_.variant == GameVariant.Xiangqi)

  def position(input: Position): Either[String, State] =
    bounded(input, UciPath.maxDepth):
      if boardOnly(input) then replay(input).map(stateOf)
      else buildGame(input).map(_.state)

  def variation(input: VariationCommand): Either[String, VariationResult] =
    XiangqiEvaluation
      .game(Position(input.initialFen, input.moves, input.ruleset))
      .flatMap(variation(_, input.variation))

  def variation(initial: Game, moves: Vector[Uci]): Either[String, VariationResult] =
    // Tree path limits belong to tree consumers; imported games can have longer histories.
    if moves.size > 256 then Left("Analysis variation exceeds the move limit")
    else
      moves
        .foldLeft[Either[String, (Game, Vector[VariationMove])]](
          Right(initial -> Vector.empty)
        ): (acc, uci) =>
          acc.flatMap: (before, nodes) =>
            move(before, uci).flatMap: result =>
              before
                .applyMove(result)
                .map: after =>
                  after -> (nodes :+ VariationMove(
                    uci,
                    result.notation,
                    result.chineseNotation,
                    result.state
                  ))
        .map((_, nodes) => VariationResult(nodes))

  def initialGame(
      initialFen: Option[String] = None,
      ruleset: Ruleset = Ruleset.default
  ): Either[String, Game] =
    game(Position(initialFen = normalizedInitialFen(initialFen), ruleset = ruleset))

  def game(input: Position): Either[String, Game] =
    bounded(input, UciPath.maxDepth)(buildGame(input))

  // Curator publications and their stored puzzle sources can exceed an interactive tree path.
  private[lila] val maxCatalogPlies = 4096
  private[lila] def catalogGame(initialFen: String, moves: Vector[Uci]): Either[String, Game] =
    val input = Position(initialFen, moves)
    bounded(input, maxCatalogPlies)(buildGame(input))

  private def buildGame(input: Position): Either[String, Game] =
    if input.ruleset == Ruleset.Janggi then
      JanggiRules.game(input.copy(initialFen = JanggiRules.nativeFen(input.initialFen)))
    else if JanggiRules.isFen(input.initialFen) then JanggiRules.game(input)
    else if Banqi.isFen(input.initialFen) then
      input.moves.zipWithIndex.foldLeft(Banqi.analysis(input.initialFen)): (prior, indexed) =>
        prior.flatMap(g =>
          Banqi.advance(g, indexed._1, input.reveals.lift(indexed._2).flatten).flatMap(g.applyMove)
        )
    else ordinaryGame(input)

  private def ordinaryGame(input: Position): Either[String, Game] =
    decode(input.initialFen).flatMap: initial =>
      val ruleset = if initial.board.variant != GameVariant.Xiangqi then initial.board.variant.defaultRuleset
      else input.ruleset
      input.moves.zipWithIndex
        .foldLeft[Either[String, Game]](
          Right(
            Game(
              initialFen =
                if initial.board.variant == GameVariant.Manchu then encode(initial) else input.initialFen,
              moves = Vector.empty,
              wxf = Vector.empty,
              states = Vector(
                ruleset.policy.fold(stateOf(initial))(_.initial(stateOf(initial)))
              ),
              ruleset = ruleset
            )
          )
        ): (result, indexed) =>
          val (uci, index) = indexed
          result.flatMap: game =>
            val next = if game.isJieqi then Jieqi.analysisMove(game, uci, input.reveals.lift(index).flatten)
            else move(game, uci)
            next
              .flatMap(game.applyMove)
              .flatMap(g => if g.isJieqi then Jieqi.withKnownCaptures(g, input.knownCaptures) else Right(g))

  def move(input: Position, uci: Uci): Either[String, MoveResult] =
    bounded(input, UciPath.maxDepth):
      if boardOnly(input) then replay(input).flatMap(move(_, uci)).map(_._1)
      else buildGame(input).flatMap(move(_, uci))

  /** Apply one move to the current immutable game state.
    *
    * Live games use this overload to avoid replaying board transitions. Adjudication examines the persisted
    * history of position snapshots and forcing facts.
    */
  def move(game: Game, uci: Uci): Either[String, MoveResult] =
    if game.variant == GameVariant.Janggi then JanggiRules.move(game, uci)
    else if game.isBanqi then Banqi.play(game, uci)
    else if game.isJieqi then Jieqi.move(game, uci)
    else if game.ruleset == Ruleset.Unrestricted then boardMove(game.state.fen, uci)
    else if game.state.ended then Left("This Xiangqi game has ended")
    else if !game.state.legalMoves.contains(uci) then
      Left(game.state.variation.fold(s"Illegal Xiangqi move: ${uci.value}"): reason =>
        s"Must vary: $reason")
    else
      boardMove(game.state.fen, uci).map: result =>
        val state = game.ruleset.policy.get.afterMove(game, result)
        result.copy(
          checkmate = state.mate,
          legalMoves = state.legalMoves,
          insufficientMaterial = state.insufficientMaterial,
          gameResult = state.gameResult,
          immediateEnd = state.immediateEnd,
          optionalEnd = state.optionalEnd,
          adjudication = state.adjudication,
          termination = state.termination,
          variation = state.variation
        )

  private[xiangqi] def boardMove(fen: String, uci: Uci): Either[String, MoveResult] =
    decode(fen).flatMap(move(_, uci)).map(_._1)

  private[xiangqi] def revealedMove(fen: String, uci: Uci, reveal: Option[Role]): Either[String, MoveResult] =
    decode(fen).flatMap: current =>
      advance(current, uci).map: transition =>
        val dest = Square.fromKey(uci.dest).get
        val board = transition.next.board
        val revealed = reveal.fold(board)(role =>
          board.copy(
            pieces = board.pieces.updated(dest, Piece(current.turn, role)),
            concealed = board.concealed - dest
          )
        )
        val state = stateOf(transition.next.copy(board = revealed))
        MoveResult(
          uci,
          wxf(current.board, uci),
          chinese(current.board, uci),
          transition.capture,
          state.mate,
          state.variant,
          state.fen,
          state.ply,
          state.turn,
          state.legalMoves,
          state.check,
          insufficientMaterial = false,
          gameResult = state.gameResult,
          immediateEnd = state.immediateEnd,
          optionalEnd = state.optionalEnd,
          termination = state.termination,
          reveal = reveal.map(_.key)
        )

  /** Board-level captures, including discovered attacks; never consult adjudication here. */
  private[xiangqi] def captures(board: Board, side: Side): Vector[Uci] =
    legalMoves(Decoded(board, side, 0, 1)).filter: uci =>
      board.pieceAt(uci.dest).exists(_.side != side)

  private[xiangqi] def boardMoves(board: Board, side: Side): Vector[Uci] =
    legalMoves(Decoded(board, side, 0, 1))

  private[xiangqi] def attackTargets(board: Board, from: Square): Vector[Square] =
    board.pieceAt(from).toVector.flatMap(pseudoMoves(board, from, _, attacksOnly = true))

  private[xiangqi] def isChecked(board: Board, side: Side): Boolean =
    attacked(board, generalSquare(board, side), !side)

  private[xiangqi] def movedBoard(board: Board, move: Uci): Board =
    val orig = Square.fromKey(move.orig).get
    val dest = Square.fromKey(move.dest).get
    val piece = board.pieceAt(orig).get
    applyUnchecked(Decoded(board, piece.side, 0, 1), orig, dest, piece).board

  /** Short-circuit recapture test using the same king-safety rules as legal move generation. */
  private[xiangqi] def canCaptureAt(board: Board, side: Side, target: Square): Boolean =
    board.pieceAt(target).exists(_.side != side) && board.pieces.iterator.exists:
      case (orig, piece) =>
        piece.side == side && pseudoMoves(board, orig, piece).contains(target) &&
        leavesGeneralSafe(Decoded(board, side, 0, 1), orig, target, piece)

  private[xiangqi] def checkingPieces(board: Board, side: Side): Vector[String] =
    generalSquare(board, !side).toVector.flatMap: king =>
      board.pieces.iterator
        .collect:
          case (square, piece)
              if piece.side == side &&
                pseudoMoves(board, square, piece, attacksOnly = true).contains(king) =>
            squareKey(square)
        .toVector

  def legalMoves(fen: String): Either[String, Vector[Uci]] =
    if JanggiRules.isFen(fen) then JanggiRules.game(Position(fen)).map(_.state.legalMoves)
    else if Banqi.isFen(fen) then Banqi.analysis(fen).map(_.state.legalMoves)
    else decode(fen).map(legalMoves)

  /** Attack inspection for offline motif proofs, including counterfactual boards that cannot be evaluated by
    * NNUE. This uses the same attack rules as game move generation.
    */
  def checkers(fen: String): Either[String, Vector[String]] =
    decode(fen).map(position => checkingPieces(position.board, !position.turn).sorted)

  def wxf(fen: String, uci: Uci): Either[String, String] =
    notation(fen, uci, NotationStyle.English)

  /** Format independent root actions without inventing a hidden-piece reveal or playing a variation. */
  def moveLabels(input: MoveLabelsCommand): Either[String, Map[String, MoveLabels]] =
    if JanggiRules.isFen(input.fen) then
      return JanggiRules
        .labels(input.fen)
        .map(_.collect {
          case (uci, san) if input.moves.contains(uci) => uci.value -> MoveLabels(san, san)
        })
    for
      _ <- Either.cond(input.moves.size <= 16 && input.fen.length <= 256, (), "Too many move labels")
      decoded <- decode(input.fen)
      labels <- Try(input.moves.map { move =>
        move.value -> MoveLabels(wxf(decoded.board, move), chinese(decoded.board, move))
      }.toMap).toEither.left.map(_.getMessage)
    yield labels

  def chinese(fen: String, uci: Uci): Either[String, String] =
    notation(fen, uci, NotationStyle.Chinese)

  def notation(fen: String, uci: Uci, style: NotationStyle): Either[String, String] =
    if JanggiRules.isFen(fen) then
      return JanggiRules.labels(fen).flatMap(_.get(uci).toRight("Illegal Janggi move"))
    decode(fen).flatMap: decoded =>
      Try(notation(decoded.board, uci, style)).toEither.left.map(_.getMessage)

  /** Only for records whose coordinate and resulting position have already been verified. A historical label
    * can name several moves; it must never select one on import.
    */
  def matchesStoredNotation(fen: String, uci: Uci, label: String, style: NotationStyle): Boolean =
    if JanggiRules.isFen(fen) then return notation(fen, uci, style).contains(label)
    decode(fen).exists: decoded =>
      Try:
        label == notation(decoded.board, uci, style) ||
        (style == NotationStyle.English && label == wxf(decoded.board, uci, legacyPawnPairs = true))
      .getOrElse(false)

  /** Existing coordinate tokens are lossless when a display label cannot identify a move. */
  def exportNotation(fen: String, uci: Uci, style: NotationStyle): Either[String, String] =
    if JanggiRules.isFen(fen) then return notation(fen, uci, style)
    decode(fen).flatMap: decoded =>
      val legal = legalMoves(decoded)
      if !legal.contains(uci) then Left(s"Illegal recorded move: ${uci.value}")
      else
        val labels = legal.map(move => move -> Try(notation(decoded.board, move, style)).toOption)
        val label = labels.find(_._1 == uci).flatMap(_._2)
        Right(label.filter(value => labels.count(_._2.contains(value)) == 1).getOrElse(uci.value))

  /** Resolve display notation against the legal moves of this exact branch, including adjudication. */
  def resolveNotation(game: Game, token: String): Either[String, Uci] =
    notationCandidates(game, token).flatMap:
      case Vector(single) => Right(single)
      case _ => Left(s"Ambiguous Xiangqi notation at ply ${game.state.ply + 1}: $token")

  /** All legal interpretations, for offline recovery using the rest of a recorded variation. */
  def notationCandidates(game: Game, token: String): Either[String, Vector[Uci]] =
    val legal = game.state.legalMoves
    val input = token.trim
    def normalized(value: String): String = value
      .toLowerCase(java.util.Locale.ROOT)
      .map:
        case '.' => '='
        case '馬' => '马'
        case '車' => '车'
        case '帥' => '帅'
        case '將' => '将'
        case '進' => '进'
        case '後' => '后'
        case '砲' => '炮'
        case c if "一二三四五六七八九".contains(c) => ('1' + "一二三四五六七八九".indexOf(c)).toChar
        case c => c
    Uci.from(input) match
      case Right(uci) if legal.contains(uci) => Right(Vector(uci))
      case Right(_) => Left(s"Illegal Xiangqi move at ply ${game.state.ply + 1}: $token")
      case Left(_) if game.variant == GameVariant.Janggi =>
        JanggiRules.labels(game.state.fen).flatMap { labels =>
          val matches = legal.filter(uci => labels.get(uci).contains(input))
          Either.cond(matches.nonEmpty, matches, s"Unknown Janggi notation: $token")
        }
      case Left(_) =>
        decode(game.state.fen).flatMap: current =>
          val expected = normalized(input)
          // Historical exports and offline analysis recovery contain these pawn aliases.
          // Keep every legal candidate; resolveNotation still rejects ambiguity.
          val legacyPawnSubject = expected.startsWith("+p") || expected.startsWith("-p")
          // Advisors and elephants can share a file. Many scores still give the file
          // because the direction alone distinguishes the two legal origins.
          val byFile = expected.length == 4 && expected(1).isDigit && "ae仕士相象".contains(expected.head)
          legal.filter(uci =>
            normalized(wxf(current.board, uci, forceFile = byFile)) == expected ||
              (legacyPawnSubject && normalized(
                wxf(current.board, uci, legacyPawnPairs = true)
              ) == expected) ||
              normalized(chinese(current.board, uci, forceFile = byFile)) == expected
          ) match
            case Vector() => Left(s"Unknown or illegal Xiangqi notation at ply ${game.state.ply + 1}: $token")
            case candidates => Right(candidates)

  private def normalizedInitialFen(initialFen: Option[String]): String =
    initialFen.map(_.trim).filter(_.nonEmpty).getOrElse(startFen)

  private def replay(input: Position): Either[String, Decoded] =
    input.moves.foldLeft(decode(input.initialFen)): (result, uci) =>
      result.flatMap(current => advance(current, uci).map(_.next))

  private def move(current: Decoded, uci: Uci): Either[String, (MoveResult, Decoded)] =
    advance(current, uci).map: transition =>
      val state = stateOf(transition.next)
      MoveResult(
        move = uci,
        notation = wxf(current.board, uci),
        chineseNotation = chinese(current.board, uci),
        capture = transition.capture,
        checkmate = state.mate,
        variant = state.variant,
        fen = state.fen,
        ply = state.ply,
        turn = state.turn,
        legalMoves = state.legalMoves,
        check = state.check,
        redInsufficientMaterial = state.redInsufficientMaterial,
        blackInsufficientMaterial = state.blackInsufficientMaterial,
        insufficientMaterial = state.insufficientMaterial,
        gameResult = state.gameResult,
        immediateEnd = state.immediateEnd,
        optionalEnd = state.optionalEnd,
        termination = state.termination
      ) -> transition.next

  private def notation(board: Board, uci: Uci, style: NotationStyle): String =
    style match
      case NotationStyle.English => wxf(board, uci)
      case NotationStyle.Chinese => chinese(board, uci)

  private def advance(current: Decoded, uci: Uci): Either[String, Transition] =
    val illegal = s"Illegal Xiangqi move at ply ${current.ply + 1}: ${uci.value}"
    for
      orig <- Square.fromKey(uci.orig).toRight(illegal)
      dest <- Square.fromKey(uci.dest).toRight(illegal)
      piece <- current.board.pieceAt(orig).toRight(illegal)
      _ <- Either.cond(
        piece.side == current.turn &&
          current.board.pieceAt(dest).forall(_.side != piece.side) &&
          pseudoMoves(current.board, orig, piece).contains(dest) &&
          leavesGeneralSafe(current, orig, dest, piece),
        (),
        illegal
      )
    yield Transition(
      next = applyUnchecked(current, orig, dest, piece),
      capture = current.board.pieceAt(dest).isDefined
    )

  private def decode(fen: String): Either[String, Decoded] =
    if Banqi.isFen(fen) then return Left("This operation requires an intersection board")
    if !Fen.isValid(fen) then Left("Invalid Xiangqi FEN")
    else
      val fields = fen.trim.split("\\s+")
      for
        board <- Fen.board(fen).toRight("Invalid Xiangqi board")
        turn <-
          fields(1) match
            case "w" => Right(Side.Red)
            case "b" => Right(Side.Black)
            case _ => Left("Invalid Xiangqi side to move")
        halfMove <- fields(4).toIntOption.toRight("Invalid Xiangqi halfmove number")
        fullMove <- fields(5).toIntOption.toRight("Invalid Xiangqi fullmove number")
      yield Decoded(board, turn, halfMove, fullMove)

  private def stateOf(position: Decoded): State =
    val jungle = position.board.variant == GameVariant.Jungle
    val victory = Option.when(jungle)(JungleRules.winningReason(position.board, position.turn)).flatten
    val moves = if victory.nonEmpty then Vector.empty else legalMoves(position)
    val check =
      !jungle && attacked(position.board, generalSquare(position.board, position.turn), !position.turn)
    val ended = moves.isEmpty
    val result =
      if !ended then Result.Ongoing
      else if position.turn == Side.Red then Result.BlackWin
      else Result.RedWin
    State(
      variant = position.board.variant.key,
      fen = encode(position),
      ply = position.ply,
      turn = position.turn,
      legalMoves = moves,
      check = check,
      redInsufficientMaterial = false,
      blackInsufficientMaterial = false,
      insufficientMaterial = false,
      gameResult = result,
      immediateEnd = Ending(ended = ended, result = if ended then 1 else 0),
      optionalEnd = Ending(ended = false, result = 0),
      termination = victory.orElse(Option.when(ended)(if jungle then "immobilization"
      else if check then "checkmate"
      else "stalemate"))
    )

  private def legalMoves(position: Decoded): Vector[Uci] =
    position.board.pieces.iterator
      .collect:
        case (orig, piece) if piece.side == position.turn =>
          pseudoMoves(position.board, orig, piece).iterator
            .filter: dest =>
              position.board.pieceAt(dest).forall(_.side != piece.side) &&
                leavesGeneralSafe(position, orig, dest, piece)
            .map(dest => Uci.unsafe(s"${squareKey(orig)}${squareKey(dest)}"))
      .flatten
      .toVector
      .sortBy(_.value)

  private def leavesGeneralSafe(position: Decoded, orig: Square, dest: Square, piece: Piece): Boolean =
    if position.board.variant == GameVariant.Jungle then return true
    val moved = position.board.copy(pieces = position.board.pieces - orig + (dest -> piece))
    generalSquare(moved, piece.side).exists(square => !attacked(moved, Some(square), !piece.side))

  private def attacked(board: Board, target: Option[Square], by: Side): Boolean =
    target.exists: square =>
      board.pieces.iterator.exists:
        case (orig, piece) =>
          piece.side == by && pseudoMoves(board, orig, piece, attacksOnly = true).contains(square)

  private def generalSquare(board: Board, side: Side): Option[Square] =
    board.pieces.collectFirst:
      case (square, Piece(`side`, Role.General)) => square

  private def pseudoMoves(
      board: Board,
      orig: Square,
      piece: Piece,
      attacksOnly: Boolean = false
  ): Vector[Square] =
    if board.variant == GameVariant.Jungle then return JungleRules.destinations(board, orig, piece)
    piece.role match
      case Role.General =>
        val steps = orthogonal.iterator
          .map((dx, dy) => Square(orig.file + dx, orig.rank + dy))
          .filter(onBoard(board, _))
          .filter(inPalace(board, _, piece.side))
          .filter(board.pieceAt(_).forall(_.side != piece.side))
          .toVector
        val flying =
          ray(board, orig, 0, piece.side.fold(1, -1))
            .dropWhile(board.pieceAt(_).isEmpty)
            .headOption
            .filter: square =>
              board.pieceAt(square).exists(p => p.side != piece.side && p.role == Role.General)
            .toVector
        steps ++ flying
      case Role.Advisor =>
        diagonal.iterator
          .map((dx, dy) => Square(orig.file + dx, orig.rank + dy))
          .filter(onBoard(board, _))
          .filter(dest => (board.jieqi && !board.concealed(orig)) || inPalace(board, dest, piece.side))
          .filter(board.pieceAt(_).forall(_.side != piece.side))
          .toVector
      case Role.Elephant =>
        diagonal.iterator
          .map((dx, dy) =>
            Square(orig.file + dx * 2, orig.rank + dy * 2) ->
              Square(orig.file + dx, orig.rank + dy)
          )
          .filter((dest, eye) =>
            onBoard(board, dest) &&
              ((board.jieqi && !board.concealed(orig)) || piece.side.fold(dest.rank <= 5, dest.rank >= 6)) &&
              board.pieceAt(eye).isEmpty &&
              board.pieceAt(dest).forall(_.side != piece.side)
          )
          .map(_._1)
          .toVector
      case Role.Horse =>
        horseSteps.iterator
          .map: (dx, dy) =>
            val leg =
              if math.abs(dx) == 2 then Square(orig.file + math.signum(dx), orig.rank)
              else Square(orig.file, orig.rank + math.signum(dy))
            Square(orig.file + dx, orig.rank + dy) -> leg
          .filter((dest, leg) =>
            onBoard(board, dest) &&
              board.pieceAt(leg).isEmpty &&
              board.pieceAt(dest).forall(_.side != piece.side)
          )
          .map(_._1)
          .toVector
      case Role.Chariot =>
        sliding(board, orig, piece.side, cannon = false, attacksOnly)
      case Role.Cannon =>
        sliding(board, orig, piece.side, cannon = true, attacksOnly)
      case Role.Banner =>
        // Fairy-Stockfish's RcpRnN: chariot, cannon capture, and a leg-blocked horse.
        (sliding(board, orig, piece.side, cannon = false, attacksOnly) ++
          sliding(board, orig, piece.side, cannon = true, attacksOnly = true) ++
          pseudoMoves(board, orig, piece.copy(role = Role.Horse), attacksOnly)).distinct
      case Role.Soldier =>
        val forward = piece.side.fold(1, -1)
        val crossedRiver = board.mini || piece.side.fold(orig.rank >= 6, orig.rank <= 5)
        ((0, forward) +: crossedRiver.option(Vector((-1, 0), (1, 0))).getOrElse(Vector.empty)).iterator
          .map((dx, dy) => Square(orig.file + dx, orig.rank + dy))
          .filter(onBoard(board, _))
          .filter(board.pieceAt(_).forall(_.side != piece.side))
          .toVector

      case _ => Vector.empty

  private def sliding(
      board: Board,
      orig: Square,
      side: Side,
      cannon: Boolean,
      attacksOnly: Boolean
  ): Vector[Square] =
    orthogonal.flatMap: (dx, dy) =>
      val squares = ray(board, orig, dx, dy)
      if !cannon then
        squares.takeWhile(board.pieceAt(_).isEmpty) ++
          squares
            .dropWhile(board.pieceAt(_).isEmpty)
            .headOption
            .filter(board.pieceAt(_).exists(_.side != side))
      else
        val beforeScreen = squares.takeWhile(board.pieceAt(_).isEmpty)
        val afterScreen = squares.drop(beforeScreen.size + 1)
        val capture = afterScreen
          .dropWhile(board.pieceAt(_).isEmpty)
          .headOption
          .filter(board.pieceAt(_).exists(_.side != side))
        if attacksOnly then capture.toVector else beforeScreen ++ capture

  private def ray(board: Board, orig: Square, dx: Int, dy: Int): Vector[Square] =
    Iterator
      .iterate(Square(orig.file + dx, orig.rank + dy))(s => Square(s.file + dx, s.rank + dy))
      .takeWhile(onBoard(board, _))
      .toVector

  private def applyUnchecked(position: Decoded, orig: Square, dest: Square, piece: Piece): Decoded =
    Decoded(
      board = position.board.copy(
        pieces = position.board.pieces - orig + (dest -> piece),
        concealed =
          (position.board.concealed - orig - dest) ++ Option.when(position.board.concealed(orig))(dest)
      ),
      turn = !position.turn,
      halfMove =
        if position.board.pieceAt(dest).isDefined then 0
        else position.halfMove + 1,
      fullMove = position.fullMove + position.turn.fold(0, 1)
    )

  private[xiangqi] def diagramFen(board: Board, side: Side): String =
    encode(Decoded(board, side, 0, 1))

  private def encode(position: Decoded): String =
    val ranks = (position.board.variant.ranks to 1 by -1).map: rank =>
      val encoded = StringBuilder()
      var empty = 0
      (0 until position.board.variant.files).foreach: file =>
        position.board.pieceAt(Square(file, rank)) match
          case None => empty += 1
          case Some(piece) =>
            if empty > 0 then
              encoded.append(empty)
              empty = 0
            val char = if position.board.concealed(Square(file, rank)) then 'x'
            else if position.board.variant == GameVariant.Jungle then JungleRules.letter(piece.role)
            else piece.role.forsyth
            encoded.append(if piece.side == Side.Red then char.toUpper else char)
      if empty > 0 then encoded.append(empty)
      encoded.result()
    val turn = position.turn.fold("w", "b")
    val variant = if position.board.jieqi then "j"
    else if position.board.variant == GameVariant.Jungle then "jungle"
    else if position.board.variant == GameVariant.Manchu then "m"
    else "-"
    s"${ranks.mkString("/")} $turn $variant - ${position.halfMove} ${position.fullMove}"

  private def wxf(
      board: Board,
      uci: Uci,
      legacyPawnPairs: Boolean = false,
      forceFile: Boolean = false
  ): String =
    if board.variant == GameVariant.Jungle then return uci.value
    val orig = Square.fromKey(uci.orig).getOrElse(throw Error(s"Invalid Xiangqi origin: ${uci.orig}"))
    val dest = Square.fromKey(uci.dest).getOrElse(throw Error(s"Invalid Xiangqi destination: ${uci.dest}"))
    val piece = board.pieceAt(orig).getOrElse(throw Error(s"No Xiangqi piece at ${uci.orig}"))
    val red = piece.side == Side.Red
    val roleSymbol =
      piece.role match
        case Role.General => "K"
        case Role.Advisor => "A"
        case Role.Elephant => "E"
        case Role.Horse => "H"
        case Role.Chariot => "R"
        case Role.Cannon => "C"
        case Role.Soldier => "P"
        case Role.Banner => "M"
        case role => role.forsyth.toUpper.toString
    val roleName = if red then roleSymbol else roleSymbol.toLowerCase
    val sameFile = board.pieces.iterator
      .collect:
        case (square, candidate) if square.file == orig.file && candidate == piece => square
      .toVector
      .sortBy(_.rank)(using if red then Ordering.Int.reverse else Ordering.Int)
    val multiplePawnFiles = !legacyPawnPairs && piece.role == Role.Soldier && sameFile.size == 2 &&
      board.pieces.iterator
        .collect:
          case (square, candidate) if square.file != orig.file && candidate == piece => square.file
        .toVector
        .groupBy(identity)
        .valuesIterator
        .exists(_.size >= 2)
    val subject =
      // WXF uses pawn order and file for three or more pawns, or multiple tandem pawn files.
      if piece.role == Role.Soldier && (sameFile.size >= 3 || multiplePawnFiles) then
        s"${sameFile.indexOf(orig) + 1}${fileNumber(orig.file, red, board.variant.files)}"
      else if sameFile.size == 2 && !forceFile then
        val frontOrRear = if orig == sameFile.head then "+" else "-"
        s"$frontOrRear$roleName"
      else s"$roleName${fileNumber(orig.file, red, board.variant.files)}"
    val forward = if red then dest.rank > orig.rank else dest.rank < orig.rank
    val (action, target) =
      if dest.rank == orig.rank then "=" -> fileNumber(dest.file, red, board.variant.files)
      else if Set(Role.Horse, Role.Elephant, Role.Advisor)(piece.role) ||
        (piece.role == Role.Banner && dest.file != orig.file)
      then (if forward then "+" else "-") -> fileNumber(dest.file, red, board.variant.files)
      else (if forward then "+" else "-") -> math.abs(dest.rank - orig.rank)
    s"$subject$action$target"

  private def chinese(board: Board, uci: Uci, forceFile: Boolean = false): String =
    if board.variant == GameVariant.Jungle then return uci.value
    val orig = Square.fromKey(uci.orig).getOrElse(throw Error(s"Invalid Xiangqi origin: ${uci.orig}"))
    val dest = Square.fromKey(uci.dest).getOrElse(throw Error(s"Invalid Xiangqi destination: ${uci.dest}"))
    val piece = board.pieceAt(orig).getOrElse(throw Error(s"No Xiangqi piece at ${uci.orig}"))
    val red = piece.side == Side.Red
    val pieceName =
      (piece.side, piece.role) match
        case (Side.Red, Role.General) => "帅"
        case (Side.Red, Role.Advisor) => "仕"
        case (Side.Red, Role.Elephant) => "相"
        case (Side.Red, Role.Horse) => "马"
        case (Side.Red, Role.Chariot) => "车"
        case (Side.Red, Role.Cannon) => "炮"
        case (Side.Red, Role.Soldier) => "兵"
        case (Side.Black, Role.General) => "将"
        case (Side.Black, Role.Advisor) => "士"
        case (Side.Black, Role.Elephant) => "象"
        case (Side.Black, Role.Horse) => "马"
        case (Side.Black, Role.Chariot) => "车"
        case (Side.Black, Role.Cannon) => "砲"
        case (Side.Black, Role.Soldier) => "卒"
        case (_, Role.Banner) => "旗"
        case (_, role) => role.name
    val sameFile = board.pieces.iterator
      .collect:
        case (square, candidate) if square.file == orig.file && candidate == piece => square
      .toVector
      .sortBy(_.rank)(using if red then Ordering.Int.reverse else Ordering.Int)
    val subject =
      (if forceFile then 1 else sameFile.size) match
        case 1 => s"$pieceName${chineseNumber(fileNumber(orig.file, red, board.variant.files), red)}"
        case 2 => s"${if orig == sameFile.head then "前" else "后"}$pieceName"
        // In Jieqi, a covered starting slot can share a file with both revealed
        // pieces of that role. Front/middle/rear therefore applies beyond soldiers.
        case 3 =>
          s"${Vector("前", "中", "后")(sameFile.indexOf(orig))}$pieceName"
        case _ =>
          s"${chineseNumber(sameFile.indexOf(orig) + 1, red)}$pieceName"
    val forward = if red then dest.rank > orig.rank else dest.rank < orig.rank
    val (action, target) =
      if dest.rank == orig.rank then "平" -> fileNumber(dest.file, red, board.variant.files)
      else if Set(Role.Horse, Role.Elephant, Role.Advisor)(piece.role) ||
        (piece.role == Role.Banner && dest.file != orig.file)
      then (if forward then "进" else "退") -> fileNumber(dest.file, red, board.variant.files)
      else (if forward then "进" else "退") -> math.abs(dest.rank - orig.rank)
    s"$subject$action${chineseNumber(target, red)}"

  private def chineseNumber(number: Int, red: Boolean): String =
    if red then Vector("一", "二", "三", "四", "五", "六", "七", "八", "九")(number - 1)
    else number.toString

  private def fileNumber(file: Int, red: Boolean, files: Int): Int =
    if red then files - file else file + 1

  private def squareKey(square: Square): String =
    s"${('a' + square.file).toChar}${square.rank}"

  private def onBoard(board: Board, square: Square): Boolean =
    square.file >= 0 && square.file < board.variant.files && square.rank >= 1 && square.rank <= board.variant.ranks

  private def inPalace(board: Board, square: Square, side: Side): Boolean =
    val center = board.variant.files / 2
    square.file >= center - 1 && square.file <= center + 1 &&
    side.fold(
      square.rank >= 1 && square.rank <= 3,
      square.rank >= board.variant.ranks - 2 && square.rank <= board.variant.ranks
    )

  private val orthogonal = Vector((1, 0), (-1, 0), (0, 1), (0, -1))
  private val diagonal = Vector((1, 1), (1, -1), (-1, 1), (-1, -1))
  private val horseSteps =
    Vector((1, 2), (2, 1), (2, -1), (1, -2), (-1, -2), (-2, -1), (-2, 1), (-1, 2))

  extension (value: Boolean)
    private def option[A](ifTrue: => A): Option[A] = if value then Some(ifTrue) else None

  /** Strict initial-position validation for Standard editors; historical diagrams remain replayable. */
  def validateStandardPosition(fen: String): Either[String, Unit] =
    validateEditorPosition(fen, GameVariant.Xiangqi)

  /** Editors validate setups without tightening the permissive historical diagram/replay contract. */
  def validateEditorPosition(fen: String, variant: GameVariant): Either[String, Unit] =
    if variant == GameVariant.Janggi then return JanggiRules.game(Position(fen)).map(_ => ())
    if variant == GameVariant.Jungle then
      return JungleRules.readBoard(fen).toRight("Invalid Jungle Chess position").map(_ => ())
    if variant == GameVariant.Banqi then return Banqi.read(fen).map(_ => ())
    for
      initial <- decode(fen)
      _ <- Either.cond(initial.board.variant == variant, (), "Position does not match the selected variant")
      _ <- PositionValidation.validatePlacement(initial.board)
      _ <- PositionValidation.rejectOtherSideInCheck(initial)
    yield ()

  object Lesson:
    def validate(input: Position): Either[String, LessonValidation] =
      for
        initial <- decode(input.initialFen)
        _ <- PositionValidation.validatePlacement(initial.board)
        _ <- PositionValidation.rejectOtherSideInCheck(initial)
        result <- input.moves.zipWithIndex.foldLeft[
          Either[String, (Decoded, Vector[State], Vector[String])]
        ](Right((initial, Vector(stateOf(initial)), Vector.empty))):
          case (acc, (uci, index)) =>
            acc.flatMap: (current, positions, notations) =>
              if !legalMoves(current).contains(uci) then
                Left(s"Illegal Xiangqi lesson move at step ${index + 1}: ${uci.value}")
              else
                for
                  orig <- Square.fromKey(uci.orig).toRight(s"Invalid Xiangqi origin: ${uci.orig}")
                  dest <- Square.fromKey(uci.dest).toRight(s"Invalid Xiangqi destination: ${uci.dest}")
                  piece <- current.board.pieceAt(orig).toRight(s"No Xiangqi piece at ${uci.orig}")
                  notation = wxf(current.board, uci)
                  moved = applyUnchecked(current, orig, dest, piece)
                  _ <- PositionValidation.validatePlacement(moved.board)
                  isLast = index == input.moves.size - 1
                  _ <-
                    Either.cond(
                      isLast || !stateOf(moved).check,
                      (),
                      s"Lesson step ${index + 1} gives check, so the opponent's reply cannot be skipped"
                    )
                  next =
                    if isLast then moved
                    else moved.copy(turn = initial.turn)
                  _ <- PositionValidation.rejectOtherSideInCheck(next)
                yield (next, positions :+ stateOf(next), notations :+ notation)
      yield LessonValidation(result._2, result._3)

  private object PositionValidation:
    private val pieceLimits =
      Map(
        Role.General -> 1,
        Role.Advisor -> 2,
        Role.Elephant -> 2,
        Role.Horse -> 2,
        Role.Chariot -> 2,
        Role.Cannon -> 2,
        Role.Soldier -> 5
      )
    private val redAdvisorPoints = Set("d1", "f1", "e2", "d3", "f3")
    private val blackAdvisorPoints = Set("d10", "f10", "e9", "d8", "f8")
    private val redElephantPoints = Set("c1", "g1", "a3", "e3", "i3", "c5", "g5")
    private val blackElephantPoints = Set("c10", "g10", "a8", "e8", "i8", "c6", "g6")

    def rejectOtherSideInCheck(position: Decoded): Either[String, Unit] =
      val other = !position.turn
      Either.cond(
        !attacked(position.board, generalSquare(position.board, other), position.turn),
        (),
        "The side not to move is already in check"
      )

    def validatePlacement(board: Board): Either[String, Unit] =
      val counts = board.pieces.toVector
        .filterNot((square, _) => board.concealed(square))
        .groupMapReduce((_, piece) => piece.side -> piece.role)(_ => 1)(_ + _)
      for
        _ <- Side.values.foldLeft[Either[String, Unit]](Right(())): (result, side) =>
          result.flatMap: _ =>
            val color = if side == Side.Red then "Red" else "Black"
            val limits =
              if board.mini then pieceLimits ++ Map(Role.Advisor -> 0, Role.Elephant -> 0)
              else if board.variant == GameVariant.Manchu && side == Side.Black then
                pieceLimits ++ Map(Role.Chariot -> 1, Role.Horse -> 0, Role.Cannon -> 0, Role.Banner -> 1)
              else pieceLimits
            val allLimits = limits + (Role.Banner -> limits.getOrElse(Role.Banner, 0))
            for
              _ <- Either.cond(
                counts.getOrElse(side -> Role.General, 0) == 1,
                (),
                "A position must contain exactly one General per side"
              )
              _ <- allLimits.foldLeft[Either[String, Unit]](Right(())):
                case (limitResult, (role, limit)) =>
                  limitResult.flatMap: _ =>
                    Either.cond(
                      counts.getOrElse(side -> role, 0) <= limit,
                      (),
                      s"$color has too many ${role.key.toUpperCase} pieces"
                    )
              _ <- Either.cond(
                !board.jieqi || board.pieces.values.count(_.side == side) <= 16,
                (),
                s"$color has too many pieces"
              )
            yield ()
        _ <- board.pieces.foldLeft[Either[String, Unit]](Right(())):
          case (result, (square, piece)) =>
            result.flatMap(_ => validateReachable(board, square, piece))
        _ <-
          val red = generalSquare(board, Side.Red)
          val black = generalSquare(board, Side.Black)
          val face = for
            r <- red
            b <- black
            if r.file == b.file
          yield (math.min(r.rank, b.rank) + 1 until math.max(r.rank, b.rank))
            .forall(rank => board.pieceAt(Square(r.file, rank)).isEmpty)
          Either.cond(!face.contains(true), (), "The Generals face each other on an open file")
      yield ()

    private def validateReachable(board: Board, square: Square, piece: Piece): Either[String, Unit] =
      val key = squareKey(square)
      val color = if piece.side == Side.Red then "Red" else "Black"
      piece.role match
        case Role.General =>
          Either.cond(
            inPalace(board, square, piece.side),
            (),
            s"$color General is outside its palace at $key"
          )
        case _ if board.jieqi => Right(()) // Revealed roles may originate at any concealed starting slot.
        case Role.Advisor =>
          val points = if piece.side == Side.Red then redAdvisorPoints else blackAdvisorPoints
          Either.cond(points(key), (), s"$color Advisor cannot reach $key")
        case Role.Elephant =>
          val points = if piece.side == Side.Red then redElephantPoints else blackElephantPoints
          Either.cond(points(key), (), s"$color Elephant cannot reach $key")
        case Role.Soldier =>
          val reachable =
            if board.mini then piece.side.fold(square.rank >= 2, square.rank <= 6)
            else if piece.side == Side.Red then square.rank >= 4 && (square.rank >= 6 || square.file % 2 == 0)
            else square.rank <= 7 && (square.rank <= 5 || square.file % 2 == 0)
          Either.cond(reachable, (), s"$color Soldier cannot reach $key")
        case _ => Right(())
