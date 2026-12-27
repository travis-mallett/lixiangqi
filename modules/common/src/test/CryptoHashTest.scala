package lila.common

import java.nio.charset.StandardCharsets.UTF_8
import java.util.HexFormat

class CryptoHashTest extends munit.FunSuite:
  // Frozen from the previous implementation. Keep binary, textual and keyed formats distinct.
  private val signer = CryptoHash.Hmac("test-key-棋")
  private val hex = HexFormat.of()

  test("digest and signature formats for empty input"):
    val input = ""
    assertEquals(CryptoHash.hexDigest("MD5", input.getBytes(UTF_8)), "d41d8cd98f00b204e9800998ecf8427e")
    assertEquals(CryptoHash.sha1(input), "da39a3ee5e6b4b0d3255bfef95601890afd80709")
    val sha256 = "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"
    assertEquals(CryptoHash.sha256(input), sha256)
    assertEquals(hex.formatHex(CryptoHash.sha256Bytes(input)), sha256)
    val sha512 =
      "cf83e1357eefb8bdf1542850d66d8007d620e4050b5715dc83f4a921d36ce9ce" +
        "47d0d13c5d85f2b0ff8318d2877eec2f63b931bd47417a81a538327af927da3e"
    assertEquals(CryptoHash.sha512(input), sha512)
    assertEquals(hex.formatHex(CryptoHash.sha512Bytes(input)), sha512)
    assertEquals(signer.sha1(input), "b774500f1f9bba36e4fd1c5abb21d2ec47294ebe")
    assertEquals(signer.sha256(input), "2eb2c3c98ac92ba70aaa4374b5ae23b23016943b290ae437e6048de3377a77f0")

  test("digest and signature formats for ASCII"):
    val input = "abc"
    assertEquals(CryptoHash.hexDigest("MD5", input.getBytes(UTF_8)), "900150983cd24fb0d6963f7d28e17f72")
    assertEquals(CryptoHash.sha1(input), "a9993e364706816aba3e25717850c26c9cd0d89d")
    val sha256 = "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"
    assertEquals(CryptoHash.sha256(input), sha256)
    assertEquals(hex.formatHex(CryptoHash.sha256Bytes(input)), sha256)
    val sha512 =
      "ddaf35a193617abacc417349ae20413112e6fa4e89a97ea20a9eeee64b55d39a" +
        "2192992a274fc1a836ba3c23a3feebbd454d4423643ce80e2a9ac94fa54ca49f"
    assertEquals(CryptoHash.sha512(input), sha512)
    assertEquals(hex.formatHex(CryptoHash.sha512Bytes(input)), sha512)
    assertEquals(signer.sha1(input), "3a0796ffe5c11f04685305a7b7035c88ea5ee58d")
    assertEquals(signer.sha256(input), "37cb7c1dac2add1a090499a9aa0968cd475fc4143f82ad35a77a3991352f9028")

  test("digest and signature formats for UTF-8"):
    val input = "象棋"
    assertEquals(CryptoHash.hexDigest("MD5", input.getBytes(UTF_8)), "f5d88cda2fe11f5219e335ca3f738158")
    assertEquals(CryptoHash.sha1(input), "195dc1cb12f935295654b4319be60b11e5ae55b6")
    val sha256 = "e3f8addbc00c0f73f691dcb1c812d94217742cd5e8eb89746fbcd99feecf9724"
    assertEquals(CryptoHash.sha256(input), sha256)
    assertEquals(hex.formatHex(CryptoHash.sha256Bytes(input)), sha256)
    val sha512 =
      "4ff67322b65ef69143836caf94e963eaeba9e1188c0ab6ce57d4aba39b3beebd" +
        "718f1b09f639a3f0941712e3f9dc2d59ed67a878f489c41454af272377376619"
    assertEquals(CryptoHash.sha512(input), sha512)
    assertEquals(hex.formatHex(CryptoHash.sha512Bytes(input)), sha512)
    assertEquals(signer.sha1(input), "5be31e44b4bb354eb006b2296a653f4b4b6d04a5")
    assertEquals(signer.sha256(input), "3cf1ed23830a500cbc19f85934b66fe970cc50070d1b13aa2a4b491f7f554c45")

  test("digest comparisons distinguish case and contents while signed SHA1 clients accept either case"):
    assert(CryptoHash.equal("a1", "a1"))
    assert(!CryptoHash.equal("a1", "A1"))
    assert(!CryptoHash.equal("a1", "a"))
    val mac = "1492554c439eadb2400772e38edacc833fff1c51"
    assert(signer.matchesSha1("test-token", mac))
    assert(signer.matchesSha1("test-token", mac.toUpperCase(java.util.Locale.ROOT)))
    assert(!signer.matchesSha1("other", mac))
    assert(!signer.matchesSha1("test-token", mac.drop(1)))

  test("picture query, signed email, tournament and engine identifiers"):
    assertEquals(signer.sha1("op=noop&path=xl%3A棋.jpg"), "7fcb667084ed7adfb83e44995d7bcef9d4092bcf")
    assert(signer.matchesSha1("alice@example.org", "9831ce0f8ddbcf2b99c8803fa523cae614bee1d3"))
    assertEquals(signer.sha256("alice"), "418e13b4826228da4be5e1abd9f0ffd4a8ce61362cff7325b2a152a45c611061")
    assertEquals(
      CryptoHash.sha256("providerSecret:fixture"),
      "a3bc73a1c7ee99e4f0b184f530a368e37a44eac9c0e6f5414061aa1f57032e16"
    )
    assertEquals(
      CryptoHash.sha256("existing"),
      "afafb16ac47b9b3da9825787ce354896fce376ae6cb1b5a157fa682a122011a1"
    )
