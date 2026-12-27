package lila.xiangqi

import play.api.libs.json.*
import scala.collection.Factory

/** Also exported through common.Json. Native game commands are decoded below the common module. */
private[lila] object BoundedJson:

  def boundedVectorReads[A: Reads](maxSize: Int): Reads[Vector[A]] =
    arrayReads[A, Vector[A]](maxSize, Vector)

  def boundedListReads[A: Reads](maxSize: Int): Reads[List[A]] =
    arrayReads[A, List[A]](maxSize, List)

  private def arrayReads[A: Reads, C](maxSize: Int, factory: Factory[A, C]): Reads[C] =
    new Reads[C]:
      def reads(json: JsValue): JsResult[C] = json match
        case JsArray(values) if values.sizeIs <= maxSize =>
          val result = factory.newBuilder
          val entries = values.iterator
          var index = 0
          while entries.hasNext do
            entries.next().validate[A] match
              case JsSuccess(value, _) => result += value
              case error: JsError => return error.repath(JsPath \ index)
            index += 1
          JsSuccess(result.result())
        case _: JsArray => JsError("Too many array elements")
        case _ => JsError("error.expected.jsarray")

  def boundedMapReads[A: Reads](maxSize: Int): Reads[Map[String, A]] =
    new Reads[Map[String, A]]:
      def reads(json: JsValue): JsResult[Map[String, A]] = json match
        case obj: JsObject if obj.value.sizeIs <= maxSize =>
          val result = Map.newBuilder[String, A]
          val entries = obj.value.iterator
          while entries.hasNext do
            val (key, item) = entries.next()
            item.validate[A] match
              case JsSuccess(value, _) => result += key -> value
              case error: JsError => return error.repath(JsPath \ key)
          JsSuccess(result.result())
        case _: JsObject => JsError("Too many object fields")
        case _ => JsError("error.expected.jsobject")
