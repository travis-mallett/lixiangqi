package lila.common

import java.nio.charset.StandardCharsets.UTF_8
import java.security.MessageDigest
import java.util.{ HexFormat, Locale }
import javax.crypto.Mac
import javax.crypto.spec.SecretKeySpec

/** Existing wire and storage formats use UTF-8 and lowercase hex except where raw bytes are required. */
object CryptoHash:
  private val hex = HexFormat.of()

  private[common] def hexDigest(algorithm: String, bytes: Array[Byte]): String =
    hex.formatHex(MessageDigest.getInstance(algorithm).digest(bytes))

  def sha1(value: String): String = hexDigest("SHA-1", value.getBytes(UTF_8))
  def sha256(value: String): String = hex.formatHex(sha256Bytes(value))
  def sha256Bytes(value: String): Array[Byte] =
    MessageDigest.getInstance("SHA-256").digest(value.getBytes(UTF_8))
  def sha512(bytes: Array[Byte]): String = hexDigest("SHA-512", bytes)
  def sha512(value: String): String = sha512(value.getBytes(UTF_8))
  def sha512Bytes(value: String): Array[Byte] =
    MessageDigest.getInstance("SHA-512").digest(value.getBytes(UTF_8))

  def equal(expected: String, supplied: String): Boolean =
    MessageDigest.isEqual(expected.getBytes(UTF_8), supplied.getBytes(UTF_8))

  final class Hmac(secret: String):
    private val key = secret.getBytes(UTF_8)

    // Mac is mutable. Only the key is shared between requests.
    private def sign(algorithm: String, value: String): String =
      val mac = Mac.getInstance(algorithm)
      mac.init(new SecretKeySpec(key, algorithm))
      hex.formatHex(mac.doFinal(value.getBytes(UTF_8)))

    def sha1(value: String): String = sign("HmacSHA1", value)
    def sha256(value: String): String = sign("HmacSHA256", value)

    // Signed clients have always been allowed to send either case of hex.
    def matchesSha1(value: String, signature: String): Boolean =
      equal(sha1(value), signature.toLowerCase(Locale.ROOT))
