package lila.web
package ui

import lila.ui.*

import ScalatagsTemplate.*

def openGraph(graph: OpenGraph, siteName: String, language: String): List[Frag] =
  import graph.*
  val property = attr("property")
  def tag(name: String, value: String) =
    meta(
      property := s"og:$name",
      content := value
    )
  val locale = language match
    case "zh-Hans" => Some("zh_CN")
    case "zh-Hant" => Some("zh_TW")
    case "vi" => Some("vi_VN")
    case "en" => Some("en_US")
    case "sr-SP" => Some("sr_RS")
    case regional if regional.matches("[a-z]{2,3}-[A-Z]{2}") =>
      Some(regional.replace('-', '_'))
    case _ => None
  List(
    "title" -> title,
    "description" -> description,
    "url" -> url.value,
    "type" -> `type`,
    "site_name" -> siteName
  ).map(tag) ::: locale.map(tag("locale", _)).toList :::
    image.map(i => tag("image", i.value)).toList :::
    List(meta(name := "twitter:card", content := image.fold("summary")(_ => "summary_large_image")))
