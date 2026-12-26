package lila.ui

case class ContentSecurityPolicy(
    defaultSrc: List[String],
    connectSrc: List[String],
    styleSrc: List[String],
    frameSrc: List[String],
    workerSrc: List[String],
    imgSrc: List[String],
    mediaSrc: List[String],
    scriptSrc: List[String],
    fontSrc: List[String],
    baseUri: List[String],
    formAction: List[String] = List("'self'"),
    embeddable: Boolean = false
):
  def forEmbed = copy(embeddable = true)

  def withLoginProviders = copy(formAction =
    formAction ::: List(
      "https://accounts.google.com",
      "https://oauth.zaloapp.com",
      "https://lichess.org",
      "https://lishogi.org",
      "https://www.pychess.org"
    )
  )

  // The approved client can receive a 303 to an HTTPS, loopback or native callback.
  def withOAuthRedirect = copy(formAction = Nil)

  def withNonce(nonce: Nonce) = copy(scriptSrc = s"'nonce-${nonce}'" :: scriptSrc)

  def withWebAssembly = copy(scriptSrc = "'unsafe-eval'" :: scriptSrc)

  def withUnsafeInlineScripts = copy(scriptSrc = "'wasm-unsafe-inline'" :: scriptSrc)

  def withLegacyUnsafeInlineScripts = copy(scriptSrc = "'unsafe-inline'" :: scriptSrc)

  def withExternalEngine(url: String) = copy(connectSrc = url :: connectSrc)

  def withTwitter =
    copy(
      scriptSrc = "https://platform.twitter.com" :: "https://*.twimg.com" :: scriptSrc,
      frameSrc = "https://twitter.com" :: "https://platform.twitter.com" :: frameSrc,
      styleSrc = "https://platform.twitter.com" :: styleSrc
    )

  def withGoogleForm = copy(frameSrc = "https://docs.google.com" :: frameSrc)

  def withTurnstile = copy(
    scriptSrc = "https://challenges.cloudflare.com" :: scriptSrc,
    frameSrc = "https://challenges.cloudflare.com" :: frameSrc
  )

  def withPeer = copy(connectSrc = "wss://0.peerjs.com" :: connectSrc)

  def withAnyWs = copy(connectSrc = "ws:" :: "wss:" :: connectSrc)

  def withWikiBooks = copy(connectSrc = "en.wikibooks.org" :: connectSrc)

  // for extensions to use their cloud eval API
  // https://www.chessdb.cn/cloudbook_api_en.html
  def withChessDbCn = copy(connectSrc = "www.chessdb.cn" :: connectSrc)

  def withExternalAnalysisApis = withWikiBooks.withChessDbCn

  def withLilaHttp = copy(connectSrc = "http.lixiangqi.org" :: connectSrc)

  def withInlineIconFont = copy(fontSrc = "data:" :: fontSrc)

object ContentSecurityPolicy:
  final case class Rendered(meta: String, embeddable: Boolean)
