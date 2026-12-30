package lila.pref

import play.api.libs.json.*

// Missing board options use the renderer's defaults. Explicitly disabled aids must survive serialization.
def boardPreferences(p: lila.core.pref.Pref): JsObject = boardPreferences(p, p.animationMillis)

def boardPreferences(p: lila.core.pref.Pref, animationDuration: Double): JsObject = Json.obj(
  "animationDuration" -> animationDuration,
  "moveEvent" -> p.moveEvent,
  "highlight" -> p.highlight,
  "destination" -> p.destination
)

def toJson(p: Pref, lichobileCompat: Boolean) = Json.obj(
  "appearance" -> p.appearance,
  "autoThreefold" -> p.autoThreefold,
  "takeback" -> p.takeback,
  "moretime" -> p.moretime,
  "clockTenths" -> p.clockTenths,
  "clockBar" -> p.clockBar,
  "clockSound" -> p.clockSound,
  "premove" -> p.premove,
  "animation" -> p.animation,
  "boardAnimations" -> p.boardAnimations,
  "pieceNotation" -> p.pieceNotation,
  "captured" -> p.captured,
  "follow" -> p.follow,
  "highlight" -> p.highlight,
  "destination" -> p.destination,
  "coords" -> p.coords,
  "replay" -> p.replay,
  "challenge" -> p.challenge,
  "message" -> p.message,
  "studyInvite" -> p.studyInvite,
  "resizeHandle" -> p.resizeHandle,
  "usingAltSocket" -> p.isUsingAltSocket,
  "submitMove" -> {
    if lichobileCompat then Pref.SubmitMove.lichobile.serverToApp(p.submitMove)
    else p.submitMove
  },
  "confirmResign" -> p.confirmResign,
  "insightShare" -> p.insightShare,
  "keyboardMove" -> p.keyboardMove,
  "voiceMove" -> p.hasVoice,
  "zen" -> p.zen,
  "ratings" -> p.ratings,
  "moveEvent" -> p.moveEvent,
  "flairs" -> p.flairs,
  "sayGG" -> p.sayGG
)
