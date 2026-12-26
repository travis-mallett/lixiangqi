package lila.web

final class ClosedLoginTest extends munit.FunSuite:

  test("appeals, permitted account actions and exports are available after closure"):
    List(
      "/appeal",
      "/appeal/landing",
      "/appeal/closed-by-teacher",
      "/appeal/cheating/withdraw",
      "/account/passwd",
      "/account/delete",
      "/account/delete/done",
      "/account/personal-data",
      "/@/red_1/download",
      "/api/games/user/red-1",
      "/games/export/red-1",
      "/api/study/by/red-1/export.pgn"
    ).foreach: path =>
      assert(ClosedLogin.acceptsPath(path), path)
      assert(ClosedLogin.requiresExistingAccount(path), path)

  test("account management requires an ordinary session"):
    List("profile", "email", "twofactor", "login-methods", "oauth/token/create", "preferences", "kid")
      .foreach: action =>
        val path = s"/account/$action"
        assert(!ClosedLogin.acceptsPath(path), path)
        assert(ClosedLogin.requiresExistingAccount(path), path)

  test("prefixes and unrelated descendants cannot extend the allowed routes"):
    List(
      "/account",
      "/account/passwd-extra",
      "/account/delete/other",
      "/account/personal-data/change",
      "/appealing",
      "/games/export/red-1/other",
      "/api/study/by/red-1/exportXpgn",
      "/"
    ).foreach: path =>
      assert(!ClosedLogin.acceptsPath(path), path)
    assert(!ClosedLogin.requiresExistingAccount("/"))

  test("the current profile needs ordinary sign-in and never a closed-account session"):
    List("/@/me", "/@/me/all", "/@/ME").foreach: path =>
      assert(ClosedLogin.requiresExistingAccount(path))
      assert(!ClosedLogin.acceptsPath(path))
    assert(!ClosedLogin.requiresExistingAccount("/@/member"))
