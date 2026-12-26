package lila.mailer

import play.api.i18n.Lang
import scalatags.Text.all.*

import lila.core.config.RouteUrl
import lila.core.i18n.I18nKey.emails as trans
import lila.core.i18n.Translator
import lila.core.lilaism.LilaException
import lila.core.misc.mailer.CorrespondenceOpponent
import lila.core.msg.SystemMsg

final class AutomaticEmail(
    userApi: lila.core.user.UserApi,
    mailer: Mailer,
    routeUrl: RouteUrl,
    lightUser: lila.core.user.LightUserApi
)(using Executor)(using translator: Translator):

  import Mailer.html.*

  private def accountNotice(user: User, email: EmailAddress)(
      subject: Lang ?=> String,
      text: Lang ?=> String
  ): Funit =
    given Lang = userLang(user)
    val body = text
    mailer.sendOrSkip:
      Mailer.Message(
        to = email,
        subject = subject,
        text = Mailer.txt.addServiceNote(body),
        htmlBody = standardEmail(body).some
      )

  private def accountNotice(user: User, subject: Lang ?=> String, message: Lang ?=> String): Funit =
    userApi.email(user.id).flatMapz(email => accountNotice(user, email)(subject, message))

  def personalTokenCreated(user: User): Funit =
    accountNotice(user, trans.personalTokenCreatedSubject.txt(), trans.personalTokenCreatedNotice.txt())

  def personalTokenRemoved(user: User): Funit =
    accountNotice(user, trans.personalTokenRemovedSubject.txt(), trans.personalTokenRemovedNotice.txt())

  def loginMethodChanged(user: User, linked: Boolean): Funit =
    if linked then
      accountNotice(user, trans.loginMethodAddedSubject.txt(), trans.loginMethodAddedNotice.txt())
    else accountNotice(user, trans.loginMethodRemovedSubject.txt(), trans.loginMethodRemovedNotice.txt())

  def twoFactorDisabled(user: User): Funit =
    userApi
      .email(user.id)
      .flatMapz: email =>
        accountNotice(user, email)(
          lila.core.i18n.I18nKey.tfa.twoFactorDisabled.txt(),
          lila.core.i18n.I18nKey.tfa.disabledNotice.txt()
        )

  def passwordChanged(user: User): Funit =
    accountNotice(user, trans.passwordChangedSubject.txt(), trans.passwordChangedNotice.txt())

  def emailChanged(user: User, previous: EmailAddress): Funit =
    accountNotice(user, previous)(trans.emailChangedSubject.txt(), trans.emailChangedNotice.txt())

  def welcomeEmail(user: User, email: EmailAddress)(using Lang): Funit =
    mailer.canSend.so:
      lila.mon.email.send.welcome.increment()
      mailer.sendOrSkip(WelcomeEmail.message(user.username, email, routeUrl))

  def welcomePM(user: User): Funit = fuccess:
    alsoSendAsPrivateMessage(user):
      import lila.core.i18n.I18nKey as trans
      s"""${trans.onboarding.welcome.txt()}\n${trans.site.lichessPatronInfo.txt()}"""

  def emailAlreadyInUse(email: EmailAddress)(using Lang): Funit =
    mailer.canSend.so:
      mailer.sendOrSkip:
        val text = trans.emailAlreadyInUse_body.txt()
        Mailer.Message(
          to = email,
          subject = trans.emailAlreadyInUse_subject.txt(),
          text = text,
          htmlBody = standardEmail(text).some
        )

  def alreadyConfirmed(email: EmailAddress)(using Lang): Funit =
    mailer.canSend.so:
      mailer.sendOrSkip:
        val text =
          trans.alreadyConfirmed_body.txt()
        Mailer.Message(
          to = email,
          subject = trans.alreadyConfirmed_subject.txt(),
          text = text,
          htmlBody = standardEmail(text).some
        )

  def onTitleSet(username: UserStr, title: lila.core.AccountTitle): Funit = {
    for
      user <- userApi.byId(username).orFail(s"No such user $username")
      emailOption <- userApi.email(user.id)
      body = alsoSendAsPrivateMessage(user):
        trans.titleConfirmed_body.txt(title, routeUrl(routes.User.show(user.username)), trans.regards.txt())
      _ <- emailOption.so { email =>
        given Lang = userLang(user)
        mailer.sendOrSkip:
          Mailer.Message(
            to = email,
            subject = trans.titleConfirmed_subject.txt(title),
            text = Mailer.txt.addServiceNote(body),
            htmlBody = standardEmail(body).some
          )
      }
    yield ()
  }.recover { case e: LilaException =>
    logger.info(e.message)
  }

  def onBecomeCoach(user: User): Funit =
    sendAsPrivateMessageAndEmail(user)(
      subject = trans.coachUnlocked_subject.txt(),
      body = trans.coachUnlocked_body.txt(routeUrl(routes.Coach.edit), trans.regards.txt())
    )

  def onFishnetKey(userId: UserId, key: String): Funit =
    sendAsPrivateMessageAndEmail(userId)(
      subject = trans.fishnetKey_subject.txt(),
      body = trans.fishnetKey_body.txt(key, trans.regards.txt())
    )

  def onAppealReply(user: User): Funit =
    val url = routeUrl(routes.Appeal.home)
    sendAsPrivateMessageAndEmail(user)(
      subject = trans.appealReply_subject.txt(),
      body = trans.appealReply_body.txt(url, trans.regards.txt())
    )

  def delete(user: User): Funit =
    given Lang = userLang(user)
    val body =
      trans.accountDeletion_body.txt(user.username, trans.regards.txt())
    userApi.emailOrPrevious(user.id).flatMapz { email =>
      mailer.sendOrSkip:
        Mailer.Message(
          to = email,
          subject = trans.accountDeletion_subject.txt(),
          text = Mailer.txt.addServiceNote(body),
          htmlBody = standardEmail(body).some
        )
    }

  def onPatronNew(userId: UserId): Funit =
    userApi
      .byId(userId)
      .map:
        _.foreach: user =>
          alsoSendAsPrivateMessage(user)(
            body = trans.newPatron_message.txt()
          )

  def onPatronStop(userId: UserId): Funit =
    userApi
      .byId(userId)
      .map:
        _.foreach: user =>
          alsoSendAsPrivateMessage(user)(
            body =
              val helpUrl = routeUrl(routes.Cms.help)
              trans.stopPatron_message.txt(helpUrl, routeUrl(routes.Plan.index()))
          )

  def onPatronGift(from: UserId, to: UserId, lifetime: Boolean): Funit =
    userApi
      .pair(from, to)
      .map:
        _.foreach: (from, to) =>
          val senderMessage =
            if lifetime then trans.giftPatronSenderLifetime_message else trans.giftPatronSenderMonth_message
          val recipientMessage = if lifetime then trans.giftPatronRecipientLifetime_message
          else trans.giftPatronRecipientMonth_message
          alsoSendAsPrivateMessage(from):
            senderMessage.txt(to.username)
          alsoSendAsPrivateMessage(to):
            recipientMessage.txt(from.username)

  def onPatronFree(dest: User): Unit =
    alsoSendAsPrivateMessage(dest)(
      body = trans.freePatron_message.txt(routeUrl(routes.Plan.index()))
    )

  private[mailer] def dailyCorrespondenceNotice(
      userId: UserId,
      opponents: List[CorrespondenceOpponent]
  ): Funit =
    userApi.withEmails(userId).flatMapz { userWithEmail =>
      lightUser.preloadMany(opponents.flatMap(_.opponentId)) >>
        userWithEmail.emails.current
          .filterNot(_.isNoReply)
          .so: email =>
            given Lang = userLang(userWithEmail.user)
            val hello =
              trans.dailyCorrespondence_hello.txt()
            val disableSettingNotice =
              trans.dailyCorrespondence_optOut.txt()
            val disableLink =
              routeUrl(routes.Pref.form("notification")).map(_ + "#correspondence-email-notif")
            def gameUrl(op: CorrespondenceOpponent) = routeUrl(routes.Round.watcher(op.gameId, chess.White))
            mailer.sendOrSkip:
              Mailer.Message(
                to = email,
                subject = trans.dailyCorrespondence_subject.txt(),
                text = Mailer.txt.addServiceNote {
                  s"""$hello

${opponents.map { opponent => s"${showGame(opponent)} $gameUrl" }.mkString("\n\n")}

$disableSettingNotice $disableLink"""
                },
                htmlBody = emailMessage(
                  p(hello),
                  opponents.map: opponent =>
                    li(
                      showGame(opponent),
                      Mailer.html.url(gameUrl(opponent), clickOrPaste = false)
                    ),
                  disableSettingNotice,
                  Mailer.html.url(disableLink),
                  serviceNote
                ).some
              )
    }

  private def showGame(opponent: CorrespondenceOpponent)(using Lang) =
    val opponentName =
      opponent.opponentId.fold(lila.core.i18n.I18nKey.site.anonymous.txt())(lightUser.syncFallback(_).name)
    opponent.remainingTime.fold(trans.dailyCorrespondence_yourTurn.txt(opponentName)): remainingTime =>
      trans.dailyCorrespondence_remainingTime.txt(translator.duration(remainingTime), opponentName)

  private def alsoSendAsPrivateMessage(user: User)(body: Lang ?=> String): String =
    body(using userLang(user)).tap: txt =>
      lila.common.Bus.pub(SystemMsg(user.id, txt))

  private def sendAsPrivateMessageAndEmail(
      user: User
  )(subject: Lang ?=> String, body: Lang ?=> String): Funit =
    alsoSendAsPrivateMessage(user)(body).pipe: body =>
      userApi
        .email(user.id)
        .flatMapz: email =>
          given lang: Lang = userLang(user)
          mailer.sendOrSkip:
            Mailer.Message(
              to = email,
              subject = subject(using lang),
              text = Mailer.txt.addServiceNote(body),
              htmlBody = standardEmail(body).some
            )

  private def sendAsPrivateMessageAndEmail[U: UserIdOf](
      to: U
  )(subject: Lang ?=> String, body: Lang ?=> String): Funit =
    userApi
      .byId(to)
      .flatMapz: user =>
        sendAsPrivateMessageAndEmail(user)(subject, body)

  private def userLang(user: User): Lang = user.realLang | lila.core.i18n.defaultLang
