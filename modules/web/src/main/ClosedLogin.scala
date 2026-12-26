package lila.web

object ClosedLogin:

  private val accountActions = Set(
    "/account/passwd",
    "/account/delete",
    "/account/delete/done",
    "/account/personal-data"
  )
  private val download = """/@/[\w-]{2,30}/download""".r
  private val games = """/(?:api/games/user|games/export)/[\w-]{2,30}""".r
  private val studies = """/api/study/by/[\w-]{2,30}/export\.pgn""".r

  def acceptsPath(path: String): Boolean =
    path == "/appeal" || path.startsWith("/appeal/") || accountActions(path) ||
      download.matches(path) || games.matches(path) || studies.matches(path)

  // Settings still need a sign-in prompt even when an appeal cookie cannot authorize them.
  def requiresExistingAccount(path: String): Boolean =
    path.startsWith("/account/") || acceptsPath(path) || (path
      .startsWith("/@/") && path.drop(3).takeWhile(_ != '/').equalsIgnoreCase("me"))
