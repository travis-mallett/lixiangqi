import com.typesafe.sbt.packager.Keys.{ bashScriptExtraDefines, scriptClasspath }
import play.sbt.routes.RoutesKeys

import BuildSettings.*
import Dependencies.*
import org.scalajs.linker.interface.ModuleKind

lazy val threeKingdomsBrowser = taskKey[Unit]("Build the shared Three Kingdoms browser rules")

lazy val threeKingdomsCore = Project("threeKingdomsCore", file("modules/threeKingdomsCore"))
  .settings(buildSettings, srcMain)
  .settings(libraryDependencies += munit)

lazy val threeKingdomsJs = Project("threeKingdomsJs", file("modules/threeKingdomsJs"))
  .enablePlugins(ScalaJSPlugin)
  .settings(
    scalaVersion := globalScalaVersion,
    Compile / scalaSource := baseDirectory.value / "src" / "main",
    Compile / unmanagedSourceDirectories += (LocalRootProject / baseDirectory).value / "modules/threeKingdomsCore/src/main",
    scalaJSLinkerConfig ~= (_.withModuleKind(ModuleKind.ESModule)),
    Compile / fullLinkJS / scalaJSLinkerConfig ~= (_.withSourceMap(false)),
    threeKingdomsBrowser := {
      (Compile / fullLinkJS).value
      val linked = (Compile / fullLinkJSOutput).value
      val rootDirectory = (LocalRootProject / baseDirectory).value
      Def.uncached {
        val destination = rootDirectory / "public/three-kingdoms-engine"
        IO.createDirectory(destination)
        IO.delete((destination ** "*.map").get())
        IO.copyDirectory(linked, destination, overwrite = true)
        val sources = Seq("threeKingdomsCore", "threeKingdomsJs")
          .flatMap { name =>
            ((rootDirectory / "modules" / name / "src" / "main") ** "*.scala").get()
          }
          .sortBy(_.getPath)
        def digest(bytes: Array[Byte]) = java.security.MessageDigest
          .getInstance("SHA-256")
          .digest(bytes)
          .map(b => f"${b & 0xff}%02x")
          .mkString
        val entries = sources
          .map { source =>
            val path = IO.relativize(rootDirectory, source).get.replace('\\', '/')
            val hash =
              digest(IO.read(source).replace("\r\n", "\n").getBytes(java.nio.charset.StandardCharsets.UTF_8))
            s"\"$path\":\"$hash\""
          }
          .mkString(",")
        IO.write(
          destination / "manifest.json",
          s"{\"version\":1,\"sources\":{$entries},\"javascript\":\"${digest(IO.readBytes(destination / "main.js"))}\"}\n"
        )
      }
    }
  )

// sbt 2.0 lints "unused" keys on load. native-packager defines Debian/Rpm/Linux/Universal
// packaging keys that lila legitimately doesn't use (we only run `stage`), and RoutesCompiler
// defines playGenerateReverseRouter (we only read it in Compile scope). Silence that lint noise
// rather than wiring up packaging we don't ship.
Global / lintUnusedKeysOnLoad := false

lazy val root = Project("lila", file("."))
  .enablePlugins(JavaServerAppPackaging, RoutesCompiler)
  .dependsOn(api)
  .aggregate(api, threeKingdomsCore, threeKingdomsJs)
  .settings(buildSettings)
  .settings(
    // These configure the root "lila" app specifically (flat app/ + conf/ layout, native-packager
    // output). Under sbt 2.0 bare top-level settings propagate to every aggregated module, which
    // breaks (modules lack JavaServerAppPackaging; the `target` override clashes with sbt 2.0 task
    // caching). Scope them to the root project where they belong.
    scriptClasspath := Seq("*"),
    Compile / mainClass := Some("lila.app.Lila"),
    // Adds the Play application directory to the command line args passed to Play
    bashScriptExtraDefines += "addJava \"-Duser.dir=$(realpath \"$(cd \"${app_home}/..\"; pwd -P)\"  $(is_cygwin && echo \"fix\"))\"\n",
    Universal / sourceDirectory := baseDirectory.value / "dist",
    // Keep the curriculum outside the JAR so SQLite can seek directly to a step.
    Universal / mappings += {
      val course = baseDirectory.value / "modules/puzzle/curriculum/PuzzleMap.sqlite3"
      fileConverter.value.toVirtualFile(course.toPath) -> "puzzle-map/PuzzleMap.sqlite3"
    },
    Compile / resourceDirectory := baseDirectory.value / "conf",
    Compile / RoutesKeys.routes / sources ++= {
      val dirs = (Compile / unmanagedResourceDirectories).value
      (dirs * "routes").get() ++ (dirs * "*.routes").get()
    },
    Compile / RoutesKeys.generateReverseRouter := false,
    Compile / RoutesKeys.generateForwardRouter := true,
    Compile / sourceDirectory := baseDirectory.value / "app",
    Compile / scalaSource := baseDirectory.value / "app",
    // Keep the native-packager stage output at target/universal/stage â€” lila CI tars that exact
    // path (.github/workflows/server.yml). Scope this to Universal/target rather than overriding the
    // whole project `target`: stagingDirectory = Universal/target / "stage", and the default
    // Universal/target = <project target> / "universal". Overriding only Universal/target leaves the
    // project target at sbt 2.0's default, so crossTarget stays target/out/jvm/scala-3.8.4/lila and
    // zinc's inc_compile_3.zip stays inside the cache root â€” no "Cannot cache" warning.
    Universal / target := baseDirectory.value / "target" / "universal"
  )

