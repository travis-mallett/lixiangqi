package lila.security

import lila.core.config.Secret
import lila.core.security.ClearPassword as P

class PasswordHasherTest extends munit.FunSuite:

  given Executor = scala.concurrent.ExecutionContextOpportunistic
  given lila.core.config.RateLimit = lila.core.config.RateLimit.No
  extension (self: Array[Byte]) def toBase64 = java.util.Base64.getEncoder.encodeToString(self)

  test("bad secrets throw exceptions"):
    intercept[IllegalArgumentException]:
      new Aes(Secret(""))
    intercept[IllegalArgumentException]:
      new PasswordHasher(Secret(""), 12)
    intercept[IllegalArgumentException]:
      new PasswordHasher(Secret("t="), 12)

  val secret = Secret(Array.fill(16)(1.toByte).toBase64)

  def emptyArr(i: Int) = new Array[Byte](i)

  val aes = new Aes(secret)
  val iv = Aes.iv(emptyArr(16))

  test("aes preserve size"):
    assertEquals(aes.encrypt(iv, emptyArr(20)).size, 20)
    assertEquals(aes.encrypt(iv, emptyArr(39)).size, 39)

  val plaintext = (1 to 20).map(_.toByte).toArray
  val encrypted = aes.encrypt(iv, plaintext)
  test("aes encrypt input"):
    assertNotEquals(encrypted, plaintext)
  test("aes and decrypt"):
    assertEquals(aes.decrypt(iv, encrypted).toSeq, plaintext.toSeq)
  test("aes constant encryption"):
    assertEquals(encrypted.toSeq, aes.encrypt(iv, plaintext).toSeq)

  val wrongIv = Aes.iv((1 to 16).map(_.toByte).toArray)
  test("aes iv matters"):
    assertNotEquals(aes.decrypt(wrongIv, encrypted), plaintext)

  val passHasher = new PasswordHasher(secret, 2)
  val liHash = passHasher.hash(P("abc"))
  test("saved password records remain valid with and without legacy salts"):
    import lila.core.security.HashedPassword
    import lila.user.AuthData

    val auth = Authenticator(passHasher, null)
    def saved(value: String) = HashedPassword(java.util.Base64.getDecoder.decode(value))
    val id = UserId("alice")
    val plain = saved("TXlj5r7yxbD4M5XtBYQ24O4QN1gfo6voq/4i84uIScMKMxbceJV4")
    val records = List(
      AuthData(id, plain),
      AuthData(
        id,
        saved("Ae9qIrKey4yUhkc2dNsGpY73GQqWCJ+o5hCZ+Gayl08qIAcJa0A4"),
        Some("fixture"),
        Some(false)
      ),
      AuthData(id, saved("s5P+xG60z78TKxSyX4j83c04MVZ9LJHA5PXyysSWUzB4/EcU6NA1"), Some("fixture"), Some(true))
    )
    records.foreach: record =>
      assert(auth.compare(record, P("test-象棋")))
      assert(!auth.compare(record, P("other")))
    // Password reset tokens depend on the SHA-512 of the entire stored record.
    assertEquals(
      lila.common.CryptoHash.sha512(plain.bytes),
      "f51b884c9ab0a519c1a7dfeb4278ea1278256934884db90b0aede6e757c0becc" +
        "ead80bfed0ced676a0c96ecb8214e73ffd784522c76863e38c725f0ff3a83bb2"
    )

  test("hasher accept good"):
    assert(passHasher.check(liHash, P("abc")))
  test("hasher reject bad"):
    assert(!passHasher.check(liHash, P("abc ")))
  test("hasher uniq hash"):
    assertNotEquals(liHash, passHasher.hash(P("abc")))
