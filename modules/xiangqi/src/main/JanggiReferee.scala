package lila.xiangqi

import java.io.InputStream
import java.net.URL
import java.nio.file.{ Files, StandardCopyOption }
import scala.util.Using

private final class JanggiNative:
  @native def evaluate(fen: String, moves: String, timeline: Boolean, labels: Boolean): String

private object JanggiReferee:
  def openLibrary(resource: URL): InputStream =
    // A sibling class loader can close a cached JAR while we are still copying the library.
    val connection = resource.openConnection()
    connection.setUseCaches(false)
    connection.getInputStream

  private lazy val referee =
    val name = System.mapLibraryName("janggi")
    val resource = Option(getClass.getResource(s"/janggi/$name")).getOrElse:
      throw IllegalStateException(s"Missing Janggi rules library for $name")
    val file = Files.createTempFile("lixiangqi-janggi-", name)
    file.toFile.deleteOnExit()
    Using.resource(openLibrary(resource)): stream =>
      Files.copy(stream, file, StandardCopyOption.REPLACE_EXISTING)
    System.load(file.toAbsolutePath.toString)
    new JanggiNative

  def evaluate(fen: String, moves: String, timeline: Boolean, labels: Boolean): String =
    referee.synchronized(referee.evaluate(fen, moves, timeline, labels))
