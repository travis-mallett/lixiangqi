package lila.report

import lila.core.LightUser
import lila.core.config.NetDomain
import lila.core.userId.UserName

final class ReportFormTest extends munit.FunSuite:
  private given NetDomain = NetDomain("lixiangqi.com")
  private val subject = LightUser.fallback(UserName("Player"))
  private val forms = new ReportForm(LightUser.Getter(id => fuccess(Option.when(id == subject.id)(subject))))

  private def submit(reason: String) =
    forms
      .create(using MyId("reporter"))
      .bind(
        Map(
          "username" -> subject.name.value,
          "reason" -> reason,
          "text" -> "Please review https://lixiangqi.com/abcdefgh"
        )
      )

  test("manual reports reject system and unknown reasons without changing internal identifiers"):
    List(Reason.Playbans, Reason.AltPrint).foreach: reason =>
      assertEquals(Reason(reason.key), Some(reason))
      assertEquals(submit(reason.key).error("reason").map(_.message), Some("error.required"))
    assert(submit("invalid").error("reason").isDefined)

  test("web and mobile reports retain their allowed reasons"):
    List(
      "cheat",
      "stall",
      "boost",
      "comm",
      "sexism",
      "verbalabuse",
      "violence",
      "harass",
      "selfharm",
      "hate",
      "spam",
      "username",
      "other"
    ).foreach: reason =>
      assertEquals(submit(reason).value.map(_.reason), Some(reason))
  test("an invalid report keeps each submitted message selection"):
    val form = forms
      .create(using MyId("reporter"))
      .bind(
        Map(
          "username" -> subject.name.value,
          "reason" -> "",
          "text" -> "Please review these messages.",
          "msgs[0]" -> "one",
          "msgs[2]" -> "three",
          "other[0]" -> "unrelated"
        )
      )
    assert(form.error("reason").isDefined)
    assertEquals(ui.ReportUi.selectedMsgIds(form), Set("one", "three"))
    assertEquals(ui.ReportUi.selectedMsgIds(forms.create(using MyId("reporter"))), Set.empty[String])
