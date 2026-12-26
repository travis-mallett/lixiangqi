package lila.user

import org.apache.commons.codec.binary.Base32
import scalalib.SecureRandom

import java.nio.ByteBuffer
import java.nio.charset.StandardCharsets.US_ASCII
import java.security.MessageDigest
import javax.crypto.Mac
import javax.crypto.spec.SecretKeySpec

import lila.core.user.TotpSecret

object TotpSecret:

  extension (it: TotpSecret)

    def base32: String = new Base32().encodeAsString(it.secret)

    def totp(period: Long): TotpToken = TotpToken:
      val msg = ByteBuffer.allocate(8).putLong(0, period).array

      val hmac = Mac.getInstance("HMACSHA1")
      hmac.init(new SecretKeySpec(it.secret, "RAW"))
      val hash = hmac.doFinal(msg)

      val offset = hash.last & 0xf
      otpString(ByteBuffer.wrap(hash).getInt(offset) & 0x7fffffff)

    def matchingPeriod(token: TotpToken, period: Long = System.currentTimeMillis / 30000): Option[Long] =
      val submitted = token.value.getBytes(US_ASCII)
      // Always compare the entire window. If digits coincide, consume the latest matching step.
      List(0, -1, 1)
        .map(period + _)
        .filter: step =>
          MessageDigest.isEqual(totp(step).value.getBytes(US_ASCII), submitted)
        .maxOption

  private def otpString(otp: Int) =
    val s = (otp % 1000000).toString
    "0" * (6 - s.length) + s

  def decode(base32: String) = new TotpSecret(new Base32().decode(base32))

  def random = new TotpSecret(SecureRandom.nextBytes(20))
