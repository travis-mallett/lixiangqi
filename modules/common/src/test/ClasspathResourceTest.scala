package lila.common

import java.net.URLClassLoader
import java.nio.file.Files
import java.util.jar.{ JarEntry, JarOutputStream }
import scala.util.Using

class ClasspathResourceTest extends munit.FunSuite:
  test("a catalogue remains readable when another loader closes the same JAR"):
    val jar = Files.createTempFile("catalog-test-", ".jar")
    val name = "board-catalog.json"
    try
      Using.resource(new JarOutputStream(Files.newOutputStream(jar))): out =>
        out.putNextEntry(new JarEntry(name))
        out.write("{}".getBytes(java.nio.charset.StandardCharsets.UTF_8))

      def loader() = new URLClassLoader(Array(jar.toUri.toURL), ClassLoader.getPlatformClassLoader)
      Using.resources(loader(), loader()): (other, active) =>
        Using.resource(other.getResourceAsStream(name))(in => assertEquals(in.read(), '{'.toInt))
        ClasspathResource.read(active, name): stream =>
          other.close()
          assertEquals(play.api.libs.json.Json.parse(stream), play.api.libs.json.Json.obj())
    finally Files.deleteIfExists(jar)
