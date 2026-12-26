package lila.web

import lila.core.config.{ AssetDomain, ImageGetOrigin }
import lila.ui.ContentSecurityPolicy as Policy

object ContentSecurityPolicy:

  private val thumbnailSources = List(
    "https://i.ytimg.com",
    "https://*.ytimg.com",
    "https://img.youtube.com",
    "https://*.hdslb.com",
    "https://*.biliimg.com",
    "https://*.bilivideo.com",
    "https://*.jtvnw.net",
    "https://*.ttvnw.net",
    "https://*.googleusercontent.com"
  )

  private def images(asset: AssetDomain, pictures: ImageGetOrigin) =
    List("'self'", "blob:", "data:", asset.value, pictures.value) ::: thumbnailSources

  def page(assetDomain: AssetDomain, pictures: ImageGetOrigin, connectSrcs: List[String]) =
    lila.ui.ContentSecurityPolicy(
      defaultSrc = List("'self'", assetDomain.value),
      connectSrc = "'self'" :: "blob:" :: "data:" :: connectSrcs,
      styleSrc = List("'self'", "'unsafe-inline'", assetDomain.value),
      frameSrc = List(
        "'self'",
        assetDomain.value,
        "www.youtube.com",
        "www.youtube-nocookie.com",
        "player.twitch.tv",
        "player.vimeo.com"
      ),
      workerSrc = List("'self'", assetDomain.value, "blob:"),
      imgSrc = images(assetDomain, pictures),
      mediaSrc = List("'self'", "blob:", assetDomain.value),
      scriptSrc = List("'self'", assetDomain.value),
      fontSrc = List("'self'", assetDomain.value),
      baseUri = List("'none'")
    )

  def embed(assetDomain: AssetDomain, pictures: ImageGetOrigin) =
    lila.ui.ContentSecurityPolicy(
      defaultSrc = List("'self'", assetDomain.value),
      connectSrc = List("'self'", "blob:", "data:", assetDomain.value),
      styleSrc = List("'self'", "'unsafe-inline'", assetDomain.value),
      frameSrc = Nil,
      workerSrc = Nil,
      imgSrc = images(assetDomain, pictures),
      mediaSrc = Nil,
      scriptSrc = List("'self'", assetDomain.value),
      fontSrc = List("'self'", assetDomain.value),
      baseUri = List("'none'"),
      embeddable = true
    )

  // Appearance settings preview the user's chosen HTTPS image without navigating.
  def withBackground(csp: Policy, picker: Boolean, saved: Option[String]): Policy =
    val source =
      if picker then Some("https:")
      else
        saved.flatMap: url =>
          val absolute = if url.startsWith("//") then s"https:$url" else url
          scala.util
            .Try(java.net.URI.create(absolute))
            .toOption
            .collect:
              case uri if uri.getScheme == "https" && uri.getHost != null =>
                "https://" + uri.getHost + (if uri.getPort < 0 then "" else s":${uri.getPort}")
    source.fold(csp)(origin => csp.copy(imgSrc = origin :: csp.imgSrc))

  private def directives(csp: Policy): String =
    import csp.*
    List(
      "default-src " -> defaultSrc,
      "connect-src " -> connectSrc,
      "style-src " -> styleSrc,
      "frame-src " -> frameSrc,
      "worker-src " -> workerSrc,
      "img-src " -> imgSrc,
      "media-src " -> mediaSrc,
      "script-src " -> scriptSrc,
      "font-src " -> fontSrc,
      "base-uri " -> baseUri,
      "object-src " -> List("'none'"),
      "form-action " -> formAction
    ).collect {
      case (directive, sources) if sources.nonEmpty =>
        sources.mkString(directive, " ", ";")
    }.mkString(" ")

  def render(csp: Policy): Policy.Rendered = Policy.Rendered(directives(csp), csp.embeddable)

  def headers(policy: Policy.Rendered): List[PairOf[String]] =
    val ancestors = if policy.embeddable then "*" else "'self'"
    ("Content-Security-Policy" -> s"${policy.meta} frame-ancestors $ancestors;") ::
      (!policy.embeddable).so(List("X-Frame-Options" -> "SAMEORIGIN"))
