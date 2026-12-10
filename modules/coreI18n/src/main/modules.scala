package lila.core.i18n

enum I18nModule:
  case traffic, site, arena, emails, learn, activity, notation, study, `class`, contact, appeal, patron,
    coach,
    broadcast, streamer, tfa, settings, preferences, team, perfStat, search, tourname, faq, lag, swiss,
    puzzle, puzzleTheme, challenge, storm, ublog, insight, keyboardMove, timeago, oauthScope,
    video, voiceCommands, onboarding, features, nvui, variant, recap, app, threeKingdoms, inbox, jungleLearn,
    xiangqiLearn, ancientManuals, gameCatalog, openingTrainer
object I18nModule:
  type Selector = I18nModule.type => I18nModule
