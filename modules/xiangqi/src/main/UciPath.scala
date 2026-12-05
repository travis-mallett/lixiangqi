package lila.xiangqi

import Xiangqi.Uci

/** Chance outcomes (Banqi flips and Jieqi concealed reveals/captures) distinguish sibling branches. */
final case class BranchId(move: Uci, outcome: Option[BranchId.Outcome] = None):
  outcome.foreach(_.validate(move))
  def value: String = outcome.fold(move.value)(_.suffix(move))

object BranchId:
  private val banqiFaces = "KABRNCPkabrncp"
  private val jieqiRoles = Set("chariot", "horse", "elephant", "advisor", "cannon", "soldier")

  enum Outcome:
    case BanqiFlip(face: Char)
    case JieqiMove(reveal: Option[String], captureReveal: Option[String] = None)

    private[xiangqi] def validate(move: Uci): Unit = this match
      case BanqiFlip(face) =>
        require(
          move.orig == move.dest && move.orig.length == 2 && move.orig.head <= 'd' &&
            move.orig.last <= '8' && banqiFaces.contains(face),
          s"Invalid Banqi flip outcome: ${move.value}~$face"
        )
      case JieqiMove(reveal, captureReveal) =>
        require(
          move.orig != move.dest && (reveal.isDefined || captureReveal.isDefined) &&
            reveal.forall(jieqiRoles.contains) && captureReveal.forall(jieqiRoles.contains),
          s"Invalid Jieqi reveal outcome for ${move.value}"
        )

    private[xiangqi] def suffix(move: Uci): String = this match
      case BanqiFlip(face) => s"${move.value}~$face"
      case JieqiMove(Some(rev), None) => s"${move.value}~$rev"
      case JieqiMove(rev, Some(cap)) => s"${move.value}~${rev.getOrElse("")}~$cap"
      case JieqiMove(None, None) => move.value

  def apply(move: Uci, banqiReveal: Char): BranchId =
    BranchId(move, Some(Outcome.BanqiFlip(banqiReveal)))

  def ofState(move: Uci, state: Xiangqi.State): BranchId =
    if state.variant == "banqi" then
      state.reveal.map(_.head).fold(BranchId(move))(face => BranchId(move, Some(Outcome.BanqiFlip(face))))
    else if state.variant == "jieqi" then
      val captured = state.captures.find(c => c.ply == state.ply && c.concealed).flatMap(_.role)
      (state.reveal, captured) match
        case (None, None) => BranchId(move)
        case (rev, cap) => BranchId(move, Some(Outcome.JieqiMove(rev, cap)))
    else BranchId(move)

  def from(value: String): Either[String, BranchId] = value.split("~", -1).toList match
    case action :: Nil => Uci.from(action).map(BranchId(_))
    case action :: face :: Nil if face.length == 1 && banqiFaces.contains(face.head) =>
      Uci
        .from(action)
        .filterOrElse(
          m => m.orig == m.dest && m.orig.length == 2 && m.orig.head <= 'd' && m.orig.last <= '8',
          "Invalid Banqi flip"
        )
        .map(BranchId(_, Some(Outcome.BanqiFlip(face.head))))
    case action :: role :: Nil if jieqiRoles.contains(role) =>
      Uci
        .from(action)
        .filterOrElse(m => m.orig != m.dest, "Invalid Jieqi move")
        .map(BranchId(_, Some(Outcome.JieqiMove(Some(role), None))))
    case action :: role :: capturedRole :: Nil
        if (role.isEmpty || jieqiRoles.contains(role)) && jieqiRoles.contains(capturedRole) =>
      Uci
        .from(action)
        .filterOrElse(m => m.orig != m.dest, "Invalid Jieqi move")
        .map(BranchId(_, Some(Outcome.JieqiMove(Option.when(role.nonEmpty)(role), Some(capturedRole)))))
    case _ => Left("Invalid branch identity")

/** Each step identifies the recorded outcome, independently of display notation. */
final case class UciPath private (steps: Vector[BranchId]):
  require(steps.size <= UciPath.maxDepth, s"A tree path cannot exceed ${UciPath.maxDepth} moves")

  lazy val value: String = steps.map(_.value).mkString("/")
  def depth: Int = steps.size
  def isEmpty: Boolean = steps.isEmpty
  def nonEmpty: Boolean = steps.nonEmpty
  def computeIds: Vector[Uci] = steps.map(_.move)
  def split: Option[(BranchId, UciPath)] = steps.headOption.map(_ -> UciPath(steps.tail))
  def parent: UciPath = UciPath(steps.dropRight(1))
  def lastId: Option[BranchId] = steps.lastOption
  def +(id: BranchId): UciPath = UciPath(steps :+ id)
  def +(move: Uci): UciPath = this + BranchId(move)
  def prepend(id: BranchId): UciPath = UciPath(id +: steps)
  def prepend(move: Uci): UciPath = prepend(BranchId(move))
  def take(length: Int): UciPath = UciPath(steps.take(length))
  def drop(length: Int): UciPath = UciPath(steps.drop(length))
  def startsWith(other: UciPath): Boolean = steps.startsWith(other.steps)
  def isPrefixOf(other: UciPath): Boolean = other.startsWith(this)
  def intersect(other: UciPath): UciPath =
    UciPath(steps.zip(other.steps).takeWhile((a, b) => a == b).map(_._1))
  override def toString: String = value

object UciPath:
  val maxDepth = 600
  val root: UciPath = new UciPath(Vector.empty)

  def from(value: String): Either[String, UciPath] =
    if value.isEmpty then Right(root)
    else if value.length > maxDepth * 24 - 1 then Left("Tree path is too long")
    else
      val parts = value.split("/", -1).toVector
      if parts.size > maxDepth then Left(s"A tree path cannot exceed $maxDepth moves")
      else
        parts
          .foldLeft[Either[String, Vector[BranchId]]](Right(Vector.empty)): (result, part) =>
            for
              ids <- result
              move <- BranchId.from(part)
            yield ids :+ move
          .map(new UciPath(_))

  def apply(value: String): UciPath =
    from(value).fold(error => throw IllegalArgumentException(error), identity)
  def fromId(id: BranchId): UciPath = new UciPath(Vector(id))
  def fromId(move: Uci): UciPath = fromId(BranchId(move))
  def fromIds(ids: IterableOnce[BranchId]): UciPath = new UciPath(ids.iterator.toVector)
