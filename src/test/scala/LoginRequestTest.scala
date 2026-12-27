package controllers

import play.api.libs.typedmap.TypedMap
import play.api.mvc.{ Headers, Results }
import play.api.mvc.request.{ RemoteConnection, RequestFactory, RequestTarget }
import scala.concurrent.{ Await, Future }
import scala.concurrent.duration.*

class LoginRequestTest extends munit.FunSuite:
  private def request(userAgent: String) = RequestFactory.plain.createRequestHeader(
    RemoteConnection("192.0.2.1", true, None),
    "POST",
    RequestTarget("/login", "/login", Map.empty),
    "HTTP/1.1",
    Headers("User-Agent" -> userAgent),
    TypedMap.empty
  )

  test("retired clients receive an upgrade response before the password form is processed"):
    List("Lichobile/8.0.0", "Mozilla/5.0 Lichobile/8.0.0").foreach: agent =>
      val result = WebLogin(request(agent)):
        fail("the retired client reached the login form")
      assertEquals(Await.result(result, 5.seconds).header.status, 400)

  test("current clients follow the normal web challenge result"):
    List("Mozilla/5.0", "LiXiangQi-Mobile/0.1", "Xiangqi-Kids/0.1").foreach: agent =>
      val result = WebLogin(request(agent)):
        Future.successful(Results.Unauthorized)
      assertEquals(Await.result(result, 5.seconds).header.status, 401)
