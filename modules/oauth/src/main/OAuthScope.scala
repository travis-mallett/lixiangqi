package lila.oauth

import lila.core.i18n.I18nKey
import lila.core.i18n.I18nKey.oauthScope as trans
import lila.core.misc.oauth.AccessTokenId

sealed abstract class OAuthScope(val key: String, val name: I18nKey):
  override def toString = s"Scope($key)"

opaque type OAuthScopes = List[OAuthScope]
object OAuthScopes extends TotalWrapper[OAuthScopes, List[OAuthScope]]:
  extension (e: OAuthScopes)
    def has(s: OAuthScope): Boolean = e contains s
    def has(s: OAuthScope.Selector): Boolean = has(s(OAuthScope))
    def keyList: String = e.map(_.key).mkString(",")
    def intersects(other: OAuthScopes): Boolean = e.exists(other.has)
    def isEmpty = e.isEmpty

opaque type TokenScopes = List[OAuthScope]
object TokenScopes extends TotalWrapper[TokenScopes, List[OAuthScope]]:
  extension (e: TokenScopes)
    def intersects(other: OAuthScopes): Boolean = e.exists(other.contains)
    def has(s: OAuthScope.Selector): Boolean = e.contains(s(OAuthScope))
    def mobile: Boolean = has(_.Web.Mobile)
    def takex3: Boolean = has(_.Web.Takex3)

opaque type EndpointScopes = List[OAuthScope]
object EndpointScopes extends TotalWrapper[EndpointScopes, List[OAuthScope]]:
  extension (e: EndpointScopes)
    def isEmpty = e.isEmpty
    def compatible(token: TokenScopes): Boolean = e.exists(token.has)
    def show = e.filterNot(OAuthScope.concealedScopes).map(_.key).mkString(" || ")

