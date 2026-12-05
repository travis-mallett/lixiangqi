package lila.xiangqi

/** The standalone bot bridge accepts only Standard xiangqi positions. */
private object JanggiReferee:
  def evaluate(fen: String, moves: String, timeline: Boolean, labels: Boolean): String =
    throw UnsupportedOperationException("The standalone human bot does not support Janggi")
