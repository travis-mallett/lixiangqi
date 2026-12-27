package lila.swiss

import org.apache.pekko.stream.scaladsl.Sink

import java.io.IOException
import java.nio.file.{ Files, Path }
import java.util.concurrent.{ Semaphore, TimeUnit }
import scala.concurrent.blocking
import scala.concurrent.duration.Deadline
import scala.util.control.NonFatal

final private class PairingSystem(trf: SwissTrf, executable: String)(using
    Executor,
    org.apache.pekko.stream.Materializer
):

  def apply(swiss: Swiss): Fu[List[SwissPairing.ByeOrPending]] =
    trf
      .fetchPlayerIds(swiss)
      .flatMap { playerIds =>
        // At most 250 players and 100 rounds. Finish the stream before allocating any native resources.
        trf(swiss, playerIds, sorted = false, asciiNames = true)
          .runWith(Sink.seq)
          .map: lines =>
            lila.mon.Chronometer.syncMon(lila.mon.swiss.bbpairing):
              blocking:
                PairingSystem.run(executable, lines, playerIds.map(_.swap))
      }
      .recoverWith:
        case NonFatal(error) => fufail(PairingSystem.BBPairingException(error.getMessage, swiss))

private object PairingSystem:
  case class BBPairingException(message: String, swiss: Swiss) extends lila.core.lilaism.LilaException

  private val runner = new Runner(4)

  def run(executable: String, lines: Seq[String], players: IdPlayers): List[SwissPairing.ByeOrPending] =
    runner.run(lines, players, 7.seconds): (input, output) =>
      command(executable, input)
        .redirectErrorStream(true)
        .redirectOutput(output.toFile)
        .start()

  def command(executable: String, input: Path): ProcessBuilder =
    // The Windows engine reads narrow command-line arguments. Keep the TRF name ASCII even when
    // the system temp directory contains Han characters. Resolve explicit paths before changing directory.
    if java.io.File.separatorChar == '\\' && input.toString.exists(_ > 127) then
      val binary = Path.of(executable)
      val program = if binary.getParent == null then executable else binary.toAbsolutePath.toString
      new ProcessBuilder(program, "--dutch", input.getFileName.toString, "-p")
        .directory(input.toAbsolutePath.getParent.toFile)
    else new ProcessBuilder(executable, "--dutch", input.toString, "-p")

  final class Runner(maxConcurrent: Int):
    private val slots = new Semaphore(maxConcurrent, true)

    def run(lines: Seq[String], players: IdPlayers, timeout: FiniteDuration)(
        start: (Path, Path) => Process
    ): List[SwissPairing.ByeOrPending] =
      // Queueing counts towards the same deadline as execution, inside the round sequencer's timeout.
      val deadline = timeout.fromNow
      withSlot(deadline):
        withTempFile(".trf"): input =>
          Files.writeString(input, lines.mkString("\n"))
          withTempFile(".txt"): output =>
            if deadline.isOverdue() then throw new IOException("Swiss pairing queue timed out")
            awaitExit(start(input, output), deadline) match
              case 0 => parse(players, Files.readString(output).linesIterator.toList)
              case 1 => Nil
              case _ => throw new IOException(Files.readString(output).linesIterator.mkString(" "))

    private def withSlot[A](deadline: Deadline)(work: => A): A =
      try
        if !slots.tryAcquire(deadline.timeLeft.toNanos, TimeUnit.NANOSECONDS) then
          throw new IOException("Swiss pairing queue timed out")
        try work
        finally slots.release()
      catch
        case e: InterruptedException =>
          Thread.currentThread().interrupt()
          throw new IOException("Swiss pairing interrupted", e)

    private def awaitExit(process: Process, deadline: Deadline): Int =
      try
        if !process.waitFor(deadline.timeLeft.toNanos, TimeUnit.NANOSECONDS) then
          throw new IOException("Swiss pairing timed out")
        process.exitValue()
      finally
        // Windows keeps the redirected output open until the child has actually exited.
        if process.isAlive then process.destroyForcibly().onExit().join()

    private def withTempFile[A](suffix: String)(use: Path => A): A =
      val path = Files.createTempFile("lila-swiss-", suffix)
      try use(path)
      finally Files.deleteIfExists(path)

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
