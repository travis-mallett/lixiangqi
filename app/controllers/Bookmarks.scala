package controllers

import play.api.libs.json.*
import play.api.libs.ws.StandaloneWSClient
import play.api.mvc.Result

import lila.app.*
import lila.bookmark.{ Bookmark, Folder, Preview, Selection, Target }

final class Bookmarks(env: Env)(using ws: StandaloneWSClient) extends LilaController(env):
  import Bookmarks.*

  private val store = env.bookmark.library
  private val targets = new mashup.BookmarkTargets(env, ws)
  private val throttle = lila.memo.RateLimit[UserId](180, 1.minute, "bookmarks")(using env.net.rateLimit)

  def index = Auth { _ ?=> _ ?=>
    Ok.page(views.bookmarks()).map(_.withHeaders(CACHE_CONTROL -> "private, no-store"))
  }

  def api = AuthOrScopedBodyWithParser(parse.json(maxLength = 128 * 1024))(_.Mobile.Account, _.Kid.Enable) {
    ctx ?=> me ?=>
      val kidsToken = ctx.scopes.has(_.Kid.Enable)
      throttle(me.userId, rateLimited) {
        if kidsToken && !ctx.scopes.has(_.Mobile.Play) then fuccess(Forbidden)
        else
          ctx.body.body.asOpt[Command] match
            case Some(command) if command.valid =>
              execute(command, kidsToken || ctx.kid.yes || command.kids)
            case _ => fuccess(BadRequest)
      }.map(_.withHeaders(CACHE_CONTROL -> "private, no-store"))
  }

  private def execute(c: Command, kids: Boolean)(using ctx: Context, me: Me): Fu[Result] =
    val owner = me.userId
    def folders = if kids then fuccess(List.empty[Folder]) else store.folders(owner)
    def allowed(t: Target) = (!kids || Set("game", "puzzle")(t.kind)) && targets.valid(t)
    def resolve(ts: List[Target]) =
      val requested = ts.filter(allowed).distinct
      if requested.isEmpty then fuccess(Map.empty[Target, Preview])
      else
        targets
          .resolve(requested)
          .map(_.filter { case (t, preview) =>
            !kids || t.kind == "puzzle" || preview.variant.contains("xiangqi")
          })
    def changed(success: Boolean) = if success then Ok(Json.obj("ok" -> true)) else Conflict
    def remove =
      env.bookmark.api.remove(env.round.gameProxy.updateIfPresent)(owner, c.ids, c.ifEditedAt).map(changed)

    c.action match
      case "list" =>
        val selection = Selection(c.kind, if kids then "" else c.folder, c.q.trim, c.sort, c.page)
        for
          (page, fs) <- store.page(owner, selection, kids).zip(folders)
          previews <- resolve(page.items.map(_.target))
        yield Ok(
          Json.obj(
            "items" -> page.items.map(b => item(b, previews.get(b.target), kids)),
            "folders" -> fs.map(f => folderJson(f, page.counts.getOrElse(f.id, 0))),
            "total" -> page.total,
            "all" -> page.all,
            "unfiled" -> (if kids then page.all else page.counts.getOrElse("unfiled", 0))
          )
        )
      case "lookup" if c.targets.nonEmpty && c.targets.forall(allowed) =>
        if c.summary && !kids then
          store
            .saved(owner, c.targets)
            .map: saved =>
              Ok(Json.obj("items" -> c.targets.map(t => saved(t.id(owner)))))
        else
          for
            (entries, fs) <- store.lookup(owner, c.targets).zip(folders)
            previews <- resolve(entries.values.map(_.target).toList)
          yield
            val matches =
              c.targets.map(t => entries.get(t.id(owner)).filter(b => !kids || previews.contains(b.target)))
            if c.summary then Ok(Json.obj("items" -> matches.map(_.isDefined)))
            else
              Ok(
                Json.obj(
                  "items" -> matches.map(_.map(b => item(b, previews.get(b.target), kids))),
                  "folders" -> fs.map(f => folderJson(f, 0))
                )
              )
      case "save" if c.target.exists(allowed) =>
        val t = c.target.get
        resolve(List(t)).flatMap: previews =>
          previews.get(t) match
            case None => fuccess(NotFound)
            case Some(preview) =>
              for
                created <- env.bookmark.api.save(env.round.gameProxy.updateIfPresent)(owner, t, preview)
                entries <- store.lookup(owner, List(t))
              yield entries
                .get(t.id(owner))
                .fold[Result](Conflict): saved =>
                  Ok(Json.obj("created" -> created, "item" -> item(saved, Some(preview), kids)))
      case "remove" if c.ids.nonEmpty =>
        if !kids then remove
        else
          store
            .byIds(owner, c.ids)
            .flatMap: entries =>
              resolve(entries.map(_.target)).flatMap: previews =>
                if previews.size == c.ids.distinct.size then remove else fuccess(NotFound)
      case _ if kids => fuccess(Forbidden)
      case "edit" if c.id.nonEmpty && c.name.isDefined && c.notes.isDefined && c.folders.isDefined =>
        store.edit(owner, c.id, c.name.get.trim, c.notes.get, c.folders.get, c.ifEditedAt).map(changed)
      case "assign" if c.ids.nonEmpty && c.folders.exists(_.nonEmpty) =>
        store.assign(owner, c.ids, c.folders.get, c.remove).map(changed)
      case "folder" if c.name.exists(n => n.trim.nonEmpty && n.length <= 60) =>
        val create = c.id.isEmpty
        val id = if create then java.util.UUID.randomUUID.toString else c.id
        val folder = Folder(id, c.name.get.trim, c.description.trim)
        store
          .putFolder(owner, folder, create)
          .map: ok =>
            if ok then Ok(Json.obj("folder" -> folderJson(folder, 0))) else Conflict
      case "deleteFolder" if c.id.nonEmpty =>
        store.deleteFolder(owner, c.id).inject(changed(true))
      case _ => fuccess(BadRequest)

