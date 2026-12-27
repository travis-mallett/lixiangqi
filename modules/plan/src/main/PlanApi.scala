package lila.plan

import play.api.i18n.Lang

import lila.common.Bus
import lila.core.config.{ RouteUrl, Secret }
import lila.core.net.IpAddress
import lila.core.i18n.{ Translate, Translator, defaultLang }
import lila.core.i18n.I18nKey.web as tr
import lila.db.dsl.{ *, given }
import lila.memo.CacheApi.*
import scalalib.paginator.Paginator
import lila.core.LightUser
import lila.db.paginator.Adapter
import lila.ui.Context
import lila.core.plan.{ PatronColor, PatronColorChoice }

final class PlanApi(
    stripeClient: StripeClient,
    payPalClient: PayPalClient,
    mongo: PlanMongo,
    notifier: PlanNotifier,
    userApi: lila.core.user.UserApi,
    lightUserApi: lila.core.user.LightUserApi,
    cacheApi: lila.memo.CacheApi,
    payPalIpnKey: Secret,
    monthlyGoalApi: MonthlyGoalApi,
    currencyApi: CurrencyApi,
    pricingApi: PlanPricingApi,
    ip2proxy: lila.core.security.Ip2ProxyApi,
    routeUrl: RouteUrl
)(using Executor, Scheduler)(using translator: Translator):

  import BsonHandlers.given
  import BsonHandlers.PatronHandlers.given
  import BsonHandlers.ChargeHandlers.given

  lila.common.Bus.sub[lila.core.user.UserDelete]: del =>
    for
      _ <- mongo.patron.delete.one($id(del.id))
      _ <- mongo.charge.update.one($doc("userId" -> del.id), $set("userId" -> UserId.ghost), multi = true)
    yield ()

  def switch(user: User, money: Money): Fu[StripeSubscription] =
    stripe
      .userCustomer(user)
      .flatMap:
        case None => fufail(s"Can't switch non-existent customer ${user.id}")
        case Some(customer) =>
          customer.firstSubscription match
            case None => fufail(s"Can't switch non-existent subscription of ${user.id}")
            case Some(sub) if sub.item.price.money == money => fuccess(sub)
            case Some(sub) => stripeClient.updateSubscription(sub, money)

  def cancel(user: User): Funit =
    cancelIfAny(user).flatMap:
      if _ then funit else fufail(s"Can't cancel non-existent customer ${user.id}")

  def cancelIfAny(user: User): Fu[Boolean] =
    def onCancel = for
      _ <- user.plan.lifetime.not.so(setDbUserPlan(user.mapPlan(_.disable)))
      _ <- mongo.patron.update.one($id(user.id), $unset("stripe", "payPal", "payPalCheckout", "expiresAt"))
      _ = logger.info(s"Canceled subscription of ${user.username}")
    yield true
    stripe
      .userCustomer(user)
      .flatMap:
        case Some(customer) =>
          customer.firstSubscription match
            case None => fufail(s"Can't cancel non-existent subscription of ${user.id}")
            case Some(sub) =>
              stripeClient.cancelSubscription(sub) >> onCancel
        case None =>
          payPal
            .userSubscription(user)
            .flatMap:
              case None => fuccess(false)
              case Some(sub) =>
                payPalClient.cancelSubscription(sub) >> payPal.onSubscriptionCancelled(sub.id).inject(true)

  def setColorById(id: Int)(using me: Me): Funit =
    val color = for
      color <- PatronColor.map.get(id)
      tier <- me.patronTier
      if color.selectable(tier)
    yield PatronColorChoice(color)
    for _ <- userApi.setPlan(me, me.plan.copy(color = color).some)
    yield lightUserApi.invalidate(me.userId)

  object stripe:

    def getEvent = stripeClient.getEvent

    def onCharge(stripeCharge: StripeCharge): Funit = for
      patronOption <- customerIdPatron(stripeCharge.customer)
      giftTo <- stripeCharge.giftTo.so(userApi.byId)
      money = stripeCharge.amount.toMoney(stripeCharge.currency)
      usd <- currencyApi.toUsd(money)
      proxy <- stripeCharge.ip.traverse(ip2proxy.ofIp)
      charge = Charge.make(
        userId = patronOption.map(_.userId),
        giftTo = giftTo.map(_.id),
        stripe = Charge.Stripe(stripeCharge.id, stripeCharge.customer).some,
        money = money,
        usd = usd | Usd(0)
      )
      isLifetime <- pricingApi.isLifetime(money)
      _ <- addCharge(charge, stripeCharge.country)
      _ <- patronOption match
        case None =>
          logger.info(s"Charged anon customer $charge")
          funit
        case Some(prevPatron) =>
          logger.info(s"Charged proxy:${proxy.flatMap(_.name)} $charge $prevPatron")
          userApi.byId(prevPatron.userId).orFail(s"Missing user for $prevPatron").flatMap { user =>
            giftTo match
              case Some(to) => gift(user, to, money)
              case None =>
                for
                  customer <- stripeClient.getCustomer(stripeCharge.customer)
                  freq = if customer.exists(_.renew) then Freq.Monthly else Freq.Onetime
                  patron = prevPatron
                    .copy(lastLevelUp = prevPatron.lastLevelUp.orElse(nowInstant.some))
                    .levelUpIfPossible
                    .expireInOneMonth(freq == Freq.Onetime)
                  _ <- mongo.patron.update.one($id(prevPatron.id), patron)
                  _ <- setDbUserPlanOnCharge(user, prevPatron.canLevelUp)
                  _ <- isLifetime.so(setLifetime(user))
                yield ()
          }
    yield ()

    def onSubscriptionDeleted(sub: StripeSubscription): Funit =
      customerIdPatron(sub.customer).flatMapz { patron =>
        userApi
          .byId(patron.userId)
          .orFail(s"Missing user for $patron in onSubscriptionDeleted")
          .flatMap: user =>
            if user.plan.lifetime then funit
            else
              for
                _ <- setDbUserPlan(user.mapPlan(_.disable))
                _ <- mongo.patron.update.one($id(user.id), patron.removeStripe)
              yield
                notifier.onExpire(user)
                logger.info(s"Unsubbed ${user.username} $sub")
      }

    def customerInfo(user: User, customer: StripeCustomer): Fu[Option[CustomerInfo]] =
      stripeClient
        .getNextInvoice(customer.id)
        .zip(customer.firstSubscription.so(stripeClient.getPaymentMethod))
        .map:
          case (Some(nextInvoice), paymentMethod) =>
            customer.firstSubscription match
              case Some(sub) => CustomerInfo.Monthly(sub, nextInvoice, paymentMethod).some
              case None =>
                logger.warn(s"Can't identify ${user.username} monthly subscription $customer")
                none
          case (None, _) => CustomerInfo.OneTime(customer).some

    private def saveCustomer(user: User, customerId: StripeCustomerId): Funit =
      userPatron(user).flatMap { patronOpt =>
        val patron = patronOpt
          .getOrElse(Patron(_id = user.id))
          .copy(stripe = Patron.Stripe(customerId).some)
        mongo.patron.update.one($id(user.id), patron, upsert = true).void
      }

    def userCustomerId(user: User): Fu[Option[StripeCustomerId]] =
      userPatron(user).map:
        _.flatMap { _.stripe.map(_.customerId) }

    def userCustomer(user: User): Fu[Option[StripeCustomer]] =
      userCustomerId(user).flatMapz(stripeClient.getCustomer)

    def makeCustomer(user: User, data: PlanCheckout): Fu[StripeCustomer] =
      stripeClient.createCustomer(user, data).flatMap { customer =>
        saveCustomer(user, customer.id).inject(customer)
      }

    def patronCustomer(patron: Patron): Fu[Option[StripeCustomer]] =
      patron.stripe.map(_.customerId).so(stripeClient.getCustomer)

    def createSession(
        checkout: PlanCheckout,
        customerId: StripeCustomerId,
        giftTo: Option[User]
    )(using ctx: Context, me: Me, lang: Lang) =
      for
        isLifetime <- pricingApi.isLifetime(checkout.money)
        data = CreateStripeSession(
          customerId,
          checkout,
          NextUrls(cancel = routeUrl(routes.Plan.index()), success = routeUrl(routes.Plan.thanks)),
          giftTo = giftTo,
          isLifetime = isLifetime,
          ip = ctx.ip
        )
        can <- canUse(data.checkout.freq)
        session <-
          if can.yes then
            data.checkout.freq match
              case Freq.Onetime => stripeClient.createOneTimeSession(data)
              case Freq.Monthly => stripeClient.createMonthlySession(data)
          else
            logger.warn(s"${me.username} ${data.ip} ${data.customerId} can't use stripe for ${data.checkout}")
            fufail(StripeClient.CantUseException)
      yield StripeJson.toClient(session)

    private val paymentUpdates = StripePaymentUpdates(stripeClient, cacheApi)

    def createPaymentUpdateSession(
        sub: StripeSubscription,
        browser: PaymentUpdateBrowser,
        nextUrls: NextUrls
    ): Fu[StripeSession] =
      stripeClient.createPaymentUpdateSession(sub, browser, nextUrls)

    def updatePaymentMethod(
        user: User,
        id: StripeSessionId,
        browser: PaymentUpdateBrowser,
        confirmation: Option[String]
    ): Fu[PaymentUpdateResult] =
      userCustomer(user).flatMap:
        case None => fuccess(PaymentUpdateResult.Rejected)
        case Some(owner) => paymentUpdates.complete(owner, id, browser, confirmation)

    def canUse(freq: Freq)(using me: Me, ctx: Context): Fu[StripeCanUse] =
      ip2proxy.ofReq(ctx.req).flatMap { proxy =>
        if proxy.no then fuccess(StripeCanUse.Yes)
        else
          val maxPerWeek = {
            val verifiedBonus = me.isVerified.so(50)
            val nbGamesBonus = math.sqrt(me.count.game / 50)
            val seniorityBonus = math.sqrt(daysBetween(me.createdAt, nowInstant) / 30d)
            verifiedBonus + nbGamesBonus + seniorityBonus
          }.toInt.atLeast(1).atMost(50)
          freq match
            case Freq.Monthly => // prevent several subscriptions in a row
              StripeCanUse.from(
                mongo.charge
                  .countSel:
                    $doc(
                      "userId" -> me.userId,
                      "date".$gt(nowInstant.minusWeeks(1)),
                      "stripe".$exists(true),
                      "giftTo".$exists(false)
                    )
                  .map(_ < maxPerWeek)
              )
            case Freq.Onetime => // prevents mass gifting or one-time donations
              StripeCanUse.from(
                mongo.charge
                  .countSel:
                    $doc("userId" -> me.userId, "date".$gt(nowInstant.minusWeeks(1)), "stripe".$exists(true))
                  .map(_ < maxPerWeek)
              )
      }

    private def customerIdPatron(id: StripeCustomerId): Fu[Option[Patron]] =
      mongo.patron.one[Patron]($doc("stripe.customerId" -> id))
  end stripe

  private val payPalPayments =
    new PayPalPaymentStore(mongo, (id, db) => f => userApi.updatePlanInTransaction(id, db)(f))

  object payPal:

    def getEvent = payPalClient.getEvent

    def onLegacyCharge(ipn: PlanForm.Ipn, ip: IpAddress, key: String): Funit = for
      money <- ipn.money.fold[Fu[Money]](fufail(s"Invalid paypal charge ${ipn.txnId}"))(fuccess)
      pricing <- pricingApi.pricingFor(money.currency).orFail(s"Invalid paypal currency $money")
      usd <- currencyApi.toUsd(money).orFail(s"Invalid paypal currency $money")
      isLifetime <- pricingApi.isLifetime(money)
      giftTo <- ipn.giftTo.so(userApi.byId)
      _ <-
        if payPalIpnKey.value.isEmpty || key != payPalIpnKey.value then
          logger.error(s"Invalid PayPal IPN authentication from $ip")
          funit
        else if !pricing.valid(money, giftTo.isDefined) then
          logger.info(s"Ignoring invalid paypal amount from $ip ${ipn.userId} $money ${ipn.txnId}")
          funit
        else
          val charge = Charge.make(
            userId = ipn.userId,
            giftTo = giftTo.map(_.id),
            payPal = Charge
              .PayPalLegacy(
                name = ipn.name,
                email = ipn.email,
                txnId = ipn.txnId,
                subId = ipn.subId,
                ip = ip.value.some
              )
              .some,
            money = money,
            usd = usd
          )
          (addCharge(charge, ipn.country) >> ipn.userId.so(userApi.byId)).flatMapz { user =>
            giftTo match
              case Some(to) => gift(user, to, money)
              case None =>
                val payPal = Patron.PayPalLegacy(ipn.email, ipn.subId, nowInstant)
                for
                  patron <- userPatron(user)
                  _ <- patron match
                    case None =>
                      for
                        _ <- mongo.patron.insert.one(
                          Patron(
                            _id = user.id,
                            payPal = payPal.some,
                            lastLevelUp = Some(nowInstant)
                          ).expireInOneMonth
                        )
                        _ <- setDbUserPlanOnCharge(user, levelUp = false)
                      yield ()
                    case Some(patron) =>
                      val p2 = patron
                        .copy(
                          payPal = payPal.some,
                          free = none
                        )
                        .levelUpIfPossible
                        .expireInOneMonth
                      for
                        _ <- mongo.patron.update.one($id(patron.id), p2)
                        _ <- setDbUserPlanOnCharge(user, patron.canLevelUp)
                      yield ()
                  _ <- isLifetime.so(setLifetime(user))
                yield logger.info(s"Charged ${user.username} with paypal: $money")
          }
    yield ()

    def userSubscriptionId(user: User): Fu[Option[PayPalSubscriptionId]] =
      userPatron(user).map:
        _.flatMap { _.payPalCheckout.flatMap(_.subscriptionId) }

    def userSubscription(user: User): Fu[Option[PayPalSubscription]] =
      userSubscriptionId(user).flatMapz(payPalClient.getSubscription)

    def createOrder(checkout: PlanCheckout, user: User, giftTo: Option[User]) =
      for
        pricing <- pricingApi.pricingFor(checkout.money.currency).orFail("Unsupported currency")
        _ <-
          if pricing.valid(checkout.money, giftTo.isDefined) then funit else fufail("Invalid donation amount")
        isLifetime <- pricingApi.isLifetime(checkout.money)
        order <- payPalClient.createOrder(CreatePayPalOrder(checkout, user, giftTo, isLifetime))
      yield order

    def createSubscription(checkout: PlanCheckout, user: User) =
      userSubscription(user).flatMap:
        case Some(sub) if !sub.isCancelled => fufail("A monthly PayPal subscription already exists")
        case _ => payPalClient.createSubscription(checkout, user)

    def captureOrder(orderId: PayPalOrderId, user: User): Funit = for
      approved <- payPalClient.getOrder(orderId).orFail(s"Missing PayPal order $orderId")
      _ <- if approved.userId.contains(user.id) then funit else fufail("PayPal order belongs to another user")
      order <- if approved.isCompletedCapture then fuccess(approved) else payPalClient.captureOrder(orderId)
      _ <- onOrderCompleted(order)
    yield ()

    def onOrderCompleted(order: PayPalOrder): Funit = for
      capture <- fuccess(order.capture).orFail("PayPal has not completed the payment")
      owner <- fuccess(order.userId).orFail("PayPal order has no LiXiangQi user")
      _ <- fulfill(
        capture,
        owner,
        order.giftTo,
        Patron.PayPalCheckout(order.id.some, order.payer.id, none),
        order.country
      )
    yield ()

    def onOrderApproved(orderId: PayPalOrderId): Funit = for
      order <- payPalClient.getOrder(orderId).orFail(s"Missing PayPal order $orderId")
      user <- order.userId.so(userApi.byId).orFail("Missing PayPal donor")
      _ <- captureOrder(orderId, user)
    yield ()

    def onSubscriptionActivated(subId: PayPalSubscriptionId): Funit = for
      sub <- payPalClient.getSubscription(subId).orFail(s"Missing PayPal subscription $subId")
      user <- userApi.byId(sub.userId).orFail("Missing PayPal donor")
      _ <- captureSubscription(subId, user)
    yield ()

    def onOrderEvent(orderId: PayPalOrderId): Funit =
      payPalClient.getOrder(orderId).orFail(s"Missing PayPal order $orderId").flatMap(onOrderCompleted)

    // Subscription approval is not proof of payment. Only real completed transactions grant benefits.
    def captureSubscription(subId: PayPalSubscriptionId, user: User): Fu[Boolean] = for
      sub <- payPalClient.getSubscription(subId).orFail(s"Missing PayPal subscription $subId")
      _ <- if sub.userId == user.id then funit else fufail("PayPal subscription belongs to another user")
      transactions <- payPalClient.subscriptionTransactions(subId)
      _ <- transactions
        .filter(_.status == "COMPLETED")
        .sortBy(_.time)
        .sequentiallyVoid: transaction =>
          fulfill(
            transaction.toCapture(subId),
            sub.userId,
            none,
            Patron.PayPalCheckout(none, sub.subscriber.id, sub.id.some),
            sub.country
          )
    yield transactions.exists(_.status == "COMPLETED")

    def onCaptureCompleted(capture: PayPalCapture): Funit =
      capture.subscriptionId.so: subId =>
        payPalClient
          .getSubscription(subId)
          .orFail(s"Missing PayPal subscription $subId")
          .flatMap: sub =>
            fulfill(
              capture,
              sub.userId,
              none,
              Patron.PayPalCheckout(none, sub.subscriber.id, sub.id.some),
              sub.country
            )

    def onSubscriptionCancelled(id: PayPalSubscriptionId): Funit =
      mongo.patron.update
        .one(
          $doc("payPalCheckout.subscriptionId" -> id),
          $unset("payPalCheckout.subscriptionId")
        )
        .void

    private def fulfill(
        capture: PayPalCapture,
        owner: UserId,
        giftTo: Option[UserId],
        checkout: Patron.PayPalCheckout,
        country: Option[Country]
    ): Funit = for
      money <- fuccess(capture.capturedMoney).orFail("PayPal payment is not completed")
      pricing <- pricingApi.pricingFor(money.currency).orFail(s"Unsupported PayPal currency $money")
      _ <- if pricing.valid(money, giftTo.isDefined) then funit else fufail("Invalid PayPal payment amount")
      usd <- currencyApi.toUsd(money).orFail(s"No exchange rate for $money")
      lifetime <- pricingApi.isLifetime(money)
      charge = Charge(
        _id = s"paypal:${capture.id.value}",
        userId = owner.some,
        giftTo = giftTo,
        payPalCheckout = checkout.some,
        money = money,
        usd = usd,
        date = capture.create_time
      )
      updated <- payPalPayments.commit(charge, lifetime)
      _ <- updated.so: (before, after) =>
        lightUserApi.invalidate(after.id)
        recentChargeUserIdsCache.invalidateUnit()
        if giftTo.isDefined then userApi.byId(owner).map(_.foreach(notifier.onGift(_, after, lifetime)))
        else
          notifier.onCharge(after)
          maybeNotifyColorUnlock(before, after)
          funit
      _ <- updated.isDefined.so(monitorCharge(charge, country))
    yield ()

  end payPal

  private def setDbUserPlanOnCharge(from: User, levelUp: Boolean): Funit =
    val user = from.mapPlan(p => if levelUp then p.incMonths else p.enable)
    notifier.onCharge(user)
    for _ <- setDbUserPlan(user)
    yield maybeNotifyColorUnlock(from, user)

  private def maybeNotifyColorUnlock(before: User, after: User): Unit =
    (before, after).pairMap(_.patronTier.map(_.color.id)) match
      case (Some(tierBefore), Some(tierAfter)) if tierAfter > tierBefore =>
        given Translate = translator.to(after.realLang.getOrElse(defaultLang))
        Bus.pub(
          lila.core.msg.SystemMsg(after.id, tr.patronNewWingUnlocked.txt(routeUrl(routes.Plan.index())))
        )
      case _ =>

  import PlanApi.SyncResult.{ ReloadUser, Synced }

  def sync(user: User): Fu[PlanApi.SyncResult] =
    userPatron(user).flatMap:

      case None if user.plan.active =>
        logger.warn(s"${user.username} sync: disable plan of non-patron")
        setDbUserPlan(user.mapPlan(_.disable)).inject(ReloadUser)

      case None => fuccess(Synced(none, none, none))

      case Some(patron) =>
        (patron.stripe, patron.payPalCheckout, patron.payPal) match

          case (Some(stripe), _, _) =>
            stripeClient
              .getCustomer(stripe.customerId)
              .flatMap:
                case None =>
                  logger.warn(s"${user.username} sync: unset DB patron that's not in stripe")
                  mongo.patron.update.one($id(patron.id), patron.removeStripe) >> sync(user)
                case Some(customer) if customer.firstSubscription.exists(_.isActive) && !user.plan.active =>
                  logger.warn(s"${user.username} sync: enable plan of customer with a stripe subscription")
                  for _ <- setDbUserPlan(user.mapPlan(_.enable)) yield ReloadUser
                case customer => fuccess(Synced(patron.some, customer, none))

          case (_, Some(Patron.PayPalCheckout(_, _, Some(subId))), _) =>
            payPalClient
              .getSubscription(subId)
              .flatMap:
                case None =>
                  logger.warn(s"${user.username} sync: unset DB patron that's not in paypal")
                  mongo.patron.update.one($id(patron.id), patron.withoutPayPalRenewal) >> sync(user)
                case Some(subscription)
                    if subscription.isActive && patron.expiresAt.exists(
                      _.isAfter(nowInstant)
                    ) && !user.plan.active =>
                  logger.warn(s"${user.username} sync: enable plan of customer with a payPal subscription")
                  setDbUserPlan(user.mapPlan(_.enable)).inject(ReloadUser)
                case Some(subscription) if subscription.isCancelled =>
                  payPal.onSubscriptionCancelled(subId) >> sync(user)
                case subscription => fuccess(Synced(patron.some, none, subscription))

          case (_, _, Some(_)) =>
            if !user.plan.active then
              logger.warn(s"${user.username} sync: enable plan of customer with paypal")
              setDbUserPlan(user.mapPlan(_.enable)).inject(ReloadUser)
            else fuccess(Synced(patron.some, none, none))

          case (None, None, None) if user.plan.lifetime => fuccess(Synced(patron.some, none, none))

          case (None, None, None) if user.plan.active && patron.free.isEmpty =>
            logger.warn(s"${user.username} sync: disable plan of patron with no paypal or stripe")
            setDbUserPlan(user.mapPlan(_.disable)).inject(ReloadUser)

          case _ => fuccess(Synced(patron.some, none, none))

  def setLifetime(user: User): Funit =
    if user.plan.isEmpty then Bus.pub(lila.core.plan.MonthInc(user.id, 0))
    for
      _ <- userApi.setPlan(user, user.plan.enable.copy(lifetime = true).some)
      _ <- mongo.patron.update
        .one(
          $id(user.id),
          $set(
            "lastLevelUp" -> nowInstant,
            "free" -> Patron.Free(nowInstant, by = none)
          ),
          upsert = true
        )
    yield lightUserApi.invalidate(user.id)

  def setMonths(user: User, months: Int): Funit =
    for _ <- userApi.setPlan(user, user.plan.copy(months = months).some)
    yield lightUserApi.invalidate(user.id)

  private[plan] def freeMonths(userStr: String, nbMonths: Int): Funit =
    userApi.byId(UserStr(userStr)).flatMapz(freeMonths(_, nbMonths))

  def freeMonths(user: User, nbMonths: Int): Funit =
    for _ <- mongo.patron.update
        .one(
          $id(user.id),
          $set(
            "lastLevelUp" -> nowInstant,
            "free" -> Patron.Free(nowInstant, by = none),
            "expiresAt" -> nowInstant.plusMonths(nbMonths)
          ),
          upsert = true
        )
    yield setDbUserPlanOnCharge(user, levelUp = false)

  def gift(from: User, to: User, money: Money): Funit =
    for
      toPatronOpt <- userPatron(to)
      lifetimeGift <- pricingApi.isLifetime(money)
      hasLifetime = to.plan.lifetime || lifetimeGift
      _ <- mongo.patron.update.one(
        $id(to.id),
        $set(
          "lastLevelUp" -> nowInstant,
          "free" -> Patron.Free(nowInstant, by = from.id.some),
          "expiresAt" -> Option.unless(hasLifetime)(nowInstant.plusMonths(1))
        ),
        upsert = true
      )
      newTo = to.mapPlan: p =>
        val p2 = if toPatronOpt.exists(_.canLevelUp) then p.incMonths else p.enable
        p2.copy(lifetime = hasLifetime)
      _ <- setDbUserPlan(newTo)
    yield notifier.onGift(from, newTo, lifetimeGift)

  def recentGiftFrom(from: User): Fu[Option[LightUser]] =
    mongo.patron
      .find(
        $doc(
          "free.by" -> from.id,
          "free.at".$gt(nowInstant.minusMinutes(2))
        )
      )
      .sort($sort.desc("free.at"))
      .one[Patron]
      .flatMapz: gift =>
        lightUserApi.async(gift.userId)

  def remove(user: User): Funit =
    for _ <- userApi.setPlan(user, none)
    yield lightUserApi.invalidate(user.id)

  private val recentChargeUserIdsNb = 100
  private val recentChargeUserIdsCache = cacheApi.unit[List[UserId]]("plan.recentChargesOf"):
    _.refreshAfterWrite(30.minutes).buildAsyncTimeout(): _ =>
      mongo.charge
        .primitive[UserId](
          $doc("date" -> $gt(nowInstant.minusWeeks(1))),
          sort = $doc("date" -> -1),
          nb = recentChargeUserIdsNb * 3 / 2,
          "userId"
        )
        .flatMap(filterUserIds)
        .dmap(_.take(recentChargeUserIdsNb))

  private def filterUserIds(ids: List[UserId]): Fu[List[UserId]] =
    val dedup = ids.distinct
    userApi.filterByEnabledPatrons(dedup).map { enableds =>
      dedup.filter(enableds.contains)
    }

  def recentChargeUserIds: Fu[List[UserId]] = recentChargeUserIdsCache.getUnit

  def recentChargesOf(user: User): Fu[List[Charge]] =
    mongo.charge
      .find(
        $or(
          $doc("userId" -> user.id),
          $doc("giftTo" -> user.id)
        )
      )
      .sort($doc("date" -> -1))
      .cursor[Charge]()
      .list(200)

  def giftsFrom(user: User): Fu[List[Charge.Gift]] =
    mongo.charge
      .find($doc("userId" -> user.id, "giftTo".$exists(true)))
      .sort($doc("date" -> -1))
      .cursor[Charge]()
      .list(200)
      .map(_.flatMap(_.toGift))

  def paginator(page: Int): Fu[Paginator[LightUser]] =
    Paginator(
      adapter = new Adapter[Bdoc](
        collection = mongo.patron,
        selector = $empty,
        projection = $id(true).some,
        sort = $doc("score" -> -1),
        _.sec
      ).map(_.getAsOpt[UserId]("_id"))
        .mapFutureList: ids =>
          lightUserApi.asyncManyFallback(ids.flatten),
      currentPage = page,
      maxPerPage = MaxPerPage(120)
    )

  private[plan] def onEmailChange(userId: UserId, email: EmailAddress): Funit =
    userApi.enabledById(userId).flatMapz { user =>
      stripe
        .userCustomer(user)
        .flatMap:
          _.filterNot(_.email.has(email.value)).so:
            stripeClient.setCustomerEmail(_, email)
    }

  private def addCharge(charge: Charge, country: Option[Country]): Funit = for
    _ <- mongo.charge.insert.one(charge)
    _ <- monitorCharge(charge, country)
  yield recentChargeUserIdsCache.invalidateUnit()

  private def monitorCharge(charge: Charge, country: Option[Country]): Funit =
    lila.mon.plan.charge
      .countryCents(
        country = country.fold("unknown")(_.value),
        currency = charge.money.currency,
        service = charge.serviceName,
        gift = charge.giftTo.isDefined
      )
      .record(charge.usd.cents)
    charge.userId.so { userId =>
      mongo.charge
        .countSel($doc("userId" -> userId))
        .map {
          case 1 => lila.mon.plan.charge.first(charge.serviceName).increment()
          case _ =>
        }
        .void
    } >>
      monthlyGoalApi.get
        .map: m =>
          Bus.pub:
            lila.core.plan.ChargeEvent(
              username = charge.userId.map(lightUserApi.syncFallback).fold(UserName("Anonymous"))(_.name),
              cents = charge.usd.cents,
              percent = m.percent,
              nowInstant
            )
          lila.mon.plan.goal.update(m.goal.cents)
          lila.mon.plan.current.update(m.current.cents)
          lila.mon.plan.percent.update(m.percent)
          if charge.isPayPalLegacy then lila.mon.plan.paypalLegacy.amount.record(charge.usd.cents)
          else if charge.isPayPalCheckout then lila.mon.plan.paypalCheckout.amount.record(charge.usd.cents)
          else if charge.isStripe then lila.mon.plan.stripe.record(charge.usd.cents)
        .void

  private def setDbUserPlan(user: User): Funit =
    for _ <- userApi.setPlan(user, user.plan.some) yield lightUserApi.invalidate(user.id)

  def userPatron(user: User): Fu[Option[Patron]] = mongo.patron.one[Patron]($id(user.id))

  extension (u: User) def mapPlan(f: Update[lila.core.user.Plan]) = u.copy(plan = f(u.plan))

object PlanApi:

  enum SyncResult:
    case ReloadUser
    case Synced(
        patron: Option[Patron],
        stripeCustomer: Option[StripeCustomer],
        payPalSubscription: Option[PayPalSubscription]
    )
