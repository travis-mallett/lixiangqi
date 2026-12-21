package lila.lobby

import chess.ByColor

import lila.core.socket.Sri

final private class Biter(
    userApi: lila.core.user.UserApi,
    gameRepo: lila.core.game.GameRepo,
    newPlayer: lila.core.game.NewPlayer,
    poolApi: lila.core.pool.PoolApi,
    participation: lila.core.pool.PoolParticipation,
    mayPlayRatedFriend: lila.core.pool.MayPlayRatedFriend
)(using Executor)(using idGenerator: lila.core.game.IdGenerator):

  def apply(hook: Hook, sri: Sri, user: Option[LobbyUser]): Fu[JoinHook] =
    if canJoin(hook, user)
    then join(hook, sri, user)
    else fufail(s"$user cannot bite hook $hook")

  def apply(seek: Seek, user: LobbyUser): Fu[JoinSeek] =
    if canJoin(seek, user)
    then join(seek, user)
    else fufail(s"$user cannot join seek $seek")

  private def join(hook: Hook, sri: Sri, lobbyUserOption: Option[LobbyUser]): Fu[JoinHook] =
    for
      joiner <- refreshRatedUser(hook, lobbyUserOption)
      owner <- refreshRatedUser(hook, hook.user)
      ownerColor <- assignCreatorColor(owner, joiner, hook.color)
      game <- idGenerator.withUniqueId:
        makeGame(
          hook,
          ownerColor.fold(ByColor(owner, joiner), ByColor(joiner, owner))
        )
      _ <- insertHookGame(hook, game)
    yield
      lila.mon.lobby.hook.join.increment()
      JoinHook(sri, hook, game, ownerColor)

  private def refreshRatedUser(hook: Hook, member: Option[LobbyUser]): Fu[Option[LobbyUser]] =
    hook.rankTrack match
      case None => fuccess(member)
      case Some(track) =>
        member.fold(fufail[Option[LobbyUser]]("Rated offers require registered players")): old =>
          userApi
            .byIdWithPerf(old.id, lila.core.perf.PerfKey.classical, track)
            .flatMap:
              case Some(user) =>
                mayPlayRatedFriend
                  .exec(user.user)
                  .flatMap:
                    case true =>
                      user.rank.fold(fufail[Option[LobbyUser]]("Rank account not found"))(rank =>
                        fuccess(Some(old.withRank(rank)))
                      )
                    case false => fufail("Player is unavailable for rated play")
              case None => fufail("Player not found")

  private def insertHookGame(hook: Hook, game: Game): Funit =
    if hook.rankTrack.isEmpty then gameRepo.insertDenormalized(game)
    else if !game.ranked then fufail("Incompatible rated lobby players")
    else
      val room = poolApi.poolOf(hook.clock, hook.moveTimeLimit, hook.gameVariant).map(_.value)
      val users = game.userIds.toList
      if !room.exists(participation.reserve(_, users, game.id, nowMillis, users.toSet)) then
        fufail("Player is already pairing")
      else
        gameRepo
          .insertDenormalized(game)
          .recoverWith: error =>
            gameRepo
              .game(game.id)
              .flatMap:
                case Some(_) => fufail(error)
                case None => participation.release(game.id, users); fufail(error)

  private def join(seek: Seek, lobbyUser: LobbyUser): Fu[JoinSeek] =
    for
      (joiner, owner) = lobbyUser -> seek.user
      ownerColor <- assignCreatorColor(owner.some, joiner.some, TriColor.Random)
      members = ownerColor.fold(ByColor(owner, joiner), ByColor(joiner, owner))
      track = lila.core.rank.RankTrackId
        .from(seek.gameVariant)
        .map(lila.core.rank.RankTrackId.forMode(_, true))
      unranked = members.map(_ => Option.empty[lila.core.rank.RankSnapshot])
      ranked <- track
        .filter(_ => seek.daysPerTurn.isDefined)
        .fold(fuccess(unranked)): correspondenceTrack =>
          members
            .traverse(u =>
              userApi.byIdWithPerf(u.id, lila.core.perf.PerfKey.correspondence, correspondenceTrack)
            )
            .map: users =>
              if users.forall(_.exists(u => u.user.rankable && !u.user.lame)) then
                users.map(_.flatMap(_.rank))
              else unranked
      game <- idGenerator.withUniqueId(makeGame(seek, members.map(some), ranked))
      _ <-
        if ranked.white.isDefined && !game.ranked then fufail("Incompatible correspondence ranks") else funit
      _ <- gameRepo.insertDenormalized(game)
    yield JoinSeek(joiner.id, seek, game, ownerColor)

  private def assignCreatorColor(
      creator: Option[LobbyUser],
      joiner: Option[LobbyUser],
      color: TriColor
  ): Fu[Color] =
    color match
      case TriColor.Random => userApi.firstGetsWhite(creator.map(_.id), joiner.map(_.id)).map(Color.fromWhite)
      case fixed =>
        creator.map(_.id).foreach(userApi.incColor(_, fixed.resolve()))
        fuccess(fixed.resolve())

  private def makeGame(hook: Hook, users: ByColor[Option[LobbyUser]]) = lila.core.game
    .newGame(
      xiangqi = hook.gameVariant.initialGame(None, hook.gameVariant.defaultRuleset).fold(sys.error, identity),
      players = users.mapWithColor: (color, user) =>
        user.fold(newPlayer.anon(color))(u =>
          newPlayer(
            color,
            u.id,
            u.rankFor(Some(lila.core.rank.RankTrackId.of(hook.gameVariant)))
          )
        ),
      rated = chess.Rated.No,
      source = lila.core.game.Source.Lobby,
      rankTrack = hook.rankTrack,
      pgnImport = None,
      clock = hook.clock.toClock.some,
      moveTimeLimit = hook.moveTimeLimit,
      variant = hook.realVariant
    )
    .start

  private def makeGame(
      seek: Seek,
      users: ByColor[Option[LobbyUser]],
      ranks: ByColor[Option[lila.core.rank.RankSnapshot]]
  ) = lila.core.game
    .newGame(
      xiangqi = lila.xiangqi.GameVariant
        .fromKey(seek.gameVariant)
        .flatMap(v => v.initialGame(None, v.defaultRuleset))
        .fold(sys.error, identity),
      players = users.mapWithColor: (color, user) =>
        user.fold(newPlayer.anon(color))(u =>
          newPlayer(
            color,
            u.id,
            ranks(color).getOrElse(u.rankFor(lila.core.rank.RankTrackId.from(seek.gameVariant)))
          )
        ),
      rated = chess.Rated.No,
      source = lila.core.game.Source.Lobby,
      daysPerTurn = seek.daysPerTurn,
      rankTrack = ranks.white.map(_.track),
      pgnImport = None,
      variant = seek.realVariant
    )
    .start

  def canJoin(hook: Hook, user: Option[LobbyUser]): Boolean =
    hook.isAuth == user.isDefined && user.forall: u =>
      u.lame == hook.lame &&
        hook.canMatchRank(u) &&
        !hook.userId.contains(u.id) &&
        !hook.userId.so(u.blocking.value.contains) &&
        !hook.user.so(_.blocking).value.contains(u.id)

  def canJoin(seek: Seek, user: LobbyUser): Boolean =
    seek.user.id != user.id &&
      (user.lame == seek.user.lame) &&
      !(user.blocking.value contains seek.user.id) &&
      !(seek.user.blocking.value contains user.id)

  def showHookTo(hook: Hook, member: LobbySocket.Member): Boolean =
    hook.ownedBy(member.sri, member.userId) || canJoin(hook, member.user)
