package lila.swiss

import java.io.{ IOException, InputStream, OutputStream }
import java.nio.file.{ Files, Path }
import java.nio.file.attribute.PosixFilePermissions
import java.util.concurrent.{ CountDownLatch, Executors, TimeUnit }

final class PairingProcessTest extends munit.FunSuite:

  private val users = Map(1 -> UserId("象棋大师"), 2 -> UserId("player2"))
  private val lines = List("XXR 3", "XXC white1")

  test("the Dutch launcher accepts a Unicode temp directory and keeps the configured executable"):
    val input = Path.of("Swiss 棋局", "pairings.trf").toAbsolutePath
    val relative = Path.of("pairing tools", "bbpPairings.exe")
    val windows = java.io.File.separatorChar == '\\'
    List(Path.of("bbpPairings"), relative, relative.toAbsolutePath).foreach: binary =>
      val launch = PairingSystem.command(binary.toString, input)
      val args = launch.command()
      val expected = if windows && binary.getParent != null then binary.toAbsolutePath else binary
      assertEquals(args.get(0), expected.toString)
      assertEquals(args.get(1), "--dutch")
      assertEquals(args.get(2), if windows then input.getFileName.toString else input.toString)
      assertEquals(args.get(3), "-p")
      assertEquals(Option(launch.directory()), Option.when(windows)(input.getParent.toFile))
    val ordinary = Path.of("folder", "pairings.trf")
    val launch = PairingSystem.command(relative.toString, ordinary)
    assertEquals(launch.command().get(0), relative.toString)
    assertEquals(launch.command().get(2), ordinary.toString)
    assertEquals(Option(launch.directory()), None)

  private final class Engine(code: Int = 0, finish: () => Boolean = () => true) extends Process:
    private var done = false
    var killed = false
    def getInputStream = InputStream.nullInputStream()
    def getErrorStream = InputStream.nullInputStream()
    def getOutputStream = OutputStream.nullOutputStream()
    def waitFor(): Int = exitValue()
    override def waitFor(timeout: Long, unit: TimeUnit): Boolean =
      done = finish()
      done
    def exitValue(): Int = if done then code else throw new IllegalThreadStateException()
    def destroy(): Unit =
      killed = true
      done = true

  test("private files are removed and capacity returns after success, errors and timeout"):
    val runner = new PairingSystem.Runner(1)
    def run(child: => Process, output: String = "1\n1 2") =
      var files = List.empty[Path]
      try
        runner.run(lines, users, 1.second): (input, result) =>
          files = List(input, result)
          assertEquals(Files.readString(input), lines.mkString("\n"))
          files.foreach: path =>
            if Files.getFileStore(path).supportsFileAttributeView("posix") then
              assertEquals(Files.getPosixFilePermissions(path), PosixFilePermissions.fromString("rw-------"))
          Files.writeString(result, output)
          child
      finally
        assertEquals(files.size, 2)
        assert(files.forall(path => Files.notExists(path)))

    val expected = List(Right(SwissPairing.Pending(users(1), users(2))))
    assertEquals(run(new Engine()), expected)
    assertEquals(run(new Engine(1)), Nil)
    interceptMessage[IOException]("engine error")(run(new Engine(2), "engine error"))
    intercept[IllegalArgumentException](run(new Engine(), "2\n1 2"))
    interceptMessage[IOException]("start failed")(run(throw new IOException("start failed")))
    val stuck = new Engine(finish = () => false)
    interceptMessage[IOException]("Swiss pairing timed out")(run(stuck))
    assert(stuck.killed && !stuck.isAlive)
    val interrupted = new Engine(finish = () => throw new InterruptedException())
    try
      interceptMessage[IOException]("Swiss pairing interrupted")(run(interrupted))
      assert(Thread.currentThread().isInterrupted)
      assert(interrupted.killed && !interrupted.isAlive)
    finally Thread.interrupted()
    assertEquals(run(new Engine()), expected)

  test("the process limit also bounds concurrent temporary files and queue wait"):
    val runner = new PairingSystem.Runner(2)
    val pool = Executors.newFixedThreadPool(2)
    val started = new CountDownLatch(2)
    val release = new CountDownLatch(1)
    try
      val active = List.fill(2):
        pool.submit[Int]: () =>
          runner
            .run(lines, users, 30.seconds) { (_, result) =>
              Files.writeString(result, "1\n1 2")
              new Engine(finish = () =>
                started.countDown()
                release.await(30, TimeUnit.SECONDS))
            }
            .size
      assert(started.await(10, TimeUnit.SECONDS))
      interceptMessage[IOException]("Swiss pairing queue timed out"):
        runner.run(lines, users, 50.millis)((_, _) => fail("unexpected third process"))
      release.countDown()
      active.foreach(f => assertEquals(f.get(10, TimeUnit.SECONDS), 1))
    finally
      release.countDown()
      pool.close()
