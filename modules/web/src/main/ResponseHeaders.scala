package lila.web

import play.api.http.HeaderNames
import play.api.mvc.*

import lila.common.HTTPRequest

trait ResponseHeaders extends HeaderNames:

  private val allowMethods = List("OPTIONS", "GET", "POST", "PUT", "DELETE").mkString(", ")

  // Public API and game export responses never grant access to browser credentials.
  val apiCorsHeaders: List[PairOf[String]] = List(
    "Access-Control-Allow-Origin" -> "*",
    "Access-Control-Allow-Methods" -> allowMethods,
    "Access-Control-Allow-Headers" -> "Origin, Authorization, If-Modified-Since, Cache-Control, Content-Type"
  )

  val optionsHeaders = List(
    "Allow" -> allowMethods,
    "Access-Control-Max-Age" -> "86400"
  )

  val assetsHeaders = List(
    "Service-Worker-Allowed" -> "/",
    "Cross-Origin-Embedder-Policy" -> "require-corp" // retained for isolated WebAssembly features
  )

  private val permissionsPolicyHeader = permissionsPolicy("self")

  private[web] def withDefaultPermissionsPolicy(result: Result): Result =
    if result.header.headers.contains(permissionsPolicyHeader._1) then result
    else result.withHeaders(permissionsPolicyHeader)

  lazy val broadcastPermissionsPolicyHeader =
    permissionsPolicy("""self "https://www.youtube-nocookie.com" "https://player.twitch.tv"""")

  private def permissionsPolicy(fullscreen: String) =
    "Permissions-Policy" -> List(
      "screen-wake-lock=(self \"https://lichess1.org\")",
      "microphone=(self)",
      s"fullscreen=($fullscreen)"
    ).mkString(", ")

  def lastModified(date: Instant) = LAST_MODIFIED -> date.atZone(utcZone)

  val asMarkdown = CONTENT_TYPE -> "text/markdown; charset=utf-8"

  object crossOriginPolicy:

    def isSet(result: Result) = result.header.headers.contains(embedderPolicyHeader)

    def forReq(req: RequestHeader) =
      if supportsCoepCredentialless(req) then credentialless else requireCorp

    def supportsCoepCredentialless(req: RequestHeader) =
      import HTTPRequest.*
      isChrome96Plus(req) || (isFirefox119Plus(req) && !isMobileBrowser(req))

    def supportsCredentiallessIFrames(req: RequestHeader) =
      import HTTPRequest.*
      isChrome113Plus(req)

    def unsafe = headers("unsafe-none")
    def credentialless = headers("credentialless")
    def requireCorp = headers("require-corp")

    private val openerPolicyHeader = "Cross-Origin-Opener-Policy"
    private val embedderPolicyHeader = "Cross-Origin-Embedder-Policy"

    private def headers(policy: "credentialless" | "require-corp" | "unsafe-none") = List(
      openerPolicyHeader -> (if policy == "unsafe-none" then "unsafe-none" else "same-origin"),
      embedderPolicyHeader -> policy
    )
