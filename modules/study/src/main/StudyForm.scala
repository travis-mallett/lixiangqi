package lila.study

import chess.format.Fen
import chess.format.pgn.PgnStr
import play.api.data.*
import play.api.data.Forms.*
import play.api.data.format.Formatter

import lila.common.Form.{
  cleanNonEmptyText,
  defaulting,
  formatter,
  into,
  typeIn,
  stringIn,
  tagifyValues,
  given
}
import lila.core.study.Visibility
import lila.xiangqi.Xiangqi

object StudyForm:

  private val xiangqiFen = lila.common.Form.fen.mapping
    .transform[Fen.Full](fen => Fen.Full(Xiangqi.Fen.fromExternal(fen.value)), identity)
    .verifying("validation:invalidXiangqiPosition", fen => Xiangqi.Fen.isValid(fen.value))

  private given Formatter[ChapterMaker.Mode] =
    formatter.stringOptionFormatter(_.key, ChapterMaker.Mode.apply)

  private given Formatter[ChapterMaker.Orientation] =
    formatter.stringOptionFormatter(_.key, ChapterMaker.Orientation.apply)

  private given Formatter[lila.xiangqi.GameVariant] =
    formatter.stringOptionFormatter(
      _.key,
      k => lila.xiangqi.GameVariant.fromKey(k).toOption.filter(lila.xiangqi.VariantPolicy.study)
    )

  given Formatter[Visibility] =
    formatter.stringOptionFormatter[Visibility](_.key, Visibility.byKey.get)

  private given Formatter[Settings.UserSelection] =
    formatter.stringOptionFormatter[Settings.UserSelection](_.key, Settings.UserSelection.byKey.get)

  // also bound by JSON read from websocket message
  case class FormData(
      name: String,
      flair: Option[String],
      visibility: Visibility,
      computer: Settings.UserSelection,
      explorer: Settings.UserSelection,
      cloneable: Settings.UserSelection,
      shareable: Settings.UserSelection,
      chat: Settings.UserSelection,
      sticky: Option[String],
      description: Option[String]
  ):
    def newStudy(user: User): Study =
      Study.make(
        user,
        Study.From.Scratch,
        name = studyName,
        settings = settings.some,
        visibility = visibility
      )

    def studyName = StudyName.from(lila.common.String.fullCleanUp(name).take(100).nonEmptyOption)
    def settings =
      Settings(
        computer,
        explorer,
        cloneable,
        shareable,
        chat,
        sticky.forall(_ == "true"),
        description.has("true")
      )

  val form: Form[FormData] = Form:
    val userSelectionField = typeIn(Settings.UserSelection.values.toSet)
    val boolStrField = stringIn(Set("true", "false"))
    mapping(
      "name" -> nonEmptyText(minLength = 1, maxLength = 100),
      "flair" -> optional(nonEmptyText(maxLength = 100)),
      "visibility" -> typeIn(Visibility.values.toSet),
      "computer" -> userSelectionField,
      "explorer" -> userSelectionField,
      "cloneable" -> userSelectionField,
      "shareable" -> userSelectionField,
      "chat" -> userSelectionField,
      "sticky" -> optional(boolStrField),
      "description" -> optional(boolStrField)
    )(FormData.apply)(unapply)

  object importGame:

    lazy val form = Form(
      mapping(
        "gameId" -> optional(of[GameId]),
        "variant" -> optional(of[lila.xiangqi.GameVariant]),
        "orientation" -> optional(of[ChapterMaker.Orientation]),
        "fen" -> optional(xiangqiFen),
        "pgn" -> optional(nonEmptyText.into[PgnStr]),
        "as" -> optional(nonEmptyText),
        "mode" -> optional(of[ChapterMaker.Mode])
      )(Data.apply)(unapply)
    )

    case class Data(
        gameId: Option[GameId] = None,
        variant: Option[lila.xiangqi.GameVariant] = None,
        orientation: Option[ChapterMaker.Orientation] = None,
        fen: Option[Fen.Full] = None,
        pgnStr: Option[PgnStr] = None,
        asStr: Option[String] = None,
        mode: Option[ChapterMaker.Mode] = None
    ):
      def as: As = asStr match
        case None | Some("study") => As.NewStudy
        case Some(studyId) => As.ChapterOf(StudyId(studyId))

      def isNewStudy = as == As.NewStudy

      def toChapterData = ChapterMaker.Data(
        name = StudyChapterName(""),
        game = gameId.map(_.value),
        variant = variant,
        fen = fen,
        pgn = pgnStr,
        orientation = orientation | ChapterMaker.Orientation.Auto,
        mode = mode | ChapterMaker.Mode.Normal,
        initial = false
      )

    enum As:
      case NewStudy
      case ChapterOf(studyId: StudyId)

  object importPgn:

    lazy val form = Form(
      mapping(
        "name" -> optional(cleanNonEmptyText(minLength = 1, maxLength = 100)),
        "orientation" -> optional(of[ChapterMaker.Orientation]),
        "mode" -> defaulting(of[ChapterMaker.Mode], ChapterMaker.Mode.Normal),
        "initial" -> boolean,
        "sticky" -> boolean,
        "pgn" -> nonEmptyText.into[PgnStr],
        "isDefaultName" -> boolean
      )(Data.apply)(unapply)
    )

    case class Data(
        name: Option[String],
        orientation: Option[ChapterMaker.Orientation] = None,
        mode: ChapterMaker.Mode,
        initial: Boolean,
        sticky: Boolean,
        pgn: PgnStr,
        isDefaultName: Boolean
    ):

      def toChapterDatas: List[ChapterMaker.Data] =
        MultiPgn
          .split(pgn, max = Study.maxChapters)
          .value
          .mapWithIndex: (onePgn, index) =>
            ChapterMaker.Data(
              // only the first chapter can be named
              name = StudyChapterName((index == 0).so(~name)),
              pgn = onePgn.some,
              orientation = orientation | ChapterMaker.Orientation.Auto,
              mode = mode,
              initial = initial && index == 0,
              isDefaultName = index > 0 || name.isEmpty || isDefaultName
            )

  def topicsForm = Form:
    single:
      "topics" -> tagifyValues.field[String, StudyTopics]("value"): strs =>
        StudyTopics.fromStrs(strs, StudyTopics.userMax)

  def topicsForm(topics: StudyTopics) =
    Form(single("topics" -> text)).fill(topics.value.mkString(","))

  val replaceChapterPgnMoves = Form(single("pgn" -> nonEmptyText.into[PgnStr]))

  def chapterTagsForm = Form:
    import chess.format.pgn.{ Tags, Tag }
    given Formatter[Tags] = formatter.stringTryFormatter(
      pgn =>
        for
          headers <- lila.xiangqi.XiangqiNotation.parseHeaders(pgn)
          raw = Tags(headers.toList.map((name, value) => Tag(name, value)))
          validated <- StudyPgnTags.validateTagTypes(raw)
        yield validated,
      _ => "" // unused, API only
    )
    single("pgn" -> of[Tags])
