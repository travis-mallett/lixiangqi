package lila.pref

import play.api.libs.json.*

/** The board package owns the theme catalog; persisted preference keys stay stable. */
private[pref] object BoardCatalog:
  val json: JsValue =
    val stream = Option(getClass.getResourceAsStream("/board-catalog.json"))
      .getOrElse(throw IllegalStateException("Missing board asset catalog"))
    scala.util.Using.resource(stream)(Json.parse)

  val boards: List[BoardTheme] = (json \ "boards")
    .as[List[JsObject]]
    .map: entry =>
      BoardTheme(
        (entry \ "key").as[String],
        (entry \ "name").as[String],
        (entry \ "geometries" \ "xiangqi-9x10").as[String].stripPrefix("images/board/"),
        (entry \ "coordinateLight").as[String],
        (entry \ "coordinateDark").as[String],
        (entry \ "matchingPieceSet").asOpt[String],
        (entry \ "geometries").as[Map[String, String]],
        (entry \ "textures").asOpt[Map[String, String]].getOrElse(Map.empty),
        (entry \ "preview").asOpt[String]
      )

  val pieceEntries = (json \ "pieceSets").as[List[JsObject]]
  val pieces: List[PieceSet] = pieceEntries.map: entry =>
    val category = (entry \ "category").as[String]
    PieceSet(
      (entry \ "key").as[String],
      (entry \ "name").as[String],
      PieceSetCategory.values
        .find(_.key == category)
        .getOrElse(
          throw IllegalStateException(s"Unknown piece category $category")
        )
    )

  def pieceAssets(key: String, variant: String): List[(String, String)] =
    val entry = pieceEntries.find(entry => (entry \ "key").as[String] == key).get
    val assets = entry \ "variants" \ variant
    val faces = (assets \ "faces").asOpt[Map[String, Map[String, String]]].getOrElse(Map.empty)
    val prefix = if variant == "xiangqi" then "" else s"$variant-"
    val images = faces.toList.flatMap: (participant, roles) =>
      roles.toList.map { (role, path) => path -> s"---$prefix$participant-$role" }
    images ++ (assets \ "back")
      .asOpt[Map[String, String]]
      .getOrElse(Map.empty)
      .toList
      .map: (participant, path) =>
        path -> s"--board-piece-back-$participant"

  private val janggi = json \ "janggi"
  lazy val janggiDefault =
    VariantAppearance((janggi \ "defaultBoard").as[String], (janggi \ "defaultPieces").as[String])
  lazy val janggiBoards = (janggi \ "boards").as[List[JsObject]].map(b => (b \ "key").as[String]).toSet
  lazy val janggiPieces = (janggi \ "pieceSets").as[List[JsObject]].map(s => (s \ "key").as[String]).toSet

  private val jungle = json \ "jungle"
  lazy val jungleDefault =
    VariantAppearance((jungle \ "defaultBoard").as[String], (jungle \ "defaultPieces").as[String])

  def jungleBoard(key: String): Boolean =
    (jungle \ "boards")
      .as[List[JsObject]]
      .exists: board =>
        (board \ "key").as[String] == key && (board \ "geometries" \ "jungle-7x9").asOpt[String].nonEmpty

  def junglePieces(key: String): Boolean =
    val roles = List("rat", "cat", "dog", "wolf", "leopard", "tiger", "lion", "elephant")
    (jungle \ "pieceSets")
      .as[List[JsObject]]
      .exists: entry =>
        val assets = entry \ "variants" \ "jungle"
        (entry \ "key").as[String] == key && List("red", "black").forall(side =>
          (assets \ "back" \ side).asOpt[String].isDefined &&
            roles.forall(role => (assets \ "faces" \ side \ role).asOpt[String].isDefined)
        )

  val shadows: List[(String, String)] = List(
    (json \ "shadows" \ "rest").as[String] -> "--xiangqi-rest-shadow-image",
    (json \ "shadows" \ "airborne").as[String] -> "--xiangqi-airborne-shadow-image"
  )
