package lila.ublog

/** Public official articles and their published editions. The query supplying these previews excludes drafts,
  * unlisted blogs, and closed authors.
  */
object UblogSitemap:
  val maxPosts = 10000

  def entries(posts: List[UblogPost.PreviewPost]): List[lila.common.Sitemap.Entry] =
    require(posts.size <= maxPosts, "Blog sitemap capacity exceeded; split the sitemap before expanding")
    posts.flatMap: post =>
      val published = post.lived.getOrElse(post.created).at
      val modified = post.updated.map(_.at).filter(_.isAfter(published)).getOrElse(published)
      val source = UblogTranslation.normalize(post.language.value) -> modified
      val editions = source :: UblogTranslation.publishedTranslations(post)
      val alternatives = editions.map: (language, _) =>
        language -> UblogTranslation.urlOf(post, language).url
      editions.map: (language, at) =>
        lila.common.Sitemap.Entry(UblogTranslation.urlOf(post, language).url, Some(at), alternatives)
