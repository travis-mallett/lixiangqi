package lila.title

export lila.core.lilaism.Lilaism.{ *, given }
export lila.common.extensions.*

private val availableTitles = lila.core.AccountTitle.professional
private val titleChoices = availableTitles.map: title =>
  title -> s"${title.value} (${lila.core.AccountTitle.titleName(title)})"
