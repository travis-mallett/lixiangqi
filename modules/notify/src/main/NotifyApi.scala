package lila.notify

import play.api.libs.json.Json
import scalalib.paginator.Paginator
import scalalib.data.LazyFu

import lila.db.dsl.{ *, given }
import lila.db.paginator.Adapter
import lila.core.socket.SendTos
import lila.memo.CacheApi.*
import lila.common.Bus
import lila.core.notify.{ NotificationPref as _, * }
import lila.core.notify.NotificationContent.*
import lila.core.socket.SendToOnlineUser

final class NotifyApi(
    jsonHandlers: JSONHandlers,
    repo: NotificationRepo,
    colls: NotifyColls,
    userApi: lila.core.user.UserApi,
    cacheApi: lila.memo.CacheApi,
    maxPerPage: MaxPerPage,
    getMessagePreviews: lila.core.msg.GetMessagePreviews
)(using Executor)
    extends lila.core.notify.NotifyApi(colls.pref):

  import Notification.*
  import BSONHandlers.given

  Bus.sub[lila.core.user.UserDelete]: del =>
    for
      _ <- colls.pref.delete.one($id(del.id))
      _ <- colls.notif.delete.one($doc("notifies" -> del.id))
    yield ()

  object prefs:
    import NotificationPref.{ *, given }

    def form[U: UserIdOf](me: U) =
      colls.pref
        .byId[NotificationPref](me.id)
        .dmap(_ | default)
        .map: pref =>
          val mask = fromStorage(PrefEvent.tournamentSoon, pref.tournamentSoon)
          NotificationPref.form.form.fill(pref.copy(tournamentSoon = mask))

    def set[U: UserIdOf](me: U, pref: NotificationPref) =
      colls.pref.update.one($id(me.id), forStorage(pref), upsert = true).void

    def allows(userId: UserId, event: PrefEvent): Fu[Allows] =
      colls.pref
        .primitiveOne[Allows]($id(userId), event.key)
        .dmap(_.fold(default.allows(event))(fromStorage(event, _)))

    def getAllows(userIds: Iterable[UserId], event: PrefEvent): Fu[List[NotifyAllows]] =
      userIds.nonEmpty.so:
        colls.pref.secondary
          .find($inIds(userIds), $doc(event.key -> true).some)
          .cursor[Bdoc]()
          .listAll()
          .map: docs =>
            val customAllows = for
              doc <- docs
              userId <- doc.getAsOpt[UserId]("_id")
              allows <- doc.getAsOpt[Allows](event.key)
            yield NotifyAllows(userId, fromStorage(event, allows))
            val customIds = customAllows.view.map(_.userId).toSet
            val defaultAllows = userIds
              .filterNot(customIds.contains)
              .map:
                NotifyAllows(_, NotificationPref.default.allows(event))
            customAllows ::: defaultAllows.toList

  private val unreadCountCache = cacheApi[UserId, UnreadCount](65_536, "notify.unreadCountCache"):
    _.expireAfterAccess(15.minutes).buildAsyncFuture(repo.expireAndCount)

  private def getNotifications(userId: UserId, page: Int): Fu[Paginator[Notification]] =
    Paginator(
      adapter = new Adapter(
        collection = colls.notif,
        selector = repo.userNotificationsQuery(userId),
        projection = none,
        sort = repo.recentSort
      ),
      currentPage = page,
      maxPerPage = maxPerPage
    )

  def getNotificationsAndCount(
      userId: UserId,
      page: Int,
      forceKid: Boolean = false
  ): Fu[Notification.AndUnread] =
    // A live bell can finish loading after a mode switch. Check the complete page at presentation time.
    getNotifications(userId, page)
      .zip(unreadCount(userId))
      .map(AndUnread.apply)
      .flatMap(_.withMessagePreviews(senders => getMessagePreviews.exec(userId, senders, forceKid)))

  def markAllRead(userId: UserId): Funit =
    for _ <- repo.markAllRead(userId)
    yield unreadCountCache.put(userId, fuccess(UnreadCount(0)))

  // The recipient condition in markRead prevents cross-account acknowledgements.
  def readNotification(userId: UserId, id: String): Funit =
    markRead(userId, $id(id))

  def unreadByType(userId: UserId): Fu[Map[String, Int]] =
    colls.notif
      .aggregateList(100): framework =>
        import framework.*
        Match(
          $doc("notifies" -> userId, "read" -> false) ++
            $or("expiresAt".$exists(false), "expiresAt".$gt(nowInstant))
        ) -> List(GroupField("content.type")("nb" -> SumAll))
      .map(
        _.flatMap(d =>
          for
            typ <- d.getAsOpt[String]("_id")
            nb <- d.getAsOpt[Int]("nb")
          yield typ -> nb
        ).toMap
      )

  def markAllRead(userIds: Iterable[UserId]): Funit =
    for changed <- repo.markAllRead(userIds)
    yield
      userIds.foreach(unreadCountCache.put(_, fuccess(UnreadCount(0))))
      // The page that opened the bell may have navigated before the socket batch was persisted.
      if changed > 0 then Bus.pub(SendTos(userIds.toSet, "notificationsRead", Json.obj()))

  def unreadCount(userId: UserId): Fu[UnreadCount] =
    unreadCountCache.get(userId)

  def insertNotification(notification: Notification): Funit =
    for _ <- repo.insert(notification)
    yield unreadCountCache.update(notification.to, _ + 1)

  def remove(to: UserId, selector: Bdoc = $empty): Funit =
    repo.remove(to, selector).map(removed => if removed > 0 then refreshBell(to))

  private lazy val messageIndex =
    import reactivemongo.api.indexes.{ Index, IndexType }
    colls.notif.indexesManager.ensure(
      Index(
        Seq("content.messageId" -> IndexType.Ascending),
        partialFilter = Some($doc("content.messageId".$exists(true)))
      )
    )

  def removeMessage(thread: String, messageId: String): Funit =
    messageIndex >> removeMatching($doc("content.thread" -> thread, "content.messageId" -> messageId))

  def removeMissingMessageAlerts(user: UserId, messages: Coll): Funit =
    repo.removeMissingMessageAlerts(user, messages)(refreshBell)

  private def removeMatching(selector: Bdoc): Funit =
    for
      users <- colls.notif.distinctEasy[UserId, List]("notifies", selector)
      _ <- users.nonEmpty.so(colls.notif.delete.one(selector, limit = Some(0)).void)
    yield users.foreach(refreshBell)

  def markRead(to: UserId, selector: Bdoc): Funit =
    repo
      .markManyRead(selector ++ $doc("notifies" -> to, "read" -> false))
      .map: nb =>
        if nb > 0 then refreshBell(to)

  def notifyOne[U: UserIdOf](to: U, content: NotificationContent): Funit =
    val note = Notification.make(to, content)
    shouldSkip(note).not.flatMapz:
      NotificationPref.events.get(content.key) match
        case None => bellOne(note)
        case Some(event) =>
          prefs.allows(note.to, event).flatMap { allows =>
            if allows.push then pushOne(NotifyAllows(note.to, allows), note.content)
            if allows.bell then bellOne(note) else funit
          }

  /** Links generated by a feature retain that feature's notification preferences. */
  def notifyOneForEvent(to: UserId, content: NotificationContent, event: PrefEvent): Funit =
    val note = Notification.make(to, content)
    shouldSkip(note).not.flatMapz:
      prefs
        .allows(to, event)
        .flatMap: allows =>
          if allows.push then pushOne(NotifyAllows(to, allows), content)
          if allows.bell then bellOne(note) else funit

  // notifyMany tells clients that an update is available to bump their bell. there's no need
  // to assemble full notification pages for all clients at once, let them initiate
  def notifyMany(userIds: Iterable[UserId], content: NotificationContent): Funit =
    NotificationPref.events
      .get(content.key)
      .so: event =>
        prefs
          .getAllows(userIds, event)
          .flatMap: recips =>
            pushMany(recips.filter(_.allows.push), content)
            bellMany(recips, content)

  private[notify] def notifyManyIgnoringPrefs(userIds: Seq[UserId], content: NotificationContent): Funit =
    val recips = userIds.map(NotifyAllows(_, lila.notify.Allows.all))
    pushMany(recips, content)
    bellMany(recips, content)

  private def bellOne(note: Notification): Funit =
    shouldSkipBell(note).not.flatMapz:
      for _ <- insertNotification(note)
      yield publishBell(note.to)

  private def refreshBell(to: UserId): Unit =
    unreadCountCache.invalidate(to)
    publishBell(to)

  private def publishBell(to: UserId): Unit =
    Bus.pub(
      SendToOnlineUser(
        to,
        LazyFu: () =>
          getNotificationsAndCount(to, 1).map(notes =>
            Json.obj("t" -> "notifications", "d" -> jsonHandlers(notes))
          )
      )
    )

  def tournamentReminder(tour: lila.core.misc.push.TourSoon, message: String): Funit =
    val path = if tour.swiss then "swiss" else "tournament"
    val link =
      GenericLink(s"/$path/" + tour.tourId, tour.tourName.some, message.some, lila.ui.Icon.Trophy.value)
    prefs.getAllows(tour.userIds, PrefEvent.tournamentSoon).flatMap(bellMany(_, link))

  private def bellMany(recips: Iterable[NotifyAllows], content: NotificationContent): Funit =
    val expiresIn = content match
      case _: StreamStart => 6.hours.some
      case _: BroadcastRound => 6.hours.some
      case _ => none
    val bells = recips.collect { case r if r.allows.bell => r.userId }
    bells.nonEmpty.so:
      for _ <- repo.insertMany(bells.map(to => Notification.make(to, content, expiresIn)))
      yield
        bells.foreach(unreadCountCache.invalidate)
        Bus.pub(SendTos(bells.toSet, "notifications", Json.obj("incrementUnread" -> true)))

  private def pushOne(to: NotifyAllows, content: NotificationContent) =
    pushMany(Seq(to), content)

  private def pushMany(recips: Iterable[NotifyAllows], content: NotificationContent) =
    Bus.pub(PushNotification(recips, content))

  private def shouldSkip(note: Notification): Fu[Boolean] = note.content match
    case ThreeKingdomsChallenge(_, gameId, started) =>
      colls.notif.exists(
        $doc(
          "notifies" -> note.to,
          "content.gameId" -> gameId,
          "content.type" -> "threeKingdomsChallenge",
          "content.started" -> started
        )
      )
    case MentionedInThread(_, _, topicId, _, _) =>
      userApi.isKid(note.to).dmap(_.yes) >>|
        repo.hasRecent(note, "content.topicId" -> topicId, 3.days)
    case InvitedToStudy(_, _, studyId) =>
      userApi.isKid(note.to).dmap(_.yes) >>|
        repo.hasRecent(note, "content.studyId" -> studyId, 3.days)
    case PrivateMessage(_, _, None, _, Some(id)) =>
      messageIndex >> colls.notif.exists($doc("notifies" -> note.to, "content.messageId" -> id))
    case _: PrivateMessage => fuFalse
    case _: CorresAlarm => fuFalse
    case _ => userApi.isKid(note.to).dmap(_.yes)

  private def shouldSkipBell(note: Notification): Fu[Boolean] = note.content match
    case PrivateMessage(sender, _, thread, _, _) =>
      repo.hasRecentPrivateMessageFrom(note.to, sender, thread)
    case _ => fuFalse
