package lila.msg

import lila.common.Bus
import lila.core.msg.MessagePreviews
import lila.core.misc.clas.ClasBus
import lila.core.report.SuspectId
import lila.core.shutup.TextAnalyser
import lila.core.team.IsLeaderOf
import lila.db.dsl.{ *, given }
import lila.memo.RateLimit

final private class MsgSecurity(
    colls: MsgColls,
    contactApi: ContactApi,
    prefApi: lila.core.pref.PrefApi,
    userApi: lila.core.user.UserApi,
    userCache: lila.core.user.CachedApi,
    relationApi: lila.core.relation.RelationApi,
    reportApi: lila.core.report.ReportApi,
    spam: lila.core.security.SpamApi,
    textAnalyser: TextAnalyser
)(using Executor, Scheduler, lila.core.config.RateLimit):

  import MsgSecurity.*

  private object limitCost:
    val normal = 25
    def apply(u: Contact, isNew: Boolean): Int =
      if u.isApiHog then 1
      else if u.isVerified then 5
      else if u.isBroadcastManager then 5
      else if isNew && !u.seenRecently then normal * 5
      else if u.isDaysOld(30) then normal
      else if u.isDaysOld(7) then normal * 2
      else if u.isDaysOld(3) then normal * 3
      else if u.isHoursOld(12) then normal * 4
      else normal * 5

  private val CreateLimitPerUser = RateLimit[UserId](
    credits = 20 * limitCost.normal,
    duration = 24.hour,
    key = "msg_create.user"
  )

  private val ReplyLimitPerUser = RateLimit[UserId](
    credits = 20 * limitCost.normal,
    duration = 1.minute,
    key = "msg_reply.user"
  )

  private val dirtSpamDedup = scalalib.cache.OnceEvery.hashCode[String](1.minute)

  /** Resolve the same post policy for typing, publishing and editing with bounded database work per room. */
  def groupRecipients(orig: UserId, peers: List[UserId], text: String): Fu[List[UserId]] =
    import lila.core.relation.Relation.{ Block, Follow }
    peers.nonEmpty.so:
      for
        members <- contactApi
          .byIds(orig :: peers)
          .map(_.filter(c => c.enabled.contains(true) && !c.isKid).map(c => c.id -> c).toMap)
        relations <- relationApi.fetchRelations(orig, peers)
        bots <- userCache.getBotIds
        visible <- members
          .get(orig)
          .toList
          .flatMap(o => peers.flatMap(p => members.get(p).map(Contacts(o, _))))
          .filterA: pair =>
            val r = relations(pair.dest.id)
            val group = GroupPolicy(r.in.contains(Follow), pair.userIds.exists(bots.contains))
            (!r.in.contains(Block) && !r.out.contains(Block)).so:
              can
                .post(
                  pair,
                  text,
                  isNew = false,
                  unlimited = true,
                  hasNonTextContent = text.isBlank,
                  group = Some(group)
                )
                .map(v => v == Ok || v == TrollFriend)
      yield visible.map(_.dest.id)

  object can:

    def post(
        contacts: Contacts,
        rawText: String,
        isNew: Boolean,
        unlimited: Boolean = false,
        hasNonTextContent: Boolean = false,
        group: Option[GroupPolicy] = None
    ): Fu[Verdict] =
      val text = rawText.trim
      if text.isEmpty && !hasNonTextContent then fuccess(Invalid)
      else if contacts.orig.isLichess && !contacts.dest.isLichess then fuccess(Ok)
      else
        may
          .post(contacts, group)
          .flatMap:
            case false => fuccess(Block)
            case _ =>
              isLimited(contacts, isNew, unlimited, text)
                .map(_ orElse isFakeTeamMessage(rawText, unlimited))
                .map(_ orElse isSpam(text))
                .map(_ orElse isTroll(contacts))
                .map(_ orElse isAlt(contacts))
                .orElse(isDirt(contacts.orig, text, isNew))
                .getOrElse(fuccess(Ok))
          .flatMap:
            case Troll =>
              (fuccess(contacts.any(_.isGranted(_.PublicMod))) >>|
                destFollowsOrig(contacts, group)).dmap:
                if _ then TrollFriend else Troll
            case mute: Mute =>
              destFollowsOrig(contacts, group).dmap:
                if _ then Ok else mute
            case verdict => fuccess(verdict)
          .addEffect:
            case Dirt =>
              if textAnalyser.isCritical(text) && dirtSpamDedup(text) then
                val resource = s"msg/${contacts.orig.id}/${contacts.dest.id}"
                reportApi.autoCommFlag(
                  SuspectId(contacts.orig.id),
                  resource,
                  text,
                  true
                )
            case Spam =>
              if dirtSpamDedup(text) && !contacts.orig.isTroll
              then lila.mon.submission.blocked("msgSpam").increment()
            case _ =>

    private def isLimited(
        contacts: Contacts,
        isNew: Boolean,
        unlimited: Boolean,
        text: String
    ): Fu[Option[Verdict]] =
      def limitWith(limiter: RateLimit[UserId]) =
        val cost = limitCost(contacts.orig, isNew) * {
          if !contacts.orig.isVerified && textAnalyser.containsLink(text) then 2 else 1
        }
        limiter(contacts.orig.id, Limit.some, cost)(none)
      if unlimited then fuccess(none)
      else if isNew then
        (isLeaderOf(contacts) >>| isTeacherOf(contacts)).map:
          if _ then none
          else limitWith(CreateLimitPerUser)
      else fuccess(limitWith(ReplyLimitPerUser))

    private def isFakeTeamMessage(text: String, unlimited: Boolean): Option[Verdict] =
      (!unlimited && text.contains("You received this because you are subscribed to messages of the team"))
        .option(FakeTeamMessage)

    private def isSpam(text: String): Option[Verdict] =
      spam.detect(text).option(Spam)

    private def isTroll(contacts: Contacts): Option[Verdict] =
      contacts.orig.isTroll.option(Troll)

    private def isAlt(contacts: Contacts): Option[Verdict] =
      (contacts.orig.isAlt && !contacts.dest.isAlt).option(Alt)

    private def isDirt(user: Contact, text: String, isNew: Boolean): Fu[Option[Verdict]] =
      (isNew && textAnalyser(text).dirty)
        .so(userApi.isCreatedSince(user.id, nowInstant.minusDays(30)).not)
        .dmap(_.option(Dirt))

    private def destFollowsOrig(contacts: Contacts, group: Option[GroupPolicy]): Fu[Boolean] =
      group.fold(relationApi.fetchFollows(contacts.dest.id, contacts.orig.id))(g => fuccess(g.follows))

  object may:

    // A queued message was already accepted. Only the current account and classroom
    // relationship matter here. Do not charge send limits or reapply inbox preferences.
    def deliver(orig: UserId, dest: UserId): Fu[Boolean] =
      if orig.is(UserId.lichess) then fuTrue
      else contactApi.contacts(orig, dest).flatMapz(pair => kidCheck(pair, None))

    def deliverySenders(from: Set[UserId], dest: UserId): Fu[Set[UserId]] =
      if from.forall(_.is(UserId.lichess)) then fuccess(from)
      else
        deliveryContacts(from, dest).flatMap: users =>
          visibleDirect(from, users, users.find(_.id.is(dest)))

    // A child-scoped client can sign in before Kid Mode is enabled on the account.
    def messagePreviews(dest: UserId, from: Set[UserId], forceKid: Boolean): Fu[MessagePreviews] =
      deliveryContacts(from, dest).flatMap: users =>
        val recipient = users.find(_.id.is(dest))
        if !forceKid && recipient.exists(u => u.enabled.contains(true) && !u.isKid) then
          fuccess(MessagePreviews.All)
        else visibleDirect(from, users, recipient.filter(_.isKid)).map(MessagePreviews.DirectOnly.apply)

    private def deliveryContacts(from: Set[UserId], dest: UserId) =
      contactApi.byIds(dest :: (from - UserId.lichess).toList)

    private def visibleDirect(
        from: Set[UserId],
        users: List[Contact],
        recipient: Option[Contact]
    ): Fu[Set[UserId]] =
      recipient
        .so: target =>
          users
            .filter(u => !u.isLichess && from(u.id))
            .filterA(sender => kidCheck(Contacts(sender, target), None))
            .map(_.iterator.map(_.id).toSet)
        .map(_ ++ from.filter(_.is(UserId.lichess)))

    def post(orig: UserId, dest: UserId): Fu[Boolean] =
      contactApi.contacts(orig, dest).flatMapz { post(_) }

    def post(contacts: Contacts, group: Option[GroupPolicy] = None): Fu[Boolean] =
      check(contacts, group, relationApi.fetchBlocks(contacts.dest.id, contacts.orig.id))

    // Rendering a profile already requires this lookup. Sends always check the current relation.
    def fromProfile(contacts: Contacts, blocked: Fu[Boolean]): Fu[Boolean] =
      check(contacts, None, blocked)

    private def check(contacts: Contacts, group: Option[GroupPolicy], blocked: => Fu[Boolean]): Fu[Boolean] =
      (
        !contacts.dest.isLichess &&
          (!contacts.any(_.marks.exists(_.isolate)) ||
            contacts.any(c => c.isGranted(_.Shadowban) && c.isGranted(_.PublicMod)))
      ).so:
        kidCheck(contacts, group) >>& (fuccess(contacts.orig.isGranted(_.PublicMod)) >>| {
          group match
            case Some(g) => fuccess(!g.hasBot)
            case None =>
              blocked.not >>&
                (create(contacts) >>| reply(contacts)) >>&
                userCache.getBotIds.map { botIds => !contacts.userIds.exists(botIds.contains) }
        })

    private def create(contacts: Contacts): Fu[Boolean] =
      prefApi
        .getMessage(contacts.dest.id)
        .flatMap:
          case lila.core.pref.Message.NEVER => fuccess(false)
          case lila.core.pref.Message.FRIEND => relationApi.fetchFollows(contacts.dest.id, contacts.orig.id)
          case lila.core.pref.Message.ALWAYS => fuccess(true)

    // Even if the dest prefs disallow it,
    // you can still reply if they recently messaged you,
    // unless they deleted the thread.
    private def reply(contacts: Contacts): Fu[Boolean] =
      colls.thread.exists(
        $id(MsgThread.id(contacts.orig.id, contacts.dest.id)) ++
          $doc("del".$ne(contacts.dest.id))
      )

    private def kidCheck(contacts: Contacts, group: Option[GroupPolicy]): Fu[Boolean] =
      import contacts.*
      if !hasKid then fuTrue
      else if group.isDefined || !orig.enabled.contains(true) || !dest.enabled.contains(true) then fuFalse
      else if orig.isKid && dest.isKid then fuFalse
      else
        val (teacher, student) = if orig.isKid then (dest.id, orig.id) else (orig.id, dest.id)
        Bus.ask[Boolean, ClasBus] { ClasBus.CheckActiveEnrollment(teacher, student, _) }

  private def isTeacherOf(contacts: Contacts): Fu[Boolean] =
    Bus.ask[Boolean, ClasBus] { ClasBus.IsTeacherOf(contacts.orig.id, contacts.dest.id, _) }

  private def isLeaderOf(contacts: Contacts) =
    Bus.ask[Boolean, IsLeaderOf](IsLeaderOf(contacts.orig.id, contacts.dest.id, _))

private object MsgSecurity:

  case class GroupPolicy(follows: Boolean, hasBot: Boolean)

  sealed trait Verdict
  sealed trait Reject extends Verdict
  sealed abstract class Send(val mute: Boolean) extends Verdict
  sealed abstract class Mute extends Send(mute = true)

  case object Ok extends Send(mute = false)
  case object TrollFriend extends Send(mute = false)
  case object Troll extends Mute
  case object Alt extends Mute
  case object Spam extends Mute
  case object Dirt extends Mute
  case object FakeTeamMessage extends Reject
  case object Block extends Reject
  case object Limit extends Reject
  case object Invalid extends Reject
  case object BotUser extends Reject
