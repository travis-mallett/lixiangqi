package lila.study

import scala.concurrent.Await
import org.apache.pekko.actor.ActorSystem
import org.apache.pekko.stream.SystemMaterializer
import reactivemongo.api.AsyncDriver
import chess.format.pgn.{ PgnStr, Tag, Tags }

import lila.core.config.CollName
import lila.db.AsyncColl
import lila.db.dsl.{ *, given }
import lila.tree.Node.{ Comment, Comments, Shapes }
import lila.xiangqi.{ UciPath, Xiangqi, XiangqiAnnotations }

class NativeStudyPersistenceTest extends munit.FunSuite:
  if sys.env.contains("LIXIANGQI_ANALYSIS_TEST_URI") then
    test("targeted Mongo edits preserve branch order, simultaneous annotations, clocks and clones"):
      given Executor = scala.concurrent.ExecutionContext.global
      given system: ActorSystem = ActorSystem("native-study-persistence-test")
      given Scheduler = system.scheduler
      given org.apache.pekko.stream.Materializer = SystemMaterializer(system).materializer
      val driver = new AsyncDriver()
      def waitFor[A](future: Fu[A]): A = Await.result(future, 30.seconds)
      val connection = waitFor(driver.connect(sys.env("LIXIANGQI_ANALYSIS_TEST_URI")))
      val database = waitFor(
        connection.database("native_study_test_" + java.util.UUID.randomUUID().toString.replace("-", ""))
      )
      def coll(name: String) = AsyncColl(CollName(name), () => fuccess(database.collection[Coll](name)))
      val studies = StudyRepo(coll("studies"), coll("chapters"))
      val chapters = ChapterRepo(coll("chapters"), studies)
      val sequencer = StudySequencer(studies, chapters)
      val chapterId = StudyChapterId("chapter1")
      val studyId = StudyId("study001")
      val owner = UserId("owner")
      val contributor = UserId("contributor")
      val reader = UserId("reader")
      val root =
        StudyPgnImport.result(PgnStr("1. i1i2 {[%clk 0:01:00.25]} (1. a1a2) i10i9"), Nil).toOption.get.root
      val chapter = Chapter(
        chapterId,
        studyId,
        StudyChapterName("Native"),
        Chapter.Setup(None, Xiangqi.Side.Red),
        root,
        Tags(List(Tag("Red", "Alice"))),
        1,
        owner,
        createdAt = nowInstant
      )
      val study = Study(
        studyId,
        StudyName("Native"),
        StudyMembers(
          Map(
            owner -> StudyMember(owner, StudyMember.Role.Write),
            contributor -> StudyMember(contributor, StudyMember.Role.Write),
            reader -> StudyMember(reader, StudyMember.Role.Read)
          )
        ),
        chapter.initialPosition,
        owner,
        lila.core.study.Visibility.`private`,
        Settings.init,
        Study.From.Scratch,
        Study.Likes(0),
        createdAt = nowInstant,
        updatedAt = nowInstant
      )
      try
        waitFor(chapters.ensureSchemaValidator())
        waitFor(studies.insert(study))
        waitFor(chapters.insert(chapter))
        assert(study.canContribute(contributor))
        assert(!study.canContribute(reader))
        assert(study.canView(Some(reader)))
        assert(!study.canView(Some(UserId("outsider"))))
        val parent = UciPath("a1a2")
        val reordered = root.children.promoteToMainlineAt(parent).get
        val promoted = chapter.copy(root = root.copy(children = reordered))
        waitFor(chapters.update(promoted))
        assertEquals(
          waitFor(chapters.byId(chapterId)).get.root.children.toList.map(_.id.value),
          List("a1a2", "i1i2")
        )
        val line = StudyPgnImport.result(PgnStr("1. a1a2 a10a9 2. b1c3"), Nil).toOption.get.root
        val branch = line.nodeAt(parent).get.children.first.get
        val extended = promoted.addNode(branch, parent).get
        waitFor(chapters.addSubTree(extended, branch, parent, None))
        val path = UciPath("i1i2/i10i9")
        val comment = Comment(
          Comment.Id.make,
          Comment.sanitize("Literal {braces} and i10"),
          Comment.Author.User(contributor, "Contributor")
        )
        val shapes = Shapes(
          List(
            XiangqiAnnotations.Shape
              .Arrow("green", Xiangqi.Square.fromKey("i10").get, Xiangqi.Square.fromKey("i9").get)
          )
        )
        waitFor(
          Future.sequence(
            List(
              sequencer.sequenceStudyWithChapter(studyId, chapterId): current =>
                chapters.setComments(Comments(List(comment)))(current.chapter, path),
              sequencer.sequenceStudyWithChapter(studyId, chapterId): current =>
                chapters.setShapes(shapes)(current.chapter, path)
            )
          )
        )
        val saved = waitFor(chapters.byId(chapterId)).get
        assertEquals(saved.root.mainlinePath, line.mainlinePath)
        assertEquals(saved.denorm.map(_.position.moves), Some(line.mainlinePath.computeIds))
        val savedNode = saved.root.nodeAt(path).get
        assertEquals(savedNode.comments.value, List(comment))
        assertEquals(savedNode.shapes, shapes)
        assertEquals(saved.root.nodeAt(UciPath("i1i2")).get.clock.get.centis.value, 6025)
        val clone = saved.copy(id = StudyChapterId("chapter2"), order = 2)
        waitFor(chapters.insert(clone))
        assertEquals(waitFor(chapters.byId(clone.id)).get.root, saved.root)
        val reconnected = ChapterRepo(coll("chapters"), studies)
        assertEquals(waitFor(reconnected.byId(chapterId)).get.root, saved.root)

        // Verify Banqi and Jieqi reveal & concealed-capture branches pass strict $jsonSchema validation
        val banqiRoot = StudyPgnImport
          .result(PgnStr("[Variant \"Banqi\"]\n*"), Nil)
          .toOption
          .get
          .root
        val banqiChap = Chapter(
          StudyChapterId("banqi001"),
          studyId,
          StudyChapterName("Banqi Flips"),
          Chapter.Setup(None, Xiangqi.Side.Red),
          banqiRoot,
          chess.format.pgn.Tags.empty,
          3,
          owner,
          createdAt = nowInstant
        )
        waitFor(chapters.insert(banqiChap))
        val flipR = AnaMove(
          Xiangqi.Square.fromKey("a8").get,
          Xiangqi.Square.fromKey("a8").get,
          UciPath.root,
          Some(banqiChap.id),
          reveal = Some("R")
        ).branch(banqiRoot).toOption.get
        val flipP = AnaMove(
          Xiangqi.Square.fromKey("a8").get,
          Xiangqi.Square.fromKey("a8").get,
          UciPath.root,
          Some(banqiChap.id),
          reveal = Some("p")
        ).branch(banqiRoot).toOption.get
        val banqiAfterR = banqiChap.addNode(flipR, UciPath.root).get
        waitFor(chapters.addSubTree(banqiAfterR, flipR, UciPath.root, None))
        val banqiAfterP = banqiAfterR.addNode(flipP, UciPath.root).get
        waitFor(chapters.addSubTree(banqiAfterP, flipP, UciPath.root, None))
        waitFor(studies.setPosition(studyId, Position.Ref(banqiChap.id, UciPath.root) + flipR))
        assertEquals(
          waitFor(chapters.byId(banqiChap.id)).get.root.children.toList.map(_.id.value),
          List("a8a8~R", "a8a8~p")
        )

        val jieqiRoot = StudyPgnImport
          .result(
            PgnStr("[Variant \"Jieqi\"]\n1. a4a5~chariot 1... c7c6~soldier *"),
            Nil
          )
          .toOption
          .get
          .root
        val jieqiChap = Chapter(
          StudyChapterId("jieqi001"),
          studyId,
          StudyChapterName("Jieqi Reveals"),
          Chapter.Setup(None, Xiangqi.Side.Red),
          jieqiRoot,
          chess.format.pgn.Tags.empty,
          4,
          owner,
          createdAt = nowInstant
        )
        waitFor(chapters.insert(jieqiChap))
        val altSoldier = AnaMove(
          Xiangqi.Square.fromKey("a4").get,
          Xiangqi.Square.fromKey("a5").get,
          UciPath.root,
          Some(jieqiChap.id),
          reveal = Some("soldier")
        ).branch(jieqiRoot).toOption.get
        val jieqiWithAlt = jieqiChap.addNode(altSoldier, UciPath.root).get
        waitFor(chapters.addSubTree(jieqiWithAlt, altSoldier, UciPath.root, None))

        val afterPly2 = UciPath("a4a5~chariot/c7c6~soldier")
        val concealedCap = AnaMove(
          Xiangqi.Square.fromKey("b3").get,
          Xiangqi.Square.fromKey("b10").get,
          afterPly2,
          Some(jieqiChap.id),
          reveal = Some("cannon"),
          captureReveal = Some("horse")
        ).branch(jieqiWithAlt.root).toOption.get
        val jieqiWithCap = jieqiWithAlt.addNode(concealedCap, afterPly2).get
        waitFor(chapters.addSubTree(jieqiWithCap, concealedCap, afterPly2, None))
        waitFor(studies.setPosition(studyId, Position.Ref(jieqiChap.id, afterPly2) + concealedCap))
        val loadedJieqi = waitFor(chapters.byId(jieqiChap.id)).get
        assertEquals(
          loadedJieqi.root.children.toList.map(_.id.value),
          List("a4a5~chariot", "a4a5~soldier")
        )
        assertEquals(
          loadedJieqi.root.nodeAt(afterPly2).get.children.toList.map(_.id.value),
          List("b3b10~cannon~horse")
        )
        assertEquals(
          waitFor(studies.byId(studyId)).get.position,
          Position.Ref(jieqiChap.id, UciPath("a4a5~chariot/c7c6~soldier/b3b10~cannon~horse"))
        )

        // A broadcast can be reordered after planning. Other changes must survive a stale reset.
        val slot = chapter.copy(id = StudyChapterId("relay001"), order = 5, root = lila.tree.Root.default)
        waitFor(chapters.insert(slot))
        val planned = waitFor(chapters.orderedByStudyLoadingAllInMemory(studyId)).find(_.id == slot.id).get
        val fen = Xiangqi.startFen.replace(" w ", " b ")
        val replacement = StudyPgnImport
          .result(PgnStr(s"[FEN \"$fen\"]\n\ni10i9 *"), Nil)
          .toOption
          .get
          .root
          .withoutChildren
        assertNotEquals(planned.root.fen, replacement.fen)
        def reset(expected: Chapter) =
          waitFor(
            sequencer.sequenceStudyWithChapter(studyId, expected.id): current =>
              StudyApi.resetRootIfUnchanged(chapters, expected, current.chapter, replacement)
          )
        def persistedSlot = waitFor(chapters.byId(slot.id)).get
        List(
          planned.copy(root = planned.root.copy(comments = Comments(List(comment)), shapes = shapes)),
          planned.copy(root = root),
          planned.copy(ownerId = contributor),
          planned.copy(tags = Tags(List(Tag("Red", "Bob")))),
          planned.copy(relay = Some(Chapter.relayInit))
        ).foreach: changed =>
          waitFor(chapters.update(changed))
          val beforeReset = persistedSlot
          assertEquals(reset(planned), None)
          assertEquals(persistedSlot, beforeReset)
        // The author's annotations can already be present when the broadcast is planned.
        val annotated =
          planned.copy(root = planned.root.copy(comments = Comments(List(comment)), shapes = shapes))
        waitFor(chapters.update(annotated))
        val annotatedPlan = persistedSlot
        assertEquals(annotatedPlan.root.comments, Comments(List(comment)))
        assertEquals(annotatedPlan.root.shapes, shapes)
        val resetResult = reset(annotatedPlan)
        assertEquals(persistedSlot, annotatedPlan)
        assertEquals(resetResult, None)
        waitFor(chapters.update(planned.copy(order = 6)))
        assert(reset(planned).isDefined)
        assertEquals(persistedSlot.root, replacement)
        assertEquals(persistedSlot.order, 6)

        // Ensure strict validator still rejects invalid branch keys
        val invalidWrite = coll("chapters")(
          _.insert.one(
            $doc(
              "_id" -> "invalid1",
              "studyId" -> studyId.value,
              "setup" -> $doc("orientation" -> "red"),
              "root" -> $doc(
                "_" -> $doc("p" -> 0, "f" -> "root", "o" -> List("a4a5~"), "ruleset" -> "jieqi-v1")
              )
            )
          )
        )
        intercept[Exception](waitFor(invalidWrite))
      finally
        waitFor(database.drop())
        waitFor(driver.close())
        waitFor(system.terminate())
