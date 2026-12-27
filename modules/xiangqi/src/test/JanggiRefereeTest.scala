package lila.xiangqi

import java.net.URLClassLoader
import java.nio.file.Files
import java.util.jar.{ JarEntry, JarOutputStream }
import scala.util.Using

class JanggiRefereeTest extends munit.FunSuite:
  test("the Janggi library stream survives another class loader closing the same JAR"):
    val jar = Files.createTempFile("janggi-test-", ".jar")
    val path = s"janggi/${System.mapLibraryName("janggi")}"
    try
      Using.resource(new JarOutputStream(Files.newOutputStream(jar))): out =>
        out.putNextEntry(new JarEntry(path))
        out.write(42)

      def loader() = new URLClassLoader(Array(jar.toUri.toURL), ClassLoader.getPlatformClassLoader)
      Using.resources(loader(), loader()): (other, active) =>
        Using.resource(other.getResourceAsStream(path))(in => assertEquals(in.read(), 42))
        Using.resource(JanggiReferee.openLibrary(active.getResource(path))): in =>
          other.close()
          assertEquals(in.read(), 42)
    finally Files.deleteIfExists(jar)
