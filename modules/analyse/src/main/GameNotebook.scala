package lila.analyse

import play.api.libs.json.*
import lila.db.dsl.*

/** Private player-owned notes. Never joined into public game or study responses. */
final class GameNotebook(coll: Coll)(using Executor):
  private def key(game: GameId, user: UserId) = s"${game.value}:${user.value}"

  def get(game: GameId, user: UserId): Fu[JsObject] =
    coll
      .one($id(key(game, user)))
      .map:
        _.fold(Json.obj("revision" -> 0)): doc =>
          Json.obj("revision" -> doc.int("revision").getOrElse(0)) ++
            doc.getAsOpt[String]("data").fold(Json.obj())(s => Json.obj("data" -> Json.parse(s)))

  def save(game: GameId, user: UserId, revision: Int, data: JsObject): Fu[Boolean] =
    val selector = $id(key(game, user)) ++ $doc("revision" -> revision)
    val update = $set("data" -> Json.stringify(data), "revision" -> (revision + 1))
    coll.update
      .one(selector, update, upsert = revision == 0)
      .map(_.n > 0)
      .recover:
        case error: reactivemongo.api.commands.WriteResult if lila.db.isDuplicateKey(error) => false

object GameNotebook:
  private val outcome = "~([A-Za-z]+|[A-Za-z]*~[A-Za-z]+)".r
  private val move = "[a-i](10|[1-9])[a-i](10|[1-9])".r
  private def validPlan(data: JsObject, kingdom: Boolean): Boolean =
    (data \ "premoves").toOption.forall: plan =>
      (plan \ "anchor").asOpt[List[String]].isDefined &&
        (plan \ "lines")
          .asOpt[List[List[JsObject]]]
          .exists: lines =>
            lines.size <= 30 && lines.forall: line =>
              line.nonEmpty && line.size <= 30 && line.forall: step =>
                if kingdom then (step \ "action").asOpt[String].exists(_.nonEmpty) && validActor(step)
                else
                  (step \ "uci").asOpt[String].exists(move.matches) &&
                  (step \ "ply").asOpt[Int].exists(_ >= 0) && (step \ "fen")
                    .asOpt[String]
                    .exists(_.nonEmpty) &&
                  (step \ "san").asOpt[String].isDefined

  private def validActor(node: JsObject) =
    (node \ "actor").asOpt[String].exists(Set("red", "green", "black"))

  def validKingdom(data: JsObject, initial: String, turn: String, validMove: String => Boolean): Boolean =
    val root = data \ "root"
    validPlan(data, true) && (root \ "initial").asOpt[String].contains(initial) &&
    (root \ "format").asOpt[String].contains("LiXiangQi Three Kingdoms analysis") &&
    (root \ "formatVersion").asOpt[Int].contains(1) &&
    (root \ "rules").asOpt[String].contains("threeKingdoms-v1") &&
    (root \ "events").toOption.isEmpty &&
    (root \ "nodes")
      .asOpt[Vector[JsObject]]
      .exists: nodes =>
        nodes.nonEmpty && nodes.size <= 1501 &&
          (nodes.head \ "actor").asOpt[String].contains(turn) &&
          nodes.distinctBy(n => (n \ "parent", n \ "actor", n \ "action")).size == nodes.size &&
          nodes.zipWithIndex.forall: (node, index) =>
            validActor(node) && (node \ "comment").asOpt[String].exists(_.length <= 10000) &&
              (node \ "marks").asOpt[List[JsObject]].exists(_.size <= 100) &&
              (node \ "action")
                .asOpt[String]
                .exists(action =>
                  if index == 0 then action.isEmpty
                  else Set("resign", "timeout", "draw")(action) || validMove(action)
                ) &&
              (node \ "parent").asOpt[Int].exists(p => if index == 0 then p == -1 else p >= 0 && p < index)

  def validTree(data: JsObject, initial: String): Boolean =
    def valid(node: JsObject, ply: Int): Boolean =
      val state = node \ "state"
      (node \ "ply").asOpt[Int].contains(ply) && (state \ "ply").asOpt[Int].contains(ply) &&
      (node \ "fen").asOpt[String].exists(f => f.nonEmpty && (state \ "fen").asOpt[String].contains(f)) &&
      (state \ "turn").asOpt[String].exists(Set("red", "black")) &&
      (state \ "legalMoves").asOpt[List[String]].exists(_.forall(move.matches)) &&
      (node \ "comments").toOption.forall(
        _.asOpt[List[JsObject]].exists(
          _.forall(c => (c \ "text").asOpt[String].isDefined && (c \ "by" \ "kind").asOpt[String].isDefined)
        )
      ) &&
      (node \ "glyphs").toOption.forall(
        _.asOpt[List[JsObject]].exists(
          _.forall(g => (g \ "id").asOpt[Int].exists(id => id >= 0 && id <= 255))
        )
      ) &&
      (node \ "children")
        .asOpt[List[JsObject]]
        .exists: children =>
          children.distinctBy(c => c \ "id").size == children.size && children.forall: child =>
            (child \ "uci")
              .asOpt[String]
              .exists: uci =>
                move.matches(uci) && (child \ "id")
                  .asOpt[String]
                  .exists(id => id == uci || (id.startsWith(uci) && outcome.matches(id.drop(uci.length)))) &&
                  valid(child, ply + 1)
    validPlan(data, false) && (data \ "root")
      .asOpt[JsObject]
      .exists: root =>
        (root \ "fen").asOpt[String].contains(initial) &&
          (root \ "ply").asOpt[Int].exists(p => p >= 0 && valid(root, p))