organization := "org.lichess"
Compile / run / fork := true
javaOptions ++= Seq("-Xms64m", "-Xmx512m", "-Dlogger.file=conf/logger.dev.xml")
javaOptions ++= {
  if (sys.props("java.specification.version").toInt > 21)
    Seq("--enable-native-access=ALL-UNNAMED")
  else
    Seq.empty
}
ThisBuild / scalacOptions ++= Seq("-unchecked", "-deprecation")
ThisBuild / usePipelining := false
// the following settings come from the PlayScala plugin, which I removed
// shellPrompt := PlayCommands.playPrompt
ivyLoggingLevel := UpdateLogging.DownloadOnly

// format: off
root / libraryDependencies ++= pekko.bundle ++ playWs.bundle ++ macwire.bundle ++ scalalib.bundle ++ chess.bundle ++ Seq(
  play.json, play.logback, compression, hasher,
  reactivemongo.driver, /* reactivemongo.kamon, */ maxmind, scalatags,
  kamon.core, kamon.influxdb, kamon.metrics,
  scaffeine, caffeine, lettuce, uaparser, catsMtl
) ++ Option.unless(isWindows)(Seq(nettyTransport, reactivemongo.shaded)).getOrElse(Seq.empty) ++ tests.bundle

// influences the compilation order
// matches https://github.com/ornicar/lila-dep-graphs
lazy val modules = Seq(
  // level 1
  xiangqi, core, coreI18n, threeKingdoms,
  // level 2
  common, ui, mon, tree, markdown,
  // level 3
  db, room,
  // level 4
  memo, rating,
  // level 5
  game, gathering, study, user, puzzle, analyse,
  report, pref, chat, playban, lobby, mailer, oauth, search,
  // level 6
  insight, evaluation, storm,
  // level 7
  // everything else is free from deps; do the big ones first
  relay, tutor, security, tournament, plan, round,
  swiss, insight, fishnet, mod, challenge, web,
  team, forum, streamer, simul, activity, msg, ublog,
  notifyModule, clas, perfStat, timeline,
  setup, video, playerDirectory, title, push,
  // and then the smaller ones
  pool, lobby, relation, tv, notation, openingTrainer, traffic, feed, history, recap,
  shutup, appeal, irc, explorer, learn, event, coach,
  evalCache, irwin, bot, racer, cms, i18n,
  socket, bookmark, studySearch, gameSearch, forumSearch, irc
)

lazy val moduleRefs = modules map projectToRef
lazy val moduleCPDeps = moduleRefs map { sbt.ClasspathDependency(_, None) }

lazy val core = module("core",
  Seq(xiangqi),
  Seq(catsMtl, scalatags, galimatias) ++ scalalib.bundle ++ reactivemongo.bundle ++ tests.bundle
)

lazy val traffic = module("traffic",
  Seq(db, memo, pref, user, security),
  Seq(dataSketches) ++ tests.bundle
)

lazy val coreI18n = module("coreI18n",
  Seq(),
  Seq(scalatags) ++ scalalib.bundle
)

lazy val xiangqi = module("xiangqi",
  Seq(threeKingdomsCore),
  Seq(chess.playJson) ++ tests.bundle
)

lazy val mon = module("mon",
  Seq(core),
  Seq(kamon.core, kamon.influxdb)
)

lazy val common = module("common",
  Seq(core),
  Seq(kamon.core, scaffeine, apacheText, chess.playJson) ++ tests.bundle
)

lazy val markdown = module("markdown",
  Seq(core),
  flexmark.bundle
)

lazy val db = module("db",
  Seq(common),
  Seq(hasher) ++ macwire.bundle ++ tests.bundle
)

lazy val memo = module("memo",
  Seq(db, mon, markdown),
  Seq(scaffeine, bloomFilter) ++ playWs.bundle ++ tests.bundle
)

lazy val i18n = module("i18n",
  Seq(common, coreI18n),
  tests.bundle
).settings(
  Compile / resourceGenerators += Def.task {
    I18n.serialize(
      sourceDir = new File("translation/source"),
      destDir = new File("translation/dest"),
      outputDir = (Compile / resourceManaged).value
    )
  }.taskValue
)

