package lila.web
package ui

import play.api.libs.json.Json

import lila.ui.*
import lila.xiangqi.SpecialRulesExamples

import ScalatagsTemplate.{ *, given }

final class LearnUi(helpers: Helpers):
  import helpers.{ *, given }
  private val ancientManuals = List(
    ("zichudonglaiwudishou", "自出洞来无敌手", trans.ancientManuals.ancientManualZichudonglaiwudishouTitle, 35, 7),
    ("yicheng", "奕乘", trans.ancientManuals.ancientManualYichengTitle, 134, 13),
    ("wushimeihuapu", "吴氏梅花谱", trans.ancientManuals.ancientManualWushimeihuapuTitle, 4, 1),
    ("wushuangpinmeihuapu", "无双品梅花谱", trans.ancientManuals.ancientManualWushuangpinmeihuapuTitle, 4, 1),
    ("shilinguangji", "事林广记", trans.ancientManuals.ancientManualShilinguangjiTitle, 2, 1),
    ("shanqingtang", "善庆堂重订梅花变", trans.ancientManuals.ancientManualShanqingtangTitle, 17, 3),
    ("meihuaquan", "梅花泉", trans.ancientManuals.ancientManualMeihuaquanTitle, 50, 3),
    ("meihuapu", "梅花谱", trans.ancientManuals.ancientManualMeihuapuTitle, 31, 6),
    ("meihuabianfa", "梅花变法谱", trans.ancientManuals.ancientManualMeihuabianfaTitle, 12, 1),
    ("juzhongmi", "桔中秘", trans.ancientManuals.ancientManualJuzhongmiTitle, 51, 4),
    ("jinpengshibabian", "金鹏十八变", trans.ancientManuals.ancientManualJinpengshibabianTitle, 51, 4),
    ("fanmeihuapu", "反梅花谱", trans.ancientManuals.ancientManualFanmeihuapuTitle, 8, 1),
    ("chongbentang", "崇本堂梅花谱", trans.ancientManuals.ancientManualChongbentangTitle, 20, 2)
  )

  private def coursePage(
      module: String,
      pageTitle: String,
      graphTitle: String,
      description: String,
      call: play.api.mvc.Call,
      data: Option[play.api.libs.json.JsValue],
      related: Frag,
      catalogs: lila.core.i18n.I18nModule.Selector*
  )(using ctx: Context) =
    Page(pageTitle)
      .js:
        PageModule(
          module,
          Json.obj(
            "data" -> data,
            "basePath" -> langHref(call),
            "pref" -> Json.obj(
              "coords" -> ctx.pref.coords,
              "highlight" -> ctx.pref.highlight,
              "destination" -> ctx.pref.destination
            )
          )
        )
      .css("learn")
      .i18n(_.learn)
      .i18n(catalogs*)
      .graph(
        title = graphTitle,
        description = description,
        url = routeUrl(call)
      )
      .hrefLangs(LangPath(call))
      .flag(_.zoom):
        div(id := "learn-app")(
          main(cls := "box box-pad")(
            h1(graphTitle),
            p(description),
            p(related)
          )
        )

  def apply(data: Option[play.api.libs.json.JsValue])(using Context) =
    coursePage(
      module = "learn",
      pageTitle = trans.web.learnFundamentalsPageTitle.txt(),
      graphTitle = trans.web.learnFundamentalsGraphTitle.txt(),
      description = trans.web.learnLearnTheBoardPiecesRulesNotationTactics.txt(),
      call = routes.Learn.index,
      data = data,
      related = frag(
        a(href := Xiangqipedia.rules)(trans.site.xiangqiEncyclopedia()),
        " · ",
        a(href := langHref(routes.Learn.specialRules))(trans.web.specialRulesXiangqiRepetitionAndDrawRules()),
        " · ",
        a(href := langHref(routes.Notation.home))(trans.notation.notationTrainer()),
        " · ",
        a(href := langHref(routes.OpeningTrainer.home))(trans.openingTrainer.title())
      ),
      _.xiangqiLearn
    )

  def jungle(data: Option[play.api.libs.json.JsValue])(using Context) =
    coursePage(
      module = "learn.jungle",
      pageTitle = s"${trans.jungleLearn.courseTitle.txt()} - ${trans.jungleLearn.courseSubtitle.txt()}",
      graphTitle = trans.jungleLearn.courseTitle.txt(),
      description = trans.jungleLearn.heroDescription.txt(),
      call = routes.Learn.jungle,
      data = data,
      related = frag(
        a(href := langHref(routes.Cms.nativeVariant("jungle")))(trans.site.jungleTitle()),
        " · ",
        a(href := Xiangqipedia.jungle)("Xiangqipedia")
      ),
      _.jungleLearn
    )

  def specialRulesPage(using ctx: Context) =
    val chinese = ctx.lang.language == "zh"
    def text(en: String, zh: String) = if chinese then zh else en
    def renderExample(
        example: SpecialRulesExamples.Example,
        labelEn: String,
        labelZh: String,
        introEn: String,
        introZh: String
    ) =
      div(
        cls := "special-rules__example",
        attr("data-example-id") := example.id,
        tabindex := 0,
        attr("aria-label") := text(
          trans.web.specialRulesExampleAccessibilityLabel.txt(labelEn),
          s"${labelZh}示例。使用前后按钮播放着法。"
        )
      )(
        div(cls := "special-rules__board main-board")(div(cls := "cg-wrap xiangqi9x10")),
        div(cls := "special-rules__playback")(
          div(
            cls := "special-rules__moves",
            attr("aria-label") := text(trans.web.specialRulesExampleMoves.txt(), "示例着法")
          ),
          div(cls := "special-rules__feedback")(
            p(text(introEn, introZh)),
            div(cls := "special-rules__notice"),
            p(cls := "special-rules__status", role := "status")(
              text(trans.web.specialRulesLoadingExample.txt(), "正在加载示例……")
            )
          ),
          div(cls := "special-rules__controls")
        )
      )
    val pageTitle = text(trans.web.specialRulesXiangqiRepetitionAndDrawRules.txt(), "象棋重复局面与和棋规则")
    Page(pageTitle)
      .graph(
        pageTitle,
        text(
          trans.web.specialRulesExploreTheChineseChessRulesFor.txt(),
          "了解象棋长将、长捉、重复局面与自然限着的规则，并通过可回放的实战示例查看裁定。"
        ),
        routeUrl(routes.Learn.specialRules)
      )
      .hrefLangs(lila.ui.LangPath(routes.Learn.specialRules))
      .css("learn")
      .js(
        PageModule(
          "xiangqi.specialRules",
          Json.obj(
            "examples" -> SpecialRulesExamples.all.map(example =>
              Json.obj(
                "id" -> example.id,
                "endpoint" -> routes.Learn.specialRulesExample(example.id, 0).url.dropRight(1)
              )
            ),
            "animationDuration" -> ctx.pref.animationMillis
          )
        )
      )
      .flag(_.zoom):
        main(cls := "page-menu special-rules article-page")(
          st.nav(
            cls := "page-menu__menu subnav",
            attr("aria-label") := text(trans.web.specialRulesSpecialRulesSections.txt(), "特殊规则章节")
          )(
            div(cls := "subnav__inner")(
              a(href := "#overview")(text(trans.web.specialRulesOverview.txt(), "概览")),
              a(href := "#repeated-checks")(text(trans.web.specialRulesRepeatedChecks.txt(), "长将")),
              a(href := "#repeated-chasing")(text(trans.web.specialRulesRepeatedChasing.txt(), "长捉")),
              a(href := "#repeated-positions")(text(trans.web.specialRulesRepeatedPositions.txt(), "局面重复")),
              a(href := "#no-captures")(text(trans.web.specialRulesNoCaptures.txt(), "自然限着")),
              a(href := "#other-draws")(text(trans.web.specialRulesOtherAutomaticDraws.txt(), "其他和棋"))
            )
          ),
          div(cls := "page-menu__content special-rules__main")(
            div(id := "overview", cls := "special-rules__panel special-rules__panel--overview box")(
              h1(text(trans.web.specialRulesSpecialRules.txt(), "特殊规则")),
              p(cls := "special-rules__intro")(
                text(
                  trans.web.specialRulesSpecialRulesPreventAGameFrom.txt(),
                  "特殊规则用于防止棋局因反复长将、长捉或重复局面而无限进行，也为双方都没有实质进展的棋局设置限着。触及规则时，结果可能是判和，也可能是禁止继续的违规着法；具体结果由实战中使用的同一规则系统显示。"
                )
              ),
              p(
                text(
                  trans.web.specialRulesXiangqiIsPlayedUnderSeveralRelated.txt(),
                  "象棋存在几套彼此相关的规则体系。中国国家规则（《中国象棋竞赛规则》）是国内比赛使用的详细规则，目前为2020版。亚洲象棋联合会规则（常称“亚洲规则”）为国际比赛制定。世界象棋联合会的《世界象棋规则》是在亚洲规则第四次修订版基础上制定的后续世界规则，并作了自己的修订；因此，“亚洲规则”和“WXF规则”有关联，但并不是同一份文件的两个名称。"
                )
              ),
              p(
                text(
                  trans.web.specialRulesOnlinePlatformsCommonlyUseAFourth.txt(),
                  "在线平台通常还会采用第四类实际规则：为适应网络对局而对官方规则进行简化或调整的平台规则。本站默认实战棋局采用天天象棋（Tiantian Xiangqi）规则。按该规则，使用一枚将军子最多连续将军六回合，使用两枚将军子最多十二回合，使用三枚或更多将军子最多十八回合；规则还限制重复闲着、重复追捉、无吃子着法以及棋局总步数。自定义棋局若选择“无限制”，则不采用这些限制。请选择左侧章节，查看具体规则和实战规则引擎示例。"
                )
              )
            ),
            st.section(id := "repeated-checks", cls := "special-rules__panel box")(
              h2(text(trans.web.specialRulesRepeatedChecks.txt(), "长将")),
              p(
                text(
                  trans.web.specialRulesASideMayContinueCheckingOnly.txt(),
                  "一方连续将军的次数取决于参与将军的棋子数量：使用一枚将军子最多六回合，使用两枚将军子最多十二回合，使用三枚或更多将军子最多十八回合。达到上限后，下一次违规将军必须变招，不能继续作为合法着法。"
                )
              ),
              h3(text(trans.web.specialRulesRepeatedChecksWithASinglePiece.txt(), "单子长将")),
              p(
                text(
                  trans.web.specialRulesOneCheckingPieceMayGiveUp.txt(),
                  "使用同一枚棋子连续将军，最多允许六回合。第七次继续将军将被禁止。下面的示例展示了这一情况：前六次将军被接受，第七次尝试会显示在着法列表中，但会被实战使用的同一规则引擎拒绝。"
                )
              ),
              renderExample(
                SpecialRulesExamples.singlePiece,
                trans.web.specialRulesSinglePieceRepeatedCheck.txt(),
                "单子长将",
                trans.web.specialRulesFollowRedsChariotSixChecksAre.txt(),
                "观察红车：前六次将军被接受，第七次继续将军被拒绝。"
              ),
              h3(text(trans.web.specialRulesCheckSequenceRestartAndTerminalPriority.txt(), "将军序列重启与终局优先")),
              p(
                text(
                  trans.web.specialRulesAQuietMoveBreaksTheConsecutive.txt(),
                  "闲着会打断连续将军序列，之后可以重新开始将军。吃子示例显示吃子会重置计数。若第七次将军同时将死，因将死优先于变招限制，该着仍被接受；这是本站当前实现的行为，并不宣称与未公开的平台规则完全一致。"
                )
              ),
              renderExample(
                SpecialRulesExamples.singleRestart,
                trans.web.specialRulesCheckSequenceRestart.txt(),
                "将军序列重启",
                trans.web.specialRulesAfterSixChecksRedMakesA.txt(),
                "六次将军后红方走闲着，新的序列随后允许六次将军；第七次新序列将军被拒绝。"
              ),
              renderExample(
                SpecialRulesExamples.singleMate,
                trans.web.specialRulesCheckmateAtTheBoundary.txt(),
                "终局将死边界",
                trans.web.specialRulesRedsCannonIsTheSolePhysical.txt(),
                "红炮是唯一实际将军子；交替移动的红马只改变炮架。普通的第七次将军会被拒绝，但移动另一匹马形成不同的将死局面，因此被接受。本示例记录本站当前策略行为，未核实与腾讯未公开实现的一致性。"
              ),
              renderExample(
                SpecialRulesExamples.checkerCapture,
                trans.web.specialRulesCheckingCaptureRestart.txt(),
                "将军吃子重启",
                trans.web.specialRulesTheCheckingCaptureItselfResetsBoth.txt(),
                "将军吃子本身会把双方强制计数和无吃子计数重置为零；之后六次不吃子的将军被接受，再下一次被拒绝。"
              ),
              renderExample(
                SpecialRulesExamples.defenderCapture,
                trans.web.specialRulesDefenderCaptureRestart.txt(),
                "应将吃子重启",
                trans.web.specialRulesAfterOneEarlierCheckTheChecked.txt(),
                "先有一次将军后，被将方吃子；这次应将吃子会在重新开始将军前重置计数。"
              ),
              h3(text(trans.web.specialRulesRepeatedChecksWithTwoPieces.txt(), "双子长将")),
              p(
                text(
                  trans.web.specialRulesWhenTwoDistinctPhysicalCheckingPieces.txt(),
                  "当两枚不同的实体将军子参与这一序列时，该方最多允许十二回合将军。第十三次继续将军将被禁止。"
                )
              ),
              renderExample(
                SpecialRulesExamples.twoPieces,
                trans.web.specialRulesTwoPieceRepeatedCheck.txt(),
                "双子长将",
                trans.web.specialRulesBothRedHorsesParticipateTheFirst.txt(),
                "两匹红马都参与将军：第一匹马贡献十次，第二匹马贡献两次；最后尝试的 H5+3 是第二匹马的第三次将军，显示这是总计十二次的边界，而不是单子第七次将军限制。"
              ),
              h3(text(trans.web.specialRulesRepeatedChecksWithThreeOrMore.txt(), "三子或更多棋子长将")),
              p(
                text(
                  trans.web.specialRulesWhenThreeOrMoreDifferentChecking.txt(),
                  "当三枚或更多不同的棋子参与将军时，该方最多允许十八回合将军。第十九次继续将军将被禁止。"
                )
              ),
              renderExample(
                SpecialRulesExamples.threePieces,
                trans.web.specialRulesThreePieceRepeatedCheck.txt(),
                "三子长将",
                trans.web.specialRulesRedsChariotHorseAndCannonAll.txt(),
                "红车、红马和红炮都参与将军。注意其他棋子移动后形成的闪炮将军。前十八次将军被接受，第十九次被拒绝。"
              )
            ),
            st.section(id := "repeated-chasing", cls := "special-rules__panel box")(
              h2(text(trans.web.specialRulesRepeatedChasing.txt(), "长捉")),
              p(
                text(
                  trans.web.specialRulesASideMayRepeatedlyThreatenTo.txt(),
                  "一方连续追捉对方同一枚棋子，最多允许六回合；即使由多枚棋子参与追捉，也按同一目标计算。第七次继续追捉必须变招。吃子后，强制变招的连续计数重新开始。"
                )
              ),
              h3(text(trans.web.specialRulesAlternatingChecksAndChases.txt(), "将捉交替")),
              p(
                text(
                  trans.web.specialRulesIfOneSideAlternatesCheckingAnd.txt(),
                  "如果一方交替进行将军和追捉，只有一枚棋子参与时最多允许十二回合，多枚棋子参与时最多允许十八回合。达到上限后，继续该强制序列的下一着必须变招。"
                )
              ),
              renderExample(
                SpecialRulesExamples.alternatingSingle,
                trans.web.specialRulesSinglePieceAlternatingSequence.txt(),
                "单子将捉交替",
                trans.web.specialRulesOnePhysicalPieceAlternatesCheckingAnd.txt(),
                "同一枚棋子交替将军和追捉；第十二个强制着被接受，下一次继续被拒绝。"
              ),
              renderExample(
                SpecialRulesExamples.alternatingMultiple,
                trans.web.specialRulesMultiplePieceAlternatingSequence.txt(),
                "多子将捉交替",
                trans.web.specialRulesTwoPhysicalPiecesAlternateCheckingAnd.txt(),
                "两枚实体棋子交替将军和追捉；可以观察十八个强制着的边界。"
              ),
              renderExample(
                SpecialRulesExamples.alternatingRestart,
                trans.web.specialRulesAlternatingSequenceRestart.txt(),
                "将捉交替重启",
                trans.web.specialRulesAfterTwelveOldAlternatingForcingMoves.txt(),
                "十二个旧的将捉交替强制着后，闲着会重置序列。随后从追捉开始重新走十二个强制着；第十三个新强制着被拒绝。"
              ),
              h3(text(trans.web.specialRulesRestartingAChase.txt(), "追捉重启")),
              renderExample(
                SpecialRulesExamples.chase,
                trans.web.specialRulesRepeatedChase.txt(),
                "连续追捉",
                trans.web.specialRulesTheSameTargetIsChasedSix.txt(),
                "同一目标被追捉六次；第七次继续追捉被拒绝。"
              ),
              renderExample(
                SpecialRulesExamples.chaseRestart,
                trans.web.specialRulesChaseSequenceRestart.txt(),
                "追捉序列重启",
                trans.web.specialRulesAQuietMoveBreaksTheFirst.txt(),
                "闲着会打断第一段追捉序列。随后同一目标被重新追捉六次，第七次追捉被拒绝。"
              )
            ),
            st.section(id := "repeated-positions", cls := "special-rules__panel box")(
              h2(text(trans.web.specialRulesRepeatedPositions.txt(), "局面重复")),
              p(
                text(
                  trans.web.specialRulesAPositionIsAutomaticallyDrawnWhen.txt(),
                  "轮到同一方走棋的同一闲着局面重复五次时，自动判和。用于计算的连续序列中不得有将军、追捉，也不得有应将或应捉的着法。将军和追捉分别按各自的上限处理。"
                )
              ),
              renderExample(
                SpecialRulesExamples.quietRepetition,
                trans.web.specialRulesQuietPositionRepetition.txt(),
                "闲着局面重复",
                trans.web.specialRulesFiveOccurrencesOfTheSameQuiet.txt(),
                "同一闲着局面出现五次后自动判和；将军、追捉及其应对着不计入该序列。"
              )
            ),
            st.section(id := "no-captures", cls := "special-rules__panel box")(
              h2(text(trans.web.specialRulesNoCaptures.txt(), "自然限着")),
              p(
                text(
                  trans.web.specialRulesAfter120CountedIndividualMovesWithout.txt(),
                  "连续120个计数半回合（双方各走60回合）未吃子时，自动判和。双方各自前十次不吃子的将军可以计入该限着数；超过十次的将军不再推进计数。吃子后，限着数和强制变招的连续计数都会重新开始。若最后一着将死或困毙，不按此限着判和。"
                )
              ),
              renderExample(
                SpecialRulesExamples.naturalLimit,
                trans.web.specialRulesNaturalMoveLimit.txt(),
                "无吃子限着",
                trans.web.specialRulesTheFullPriorHistoryIsShown.txt(),
                "从计数为零开始显示完整历史。累计一百二十个计数闲着半回合后判和；互质路线避免提前形成五次局面重复。"
              ),
              renderExample(
                SpecialRulesExamples.totalLimit,
                trans.web.specialRulesTotalMoveLimit.txt(),
                "总着数限着",
                trans.web.specialRulesTheFullHistoryIncludesCapturesAt.txt(),
                "完整历史包含标记的吃子重置点。吃子会重置无吃子计数，但不会重置总已走半回合数；第400个半回合因总着数限着判和。"
              )
            ),
            st.section(id := "other-draws", cls := "special-rules__panel box")(
              h2(text(trans.web.specialRulesOtherAutomaticDraws.txt(), "其他和棋")),
              p(
                text(
                  trans.web.specialRulesTheGameIsAlsoDrawnWhen.txt(),
                  "出现以下情况时也自动判和：双方都没有进攻子力（车、马、炮或兵）；总步数达到400个半回合（双方各走200回合）；双方各自连续将军六回合；或双方各自连续追捉同一枚对方棋子六回合。将死和困毙优先于限着和棋；在象棋中，困毙判胜。"
                )
              ),
              renderExample(
                SpecialRulesExamples.materialDraw,
                trans.web.specialRulesLastAttackerCaptured.txt(),
                "最后进攻子被吃",
                trans.web.specialRulesRedStartsInCheckAndCaptures.txt(),
                "红方在被将军时开始，并吃掉黑方最后一枚进攻兵。一步之后即可看到无进攻子力和棋。"
              ),
              renderExample(
                SpecialRulesExamples.mutualChase,
                trans.web.specialRulesMutualChaseBoundary.txt(),
                "双方长捉边界",
                trans.web.specialRulesBothSidesChaseTheSamePhysical.txt(),
                "双方在没有将军或吃子的情况下，分别追捉同一枚对方实体棋子。双方各追捉五次后仍继续；双方各六次时判双方长捉和棋。"
              ),
              renderExample(
                SpecialRulesExamples.mutualCheck,
                trans.web.specialRulesMutualCheckBoundary.txt(),
                "双方长将边界",
                trans.web.specialRulesEachSideGivesSixLegalChecks.txt(),
                "双方均在不吃子的情况下合法将军六次。双方各第五次将军后仍继续；双方各第六次将军时判双方长将和棋，低于任一方单独十二次的上限。"
              )
            )
          )
        )

  def ancientManualsPage(using ctx: Context) =
    val chinese = ctx.lang.language == "zh"
    val pageTitle = if chinese then "古谱" else trans.web.ancientManualsAncientManuals.txt()
    val browserTitle = if chinese then "中国象棋古谱" else trans.web.ancientManualsClassicalXiangqiManuals.txt()
    Page(browserTitle)
      .i18n(_.ancientManuals)
      .js:
        PageModule(
          "xiangqi.manuals",
          Json.obj(
            "language" -> ctx.lang.code,
            "analysisUrl" -> langHref(routes.UserAnalysis.index)
          )
        )
      .css("learn")
      .graph(
        title = browserTitle,
        description = (if chinese then "按章节研究中国象棋古谱，浏览经典棋局与评注。"
                       else trans.web.ancientManualsStudyClassicalChineseChessManualsBy.txt()),
        url = routeUrl(routes.Learn.ancientManuals)
      )
      .hrefLangs(lila.ui.LangPath(routes.Learn.ancientManuals))
      .flag(_.zoom):
        main(cls := "ancient-manuals box")(
          header(cls := "ancient-manuals__hero")(
            p(cls := "ancient-manuals__eyebrow")(
              if chinese then "中国象棋古典文库" else trans.web.ancientManualsTheClassicalXiangqiLibrary.txt()
            ),
            h1(pageTitle),
            p(cls := "ancient-manuals__introduction")(
              if chinese then "古谱保存了历代棋手学习象棋所依循的战略思想、经典阵法与评注对局。它们的分析早于现代引擎和当代开局理论，却仍是理解象棋战术语言、古典原则与历史传承的重要途径。"
              else trans.web.ancientManualsAncientManualsPreserveTheStrategicIdeas.txt()
            ),
            p(
              cls := "ancient-manuals__status",
              if chinese then "13 部古谱 · 419 局" else trans.web.ancientManuals13Manuals419Games.txt()
            ),
            p(
              trans.site.xiangqiEncyclopedia(),
              " · ",
              a(href := Xiangqipedia.secretsInsideTheOrange)(
                trans.ancientManuals.ancientManualJuzhongmiTitle()
              ),
              " · ",
              a(href := Xiangqipedia.plumBlossomManual)(trans.ancientManuals.ancientManualMeihuapuTitle())
            )
          ),
          st.section(
            cls := "ancient-manuals__library",
            attr("aria-labelledby") := "ancient-manuals-library-title"
          )(
            div(cls := "ancient-manuals__section-heading")(
              div(
                h2(id := "ancient-manuals-library-title")(
                  if chinese then "典籍目录" else trans.web.ancientManualsTheCollection.txt()
                ),
                p(
                  if chinese then "选择一部古谱，浏览其章节与棋局。"
                  else trans.web.ancientManualsChooseAManualToExploreIts.txt()
                )
              )
            ),
            div(
              id := "ancient-manuals-list",
              cls := "ancient-manuals__grid",
              attr("aria-label") := (if chinese then "古谱目录" else trans.web.ancientManualsListLabel.txt())
            )(
              ancientManuals.map: (slug, nativeTitle, englishTitle, gameCount, chapterCount) =>
                button(
                  cls := "ancient-manual-card",
                  tpe := "button",
                  attr("data-manual-slug") := slug,
                  attr("aria-expanded") := "false",
                  attr("aria-controls") := "ancient-manual-detail"
                )(
                  span(cls := "ancient-manual-card__cover")(
                    img(
                      src := staticAssetUrl(s"images/learn/ancient-manuals/$slug.png"),
                      alt := "",
                      attr("aria-hidden") := "true"
                    )
                  ),
                  span(cls := "ancient-manual-card__copy")(
                    strong(cls := "ancient-manual-card__title")(
                      if chinese then nativeTitle else englishTitle.txt()
                    ),
                    span(cls := "ancient-manual-card__meta")(
                      if chinese then s"$gameCount 局 · $chapterCount 章"
                      else
                        trans.web.ancientManualsCardCounts.txt(
                          trans.web.ancientManualsGameCount.pluralSameTxt(gameCount),
                          trans.web.ancientManualsChapterCount.pluralSameTxt(chapterCount)
                        )
                    )
                  )
                )
            )
          ),
          st.section(
            id := "ancient-manual-detail",
            cls := "ancient-manual-detail",
            attr("aria-live") := "polite",
            attr("hidden") := true
          )
        )
  def xiangqiRankingsPage(levels: Vector[(String, Int)])(using Context) =
    val forumUrl =
      "https://chesshomeh5.qqchess.qq.com/#/sub_package/community/info/topic_detail/index?id=1671904&uHotType=1"
    val videoUrl = "https://www.youtube.com/watch?v=4CfsnZQAj8k"
    val previewImage = staticAssetUrl("images/learn/rankings/tiantian-rankings-preview.webp")
    val fullImage = staticAssetUrl("images/learn/rankings/tiantian-rankings-full.png")
    Page(trans.web.learnXiangqiRanksAndRatings.txt())
      .css("learn")
      .graph(
        title = trans.web.learnXiangqiRanksAndRatings.txt(),
        description = trans.web.learnHowXiangqiRankTitlesRelateToRating.txt(),
        url = routeUrl(routes.Learn.xiangqiRankings)
      )
      .hrefLangs(LangPath(routes.Learn.xiangqiRankings)):
        main(cls := "article-page xiangqi-rankings box box-pad")(
          header(id := "overview", cls := "xiangqi-rankings__header")(
            h1(trans.web.learnRankingSystem.txt()),
            p(
              trans.web.learnMajorChineseLanguageXiangqiAppsIncludingTiantian.txt()
            ),
            p(
              trans.web.learnThisPageExplainsTheDifferenceBetweenRating.txt()
            )
          ),
          st.nav(cls := "xiangqi-rankings__nav", attr("aria-label") := trans.web.learnOnThisPage.txt())(
            a(cls := "active", href := "#overview")(trans.web.learnRankingOverview.txt()),
            a(href := "#ratings")(trans.web.learnRankingRatings.txt()),
            a(href := "#rank-ladder")(trans.web.learnRankingRankLadder.txt()),
            a(href := "#rank-table")(trans.web.learnRankingTable.txt())
          ),
          st.aside(cls := "xiangqi-rankings__summary")(
            span(cls := "xiangqi-rankings__summary-icon", attr("aria-hidden") := "true")("i"),
            div(
              h2(trans.web.learnQuickSummary.txt()),
              ul(
                li(trans.web.learnRatingIsTheNumberThatChangesAfter.txt()),
                li(trans.web.learnRankIsTheTitleAttachedToA.txt()),
                li(trans.web.learnCrossingAThresholdChangesTheTitle.txt())
              )
            )
          ),
          st.section(id := "ratings")(
            h2(trans.web.learnRatingPointsAndRankTitles.txt()),
            dl(cls := "xiangqi-rankings__concepts")(
              div(
                dt(trans.web.learnRating.txt()),
                dd(trans.web.learnTheNumberThatChangesAfterEachRanked.txt())
              ),
              div(
                dt(trans.web.learnRank.txt()),
                dd(trans.web.learnTheTitleAttachedToARatingRange.txt())
              )
            ),
            h3(trans.web.learnHowRatingsChange.txt()),
            p(trans.web.learnLixiangqiUsesASimpleZeroSumCalculation.txt()),
            ul(cls := "xiangqi-rankings__scoring")(
              li(trans.web.learnSameRankTheWinnerGains10Points.txt()),
              li(trans.web.learnAdjacentRanksLowerRankedPlayerWins15.txt()),
              li(trans.web.learnAdjacentRanksHigherRankedPlayerWins5.txt()),
              li(trans.web.learnDrawNoRatingChange.txt())
            ),
            p(
              trans.web.learnRankedMatchmakingPermitsPlayersInTheSame.txt()
            ),
            h3(id := "rank-ladder")(trans.web.learnTheRankLadder.txt()),
            p(
              trans.web.learnTiantianXiangqiDividesItsRanksIntoThree.txt()
            ),
            p(trans.web.learnMinimumRatingForEachLixiangqiRankTitle.txt()),
            ul(id := "rank-table", cls := "xiangqi-rankings__rank-groups")(
              List(
                ("学", trans.web.learnRankingStudentRank.txt(), trans.web.learnRankingStudentRange.txt()),
                ("业", trans.web.learnRankingAmateurRank.txt(), trans.web.learnRankingAmateurRange.txt()),
                (
                  "专",
                  trans.web.learnRankingProfessionalRank.txt(),
                  trans.web.learnRankingProfessionalRange.txt()
                )
              ).map: (symbol, title, range) =>
                li(
                  div(cls := "xiangqi-rankings__rank-header")(
                    span(cls := "xiangqi-rankings__rank-symbol", lang := "zh")(symbol),
                    span(strong(title), small(range))
                  ),
                  table(cls := "xiangqi-rankings__table", attr("aria-label") := title)(
                    thead(
                      tr(
                        th(attr("scope") := "col")(trans.web.learnRank.txt()),
                        th(cls := "xiangqi-rankings__rating-column", attr("scope") := "col")(
                          trans.web.learnRating.txt()
                        )
                      )
                    ),
                    tbody(
                      levels
                        .filter(_._1.startsWith(symbol))
                        .map: (rank, rating) =>
                          tr(
                            td(rank),
                            td(cls := "xiangqi-rankings__rating-column")(rating)
                          )
                    )
                  )
                )
            )
          ),
          st.section(
            h2(trans.web.learnWhatDoTheRanksMean.txt()),
            p(
              trans.web.learnThereIsNoFormalRealWorldDefinition.txt()
            ),
            p(
              trans.web.learnRankDiscussion(
                a(href := forumUrl, target := "_blank", rel := "noopener")(
                  trans.web.learnOriginalTiantianPost.txt()
                )
              )
            ),
            ul(cls := "xiangqi-rankings__meaning-list")(
              li(trans.web.learnRankMeaning(strong("业1"), trans.web.learnRankMeaningEntering.txt())),
              li(trans.web.learnRankMeaning(strong("业7"), trans.web.learnRankMeaningCasual.txt())),
              li(
                trans.web.learnRankMeaning(strong("业8-1 / 业8-2"), trans.web.learnRankMeaningTournament.txt())
              ),
              li(trans.web.learnRankMeaning(strong("专1-2"), trans.web.learnRankMeaningProvincial.txt())),
              li(trans.web.learnRankMeaning(strong("专2-1"), trans.web.learnRankMeaningElite.txt()))
            ),
            p(cls := "xiangqi-rankings__note")(
              trans.web.learnSomeRespondentsConsideredTheComparisonBroadlyAccurate.txt()
            ),
            figure(cls := "xiangqi-rankings__figure")(
              a(
                href := fullImage,
                target := "_blank",
                rel := "noopener",
                title := trans.web.learnViewTheFullResolutionRankingInfographic.txt()
              )(
                img(
                  src := previewImage,
                  attr("width") := 1280,
                  attr("height") := 714,
                  attr("loading") := "lazy",
                  alt := trans.web.learnInfographicOfferingAnUnofficialComparisonBetweenTiantian.txt()
                )
              ),
              figcaption(
                trans.web.learnRankingFigureCaption.txt()
              )
            )
          ),
          st.section(
            h2(trans.web.learnHowDoXiangqiRanksCompareWithWestern.txt()),
            p(
              trans.web.learnNoDirectFormalConversionIsPossibleElo.txt()
            ),
            p(
              trans.web.learnRankComparison(
                a(href := videoUrl, target := "_blank", rel := "noopener")(
                  trans.web.learnTiantianXiangqiRankingsExplained.txt()
                )
              )
            )
          )
        )
