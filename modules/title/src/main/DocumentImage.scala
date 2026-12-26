package lila.title

import java.awt.Color
import java.awt.geom.AffineTransform
import java.awt.image.BufferedImage
import java.io.{ ByteArrayInputStream, ByteArrayOutputStream }
import java.util.concurrent.Semaphore
import javax.imageio.{ IIOImage, ImageIO, ImageWriteParam }
import javax.imageio.stream.{ MemoryCacheImageInputStream, MemoryCacheImageOutputStream }
import scala.util.{ Try, Using }
import com.drew.imaging.ImageMetadataReader
import com.drew.metadata.exif.{ ExifDirectoryBase, ExifIFD0Directory }

private[title] object DocumentImage:
  val maxBytes = lila.memo.PicfitApi.uploadMaxMb * 1024 * 1024
  private val decoders = new Semaphore(2)

  // Use memory streams throughout. No file name, original bytes or source metadata leave the decoder.
  def normalize(input: Array[Byte]): Option[Array[Byte]] =
    if input.isEmpty || input.length > maxBytes || !decoders.tryAcquire() then None
    else
      try
        Using(new MemoryCacheImageInputStream(new ByteArrayInputStream(input))): stream =>
          val reader = ImageIO.getImageReaders(stream).next()
          try
            require(
              Set("JPEG", "PNG", "WEBP").contains(reader.getFormatName.toUpperCase(java.util.Locale.ROOT))
            )
            reader.setInput(stream, true, true)
            val w = reader.getWidth(0)
            val h = reader.getHeight(0)
            require(w > 0 && h > 0 && w <= 12000 && h <= 12000 && w.toLong * h <= 32000000)
            val sampling = (w.max(h) + 4095) / 4096
            val params = reader.getDefaultReadParam
            params.setSourceSubsampling(sampling, sampling, 0, 0)
            encode(reader.read(0, params), orientation(input))
          finally reader.dispose()
        .toOption.filter(bytes => bytes.nonEmpty && bytes.length <= maxBytes)
      finally decoders.release()

  private def orientation(input: Array[Byte]): Int =
    Try:
      val metadata = ImageMetadataReader.readMetadata(new ByteArrayInputStream(input))
      Option(metadata.getFirstDirectoryOfType(classOf[ExifIFD0Directory]))
        .flatMap(dir => Option(dir.getInteger(ExifDirectoryBase.TAG_ORIENTATION)))
        .fold(1)(_.intValue)
    .getOrElse(1)

  private def encode(source: BufferedImage, rotation: Int): Array[Byte] =
    val w = source.getWidth
    val h = source.getHeight
    val swap = rotation >= 5 && rotation <= 8
    val picture = new BufferedImage(if swap then h else w, if swap then w else h, BufferedImage.TYPE_INT_RGB)
    val transform = rotation match
      case 2 => new AffineTransform(-1, 0, 0, 1, w.toDouble, 0)
      case 3 => new AffineTransform(-1, 0, 0, -1, w.toDouble, h.toDouble)
      case 4 => new AffineTransform(1, 0, 0, -1, 0, h.toDouble)
      case 5 => new AffineTransform(0, 1, 1, 0, 0, 0)
      case 6 => new AffineTransform(0, 1, -1, 0, h.toDouble, 0)
      case 7 => new AffineTransform(0, -1, -1, 0, h.toDouble, w.toDouble)
      case 8 => new AffineTransform(0, -1, 1, 0, 0, w.toDouble)
      case _ => new AffineTransform()
    val graphics = picture.createGraphics()
    try
      graphics.setColor(Color.WHITE)
      graphics.fillRect(0, 0, picture.getWidth, picture.getHeight)
      graphics.drawImage(source, transform, null)
    finally graphics.dispose()
    val bytes = new ByteArrayOutputStream()
    Using.resource(new MemoryCacheImageOutputStream(bytes)): output =>
      val writer = ImageIO.getImageWritersByFormatName("jpeg").next()
      try
        writer.setOutput(output)
        val params = writer.getDefaultWriteParam
        params.setCompressionMode(ImageWriteParam.MODE_EXPLICIT)
        params.setCompressionQuality(0.9f)
        writer.write(null, new IIOImage(picture, null, null), params)
      finally writer.dispose()
    bytes.toByteArray
