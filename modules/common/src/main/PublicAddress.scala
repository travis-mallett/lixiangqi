package lila.common

import java.net.{ InetAddress, Inet4Address, Inet6Address }

/** Outbound requests to user-selected destinations must stay on the public internet. */
object PublicAddress:
  def allowed(address: InetAddress): Boolean = address match
    case ip: Inet4Address =>
      val bytes = ip.getAddress.map(_ & 255)
      val a = bytes(0)
      val b = bytes(1)
      !ip.isAnyLocalAddress && !ip.isLoopbackAddress && !ip.isSiteLocalAddress && !ip.isLinkLocalAddress &&
      a > 0 && a < 224 && !(a == 100 && b >= 64 && b <= 127) &&
      !(a == 192 && (b == 0 || b == 2 || b == 88)) &&
      !(a == 198 && Set(18, 19, 51)(b)) && !(a == 203 && b == 0)
    case ip: Inet6Address =>
      val bytes = ip.getAddress.map(_ & 255)
      val prefix = bytes(0) * 256 + bytes(1)
      val subnet = bytes(2) * 256 + bytes(3)
      // Global unicast, excluding transition, special-purpose and documentation ranges.
      (prefix & 0xe000) == 0x2000 && prefix != 0x2002 &&
      !(prefix == 0x2001 && (subnet < 0x200 || subnet == 0xdb8)) &&
      !(prefix == 0x3fff && subnet < 0x1000)
    case _ => false