lazy val rating = module("rating",
  Seq(db, ui, mon),
  tests.bundle ++ Seq(apacheMath)
).dependsOn(common % "test->test")

lazy val cms = module("cms",
  Seq(memo, ui),
  Seq()
)

lazy val puzzle = module("puzzle",
  Seq(tree, memo, rating),
  tests.bundle :+ ("org.xerial" % "sqlite-jdbc" % "3.49.1.0")
)

lazy val storm = module("storm",
  Seq(puzzle),
  Seq()
)

lazy val racer = module("racer",
  Seq(storm, room),
  Seq()
)

lazy val video = module("video",
  Seq(memo, ui),
  macwire.bundle ++ tests.bundle
)

lazy val coach = module("coach",
  Seq(memo, rating),
  Seq()
)

lazy val streamer = module("streamer",
  Seq(ui, memo),
  Seq()
)

lazy val notation = module("notation",
  Seq(db, ui),
  macwire.bundle
)

lazy val openingTrainer = module("openingTrainer",
  Seq(memo, xiangqi, coreI18n),
  tests.bundle
)

lazy val feed = module("feed",
  Seq(memo, ui),
  Seq()
)

lazy val ublog = module("ublog",
  Seq(search, report),
  Seq(bloomFilter) ++ tests.bundle
)

lazy val evaluation = module("evaluation",
  Seq(analyse, game),
  tests.bundle
)

lazy val perfStat = module("perfStat",
  Seq(memo, rating),
  Seq()
)

lazy val history = module("history",
  Seq(rating, memo),
  Seq()
)

lazy val search = module("search",
  Seq(memo),
  Seq(playWs.ahc, lilaSearch)
)

lazy val chat = module("chat",
  Seq(memo, ui),
  tests.bundle
)

lazy val room = module("room",
  Seq(common),
  Seq(lettuce)
)

lazy val timeline = module("timeline",
  Seq(memo, ui),
  Seq()
)

lazy val event = module("event",
  Seq(memo, ui),
  Seq()
)

lazy val mod = module("mod",
  Seq(evaluation, report, chat, user),
  Seq()
)

lazy val user = module("user",
  Seq(rating, memo),
  Seq(hasher) ++ tests.bundle ++ playWs.bundle
)

lazy val game = module("game",
  Seq(tree, rating, memo),
  Seq(compression) ++ tests.bundle ++ Seq(scalacheck, munitCheck, chess.testKit)
)

lazy val gameSearch = module("gameSearch",
  Seq(game, ui),
  tests.bundle
)

 // good dep to game
lazy val tv = module("tv",
  Seq(game, threeKingdoms),
  Seq(hasher) ++ tests.bundle
)

lazy val bot = module("bot",
  Seq(chat, game),
  Seq()
)

lazy val analyse = module("analyse",
  Seq(tree, memo, ui, game),
  tests.bundle
).dependsOn(coreI18n % "test->test")

lazy val round = module("round",
  Seq(room, game, user, playban, pref, chat),
  Seq(hasher, kamon.core, lettuce) ++ tests.bundle
)

lazy val pool = module("pool",
  Seq(rating),
  tests.bundle
)

lazy val activity = module("activity",
  Seq(puzzle, threeKingdoms),
  Seq()
)

lazy val lobby = module("lobby",
  Seq(memo, rating),
  Seq(lettuce) ++ tests.bundle
)

lazy val setup = module("setup",
  Seq(lobby),
  tests.bundle
)

lazy val insight = module("insight",
  Seq(analyse, game),
  Seq()
)

lazy val tutor = module("tutor",
  Seq(insight),
  tests.bundle
)

lazy val gathering = module("gathering",
  Seq(rating),
  tests.bundle
)

lazy val tournament = module("tournament",
  Seq(gathering, room, memo, threeKingdoms),
  Seq(lettuce) ++ tests.bundle
).dependsOn(coreI18n % "test->test")

lazy val swiss = module("swiss",
  Seq(gathering, room, memo),
  Seq(lettuce) ++ tests.bundle
)

lazy val simul = module("simul",
  Seq(gathering, room, memo),
  Seq(lettuce)
)

lazy val fishnet = module("fishnet",
  Seq(analyse),
  Seq(lettuce) ++ tests.bundle
)

lazy val irwin = module("irwin",
  Seq(analyse, game, report),
  Seq()
)

lazy val oauth = module("oauth",
  Seq(memo, ui),
  Seq()
)

lazy val security = module("security",
  Seq(oauth, user, mailer),
  Seq(maxmind, hasher, uaparser, googleOAuth) ++ tests.bundle
)

lazy val shutup = module("shutup",
  Seq(db, mon),
  tests.bundle
)

