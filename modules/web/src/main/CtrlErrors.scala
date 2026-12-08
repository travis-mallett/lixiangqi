package lila.web

import play.api.data.{ Form, FormError }
import play.api.libs.json.{ JsArray, JsObject, JsString, Json, Reads, Writes }
import play.api.mvc.*

import lila.core.i18n.{ I18nKey, Translate, Translator }

trait CtrlErrors extends ControllerHelpers:

  given Writes[lila.memo.RateLimit.Limited] = Writes: l =>
    Json.obj(
      "error" -> l.msg,
      "ratelimit" -> Json.obj(
        "key" -> l.key,
        "seconds" -> (l.until.toSeconds - nowSeconds).toInt.atLeast(0)
      )
    )

  def jsonError[A: Writes](err: A): JsObject = Json.obj("error" -> err)

  def notFoundJson(msg: String = "Not found"): Result = NotFound(jsonError(msg)).as(JSON)
  def notFoundText(msg: String = "Not found"): Result = Results.NotFound(msg)

  def forbiddenJson(msg: String = "You can't do that"): Result = Forbidden(jsonError(msg)).as(JSON)
  def forbiddenText(msg: String = "You can't do that"): Result = Results.Forbidden(msg)

  private def isLocalizedValidationMessage(message: String): Boolean = message.startsWith("validation:")

  protected def rawFormMessage(error: FormError)(using Translator): String =
    formMessage(error, error.message)(using summon[Translator].toDefault)

  protected def rawFormMessages(error: FormError)(using Translator): Seq[String] =
    error.messages.map(message => formMessage(error, message)(using summon[Translator].toDefault))

  protected def rawFormError(error: FormError)(using Translator): FormError =
    localizedFormError(error)(using summon[Translator].toDefault)

  protected def localizedFormDetails(form: Form[?])(using Translate): String =
    form.copy(errors = form.errors.map(localizedFormError)).toString

  private def localizedFormError(error: FormError)(using Translate): FormError =
    if isLocalizedValidationMessage(error.message)
    then error.copy(messages = error.messages.map(formMessage(error, _)), args = Nil)
    else error

  private def formMessage(error: FormError, message: String)(using Translate): String =
    if isLocalizedValidationMessage(message) then I18nKey(message).txt(error.args*)
    else message

  private val jsonGlobalErrorRenamer: Reads[JsObject] =
    import play.api.libs.json.*
    __.json
      .update(
        (__ \ "global").json.copyFrom((__ \ "").json.pick)
      )
      .andThen((__ \ "").json.prune)

  def errorsAsJson(form: Form[?])(using t: Translate): JsObject =
    val json = JsObject:
      form.errors
        .groupBy(_.key)
        .view
        .mapValues: errors =>
          JsArray:
            errors.map: e =>
              JsString(
                if isLocalizedValidationMessage(e.message) then rawFormMessage(e)(using t.translator)
                else I18nKey(e.message).txt(e.args*)
              )
        .toMap
    json.validate(using jsonGlobalErrorRenamer).getOrElse(json)

  /* This is what we want
   * { "error" -> { "key" -> ["value"] } }
   */
  def jsonFormError(form: Form[?])(using Translate): Result =
    BadRequest(jsonError(errorsAsJson(form)))

  /* For compat with old clients
   * { "error" -> { "key" -> ["value"] }, "key" -> ["value"] }
   */
  def doubleJsonFormErrorBody(form: Form[?])(using Translate): JsObject =
    val json = errorsAsJson(form)
    json ++ jsonError(json)

  def doubleJsonFormError(form: Form[?])(using Translate) =
    BadRequest(doubleJsonFormErrorBody(form))

  def badJsonFormError(form: Form[?])(using Translate) =
    BadRequest(errorsAsJson(form))
