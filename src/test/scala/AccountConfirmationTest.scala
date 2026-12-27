package lila.app

import play.api.libs.typedmap.TypedMap
import play.api.mvc.{ AnyContent, AnyContentAsFormUrlEncoded, AnyContentAsJson, Headers }
import play.api.mvc.request.{ RemoteConnection, RequestFactory, RequestTarget }
import play.api.libs.json.Json

import lila.web.ui.AccountConfirmation

class AccountConfirmationTest extends munit.FunSuite:
  private val target = UserId("recipient")
  private val viewer = UserId("viewer")
  private val prompt = Map("switchFrom" -> Seq(viewer.value))
  private val path = "/account/email/confirm/example"

  private def request(method: String, body: AnyContent) = RequestFactory.plain.createRequest(
    RemoteConnection("127.0.0.1", true, None),
    method,
    RequestTarget(path, path, prompt),
    "HTTP/1.1",
    Headers("Origin" -> "https://example.org"),
    TypedMap.empty,
    body
  )
  private def form(data: Map[String, Seq[String]]) = request("POST", AnyContentAsFormUrlEncoded(data))

  test("an ordinary form is sufficient for the recipient or a signed-out browser"):
    val post = form(Map.empty)
    assert(AccountConfirmation.accepted(None, target, post))
    assert(AccountConfirmation.accepted(Some(target), target, post))
    assert(!AccountConfirmation.accepted(Some(viewer), target, post))

  test("only an explicit switch from the current login is accepted"):
    val post = form(prompt)
    assert(AccountConfirmation.accepted(Some(viewer), target, post))
    assert(!AccountConfirmation.accepted(Some(UserId("changed")), target, post))
    assert(!AccountConfirmation.accepted(Some(viewer), target, form(Map("token" -> Seq("123456")))))
    assert(
      !AccountConfirmation.accepted(Some(viewer), target, form(Map("switchFrom" -> Seq("viewer", "viewer"))))
    )
    val json = request("POST", AnyContentAsJson(Json.obj("switchFrom" -> viewer.value)))
    assert(!AccountConfirmation.accepted(Some(viewer), target, json))
    assert(
      !AccountConfirmation.accepted(Some(viewer), target, request("GET", AnyContentAsFormUrlEncoded(prompt)))
    )

  test("an initial switch does not submit a code or password, and follow-up forms retain the switch"):
    for field <- List("token", "newPasswd1") do
      assert(!AccountConfirmation.hasField(form(prompt), field))
      val post = form(prompt + (field -> Seq("fixture")))
      assert(AccountConfirmation.hasField(post, field))
      assert(AccountConfirmation.accepted(Some(viewer), target, post))
