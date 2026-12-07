package lila.swiss

import org.apache.pekko.stream.scaladsl.*
import org.apache.pekko.util.ByteString

import java.io.File
import scala.concurrent.blocking
import java.util.concurrent.TimeUnit
import scala.util.control.NonFatal

final private class PairingSystem(trf: SwissTrf, executable: String)(using
    Executor,
    org.apache.pekko.stream.Materializer
):

  def apply(swiss: Swiss): Fu[List[SwissPairing.ByeOrPending]] =
    trf
      .fetchPlayerIds(swiss)
      .flatMap { playerIds =>
        withTempFile(swiss, trf(swiss, playerIds, sorted = false)): file =>
          lila.mon.Chronometer.syncMon(lila.mon.swiss.bbpairing):
            blocking:
              PairingSystem.run(executable, file, playerIds.map(_.swap))
      }
      .recoverWith:
        case NonFatal(error) => fufail(PairingSystem.BBPairingException(error.getMessage, swiss))

  private def withTempFile[A](swiss: Swiss, contents: Source[String, ?])(f: File => A): Fu[A] =
    val file = File.createTempFile(s"lila-swiss-${swiss.id}-", ".trf")
    contents
      .intersperse("\n")
      .map(ByteString.apply)
      .runWith(FileIO.toPath(file.toPath))
      .map(_ => f(file))
      .andThen { case _ => file.delete() }

private object PairingSystem:
  case class BBPairingException(message: String, swiss: Swiss) extends lila.core.lilaism.LilaException

  def run(executable: String, file: File, players: IdPlayers): List[SwissPairing.ByeOrPending] =
    val output = File.createTempFile("swiss-output-", ".txt")
    try
      val process = new ProcessBuilder(executable, "--dutch", file.getAbsolutePath, "-p")
        .redirectErrorStream(true)
        .redirectOutput(output)
        .start()
      if !process.waitFor(7, TimeUnit.SECONDS) then
        process.destroyForcibly()
        throw new java.io.IOException("Swiss pairing timed out")
      val lines = java.nio.file.Files.readString(output.toPath).linesIterator.toList
      if process.exitValue() == 0 then parse(players, lines)
      else if process.exitValue() == 1 then Nil
      else throw new java.io.IOException(lines.mkString(" "))
    finally output.delete()

  def parse(players: IdPlayers, lines: List[String]): List[SwissPairing.ByeOrPending] =
    require(
      lines.nonEmpty && lines.head.toInt == lines.tail.size && lines.tail.nonEmpty,
      "Invalid pairing count"
    )
    val used = collection.mutable.Set.empty[Int]
    def player(id: Int) =
      require(used.add(id), "Duplicate paired player")
      players(id)
    lines.tail.map: line =>
      line.trim.split("\\s+") match
        case Array(p, "0") => Left(SwissPairing.Bye(player(p.toInt)))
        case Array(w, b) => Right(SwissPairing.Pending(player(w.toInt), player(b.toInt)))
        case _ => throw new IllegalArgumentException("Malformed Swiss pairing")
