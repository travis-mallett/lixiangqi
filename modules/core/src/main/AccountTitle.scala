package lila.core

opaque type AccountTitle = String
object AccountTitle extends OpaqueString[AccountTitle]:
  val BOT: AccountTitle = apply("BOT")
  val LM: AccountTitle = apply("LM")
  val professional: List[AccountTitle] = playerDirectory.PlayerTitle.acronyms.map(apply)
  val acronyms: List[AccountTitle] = professional ++ List(LM, BOT)

  // Preserve the badge on existing accounts and archived requests.
  val all: List[(AccountTitle, String)] =
    playerDirectory.PlayerTitle.titles.map((code, name) => apply(code) -> name) ++
      _root_.chess.PlayerTitle.all.collect {
        case (title, name) if !professional.contains(apply(title.value)) => apply(title.value) -> name
      }
  val names: Map[AccountTitle, String] = all.toMap
  def get(value: String): Option[AccountTitle] = Option.when(names.contains(apply(value)))(apply(value))
  def titleName(title: AccountTitle): String = names(title)
  extension (title: AccountTitle) def isFederation = title != BOT && title != LM
