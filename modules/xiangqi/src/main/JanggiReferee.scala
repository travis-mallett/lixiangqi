package lila.xiangqi

import java.nio.file.{ Files, StandardCopyOption }

private final class JanggiNative:
  @native def evaluate(fen: String, moves: String, timeline: Boolean, labels: Boolean): String

private object JanggiReferee:
  private lazy val referee =
    val name = System.mapLibraryName("janggi")
    val file = Files.createTempFile("lixiangqi-janggi-", name)
    file.toFile.deleteOnExit()
    scala.util.Using.resource(
      Option(getClass.getResourceAsStream(s"/janggi/$name")).getOrElse(
        throw IllegalStateException(s"Missing Janggi rules library for $name")
      )
    )(stream => Files.copy(stream, file, StandardCopyOption.REPLACE_EXISTING))
    System.load(file.toAbsolutePath.toString)
    new JanggiNative

  def evaluate(fen: String, moves: String, timeline: Boolean, labels: Boolean): String =
    referee.synchronized(referee.evaluate(fen, moves, timeline, labels))