lazy val challenge = module("challenge",
  Seq(game, room, oauth),
  Seq(lettuce, catsMtl) ++ tests.bundle
)

lazy val playerDirectory = module("playerDirectory",
  Seq(memo, ui, xiangqi),
  tests.bundle
)

lazy val title = module("title",
  Seq(memo, ui),
  Seq(webpReader, imageMetadata) ++ tests.bundle
)

lazy val study = module("study",
  Seq(tree, memo, room, ui),
  Seq(lettuce) ++ tests.bundle ++ Seq(scalacheck, munitCheck, chess.testKit)
).dependsOn(common % "test->test")

lazy val relay = module("relay",
  Seq(study, game),
  Seq(chess.tiebreak) ++ tests.bundle
).dependsOn(coreI18n % "test->test")

lazy val studySearch = module("studySearch",
  Seq(study),
  Seq()
)

lazy val learn = module("learn",
  Seq(db),
  Seq()
)

lazy val evalCache = module("evalCache",
  Seq(tree, memo),
  Seq()
)

lazy val playban = module("playban",
  Seq(memo),
  tests.bundle
)

lazy val push = module("push",
  Seq(db, mon, coreI18n),
  playWs.bundle ++ Seq(googleOAuth) ++ tests.bundle
)

lazy val mailer = module("mailer",
  Seq(memo, ui, i18n % "test->compile"),
  Seq(hasher, play.mailer) ++ tests.bundle
)

lazy val plan = module("plan",
  Seq(memo, ui),
  tests.bundle
)

lazy val relation = module("relation",
  Seq(memo, ui),
  Seq()
)

lazy val pref = module("pref",
  Seq(memo, ui),
  tests.bundle
).settings(
  Compile / resourceGenerators += Def.task {
    val source = (LocalRootProject / baseDirectory).value / "ui" / "board" / "src" / "catalog.json"
    val dest = (Compile / resourceManaged).value / "board-catalog.json"
    IO.copyFile(source, dest)
    Seq(dest)
  }.taskValue
)

lazy val msg = module("msg",
  Seq(coreI18n, memo),
  tests.bundle ++ Seq(jsoup, "org.apache.httpcomponents" % "httpclient" % "4.5.14")
)

lazy val forum = module("forum",
  Seq(memo, ui),
  tests.bundle
)

lazy val forumSearch = module("forumSearch",
  Seq(search),
  Seq()
)

lazy val team = module("team",
  Seq(memo, room, ui),
  tests.bundle
)

lazy val clas = module("clas",
  Seq(user, puzzle),
  Seq(bloomFilter) ++ tests.bundle
)

lazy val bookmark = module("bookmark",
  Seq(db),
  Seq()
)

lazy val report = module("report",
  Seq(ui, memo),
  tests.bundle
)

lazy val appeal = module("appeal",
  Seq(memo, ui),
  Seq()
)

lazy val explorer = module("explorer",
  Seq(game),
  Seq()
)

lazy val notifyModule = module("notify",
  Seq(memo, ui),
  tests.bundle
)

lazy val recap = module("recap",
  Seq(user, game, puzzle, threeKingdoms),
  Seq()
)

lazy val socket = module("socket",
  Seq(memo),
  Seq(lettuce) ++ tests.bundle
)

lazy val tree = module("tree",
  Seq(core),
  Seq(chess.playJson)
)

lazy val ui = module("ui",
  Seq(core, coreI18n),
  Seq()
).enablePlugins(RoutesCompiler).settings(
  Compile / resourceGenerators += Def.task {
    val source = (LocalRootProject / baseDirectory).value / "public" / "logo" / "lixiangqi.svg"
    val dest = (Compile / resourceManaged).value / source.getName
    IO.copyFile(source, dest)
    Seq(dest)
  }.taskValue,
  Compile / RoutesKeys.generateForwardRouter := false,
  Compile / RoutesKeys.routes / sources ++= {
    val dirs = baseDirectory.value / ".." / ".." / "conf"
    (dirs * "routes").get() ++ (dirs * "*.routes").get()
  }
)

lazy val irc = module("irc",
  Seq(common, mon),
  playWs.bundle
)

lazy val web = module("web",
  Seq(ui, memo),
  playWs.bundle ++ tests.bundle ++ Seq(
    play.logback, play.server, play.netty,
    kamon.prometheus
  )
)

lazy val api = module("api",
  moduleCPDeps,
  Seq(play.api, play.json, hasher, kamon.core, kamon.influxdb, lettuce) ++ tests.bundle ++ flexmark.bundle
).settings(
  Runtime / aggregate := false,
  Test / aggregate := true  // Test <: Runtime
).aggregate(moduleRefs*)

lazy val threeKingdoms = module("threeKingdoms",
  Seq(threeKingdomsCore, core, db, user, rating, memo, mon, notifyModule, challenge),
  tests.bundle
)
