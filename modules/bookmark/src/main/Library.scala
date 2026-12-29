package lila.bookmark

import java.util.regex.Pattern
import lila.db.dsl.{ *, given }

object Library:
  val pageSize = 24
  def games(user: UserId) = $doc("u" -> user, "g".$exists(true))

/** One row per account and target. The account's small, bounded folder directory lives in one document so
  * creating/renaming folders never rewrites bookmarks.
  */
final class Library(coll: Coll, directory: Coll, gamesCollection: String)(using Executor):
  private def owned(user: UserId) = $doc("u" -> user)

  private[bookmark] def insert(user: UserId, target: Target, title: String): Fu[Boolean] =
    coll.insert
      .one(Bookmark.document(user, target, title, nowInstant))
      .inject(true)
      .recover(lila.db.recoverDuplicateKey(_ => false))

  private def revision(expected: Option[Long]): Bdoc =
    expected.fold($empty): ms =>
      $expr($doc("$eq" -> $arr($doc("$ifNull" -> $arr("$edited", "$d")), java.time.Instant.ofEpochMilli(ms))))

  private[bookmark] def remove(user: UserId, id: String, edited: Option[Long]): Fu[Option[Bdoc]] =
    coll.findAndRemove[Bdoc](owned(user) ++ $id(id) ++ revision(edited)).map(_.value)

  private[bookmark] def erase(user: UserId, decrement: GameId => Funit): Funit =
    // Only decrement for rows this erasure actually removed. A concurrent Undo
    // or an interrupted erasure can otherwise charge the same game twice.
    def eraseGames(): Funit =
      coll
        .findAndRemove[Bdoc](Library.games(user))
        .flatMap: result =>
          result.value.flatMap(_.getAsOpt[GameId]("g")) match
            case Some(id) => decrement(id).flatMap(_ => eraseGames())
            case None => funit
    eraseGames() >> coll.delete.one(owned(user)) >> directory.delete.one($id(user)).void

  def folders(user: UserId): Fu[List[Folder]] =
    directory.byId[Bdoc](user).map(_.flatMap(_.getAsOpt[List[Folder]]("list")).getOrElse(Nil))

  def putFolder(user: UserId, folder: Folder, create: Boolean): Fu[Boolean] =
    val op =
      if create then
        directory.update.one(
          $id(user) ++ $doc("list.99".$exists(false), "list.id" -> $doc("$ne" -> folder.id)),
          $push("list" -> folder),
          upsert = true
        )
      else directory.update.one($id(user) ++ $doc("list.id" -> folder.id), $set("list.$" -> folder))
    op.map(_.n == 1).recover(lila.db.recoverDuplicateKey(_ => false))

  def deleteFolder(user: UserId, id: String): Funit =
    directory.update.one($id(user), $pull("list" -> $doc("id" -> id))) >> unlink(user, List(id))

  private def unlink(user: UserId, ids: List[String]) =
    coll.update
      .one(
        owned(user) ++ $doc("folders".$in(ids)),
        $doc("$pullAll" -> $doc("folders" -> ids)) ++ $set("edited" -> nowInstant),
        multi = true
      )
      .void

  // Check both sides of the write: concurrent folder deletion may finish its pull
  // between validation and assignment. Deleted ids are never re-used.
  private def withFolders(user: UserId, ids: List[String])(write: => Fu[Boolean]): Fu[Boolean] =
    def missing = folders(user).map(fs => ids.diff(fs.map(_.id)))
    if ids.isEmpty then write
    else
      missing.flatMap:
        case Nil =>
          write.flatMap: changed =>
            missing.flatMap(gone => gone.nonEmpty.so(unlink(user, gone)).inject(changed && gone.isEmpty))
        case _ => fuFalse

  def edit(
      user: UserId,
      id: String,
      name: String,
      notes: String,
      ids: List[String],
      edited: Option[Long]
  ): Fu[Boolean] =
    withFolders(user, ids):
      coll.update
        .one(
          owned(user) ++ $id(id) ++ revision(edited),
          $set("name" -> name, "notes" -> notes, "folders" -> ids.distinct, "edited" -> nowInstant)
        )
        .map(_.n == 1)

  def assign(user: UserId, ids: List[String], folderIds: List[String], remove: Boolean): Fu[Boolean] =
    withFolders(user, folderIds):
      val update =
        if remove then $doc("$pullAll" -> $doc("folders" -> folderIds))
        else $addToSet("folders" -> $doc("$each" -> folderIds))
      coll.update
        .one(owned(user) ++ $inIds(ids), update ++ $set("edited" -> nowInstant), multi = true)
        .map(_.n == ids.distinct.size)

  def byIds(user: UserId, ids: List[String]): Fu[List[Bookmark]] =
    coll
      .find(owned(user) ++ $inIds(ids), none[Bdoc])
      .cursor[Bdoc]()
      .list(ids.size)
      .map(_.map(Bookmark.read))

  def lookup(user: UserId, targets: List[Target]): Fu[Map[String, Bookmark]] =
    val ids = targets.map(_.id(user)).distinct
    byIds(user, ids).map(_.map(b => b.id -> b).toMap)

  def saved(user: UserId, targets: List[Target]): Fu[Set[String]] =
    coll.distinctEasy[String, Set]("_id", owned(user) ++ $inIds(targets.map(_.id(user))))

  private def search(s: Selection, kids: Boolean): Bdoc =
    val kind = s.kind match
      case "" | "all" => $empty
      case "game" => $doc("g".$exists(true))
      case "study" => $doc("target.kind".$in(List("study", "chapter")))
      case k => $doc("target.kind" -> k)
    val folder = s.folder match
      case "" | "all" => $empty
      case "unfiled" => $doc("folders.0".$exists(false))
      case id => $doc("folders" -> id)
    val fields = if kids then List("title", "g") else List("name", "notes", "title", "g")
    kind ++ folder ++ (if s.q.isEmpty then $empty
                       else $or(fields.map(f => $doc(f.$regex(Pattern.quote(s.q), "i")))*))

  private def ordering(s: Selection, kids: Boolean): List[Bdoc] =
    val key = s.sort match
      case "name" =>
        val title = $doc("$ifNull" -> $arr("$title", "$g"))
        val useName = $doc("$gt" -> $arr("$name", ""))
        val name = if kids then title else $doc("$cond" -> $arr(useName, "$name", title))
        $doc("$toLower" -> name)
      case "edited" => $doc("$ifNull" -> $arr("$edited", "$d"))
      case _ => $empty
    val field = if key == $empty then "d" else "_sort"
    val direction = if s.sort == "name" then 1 else -1
    (if field == "d" then Nil else List($doc("$set" -> $doc("_sort" -> key)))) ++ List(
      $doc("$sort" -> $doc(field -> direction, "_id" -> direction)),
      $doc("$skip" -> (s.page - 1) * Library.pageSize),
      $doc("$limit" -> Library.pageSize)
    )

  // Project just the variant for Kids. This also covers pre-existing game rows,
  // without ever sending an adult collection to the device for client filtering.
  private def kidsPipeline = List(
    $doc("$match" -> $or($doc("g".$exists(true)), $doc("target.kind" -> "puzzle"))),
    $doc(
      "$lookup" -> $doc(
        "from" -> gamesCollection,
        "localField" -> "g",
        "foreignField" -> "_id",
        "as" -> "allowed",
        "pipeline" -> List(
          $doc("$match" -> $doc("xg.states.0.variant" -> "xiangqi")),
          $doc("$project" -> $doc("_id" -> 1))
        )
      )
    ),
    $doc("$match" -> $or($doc("allowed.0".$exists(true)), $doc("target.kind" -> "puzzle")))
  )

  def page(user: UserId, s: Selection, kids: Boolean): Fu[CollectionPage] =
    val filter = $doc("$match" -> search(s, kids))
    val count = $doc("$count" -> "n")
    val facet = $doc(
      "$facet" -> $doc(
        "items" -> (filter :: ordering(s, kids)),
        "total" -> List(filter, count),
        "all" -> List(count),
        "counts" -> List(
          $doc("$project" -> $doc("folders" -> 1)),
          $doc("$unwind" -> $doc("path" -> "$folders", "preserveNullAndEmptyArrays" -> true)),
          $doc("$group" -> $doc("_id" -> "$folders", "n" -> $doc("$sum" -> 1)))
        )
      )
    )
    coll
      .aggregateOne() { framework =>
        import framework.*
        Match(owned(user)) -> ((if kids then kidsPipeline else Nil) :+ facet).map(PipelineOperator(_))
      }
      .map: result =>
        def rows(key: String) = result.flatMap(_.getAsOpt[List[Bdoc]](key)).getOrElse(Nil)
        def countOf(key: String) = rows(key).headOption.flatMap(_.getAsOpt[Int]("n")).getOrElse(0)
        val counts = rows("counts").map: doc =>
          doc.getAsOpt[String]("_id").getOrElse("unfiled") -> doc.getAsTry[Int]("n").get
        CollectionPage(rows("items").map(Bookmark.read), countOf("total"), countOf("all"), counts.toMap)