private[controllers] object Bookmarks:
  given OFormat[Target] = Json.format[Target]
  given OWrites[Folder] = Json.writes[Folder]
  given OWrites[Preview] = Json.writes[Preview]

  case class Command(
      action: String,
      target: Option[Target] = None,
      targets: List[Target] = Nil,
      id: String = "",
      ids: List[String] = Nil,
      name: Option[String] = None,
      notes: Option[String] = None,
      folders: Option[List[String]] = None,
      description: String = "",
      ifEditedAt: Option[Long] = None,
      remove: Boolean = false,
      kids: Boolean = false,
      summary: Boolean = false,
      `type`: String = "",
      folder: String = "",
      q: String = "",
      sort: String = "date",
      page: Int = 1
  ):
    def kind = `type`
    def valid =
      targets.size <= 50 && id.length <= 160 && ids.size <= 100 && ids.forall(_.length <= 160) &&
        name.forall(_.length <= 120) && notes.forall(_.length <= 4000) && description.length <= 500 &&
        folders.forall(fs => fs.size <= 100 && fs.forall(_.length <= 64)) &&
        folder.length <= 64 && q.length <= 200 && !q.contains('\u0000') && page > 0 && page <= 100000 &&
        Set("date", "name", "edited")(sort) &&
        Set("", "all", "game", "pro", "puzzle", "position", "study", "article")(kind)

  given Reads[Command] = Json.using[Json.WithDefaultValues].reads[Command]

  def folderJson(folder: Folder, count: Int) = Json.toJsObject(folder) ++ Json.obj("count" -> count)

  def item(b: Bookmark, preview: Option[Preview], kids: Boolean): JsObject =
    // A lost permission must also hide the original FEN, title and source identifiers.
    val target = if preview.isDefined then b.target else Target(b.target.kind, "")
    Json.obj(
      "id" -> b.id,
      "target" -> target,
      "name" -> (if kids then "" else b.name),
      "notes" -> (if kids then "" else b.notes),
      "folders" -> (if kids then List.empty[String] else b.folders),
      "savedAt" -> b.savedAt.toEpochMilli,
      "editedAt" -> b.editedAt.toEpochMilli
    ) ++ preview.fold(Json.obj("title" -> ""))(Json.toJsObject(_))