object OAuthScope:

  given Eq[OAuthScope] = Eq.fromUniversalEquals

  object Preference:
    case object Read extends OAuthScope("preference:read", lila.core.i18n.I18nKey.oauthScope.preferenceRead)
    case object Write extends OAuthScope("preference:write", trans.preferenceWrite)

  object Email:
    case object Read extends OAuthScope("email:read", trans.emailRead)

  object Kid:
    case object Enable extends OAuthScope("kid:enable", I18nKey.site.enableKidMode)

  object Challenge:
    case object Read extends OAuthScope("challenge:read", trans.challengeRead)
    case object Write extends OAuthScope("challenge:write", trans.challengeWrite)
    case object Bulk extends OAuthScope("challenge:bulk", trans.challengeBulk)

  object Study:
    case object Read extends OAuthScope("study:read", trans.studyRead)
    case object Write extends OAuthScope("study:write", trans.studyWrite)

  object Note:
    case object Write extends OAuthScope("note:write", trans.noteWrite)

  object Tournament:
    case object Read extends OAuthScope("tournament:read", trans.tournamentRead)
    case object Write extends OAuthScope("tournament:write", trans.tournamentWrite)

  object Racer:
    case object Write extends OAuthScope("racer:write", trans.racerWrite)

  object Puzzle:
    case object Read extends OAuthScope("puzzle:read", trans.puzzleRead)
    case object Write extends OAuthScope("puzzle:write", I18nKey("Solve puzzles"))
    case object Publish extends OAuthScope("puzzle:publish", trans.puzzlePublish)

  object Team:
    case object Read extends OAuthScope("team:read", trans.teamRead)
    case object Write extends OAuthScope("team:write", trans.teamWrite)
    case object Lead extends OAuthScope("team:lead", trans.teamLead)

  object Follow:
    case object Read extends OAuthScope("follow:read", trans.followRead)
    case object Write extends OAuthScope("follow:write", trans.followWrite)

  object Msg:
    case object Write extends OAuthScope("msg:write", trans.msgWrite)

  object Board:
    case object Play extends OAuthScope("board:play", trans.boardPlay)

  object Mobile:
    case object OpeningTrainer extends OAuthScope("mobile:openingTrainer", I18nKey.openingTrainer.title)
    case object Account extends OAuthScope("mobile:account", I18nKey.site.security)
    case object Play extends OAuthScope("mobile:play", I18nKey.site.play)
    case object Inbox extends OAuthScope("mobile:inbox", I18nKey.site.inbox)
    case object ModerateGlobalChat
        extends OAuthScope("mobile:moderateGlobalChat", I18nKey.inbox.moderateGlobalChat)
    case object Forum extends OAuthScope("mobile:forum", I18nKey.site.forum)
    case object Notifications
        extends OAuthScope("mobile:notifications", I18nKey("Read and acknowledge notifications"))

  object Bot:
    case object Play extends OAuthScope("bot:play", trans.botPlay)

  object Engine:
    case object Read extends OAuthScope("engine:read", trans.engineRead)
    case object Write extends OAuthScope("engine:write", trans.engineWrite)

  object Web:
    case object Mobile extends OAuthScope("web:mobile", I18nKey("Official Lichess mobile app"))
    case object Takex3 extends OAuthScope("web:polygon", I18nKey("Take Take Take"))
    case object Mod extends OAuthScope("web:mod", trans.webMod)

  case class Scoped(me: Me, scopes: TokenScopes):
    def user: User = me.value

  case class Access(scoped: Scoped, tokenId: AccessTokenId):
    export scoped.*

  type Selector = OAuthScope.type => OAuthScope

  val all: List[OAuthScope] = List(
    Preference.Read,
    Preference.Write,
    Kid.Enable,
    Email.Read,
    Challenge.Read,
    Challenge.Write,
    Challenge.Bulk,
    Study.Read,
    Study.Write,
    Tournament.Read,
    Tournament.Write,
    Racer.Write,
    Puzzle.Read,
    Puzzle.Write,
    Puzzle.Publish,
    Team.Read,
    Team.Write,
    Team.Lead,
    Follow.Read,
    Follow.Write,
    Msg.Write,
    Note.Write,
    Board.Play,
    Mobile.Play,
    Mobile.Inbox,
    Mobile.ModerateGlobalChat,
    Mobile.Forum,
    Mobile.Notifications,
    Mobile.OpeningTrainer,
    Mobile.Account,
    Bot.Play,
    Engine.Read,
    Engine.Write,
    Web.Mobile,
    Web.Takex3,
    Web.Mod
  )

  val classified: List[(I18nKey, List[OAuthScope])] = List(
    I18nKey("User account") -> List(
      Email.Read,
      Preference.Read,
      Preference.Write,
      Kid.Enable,
      Mobile.Account,
      Web.Mod
    ),
    I18nKey("Interactions") -> List(
      Follow.Read,
      Follow.Write,
      Msg.Write,
      Note.Write,
      Mobile.Inbox,
      Mobile.ModerateGlobalChat,
      Mobile.Forum,
      Mobile.Notifications
    ),
    I18nKey("Play games") -> List(
      Challenge.Read,
      Challenge.Write,
      Challenge.Bulk,
      Tournament.Read,
      Tournament.Write
    ),
    I18nKey("Teams") -> List(Team.Read, Team.Write, Team.Lead),
    I18nKey("Puzzles") -> List(Puzzle.Read, Puzzle.Write, Puzzle.Publish, Racer.Write),
    I18nKey("Studies & Broadcasts") -> List(Study.Read, Study.Write),
    I18nKey.openingTrainer.title -> List(Mobile.OpeningTrainer),
    I18nKey("External play") -> List(Board.Play, Mobile.Play, Bot.Play),
    I18nKey("External engine") -> List(Engine.Read, Engine.Write)
  )

  val dangerList: OAuthScopes = OAuthScope.select(
    _.Mobile.Account,
    _.Mobile.ModerateGlobalChat,
    _.Team.Lead,
    _.Web.Mod,
    _.Web.Mobile,
    _.Web.Takex3,
    _.Msg.Write,
    _.Note.Write,
    _.Mobile.Forum,
    _.Mobile.Inbox
  )

  val relevantToMods: OAuthScopes = OAuthScope.select(
    _.Mobile.Account,
    _.Mobile.ModerateGlobalChat,
    _.Team.Lead,
    _.Web.Mobile,
    _.Web.Takex3,
    _.Web.Mod,
    _.Msg.Write,
    _.Note.Write,
    _.Mobile.Forum,
    _.Mobile.Inbox,
    _.Board.Play
  )

  val byKey: Map[String, OAuthScope] = all.mapBy(_.key)

  val concealedScopes = Set(Web.Mobile, Web.Takex3)

  def select(selectors: Iterable[Selector]): OAuthScopes =
    OAuthScopes(selectors.map(_(OAuthScope)).toList)
  def select(selectors: Selector*): OAuthScopes = select(selectors)

  def canUseWebMod(using Option[Me]) =
    import lila.core.perm.*
    List[Permission.Selector](
      _.Shusher,
      _.BoostHunter,
      _.CheatHunter,
      _.StudyAdmin,
      _.ApiChallengeAdmin,
      _.UserModView
    )
      .exists(Granter.opt)

  import reactivemongo.api.bson.*
  import lila.db.dsl.*
  private[oauth] given BSONHandler[OAuthScope] = tryHandler[OAuthScope](
    { case b: BSONString => OAuthScope.byKey.get(b.value).toTry(s"No such scope: ${b.value}") },
    s => BSONString(s.key)
  )
