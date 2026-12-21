package lila.oauth

import play.api.data.*
import play.api.data.Forms.*

import lila.common.Form.cleanText

object OAuthTokenForm:

  private def scopesField(using me: Me) = list(
    nonEmptyText.verifying: key =>
      OAuthScope.byKey
        .get(key)
        .exists: scope =>
          !OAuthScope.concealedScopes(scope) &&
            (scope != OAuthScope.Web.Mod || OAuthScope.canUseWebMod(using me.some))
  )

  private val descriptionField = cleanText(minLength = 3, maxLength = 140)

  def create(using Me) = Form(
    mapping(
      "description" -> descriptionField,
      "scopes" -> scopesField
    )(Data.apply)(unapply)
  )

  case class Data(description: String, scopes: List[String])

  def adminChallengeTokens(max: Int = 1000) = Form(
    mapping(
      "description" -> descriptionField,
      "users" -> cleanText.verifying(
        lila.common.Form.localizedError[String]("validation:tooManyUsers", max)(_.split(',').sizeIs <= max)
      )
    )(AdminChallengeTokensData.apply)(unapply)
  )

  case class AdminChallengeTokensData(description: String, usersStr: String):

    def usernames = usersStr.split(',').flatMap(UserStr.read).distinct.filter(_.couldBeUsername).toList
