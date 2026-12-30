package lila.common

import java.io.InputStream
import scala.util.Using

private[lila] object ClasspathResource:
  def read[A](loader: ClassLoader, name: String)(consume: InputStream => A): A =
    val resource = Option(loader.getResource(name)).getOrElse:
      throw IllegalStateException(s"Missing classpath resource $name")
    // Another class loader can close the shared JAR while a catalogue is still being decoded.
    val connection = resource.openConnection()
    connection.setUseCaches(false)
    Using.resource(connection.getInputStream)(consume)
