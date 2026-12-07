// Generated
interface I18nFormat {
  (...args: (string | number)[]): string; // formatted
  asArray: <T>(...args: T[]) => (T | string)[]; // vdom
}
interface I18nPlural {
  (quantity: number, ...args: (string | number)[]): string; // pluralSame
  asArray: <T>(quantity: number, ...args: T[]) => (T | string)[]; // vdomPlural / plural
}
interface I18n {
  /** global noarg key lookup */
  (key: string): string;
  quantity: (count: number) => 'zero' | 'one' | 'two' | 'few' | 'many' | 'other';

  activity: {
    /** Activity */
    activity: string;
    /** Competed in %s Swiss tournaments */
    competedInNbSwissTournaments: I18nPlural;
    /** Competed in %s Arena tournaments */
    competedInNbTournaments: I18nPlural;
    /** Completed %s correspondence games */
    completedNbGames: I18nPlural;
    /** Completed %1$s %2$s correspondence games */
    completedNbVariantGames: I18nPlural;
    /** Created %s new studies */
    createdNbStudies: I18nPlural;
    /** Started following %s players */
    followedNbPlayers: I18nPlural;
    /** Gained %s new followers */
    gainedNbFollowers: I18nPlural;
    /** Hosted a live stream */
    hostedALiveStream: string;
    /** Hosted %s simultaneous exhibitions */
    hostedNbSimuls: I18nPlural;
    /** in %1$s correspondence games */
    inNbCorrespondenceGames: I18nPlural;
    /** Participated in %s simultaneous exhibitions */
    joinedNbSimuls: I18nPlural;
    /** Joined %s teams */
    joinedNbTeams: I18nPlural;
    /** Played %1$s %2$s games */
    playedNbGames: I18nPlural;
    /** Played %1$s moves */
    playedNbMoves: I18nPlural;
    /** Posted %1$s messages in %2$s */
    postedNbMessages: I18nPlural;
    /** Ranked #%1$s in %2$s */
    rankedInSwissTournament: I18nFormat;
    /** Ranked #%1$s (top %2$s%%) with %3$s games in %4$s */
    rankedInTournament: I18nPlural;
    /** Joined LiXiangQi */
    signedUp: string;
    /** Solved %s training puzzles */
    solvedNbPuzzles: I18nPlural;
    /** Supported lixiangqi for %1$s months as a %2$s */
    supportedNbMonths: I18nPlural;
  };
  app: {
    /** all releases */
    allReleases: string;
    /** Download on the Apple App Store */
    downloadOnAppleAppStore: string;
    /** Download on F-Droid */
    downloadOnFdroid: string;
    /** Download on Google Play */
    downloadOnGooglePlay: string;
    /** If the app does not open automatically, tap the "%s" button. */
    ifAppDoesNotOpenAutomatically: I18nFormat;
    /** Lixiangqi Mobile App */
    lichessMobileApp: string;
    /** Lixiangqi mobile screen */
    lichessMobileScreen: string;
    /** Open the Lixiangqi app */
    openTheApp: string;
    /** Returning to the Lixiangqi app */
    returningToApp: string;
    /** View %s on GitHub */
    viewAllReleases: I18nFormat;
  };
  appeal: {
    /** Your account is muted. */
    accountMuted: string;
    /** Read our %s. Failure to comply with the communication guidelines may result in your account being muted. */
    accountMutedInfo: I18nFormat;
    /** Your account is banned from joining arena tournaments. */
    arenaBanned: string;
    /** blog rules */
    blogRules: string;
    /** Your account is marked for rating manipulation. */
    boosterMarked: string;
    /** We define this as deliberately manipulating a rating by losing games on purpose or by playing against another account that is deliberately losing games. */
    boosterMarkedInfo: string;
    /** Your account is not marked or restricted. You're all good! */
    cleanAllGood: string;
    /** Your account was closed by moderators. */
    closedByModerators: string;
    /** communication guidelines */
    communicationGuidelines: string;
    /** Your account has been restricted for using external assistance in games. */
    engineMarked: string;
    /** We define this as using any external help to reinforce your knowledge and/or calculation skills to gain an unfair advantage over your opponent. See the %s page for more details. */
    engineMarkedInfo: I18nFormat;
    /** Your account has been excluded from leaderboards. */
    excludedFromLeaderboards: string;
    /** We define this as using any unfair way to get on the leaderboard. */
    excludedFromLeaderboardsInfo: string;
    /** Fair Play */
    fairPlay: string;
    /** Your blogs have been hidden by moderators. */
    hiddenBlog: string;
    /** Make sure to read again our %s. */
    hiddenBlogInfo: I18nFormat;
    /** You have a play timeout. */
    playTimeout: string;
    /** Your account is banned from tournaments with real prizes. */
    prizeBanned: string;
    /** Your account is temporarily restricted from playing. */
    temporarilyRestrictedFromPlaying: string;
  };
  arena: {
    /** All averages on this page are %s. */
    allAveragesAreX: I18nFormat;
    /** Allow Berserk */
    allowBerserk: string;
    /** Let players halve their clock time to gain an extra point */
    allowBerserkHelp: string;
    /** Let players discuss in a chat room */
    allowChatHelp: string;
    /** Arena */
    arena: string;
    /** Arena streaks */
    arenaStreaks: string;
    /** After 2 wins, consecutive wins grant 4 points instead of 2. */
    arenaStreaksHelp: string;
    /** Arena tournaments */
    arenaTournaments: string;
    /** Average performance */
    averagePerformance: string;
    /** Average score */
    averageScore: string;
    /** Berserk */
    berserk: string;
    /** When a player clicks the Berserk button at the beginning of the game, they lose half of their clock time, but the win is worth one extra tournament point. */
    berserkAnswer: string;
    /** Berserk rate */
    berserkRate: string;
    /** Best results */
    bestResults: string;
    /** Created */
    created: string;
    /** Custom start date */
    customStartDate: string;
    /** In your own local timezone. This overrides the "Time before tournament starts" setting */
    customStartDateHelp: string;
    /** Defender */
    defender: string;
    /** Drawing the game within the first %s moves will earn neither player any points. */
    drawingWithinNbMoves: I18nPlural;
    /** Draw streaks: When a player has consecutive draws in an arena, only the first draw scores a point unless the game lasts more than %s moves. The draw streak can only be broken by a win, not a loss or a draw. */
    drawStreakStandard: I18nFormat;
    /** The minimum game length for drawn games to award points differs by variant. The table below lists the threshold for each variant. */
    drawStreakVariants: string;
    /** Edit team battle */
    editTeamBattle: string;
    /** Edit tournament */
    editTournament: string;
    /** Arena History */
    history: string;
    /** How are scores calculated? */
    howAreScoresCalculated: string;
    /** A win has a base score of 2 points, a draw 1 point, and a loss is worth no points. */
    howAreScoresCalculatedAnswer: string;
    /** How does it end? */
    howDoesItEnd: string;
    /** The tournament has a countdown clock. When it reaches zero, the tournament rankings are frozen, and the winner is announced. Games in progress must be finished, however, they don't count for the tournament. */
    howDoesItEndAnswer: string;
    /** How does the pairing work? */
    howDoesPairingWork: string;
    /** At the start of the tournament, players are paired based on their rating. */
    howDoesPairingWorkAnswer: string;
    /** How is the winner decided? */
    howIsTheWinnerDecided: string;
    /** When the tournament time limit expires, the player with the most points is declared the winner. */
    howIsTheWinnerDecidedAnswer: string;
    /** Is it rated? */
    isItRated: string;
    /** This tournament is *not* rated and will *not* affect your rating. */
    isNotRated: string;
    /** This tournament is rated and will affect your rating. */
    isRated: string;
    /** medians */
    medians: string;
    /** Minimum game length */
    minimumGameLength: string;
    /** My tournaments */
    myTournaments: string;
    /** New Team Battle */
    newTeamBattle: string;
    /** No Arena streaks */
    noArenaStreaks: string;
    /** No Berserk allowed */
    noBerserkAllowed: string;
    /** Only titled players */
    onlyTitled: string;
    /** Require an official title to join the tournament */
    onlyTitledHelp: string;
    /** Other important rules */
    otherRules: string;
    /** Pick your team */
    pickYourTeam: string;
    /** Points average */
    pointsAvg: string;
    /** Points sum */
    pointsSum: string;
    /** Your rank average represents your typical finishing position, relative to the total number of players in each tournament. */
    rankAverageHelp: string;
    /** Rank average */
    rankAvg: string;
    /** The rank average is a percentage of your ranking. Lower is better. */
    rankAvgHelp: string;
    /** Last played */
    recentlyPlayed: string;
    /** Share this URL to let people join: %s */
    shareUrl: I18nFormat;
    /** Some tournaments are rated and will affect your rating. */
    someRated: string;
    /** There is a countdown for your first move. Failing to make a move within this time will forfeit the game to your opponent. */
    thereIsACountdown: string;
    /** This is a private tournament */
    thisIsPrivate: string;
    /** Total */
    total: string;
    /** The tournament pairings are now closed. */
    tournamentPairingsAreNowClosed: string;
    /** Tournament shields */
    tournamentShields: string;
    /** Tournament stats */
    tournamentStats: string;
    /** Tournament winners */
    tournamentWinners: string;
    /** Variant */
    variant: string;
    /** View all %s teams */
    viewAllXTeams: I18nPlural;
    /** Which team will you represent in this battle? */
    whichTeamWillYouRepresentInThisBattle: string;
    /** You will be notified when the tournament starts, so feel free to leave this tab idle. */
    willBeNotified: string;
    /** You must join one of these teams to participate! */
    youMustJoinOneOfTheseTeamsToParticipate: string;
  };
  broadcast: {
    /** About broadcasts */
    aboutBroadcasts: string;
    /** Add a round */
    addRound: string;
    /** Age */
    age: string;
    /** View all broadcasts by month */
    allBroadcastsByMonth: string;
    /** All teams */
    allTeams: string;
    /** Back to live move */
    backToLiveMove: string;
    /** Biography */
    biography: string;
    /** Biography source URLs (one per line) */
    biographySources: string;
    /** Boards */
    boards: string;
    /** Boards can be loaded with a source or via the %s */
    boardsCanBeLoaded: I18nFormat;
    /** Born */
    born: string;
    /** Boys */
    boysTournament: string;
    /** Boys U%s */
    boysUnderXAgeTournament: I18nFormat;
    /** Broadcast calendar */
    broadcastCalendar: string;
    /** Broadcasts */
    broadcasts: string;
    /** Games */
    catalogGames: string;
    /** Last played */
    catalogLastSeen: string;
    /** Titled players and their recorded games. Statistics reflect our catalog coverage. */
    catalogPlayerDescription: string;
    /** Score */
    catalogScore: string;
    /** Community broadcast */
    communityBroadcast: string;
    /** Created and managed by %s. */
    createdAndManagedBy: I18nFormat;
    /** Current game URL */
    currentGameUrl: string;
    /** Keeping the default name will automatically translate it to all other languages. */
    defaultRoundNameHelp: string;
    /** Definitively delete the round and all its games. */
    definitivelyDeleteRound: string;
    /** Definitively delete the entire tournament, all its rounds and all its games. */
    definitivelyDeleteTournament: string;
    /** Delete all games of this round. The source will need to be active in order to re-create them. */
    deleteAllGamesOfThisRound: string;
    /** Delete this round */
    deleteRound: string;
    /** Delete this tournament */
    deleteTournament: string;
    /** Xiangqi player not found */
    directoryPlayerNotFound: string;
    /** Pro Players */
    directoryPlayers: string;
    /** Player directory profile */
    directoryProfile: string;
    /** No matching Xiangqi player directory entry is available. */
    directoryUnavailable: string;
    /** Download all rounds */
    downloadAllRounds: string;
    /** Edit player profile */
    editProfile: string;
    /** Edit round study */
    editRoundStudy: string;
    /** Embed this broadcast in your website */
    embedThisBroadcast: string;
    /** Federation */
    federation: string;
    /** Finals */
    finals: string;
    /** Full event description */
    fullDescription: string;
    /** Optional long description of the event. You can use %1$s for additional formatting options. Length must be less than %2$s characters. */
    fullDescriptionHelp: I18nFormat;
    /** Game Points */
    gamePoints: string;
    /** Games in this tournament */
    gamesThisTournament: string;
    /** Game %s */
    gameX: I18nFormat;
    /** Girls */
    girlsTournament: string;
    /** Girls U%s */
    girlsUnderXAgeTournament: I18nFormat;
    /** How to use Lixiangqi Broadcasts. */
    howToUseLichessBroadcasts: string;
    /** Find more options on the %s. */
    iframeHelp: I18nFormat;
    /** Knockouts */
    knockouts: string;
    /** Last recorded team */
    lastRecordedTeam: string;
    /** Live board */
    liveboard: string;
    /** Live tournament broadcasts */
    liveBroadcasts: string;
    /** Matches */
    matches: string;
    /** Match History */
    matchHistory: string;
    /** Match Points */
    matchPoints: string;
    /** Men */
    menTournament: string;
    /** My broadcasts */
    myBroadcasts: string;
    /** %s broadcasts */
    nbBroadcasts: I18nPlural;
    /** %s viewers */
    nbViewers: I18nPlural;
    /** New live broadcast */
    newBroadcast: string;
    /** No boards yet. These will appear once games are uploaded. */
    noBoardsYet: string;
    /** No players found. */
    noPlayersFound: string;
    /** The broadcast has not yet started. */
    notYetStarted: string;
    /** Official standings */
    officialStandings: string;
    /** Official website */
    officialWebsite: string;
    /** Ongoing */
    ongoing: string;
    /** Open in Lixiangqi */
    openLichess: string;
    /** Open */
    openTournament: string;
    /** Open U%s */
    openUnderXAgeTournament: I18nFormat;
    /** Optional details */
    optionalDetails: string;
    /** Overview */
    overview: string;
    /** Past broadcasts */
    pastBroadcasts: string;
    /** Permanently delete this tournament, including all rounds and games? */
    permanentlyDeleteTournament: string;
    /** Player federations */
    playerFederations: string;
    /** Source */
    playerSource: string;
    /** Published */
    playerSourceDate: string;
    /** Quarterfinals */
    quarterfinals: string;
    /** Rating category */
    ratingCategory: string;
    /** Rating diff */
    ratingDiff: string;
    /** Recent tournaments */
    recentTournaments: string;
    /** Recorded title */
    recordedTitle: string;
    /** Registered affiliation */
    registeredTeam: string;
    /** Regulations */
    regulations: string;
    /** Optional: replace player names, ratings and titles */
    replacePlayerTags: string;
    /** Reset this round */
    resetRound: string;
    /** Revoked title */
    revokedTitle: string;
    /** Round name */
    roundName: string;
    /** Round %s */
    roundX: I18nFormat;
    /** Score */
    score: string;
    /** Search for players */
    searchPlayers: string;
    /** Semifinals */
    semifinals: string;
    /** Show player scores based on game results */
    showScores: string;
    /** Since you chose to hide the results, all the preview boards are empty to avoid spoilers. */
    sinceHideResults: string;
    /** Up to 64 Lixiangqi game IDs, separated by spaces. */
    sourceGameIds: string;
    /** PGN Source URL */
    sourceSingleUrl: string;
    /** URL that Lixiangqi will check to get PGN updates. It must be publicly accessible from the Internet. */
    sourceUrlHelp: string;
    /** Standings are calculated using broadcasted games and may differ from official results. */
    standingsDisclaimer: string;
    /** Optional, if you know when the event starts */
    startDateHelp: string;
    /** Start date in the tournament local timezone: %s */
    startDateTimeZone: I18nFormat;
    /** Starts after %s */
    startsAfter: I18nFormat;
    /** The broadcast will start very soon. */
    startVerySoon: string;
    /** Subscribed broadcasts */
    subscribedBroadcasts: string;
    /** Subscribe to be notified when each round starts. You can toggle bell or push notifications for broadcasts in your account preferences. */
    subscribeTitle: string;
    /** Team Results */
    teamResults: string;
    /** Teams */
    teams: string;
    /** The following term(s) will be automatically translated: %s. */
    termsAutomaticallyTranslated: I18nFormat;
    /** The new round will have the same members and contributors as the previous one. */
    theNewRoundHelp: string;
    /** Tiebreaks */
    tiebreaks: string;
    /** Time zone */
    timezone: string;
    /** Top 10 rating */
    top10Rating: string;
    /** Top players */
    topPlayers: string;
    /** Short tournament description */
    tournamentDescription: string;
    /** Tournament format */
    tournamentFormat: string;
    /** Event location */
    tournamentLocation: string;
    /** Event name */
    tournamentName: string;
    /** U%s */
    underXAgeTournament: I18nFormat;
    /** U%s */
    underXEloTournament: I18nFormat;
    /** Unrated */
    unrated: string;
    /** Upcoming */
    upcoming: string;
    /** Upload tournament image */
    uploadImage: string;
    /** Webmasters page */
    webmastersPage: string;
    /** Women */
    womenTournament: string;
  };
  challenge: {
    /** Cannot challenge due to provisional %s rating. */
    cannotChallengeDueToProvisionalXRating: I18nFormat;
    /** Challenge accepted! */
    challengeAccepted: string;
    /** Challenge cancelled. */
    challengeCanceled: string;
    /** Challenge declined. */
    challengeDeclined: string;
    /** Challenges: %1$s */
    challengesX: I18nFormat;
    /** Challenge */
    challengeToPlay: string;
    /** Please send me a casual challenge instead. */
    declineCasual: string;
    /** I'm not accepting challenges at the moment. */
    declineGeneric: string;
    /** This is not the right time for me, please ask again later. */
    declineLater: string;
    /** I'm not accepting challenges from bots. */
    declineNoBot: string;
    /** I'm only accepting challenges from bots. */
    declineOnlyBot: string;
    /** Please send me a rated challenge instead. */
    declineRated: string;
    /** I'm not accepting variant challenges right now. */
    declineStandard: string;
    /** I'm not accepting challenges with this time control. */
    declineTimeControl: string;
    /** This time control is too fast for me, please challenge again with a slower game. */
    declineTooFast: string;
    /** This time control is too slow for me, please challenge again with a faster game. */
    declineTooSlow: string;
    /** I'm not willing to play this variant right now. */
    declineVariant: string;
    /** Or invite a Lixiangqi user: */
    inviteLichessUser: string;
    /** Please register to send challenges to this user. */
    registerToSendChallenges: string;
    /** %s does not accept challenges. */
    xDoesNotAcceptChallenges: I18nFormat;
    /** %s only accepts challenges from friends. */
    xOnlyAcceptsChallengesFromFriends: I18nFormat;
    /** You cannot challenge %s. */
    youCannotChallengeX: I18nFormat;
    /** Your %1$s rating is too far from %2$s. */
    yourXRatingIsTooFarFromY: I18nFormat;
  };
  class: {
    /** Add Lixiangqi usernames to invite them as teachers. One per line. */
    addLichessUsernames: string;
    /** Add student */
    addStudent: string;
    /** A link to the class will be automatically added at the end of the message, so you don't need to include it yourself. */
    aLinkToTheClassWillBeAdded: string;
    /** Allow messages between students */
    allowMessagingBetweenStudents: string;
    /** This only applies to the accounts you have created for your students. */
    allowMessagingBetweenStudentsDesc: string;
    /** An invitation has been sent to %s */
    anInvitationHasBeenSentToX: I18nFormat;
    /** Apply to be a Lixiangqi Teacher */
    applyToBeLichessTeacher: string;
    /** Class description */
    classDescription: string;
    /** Class name */
    className: string;
    /** Class news */
    classNews: string;
    /** Click the link to view the invitation: */
    clickToViewInvitation: string;
    /** Close class */
    closeClass: string;
    /** The student will never be able to use this account again. Closing is final. Make sure the student understands and agrees. */
    closeDesc1: string;
    /** You may want to give the student control over the account instead, so they can continue using it. */
    closeDesc2: string;
    /** Close account */
    closeStudent: string;
    /** Close the student account permanently. */
    closeTheAccount: string;
    /** Create a new Lixiangqi account */
    createANewLichessAccount: string;
    /** If the student doesn't have a Lixiangqi account yet, you can create one for them here. */
    createDesc1: string;
    /** No email address is required. A password will be generated, and you will have to give it to the student so they can sign in. */
    createDesc2: string;
    /** Important: a student must not have multiple accounts. */
    createDesc3: string;
    /** If they already have one, use the invite form instead. */
    createDesc4: string;
    /** create more classes */
    createMoreClasses: string;
    /** Create multiple Lixiangqi accounts at once */
    createMultipleAccounts: string;
    /** Only create accounts for real students. Do not use this to make multiple accounts for yourself. You would get banned. */
    createStudentWarning: string;
    /** Declined */
    declined: string;
    /** Edit news */
    editNews: string;
    /** Expiration %s */
    expirationInMomentFromNow: I18nFormat;
    /** Features */
    features: string;
    /** 100% free for all, forever, with no ads or trackers */
    freeForAllForever: string;
    /** Generate a new password for the student */
    generateANewPassword: string;
    /** Generate a new username */
    generateANewUsername: string;
    /** You are invited to join the class "%s" as a student. */
    invitationToClass: I18nFormat;
    /** Invite */
    invite: string;
    /** Invite a Lixiangqi account */
    inviteALichessAccount: string;
    /** If the student already has a Lixiangqi account, you can invite them to the class. */
    inviteDesc1: string;
    /** They will receive a message on Lixiangqi with a link to join the class. */
    inviteDesc2: string;
    /** Important: only invite students you know, and who actively want to join the class. */
    inviteDesc3: string;
    /** Never send unsolicited invites to arbitrary players. */
    inviteDesc4: string;
    /** Invited to %1$s by %2$s */
    invitedToXByY: I18nFormat;
    /** Invite the student back */
    inviteTheStudentBack: string;
    /** Active */
    lastActiveDate: string;
    /** Classes */
    lichessClasses: string;
    /** Lixiangqi profile %1$s created for %2$s. */
    lichessProfileXCreatedForY: I18nFormat;
    /** Lixiangqi username */
    lichessUsername: string;
    /** Make sure you copy or write down the password now. You will never be able to see it again! */
    makeSureToCopy: string;
    /** Managed */
    managed: string;
    /** Note that a class can have up to %1$s students. To manage more students, %2$s. */
    maxStudentsNote: I18nFormat;
    /** Message all students about new class material */
    messageAllStudents: string;
    /** Move to another class */
    moveToAnotherClass: string;
    /** Move to %s */
    moveToClass: I18nFormat;
    /** You can also %s to create multiple Lixiangqi accounts from a list of student names. */
    multipleAccsFormDescription: I18nFormat;
    /** N/A */
    na: string;
    /** %s pending invitations */
    nbPendingInvitations: I18nPlural;
    /** %s students */
    nbStudents: I18nPlural;
    /** %s teachers */
    nbTeachers: I18nPlural;
    /** New class */
    newClass: string;
    /** News */
    news: string;
    /** All class news in a single field. */
    newsEdit1: string;
    /** Add the recent news at the top. Don't delete previous news. */
    newsEdit2: string;
    /** Separate news with --- */
    newsEdit3: string;
    /** No classes yet. */
    noClassesYet: string;
    /** No removed students */
    noRemovedStudents: string;
    /** No students in the class, yet. */
    noStudents: string;
    /** Nothing here, yet. */
    nothingHere: string;
    /** Notify all students */
    notifyAllStudents: string;
    /** Only visible to the class teachers */
    onlyVisibleToTeachers: string;
    /** or */
    orSeparator: string;
    /** Over days */
    overDays: string;
    /** Overview */
    overview: string;
    /** Password: %s */
    passwordX: I18nFormat;
    /** Pending */
    pending: string;
    /** Private. Will never be shown outside the class. Helps you remember who the student is. */
    privateWillNeverBeShown: string;
    /** Progress */
    progress: string;
    /** Quick login code */
    quickLoginCode: string;
    /** Quick login codes */
    quickLoginCodes: string;
    /** Use these codes on %s to log your students into Lixiangqi. */
    quickLoginCodesDesc1: I18nFormat;
    /** When the codes expire, your students will remain logged in, until they manually log out. */
    quickLoginCodesDesc2: string;
    /** Quickly generate safe usernames and passwords for students */
    quicklyGenerateSafeUsernames: string;
    /** Real name */
    realName: string;
    /** Real, unique email address of the student. We will send a confirmation email to it, with a link to graduate the account. */
    realUniqueEmail: string;
    /** Graduate */
    release: string;
    /** A graduated account cannot be set to <i>managed</i> again. The student will be able to disable kid mode and reset password themselves. */
    releaseDesc1: string;
    /** The student will remain in the class after their account is graduated. */
    releaseDesc2: string;
    /** Graduate the account so the student can manage it autonomously. */
    releaseTheAccount: string;
    /** Removed by %s */
    removedByX: I18nFormat;
    /** Removed */
    removedStudents: string;
    /** Remove student */
    removeStudent: string;
    /** Reopen */
    reopen: string;
    /** Reset password */
    resetPassword: string;
    /** Send a message to all students. */
    sendAMessage: string;
    /** Student: %1$s */
    studentCredentials: I18nFormat;
    /** Students */
    students: string;
    /** Real names of students, one per line */
    studentsRealNamesOnePerLine: string;
    /** Teach classes of Xiangqi students with the Lixiangqi Classes tool suite. */
    teachClassesOfChessStudents: string;
    /** Teachers */
    teachers: string;
    /** Teachers of the class */
    teachersOfTheClass: string;
    /** Teachers: %s */
    teachersX: I18nFormat;
    /** This student account is managed */
    thisStudentAccountIsManaged: string;
    /** Time playing */
    timePlaying: string;
    /** Track student progress in games and puzzles */
    trackStudentProgress: string;
    /** Upgrade from managed to autonomous */
    upgradeFromManaged: string;
    /** use this form */
    useThisForm: string;
    /** %1$s over last %2$s */
    variantXOverLastY: I18nFormat;
    /** Visible by both teachers and students of the class */
    visibleByBothStudentsAndTeachers: string;
    /** Welcome to your class: %s. */
    welcomeToClass: I18nFormat;
    /** Win rate */
    winrate: string;
    /** %s already has a pending invitation */
    xAlreadyHasAPendingInvitation: I18nFormat;
    /** %1$s is in kid mode and can't receive messages. Please send them the invitation link manually: %2$s */
    xIsAKidAccountWarning: I18nFormat;
    /** %s is now a student of the class */
    xisNowAStudentOfTheClass: I18nFormat;
    /** You accepted this invitation. */
    youAcceptedThisInvitation: string;
    /** You declined this invitation. */
    youDeclinedThisInvitation: string;
    /** You have been invited by %s. */
    youHaveBeenInvitedByX: I18nFormat;
  };
  coach: {
    /** About me */
    aboutMe: string;
    /** Accepting students */
    accepting: string;
    /** All countries */
    allCountries: string;
    /** Are you a great xiangqi coach with a %s? */
    areYouCoach: I18nFormat;
    /** Availability */
    availability: string;
    /** Best skills */
    bestSkills: string;
    /** Confirm your title here and we will review your application. */
    confirmTitle: string;
    /** Hourly rate */
    hourlyRate: string;
    /** Languages */
    languages: string;
    /** Last login */
    lastLogin: string;
    /** Lixiangqi coach */
    lichessCoach: string;
    /** Lixiangqi coaches */
    lichessCoaches: string;
    /** Lixiangqi rating */
    lichessRating: string;
    /** Location */
    location: string;
    /** recognized xiangqi title */
    nmOrFideTitle: string;
    /** No coaches found. */
    noCoachesFound: string;
    /** Not accepting students at the moment */
    notAccepting: string;
    /** Other experiences */
    otherExperiences: string;
    /** Playing experience */
    playingExperience: string;
    /** Public studies */
    publicStudies: string;
    /** Rating */
    rating: string;
    /** Send us an email at %s and we will review your application. */
    sendApplication: I18nFormat;
    /** Send a private message */
    sendPM: string;
    /** Teaching experience */
    teachingExperience: string;
    /** Teaching methodology */
    teachingMethod: string;
    /** View %s Lixiangqi profile */
    viewXProfile: I18nFormat;
    /** %s coaches Xiangqi students */
    xCoachesStudents: I18nFormat;
    /** YouTube videos */
    youtubeVideos: string;
  };
  contact: {
    /** However if you indeed used engine assistance, even just once, then your account is unfortunately lost. */
    accountLost: string;
    /** I need account support */
    accountSupport: string;
    /** Authorisation to use Lixiangqi */
    authorizationToUse: string;
    /** Appeal for a ban or IP restriction */
    banAppeal: string;
    /** In certain circumstances when playing against a bot account, a rated game may not award points if we determine that the player is abusing the bot for rating points. */
    botRatingAbuse: string;
    /** Broadcast a tournament on Lixiangqi */
    broadcastTournamentOnLichess: string;
    /** Buying Lixiangqi */
    buyingLichess: string;
    /** It is called the flying general rule and is one of the rules of Xiangqi. */
    calledEnPassant: string;
    /** We can't change more than the case. For technical reasons, it's downright impossible. */
    cantChangeMore: string;
    /** It's not possible to clear your game history, puzzle history, or ratings. */
    cantClearHistory: string;
    /** If you imported the game, or started it from a position, make sure the generals and pieces are placed legally. */
    castlingImported: string;
    /** The two generals may not face each other on the same file with no pieces between them. */
    castlingPrevented: string;
    /** Make sure you understand the flying general rule */
    castlingRules: string;
    /** Visit this page to change the case of your username */
    changeUsernameCase: string;
    /** You can close your account on this page */
    closeYourAccount: string;
    /** Collaboration, legal, commercial */
    collaboration: string;
    /** Contact */
    contact: string;
    /** Contact Lixiangqi */
    contactLichess: string;
    /** Credit is appreciated but not required. */
    creditAppreciated: string;
    /** Do not ask us by email to close an account, we won't do it. */
    doNotAskByEmail: string;
    /** Do not ask us by email to reopen an account, we won't do it. */
    doNotAskByEmailToReopen: string;
    /** Do not deny having cheated. If you want to be allowed to create a new account, just admit to what you did, and show that you understood that it was a mistake. */
    doNotDeny: string;
    /** Please do not send direct messages to moderators. */
    doNotMessageModerators: string;
    /** Do not report players in the forum. */
    doNotReportInForum: string;
    /** Do not send us report emails. */
    doNotSendReportEmails: string;
    /** Complete a password reset to remove your second factor */
    doPasswordReset: string;
    /** Engine or cheat mark */
    engineAppeal: string;
    /** Error page */
    errorPage: string;
    /** Please explain your request clearly and thoroughly. State your Lixiangqi username, and any information that could help us help you. */
    explainYourRequest: string;
    /** False positives do happen sometimes, and we're sorry about that. */
    falsePositives: string;
    /** According to the WXF Laws of Xiangqi §6.9, if a checkmate is possible with any legal sequence of moves, then the game is not a draw */
    fideMate: string;
    /** I forgot my password */
    forgotPassword: string;
    /** I forgot my username */
    forgotUsername: string;
    /** Please describe what the bug looks like, what you expected to happen instead, and the steps to reproduce the bug. */
    howToReportBug: string;
    /** I can't log in */
    iCantLogIn: string;
    /** If your appeal is legitimate, we will lift the ban ASAP. */
    ifLegit: string;
    /** If you want to officially broadcast a tournament on Lixiangqi, or have any questions about our broadcasts: */
    ifYouWantToBroadcastClause1: string;
    /** Please contact our Broadcast Team at %1$s or on %2$s. */
    ifYouWantToBroadcastClause2: I18nFormat;
    /** Illegal general position */
    illegalCastling: string;
    /** Illegal pawn capture */
    illegalPawnCapture: string;
    /** Insufficient mating material */
    insufficientMaterial: string;
    /** It can be possible to checkmate with limited material, depending on the opponent's pieces and general position. */
    knightMate: string;
    /** Learn how to make your own broadcasts on Lixiangqi */
    learnHowToMakeBroadcasts: string;
    /** I lost access to my two-factor authentication codes */
    lost2FA: string;
    /** block all ads and trackers */
    monetiseBlockAllAdsAndTrackers: string;
    /** We encourage everyone to %s. */
    monetiseEncourageEveryoneTo: I18nFormat;
    /** We will never display any kind of ads, we won't track our players, and we won't sell or buy traffic or users. */
    monetiseNoAdsTrackingOrTraffic: string;
    /** Please do not email us about marketing, tracking, or advertising. */
    monetiseNoMarketingEmail: string;
    /** We are not interested in any way of monetising Lixiangqi. */
    monetiseNotInterested: string;
    /** Monetising Lixiangqi */
    monetizing: string;
    /** I didn't receive my confirmation email */
    noConfirmationEmail: string;
    /** None of the above */
    noneOfTheAbove: string;
    /** No rating points were awarded */
    noRatingPoints: string;
    /** Only reporting players through the report form is effective. */
    onlyReports: string;
    /** However, you can close your current account, and create a new one. */
    orCloseAccount: string;
    /** Other restriction */
    otherRestriction: string;
    /** our Discord server */
    ourDiscordServer: string;
    /** Make sure you have played a rated game. Casual games do not affect your rating. */
    ratedGame: string;
    /** You can reopen your account on this page. */
    reopenOnThisPage: string;
    /** In the Lixiangqi Discord server */
    reportBugInDiscord: string;
    /** In the Lixiangqi Feedback section of the forum */
    reportBugInForum: string;
    /** If you faced an error page, you may report it: */
    reportErrorPage: string;
    /** As a Lixiangqi mobile app issue on GitHub */
    reportMobileIssue: string;
    /** As a Lixiangqi website issue on GitHub */
    reportWebsiteIssue: string;
    /** You may send an appeal to %s. */
    sendAppealTo: I18nFormat;
    /** Send us an email at %s. */
    sendEmailAt: I18nFormat;
    /** To report a player, use the report form */
    toReportAPlayerUseForm: string;
    /** Try this little interactive game to practice general safety in Xiangqi */
    tryCastling: string;
    /** Try this little interactive game to learn more about the flying general rule. */
    tryEnPassant: string;
    /** You can show it in your videos, and you can print screenshots of Lixiangqi in your books. */
    videosAndBooks: string;
    /** Visit this page to solve the issue */
    visitThisPage: string;
    /** To show your title on your Lixiangqi profile, and participate in Titled Arenas, visit the title confirmation page */
    visitTitleConfirmation: string;
    /** I want to change my username */
    wantChangeUsername: string;
    /** I want to clear my history or rating */
    wantClearHistory: string;
    /** I want to close my account */
    wantCloseAccount: string;
    /** I want to reopen my account */
    wantReopen: string;
    /** I want to report a player */
    wantReport: string;
    /** I want to report a bug */
    wantReportBug: string;
    /** I want my title displayed on Lixiangqi */
    wantTitle: string;
    /** You are welcome to use Lixiangqi for your activity, even commercial. */
    welcomeToUse: string;
    /** What can we help you with? */
    whatCanWeHelpYouWith: string;
    /** You can also reach that page by clicking the %s report button on a profile page. */
    youCanAlsoReachReportPage: I18nFormat;
    /** You can login with the email address you signed up with */
    youCanLoginWithEmail: string;
  };
  emails: {
    /** To contact us, please use %s. */
    common_contact: I18nFormat;
    /** (Link not working? Try pasting it into your browser!) */
    common_linkNotWorking: string;
    /** This is a service email related to your use of %s. */
    common_note: I18nFormat;
    /** (Clicking not working? Try pasting it into your browser!) */
    common_orPaste: string;
    /** To confirm you have access to this email, please click the link below: */
    emailChange_click: string;
    /** You have requested to change your email address. */
    emailChange_intro: string;
    /** Confirm new email address, %s */
    emailChange_subject: I18nFormat;
    /** Click the link to enable your LiXiangQi account: */
    emailConfirm_click: string;
    /** Thanks for registering with LiXiangQi! */
    emailConfirm_intro: string;
    /** If you did not register with LiXiangQi, you can safely ignore this message. The unconfirmed account and all traces of your email address will be deleted from our system after 48 hours. */
    emailConfirm_justIgnore: string;
    /** Confirm your lixiangqi.com account, %s */
    emailConfirm_subject: I18nFormat;
    /** Log in to lixiangqi.com, %s */
    logInToLichess: I18nFormat;
    /** Enter this code in the LiXiangQi app: %s */
    mobileVerificationBody: I18nFormat;
    /** Your LiXiangQi verification code */
    mobileVerificationSubject: string;
    /** If you made this request, click the link below. If not, you can ignore this email. */
    passwordReset_clickOrIgnore: string;
    /** We received a request to reset the password for your account. */
    passwordReset_intro: string;
    /** Reset your lixiangqi.com password, %s */
    passwordReset_subject: I18nFormat;
    /** Enjoy your next game. See you across the board! */
    welcome_closing: string;
    /** Edit your profile */
    welcome_editProfile: string;
    /** Your LiXiangQi account is ready. Whether you are learning the rules or returning to the board, we are glad you are here. */
    welcome_intro: string;
    /** Play xiangqi */
    welcome_play: string;
    /** Start a game from the home page. For a relaxed first game, try playing against the computer. */
    welcome_playTip: string;
    /** Make yourself at home */
    welcome_profile: string;
    /** Add a short introduction to your profile so other players can get to know you. */
    welcome_profileTip: string;
    /** Try a puzzle */
    welcome_puzzles: string;
    /** Practice spotting threats and finding winning moves. Take your time: look for checks, captures, and what your opponent might do next. */
    welcome_puzzlesTip: string;
    /** Welcome to lixiangqi.com, %s */
    welcome_subject: I18nFormat;
    /** View your profile */
    welcome_viewProfile: string;
  };
  faq: {
    /** Accounts */
    accounts: string;
    /** The centipawn is the unit of measure used in Xiangqi engine analysis as representation of the advantage. A centipawn is equal to 1/100th of a pawn. Therefore 100 centipawns = 1 pawn. These values play no formal role in the game but are useful to players and engines when evaluating positions. */
    acplExplanation: string;
    /** We regularly receive messages from users asking us for help to stop them from playing too much. */
    adviceOnMitigatingAddiction: I18nFormat;
    /** an hourly Bullet tournament */
    aHourlyBulletTournament: string;
    /** Are there websites based on Lixiangqi? */
    areThereWebsitesBasedOnLichess: string;
    /** many national master titles */
    asWellAsManyNMtitles: string;
    /** Lixiangqi time controls are based on estimated game duration = %1$s. */
    basedOnGameDuration: I18nFormat;
    /** being a patron */
    beingAPatron: string;
    /** be in the top 10 in this rating. */
    beInTopTen: string;
    /** breakdown of our costs */
    breakdownOfOurCosts: string;
    /** Can I get the Lixiangqi Master (LM) title? */
    canIbecomeLM: string;
    /** Can I change my username? */
    canIChangeMyUsername: string;
    /** configure */
    configure: string;
    /** I lost a game due to lag/disconnection. Can I get my rank points back? */
    connexionLostCanIGetMyRatingBack: string;
    /** desktop */
    desktop: string;
    /** Why can generals not face each other? */
    discoveringEnPassant: string;
    /** display preferences */
    displayPreferences: string;
    /** (clock initial time in seconds) + 40 × (clock increment) */
    durationFormula: string;
    /** Most browsers can prevent sound from playing on a freshly loaded page to protect users. Imagine if every website could immediately bombard you with audio ads. */
    enableAutoplayForSoundsA: string;
    /** 1. Go to lixiangqi.com */
    enableAutoplayForSoundsChrome: string;
    /** 1. Go to lixiangqi.com */
    enableAutoplayForSoundsChromeSiteInformation: string;
    /** 1. Go to lixiangqi.com */
    enableAutoplayForSoundsFirefox: string;
    /** 1. Click the three dots in the top right corner */
    enableAutoplayForSoundsMicrosoftEdge: string;
    /** Enable autoplay for sounds? */
    enableAutoplayForSoundsQ: string;
    /** 1. Go to lixiangqi.com */
    enableAutoplayForSoundsSafari: string;
    /** Enable or disable notification popups? */
    enableDisableNotificationPopUps: string;
    /** Enable Zen mode in the %1$s, or by pressing %2$s during a game. */
    enableZenMode: I18nFormat;
    /** This is the Xiangqi flying general rule. The Wikipedia article gives a %1$s. */
    explainingEnPassant: I18nFormat;
    /** Fair Play */
    fairPlay: string;
    /** fair play page */
    fairPlayPage: string;
    /** FAQ */
    faqAbbreviation: string;
    /** fewer lobby pools */
    fewerLobbyPools: string;
    /** WXF rules */
    fideHandbook: string;
    /** WXF rules %s */
    fideHandbookX: I18nFormat;
    /** You can find out more about %1$s (including a %2$s). If you want to help Lixiangqi by volunteering your time and skills, there are many %3$s. */
    findMoreAndSeeHowHelp: I18nFormat;
    /** Frequently Asked Questions */
    frequentlyAskedQuestions: string;
    /** Gameplay */
    gameplay: string;
    /** ZugAddict was streaming and for the last 2 hours he had been trying to defeat A.I. level 8 in a 1+0 game, without success. Thibault told him that if he successfully did it on stream, he'd get a unique trophy. One hour later, he won the game, and the promise was honoured. */
    goldenZeeExplanation: string;
    /** good introduction */
    goodIntroduction: string;
    /** guidelines */
    guidelines: string;
    /** have played a rated game within the last week for this rating, */
    havePlayedARatedGameAtLeastOneWeekAgo: string;
    /** have played at least 30 rated games in a given rating, */
    havePlayedMoreThanThirtyGamesInThatRating: string;
    /** Hear it pronounced by an expert. */
    hearItPronouncedBySpecialist: string;
    /** How are Bullet, Blitz and other time controls decided? */
    howBulletBlitzEtcDecided: string;
    /** How can I become a moderator? */
    howCanIBecomeModerator: string;
    /** How can I contribute to Lixiangqi? */
    howCanIContributeToLichess: string;
    /** How do ranks and leaderboards work? */
    howDoLeaderoardsWork: string;
    /** How to hide ratings while playing? */
    howToHideRatingWhilePlaying: string;
    /** How do I... */
    howToThreeDots: string;
    /** ≤ %1$ss = %2$s */
    inferiorThanXsEqualYtimeControl: I18nFormat;
    /** In order to get on the %1$s you must: */
    inOrderToAppearsYouMust: I18nFormat;
    /** Losing on time, drawing and insufficient material */
    insufficientMaterial: string;
    /** Is correspondence different from normal Xiangqi? */
    isCorrespondenceDifferent: string;
    /** Not anytime soon. LiXiangQi focuses on xiangqi and Chinese variants. Janggi has its own rules, presentation, and Korean identity, and supporting it properly would require ongoing work. You can play it on %1$s. %2$s. */
    janggiNotPlanned: I18nFormat;
    /** Read why in the blog post */
    janggiReadWhy: string;
    /** What keyboard shortcuts are there? */
    keyboardShortcuts: string;
    /** Some Lixiangqi pages have keyboard shortcuts you can use. Try pressing the '?' key on a study, analysis, puzzle, or game page to list available keyboard shortcuts. */
    keyboardShortcutsExplanation: string;
    /** If your opponent frequently aborts/leaves games, they get "play banned", which means they're temporarily banned from playing games. This is not publicly indicated on their profile. If this behaviour continues, the length of the playban increases - and prolonged behaviour of this nature may lead to account closure. */
    leavingGameWithoutResigningExplanation: string;
    /** lee-shyang-chee */
    leechess: string;
    /** Lixiangqi can optionally send popup notifications, for example when it is your turn or you received a private message. */
    lichessCanOptionnalySendPopUps: string;
    /** Lixiangqi is a combination of live/light/libre and Xiangqi. It is pronounced %1$s. */
    lichessCombinationLiveLightLibrePronounced: I18nFormat;
    /** In the event of one player running out of time, that player will usually lose the game. However, the game is drawn if the position is such that the opponent cannot checkmate the player's general by any possible series of legal moves (%1$s). */
    lichessFollowFIDErules: I18nFormat;
    /** Lixiangqi is powered by donations from patrons and the efforts of a team of volunteers. */
    lichessPoweredByDonationsAndVolunteers: string;
    /** Lixiangqi ratings */
    lichessRatings: string;
    /** Lixiangqi recognises Xiangqi titles gained from over-the-board play, as well as %1$s. Here is a list of common Xiangqi titles: */
    lichessRecognizeAllOTBtitles: I18nFormat;
    /** Lixiangqi training */
    lichessTraining: string;
    /** Lixiangqi userstyles */
    lichessUserstyles: string;
    /** This honorific title is unofficial and only exists on Lixiangqi. */
    lMtitleComesToYouDoNotRequestIt: string;
    /** stand-alone mental health condition */
    mentalHealthCondition: string;
    /** Most browsers prevent sound from playing on newly-visited pages to protect users. */
    mostBrowsersPreventSoundAutoplay: string;
    /** The player has not yet finished enough rated games against %1$s in the rating category. */
    notPlayedEnoughRatedGamesAgainstX: I18nFormat;
    /** The player hasn't played enough recent games. Depending on the number of games you've played, it might take around a year of inactivity for your rating to become provisional again. */
    notPlayedRecently: string;
    /** We did not repeat moves. Why was the game still drawn by repetition? */
    notRepeatedMoves: string;
    /** No. */
    noUpperCaseDot: string;
    /** other ways to help */
    otherWaysToHelp: string;
    /** That trophy is unique in the history of Lixiangqi; nobody other than %1$s will ever have it. */
    ownerUniqueTrophies: I18nFormat;
    /** For more information, please read our %s */
    pleaseReadFairPlayPage: I18nFormat;
    /** positions */
    positions: string;
    /** What is done about players leaving games without resigning? */
    preventLeavingGameWithoutResigning: string;
    /** The question mark means the rating is provisional. Reasons include: */
    provisionalRatingExplanation: string;
    /** have a rating deviation lower than %1$s in standard Xiangqi, and lower than %2$s in variants, */
    ratingDeviationLowerThanXinChessYinVariants: I18nFormat;
    /** Concretely, it means that the Glicko-2 deviation is greater than 110. The deviation is the level of confidence the system has in the rating. The lower the deviation, the more stable is a rating. */
    ratingDeviationMorethanOneHundredTen: string;
    /** rating leaderboard */
    ratingLeaderboards: string;
    /** One minute after a player is marked, their 40 latest ranked games from the last 5 days are checked. Every Xiangqi rank point that those games actually deducted from an opponent is restored. A floor-clamped loss of zero points needs no restoration. */
    ratingRefundExplanation: string;
    /** Ratings are calculated using the Glicko-2 rating method developed by Mark Glickman. This is a very popular rating method, and is used by a significant number of board-game organisations. */
    ratingSystemUsedByLichess: string;
    /** Threefold repetition is about repeated %1$s, not moves. Repetition does not have to occur consecutively. */
    repeatedPositionsThatMatters: I18nFormat;
    /** The 2nd requirement is so that players who no longer use their accounts stop populating leaderboards. */
    secondRequirementToStopOldPlayersTrustingLeaderboards: string;
    /** If you have an OTB title, you can apply to have this displayed on your account by completing the %1$s, including a clear image of an identifying document/card and a selfie of you holding the document/card. */
    showYourTitle: I18nFormat;
    /** opponents of similar strength */
    similarOpponents: string;
    /** Stop myself from playing? */
    stopMyselfFromPlaying: string;
    /** ≥ %1$ss = %2$s */
    superiorThanXsEqualYtimeControl: I18nFormat;
    /** Repetition handling depends on whether the repeated moves are checks, chases, or idle moves. You can also %1$s Lixiangqi to claim repetitions automatically when the rules allow it. */
    threeFoldHasToBeClaimed: I18nFormat;
    /** Threefold repetition */
    threefoldRepetition: string;
    /** In Xiangqi, %1$s may be governed by perpetual-check and perpetual-chase rules rather than an automatic draw. Lixiangqi follows the official WXF rules described in %2$s. */
    threefoldRepetitionExplanation: I18nFormat;
    /** threefold repetition */
    threefoldRepetitionLowerCase: string;
    /** What titles are there on Lixiangqi? */
    titlesAvailableOnLichess: string;
    /** Unique trophies */
    uniqueTrophies: string;
    /** No, usernames cannot be changed for technical and practical reasons. Your username is stored in too many places: databases, exports, logs, and people's minds. However, we allow a one-time change to your capitalisation. */
    usernamesCannotBeChanged: string;
    /** In general, usernames should not be: offensive, impersonating someone else, or advertising. You can read more about the %1$s. */
    usernamesNotOffensive: I18nFormat;
    /** verification form */
    verificationForm: string;
    /** View site information popup */
    viewSiteInformationPopUp: string;
    /** Learn how this rule shapes direct attacks on the %s. */
    watchIMRosenCheckmate: I18nFormat;
    /** Unfortunately, we cannot give back rank points for games lost due to lag or disconnection, regardless of whether the problem was at your end or our end. The latter is very rare though. Also note that when Lixiangqi restarts and you lose on time because of that, we abort the game to prevent an unfair loss. */
    weCannotDoThatEvenIfItIsServerSideButThatsRare: string;
    /** We repeated a position three times. Why was the game not drawn? */
    weRepeatedthreeTimesPosButNoDraw: string;
    /** What is the average centipawn loss (ACPL)? */
    whatIsACPL: string;
    /** Why is there a question mark (?) next to a rating? */
    whatIsProvisionalRating: string;
    /** What can my username be? */
    whatUsernameCanIchoose: string;
    /** When are Xiangqi rank points automatically restored after fair-play action? */
    whenAmIEligibleRatinRefund: string;
    /** What rating system does Lixiangqi use? */
    whichRatingSystemUsedByLichess: string;
    /** Why are ratings higher compared to other sites and Xiangqi organisations? */
    whyAreRatingHigher: string;
    /** It is best not to think of ratings as absolute numbers, or compare them against other organisations. Different organisations have different levels of players, different rating systems (Elo, Glicko, Glicko-2, or a modified version of the aforementioned). These factors can drastically affect the absolute numbers (ratings). */
    whyAreRatingHigherExplanation: string;
    /** Why is Lixiangqi called Lixiangqi? */
    whyIsLichessCalledLichess: string;
    /** Similarly, the source code for Lixiangqi, %1$s, stands for li[xiangqi in sca]la, seeing as the bulk of Lixiangqi is written in %2$s, an intuitive programming language. */
    whyIsLilaCalledLila: I18nFormat;
    /** Live, because games are played and watched in real-time 24/7; light and libre for the fact that Lixiangqi is open-source and unencumbered by proprietary junk that plagues other websites. */
    whyLiveLightLibre: string;
    /** Is janggi ever going to be included? */
    willJanggiBeIncluded: string;
    /** Yes. Lixiangqi is based on open-source Lila technology and shares the same spirit of reusable %1$s, %2$s, and %3$s. */
    yesLichessInspiredOtherOpenSourceWebsites: I18nFormat;
    /** It is not possible to apply to become a moderator. If we see someone who we think would be good as a moderator, we will contact them directly. */
    youCannotApply: string;
    /** On Lixiangqi, the main difference in rules for correspondence Xiangqi is that an opening database is allowed. The use of engines is still prohibited and will result in being flagged for engine assistance. */
    youCanUseOpeningBookNoEngine: string;
  };
  features: {
    /** All lessons in the basics of Xiangqi */
    allChessBasicsLessons: string;
    /** All features are free for everybody, forever! */
    allFeaturesAreFreeForEverybody: string;
    /** All features to come, forever! */
    allFeaturesToCome: string;
    /** Board editor and analysis board with %s */
    boardEditorAndAnalysisBoardWithEngine: I18nFormat;
    /** Xiangqi insights (detailed analysis of your play) */
    chessInsights: string;
    /** Cloud engine analysis */
    cloudEngineAnalysis: string;
    /** Correspondence Xiangqi with conditional premoves */
    correspondenceWithConditionalPremoves: string;
    /** Deep %s server analysis */
    deepXServerAnalysis: I18nFormat;
    /** Download/Upload any game as PGN */
    downloadOrUploadAnyGameAsPgn: string;
    /** 7-piece endgame tablebase */
    endgameTablebase: string;
    /** Yes, both accounts have the same features! */
    everybodyGetsAllFeaturesForFree: string;
    /** %s games per day */
    gamesPerDay: I18nPlural;
    /** Global opening explorer (%s games!) */
    globalOpeningExplorerInNbGames: I18nFormat;
    /** If you love Lixiangqi, */
    ifYouLoveLichess: string;
    /** iPhone & Android phones and tablets, landscape support */
    landscapeSupportOnApp: string;
    /** Light/Dark theme, custom boards, pieces and background */
    lightOrDarkThemeCustomBoardsPiecesAndBackground: string;
    /** Native Xiangqi games */
    nativeXiangqiGames: string;
    /** Personal opening explorer */
    personalOpeningExplorer: string;
    /** %1$s (also works on %2$s) */
    personalOpeningExplorerX: I18nFormat;
    /** Studies (shareable and persistent analysis) */
    studies: string;
    /** Support us with a Patron account! */
    supportUsWithAPatronAccount: string;
    /** Tactical puzzles from user games */
    tacticalPuzzlesFromUserGames: string;
    /** Blog, forum, teams, TV, messaging, friends, challenges */
    tvForumBlogTeamsMessagingFriendsChallenges: string;
    /** UltraBullet, Bullet, Blitz, Rapid, Classical, Correspondence Xiangqi */
    ultraBulletBulletBlitzRapidClassicalAndCorrespondenceChess: string;
    /** We believe every Xiangqi player deserves the best, and so: */
    weBelieveEveryChessPlayerDeservesTheBest: string;
    /** Zero advertisement, no tracking */
    zeroAdsAndNoTracking: string;
  };
  forum: {
    /** Community Blog Discussions */
    blogDiscussions: string;
    /** Discuss community blog posts. */
    blogDiscussionsDescription: string;
    /** Choose a section for your topic */
    chooseSection: string;
    /** Only you and the LiXiangQi moderators can see this forum. */
    diagnosticPrivacy: string;
    /** Diagnostics */
    diagnostics: string;
    /** Your diagnostic reports */
    diagnosticsDescription: string;
    /** LiXiangQi Feedback */
    feedback: string;
    /** Report problems and suggest improvements to LiXiangQi. */
    feedbackDescription: string;
    /** Start the first topic in this section. */
    firstTopic: string;
    /** Game Analysis */
    gameAnalysis: string;
    /** Share games and analyse positions with the community. */
    gameAnalysisDescription: string;
    /** Choose a section to browse topics or start a discussion. */
    introduction: string;
    /** Latest discussion */
    latestDiscussion: string;
    /** Moderator boards */
    moderatorBoards: string;
    /** Blog discussions and diagnostic reports are kept separate from the community sections. */
    moderatorBoardsDescription: string;
    /** New topic */
    newTopic: string;
    /** No discussions yet */
    noDiscussions: string;
    /** Off-Topic */
    offTopic: string;
    /** Community discussions beyond xiangqi. */
    offTopicDescription: string;
    /** Private discussions */
    privateDiscussions: string;
    /** Sections */
    sections: string;
    /** Your team sections */
    teamBoards: string;
    /** Topic */
    topic: string;
    /** View topics */
    viewTopics: string;
    /** Xiangqi Discussion */
    xiangqiDiscussion: string;
    /** Discuss xiangqi strategy, news, and events. */
    xiangqiDiscussionDescription: string;
  };
  inbox: {
    /** Add emoji */
    addEmoji: string;
    /** Add chat folder */
    addFolder: string;
    /** Add members */
    addMembers: string;
    /** Only admins can add members */
    adminAddOnly: string;
    /** All chats */
    allChats: string;
    /** All media */
    allMedia: string;
    /** Allow multiple votes */
    allowMultiple: string;
    /** Archive */
    archive: string;
    /** Attachment unavailable. */
    attachmentUnavailable: string;
    /** This conversation is blocked. */
    blockedConversation: string;
    /** Bot accounts cannot send or receive messages. */
    botMessagingUnavailable: string;
    /** Cancel */
    cancel: string;
    /** Chats */
    chats: string;
    /** Xiangqi pieces */
    chessStickers: string;
    /** Choose chats */
    chooseChats: string;
    /** Clear filter */
    clearFilter: string;
    /** Close */
    close: string;
    /** Contact */
    contact: string;
    /** Copy */
    copy: string;
    /** Copied */
    copySuccess: string;
    /** Create a poll */
    createPoll: string;
    /** Delete message */
    delete: string;
    /** Delete chat */
    deleteChat: string;
    /** Delete the selected messages? */
    deleteConfirm: string;
    /** This message was deleted */
    deleted: string;
    /** Delete for everyone */
    deleteEveryone: string;
    /** Your messages can be deleted for everyone within 24 hours, including after they have been read. */
    deleteEveryoneHelp: string;
    /** Delete for me */
    deleteMe: string;
    /** Delivered */
    delivered: string;
    /** Delivered */
    deliveredAt: string;
    /** Turn off link */
    disableLink: string;
    /** Each poll option must be different. */
    distinctPollOptions: string;
    /** Done */
    done: string;
    /** Draw on board */
    drawOnBoard: string;
    /** Edit */
    edit: string;
    /** Edited */
    edited: string;
    /** Edit folder */
    editFolder: string;
    /** Edit history */
    editHistory: string;
    /** Editing message */
    editing: string;
    /** Choose a conversation or find a player to start messaging. */
    empty: string;
    /** End poll */
    endPoll: string;
    /** Could not complete this action. Please try again. */
    error: string;
    /** Not sent. Tap to retry. */
    failed: string;
    /** File */
    file: string;
    /** Filter by unread */
    filterUnread: string;
    /** Find by username */
    findUsername: string;
    /** Folder name */
    folderName: string;
    /** Forward */
    forward: string;
    /** Forwarded */
    forwarded: string;
    /** Freeform */
    freeform: string;
    /** From */
    from: string;
    /** Global Chat */
    globalChat: string;
    /** Admin */
    groupAdmin: string;
    /** Group description */
    groupDescription: string;
    /** Group link */
    groupLink: string;
    /** Group name */
    groupName: string;
    /** Group settings */
    groupSettings: string;
    /** Heavy */
    heavy: string;
    /** Highlight */
    highlight: string;
    /** Highlighter */
    highlighter: string;
    /** Message details */
    info: string;
    /** Could not load this Xiangqi board */
    invalidBoard: string;
    /** Leave group */
    leaveGroup: string;
    /** Loading board… */
    loadingBoard: string;
    /** Make admin */
    makeAdmin: string;
    /** Mark as unread */
    markUnread: string;
    /** Medium */
    medium: string;
    /** Members */
    members: string;
    /** Message */
    message: string;
    /** Moderate Global Chat */
    moderateGlobalChat: string;
    /** Message options */
    moreActions: string;
    /** More emoji */
    moreReactions: string;
    /** Mute notifications */
    mute: string;
    /** New chat */
    newChat: string;
    /** New group */
    newGroup: string;
    /** No chats */
    noChats: string;
    /** No messages yet */
    noMessagesYet: string;
    /** No results */
    noResults: string;
    /** Notification settings */
    notifications: string;
    /** Notify for mentions when muted */
    notifyMentions: string;
    /** Connecting… Your saved messages are available. */
    offline: string;
    /** Load older messages */
    older: string;
    /** Open original */
    openBoardSource: string;
    /** Open in Inbox */
    openInInbox: string;
    /** The original message is unavailable. */
    originalUnavailable: string;
    /** Outline */
    outline: string;
    /** Pen */
    pen: string;
    /** Color */
    photoColor: string;
    /** Crop */
    photoCrop: string;
    /** Edit photo */
    photoEdit: string;
    /** Marker */
    photoMarker: string;
    /** Redo */
    photoRedo: string;
    /** Rotate */
    photoRotate: string;
    /** Photos & videos */
    photosAndVideos: string;
    /** Sticker */
    photoSticker: string;
    /** Text */
    photoText: string;
    /** Undo */
    photoUndo: string;
    /** Size */
    photoWidth: string;
    /** Pin */
    pin: string;
    /** Pin chat */
    pinChat: string;
    /** Pinned messages */
    pinned: string;
    /** %s does not accept new messages. */
    playerNotAcceptingMessages: I18nFormat;
    /** Poll */
    poll: string;
    /** Poll ended */
    pollEnded: string;
    /** Option */
    pollOption: string;
    /** Question */
    pollQuestion: string;
    /** React */
    react: string;
    /** Reactions */
    reactions: string;
    /** Read */
    read: string;
    /** Read */
    readAt: string;
    /** Regular */
    regular: string;
    /** Remove admin */
    removeAdmin: string;
    /** Remove board */
    removeBoard: string;
    /** Remove member */
    removeMember: string;
    /** Remove message */
    removeMessage: string;
    /** Remove the selected messages from the chat for everyone? */
    removeMessageHelp: string;
    /** Remove link preview */
    removePreview: string;
    /** Reply */
    reply: string;
    /** Report */
    report: string;
    /** Request sent */
    requestSent: string;
    /** Require admin approval */
    requireApproval: string;
    /** Reset link */
    resetLink: string;
    /** Retry */
    retry: string;
    /** Save */
    save: string;
    /** Search in chat */
    searchChat: string;
    /** Search emoji */
    searchEmoji: string;
    /** Find a player or conversation */
    searchPeople: string;
    /** Select */
    select: string;
    /** %s selected */
    selected: I18nFormat;
    /** Select messages */
    selectMessages: string;
    /** Send */
    send: string;
    /** Sending */
    sending: string;
    /** Sent */
    sent: string;
    /** Sent */
    sentAt: string;
    /** Share contact */
    shareContact: string;
    /** Square */
    square: string;
    /** Start from this position */
    startFromPosition: string;
    /** Stickers */
    stickers: string;
    /** Thin */
    thin: string;
    /** Time sticker */
    timeSticker: string;
    /** Inbox */
    title: string;
    /** To */
    to: string;
    /** %s is typing */
    typing: I18nFormat;
    /** Unarchive */
    unarchive: string;
    /** Not yet confirmed */
    unknown: string;
    /** Unmute notifications */
    unmute: string;
    /** Unpin */
    unpin: string;
    /** Unpin chat */
    unpinChat: string;
    /** View archive */
    viewArchive: string;
    /** View votes */
    viewVotes: string;
    /** Welcome to our newest member, %s! */
    welcomeUser: I18nFormat;
  };
  insight: {
    /** Sorry, you cannot see %s's Xiangqi insights. */
    cantSeeInsights: I18nFormat;
    /** Now crunching data just for you! */
    crunchingData: string;
    /** Generate %s's Xiangqi insights */
    generateInsights: I18nFormat;
    /** %s's Xiangqi insights are protected */
    insightsAreProtected: I18nFormat;
    /** insights settings */
    insightsSettings: string;
    /** Maybe ask them to change their %s? */
    maybeAskThemToChangeTheir: I18nFormat;
    /** %s's Xiangqi insights */
    xChessInsights: I18nFormat;
    /** %s has no Xiangqi insights yet! */
    xHasNoChessInsights: I18nFormat;
  };
  jungleLearn: {
    /** Replay Red’s final move, e8f8. */
    agreementGoal: string;
    /** Several turns later the same score ends with 29. e8f8 and the result ½–½. The players agreed to a draw. Play the last move and inspect the board. */
    agreementIntro: string;
    /** The red lion steps sideways from e8 to f8. Black’s den is on d9. */
    agreementMistake: string;
    /** Black had no legal move. */
    agreementStep2Choice1: string;
    /** Both players agreed to end the game as a draw. */
    agreementStep2Choice2: string;
    /** Red entered Black’s den. */
    agreementStep2Choice3: string;
    /** Both dens are empty and Black can still move. The recorded result came from the players’ agreement. */
    agreementStep2Mistake: string;
    /** Why did this game end? */
    agreementStep2Prompt: string;
    /** The lion stepped onto empty f8. Black still had legal moves, and the score records a draw by agreement. */
    agreementSuccess: string;
    /** Read the recorded result */
    agreementTitle: string;
    /** Cat */
    animalCat: string;
    /** Dog */
    animalDog: string;
    /** Elephant */
    animalElephant: string;
    /** Leopard */
    animalLeopard: string;
    /** Lion */
    animalLion: string;
    /** Rat */
    animalRat: string;
    /** Tiger */
    animalTiger: string;
    /** Wolf */
    animalWolf: string;
    /** Black at the bottom */
    blackPerspective: string;
    /** Black to move */
    blackToMove: string;
    /** Board key */
    boardKey: string;
    /** Read the board */
    boardStage: string;
    /** Find the dens, traps and safe paths across the board */
    boardSubtitle: string;
    /** Learn two opening plans and their replies. Replay examples, then choose key moves yourself. These are useful plans, not a list of moves you must always play. */
    bookChapterDesc: string;
    /** 5 · Book Openings: A Repertoire for Red and Black */
    bookChapterTitle: string;
    /** Attack the elephant again before it can get away. */
    bookEdgeChaseAgain: string;
    /** Take the elephant with the rat. */
    bookEdgeChaseCapture: string;
    /** Keep the elephant on g7. Move the tiger where it can recapture the rat. */
    bookEdgeChaseCover: string;
    /** The tiger can stand one square behind g7. From there it can take a rat that lands on g7. */
    bookEdgeChaseCoverHint: string;
    /** Start a chase: move the rat so it threatens the elephant on Red’s next turn. */
    bookEdgeChaseGoal: string;
    /** This time Black advanced the elephant to g6. The rat can threaten it on land. What would Red miss by turning into the river now? */
    bookEdgeChaseIntro: string;
    /** Along the g-file, a rat next to an enemy elephant threatens to take it. The elephant cannot capture the rat in return. */
    bookEdgeChaseMistake: string;
    /** Black has lost the elephant. Take the rat in return. */
    bookEdgeChaseRetake: string;
    /** Only one reply saves the black elephant from capture on the next turn. Play it. */
    bookEdgeChaseRetreat: string;
    /** The rat chased the elephant back and captured it; Black’s tiger then took the rat. The lesson is to check an elephant’s escape squares before advancing it toward a rat. */
    bookEdgeChaseSuccess: string;
    /** An elephant one step too far */
    bookEdgeChaseTitle: string;
    /** Advance the black rat along the same file. */
    bookEdgeEscapeAgain: string;
    /** Close the gap with the black rat. */
    bookEdgeEscapeAttack: string;
    /** Retreat the elephant one step along its file. */
    bookEdgeEscapeBack: string;
    /** Put the elephant on the wolf’s starting square. */
    bookEdgeEscapeFinish: string;
    /** Clear the elephant’s escape route by developing a teammate toward the center. */
    bookEdgeEscapeGoal: string;
    /** The rat is coming, but you have a moment to prepare. The elephant will need to leave the a-file. Look at its teammates: which one is blocking the escape route along rank three? */
    bookEdgeEscapeIntro: string;
    /** Trace the escape route from a3 through b3 to c3. The black rat follows the a-file. */
    bookEdgeEscapeMistake: string;
    /** The elephant escaped to c3 because the wolf had made room before the chase began. Development can help a teammate as well as the animal you move. */
    bookEdgeEscapeSuccess: string;
    /** Give the elephant an exit */
    bookEdgeEscapeTitle: string;
    /** Turn the elephant toward the square the wolf cleared. */
    bookEdgeEscapeTurn: string;
    /** Black moved the elephant sideways along the bank. Play that reply. */
    bookEdgeGameBlack: string;
    /** Bring the red lion one step up the same file as the rat. */
    bookEdgeGameCat: string;
    /** Move the red lion onto the rat’s starting square. */
    bookEdgeGameFollow: string;
    /** Advance the red rat one square along the g-file. */
    bookEdgeGameGoal: string;
    /** In BrainKing game 582998, blizz sent the rat up the g-file. Watch which red animal follows it and which black animal heads toward the square the elephant leaves. */
    bookEdgeGameIntro: string;
    /** The rat, lion and tiger all advance on the g-file. Only the black elephant steps sideways. */
    bookEdgeGameMistake: string;
    /** The lion reached g3 behind the rat. Black’s elephant left g7 open for the tiger. On move two, Red could also have advanced the rat to g5 or developed its tiger from a1 to a2. */
    bookEdgeGameSuccess: string;
    /** Black also brought a jumper up the g-file. Advance the tiger. */
    bookEdgeGameTiger: string;
    /** A lion follows the rat */
    bookEdgeGameTitle: string;
    /** Keep the elephant on g7. Move the black lion along its back rank. */
    bookEdgeOtherGoal: string;
    /** The elephant on g7 is still three steps from the rat on g4. Black has time to develop on the other wing. Try that defense from Black’s seat. */
    bookEdgeOtherIntro: string;
    /** The elephant can also step to f7. In this line it stays on g7 as each lion steps toward the center along its back rank. */
    bookEdgeOtherMistake: string;
    /** Black’s lion can continue to c9. Leaving the elephant on g7 keeps it out of immediate reach. The sidestep to f7 also gives Black time to develop. */
    bookEdgeOtherSuccess: string;
    /** Develop on the other wing */
    bookEdgeOtherTitle: string;
    /** Red can take an inside route too. Move the red lion along its back rank. */
    bookEdgeOtherTurn: string;
    /** The g-file rat */
    bookEdgeStage: string;
    /** Make room for the lion and count the steps to the elephant */
    bookEdgeSub: string;
    /** Bring the black rat one step closer along dry land. */
    bookEdgeTempoGoal: string;
    /** Red opened by advancing the elephant. Look at the gap between the elephant and Black’s rat. Which side will have the first chance to close it? */
    bookEdgeTempoIntro: string;
    /** The a-file is dry. Count the turns as the two animals approach a5. */
    bookEdgeTempoMistake: string;
    /** It is Red’s turn. Retreat the elephant along the a-file before Black reaches a5. */
    bookEdgeTempoRetreat: string;
    /** Red got back to a3 in time. An advance to a5 would let the black rat capture the elephant at once. On the g-file it was the rat’s turn to close the same gap. */
    bookEdgeTempoSuccess: string;
    /** The chase on the opposite edge */
    bookEdgeTempoTitle: string;
    /** Before moving Red’s elephant, identify the square where advancing it would invite a chase. */
    bookInsideRatDanger: string;
    /** Advance the black rat one square toward the red elephant. */
    bookInsideRatGoal: string;
    /** Red has started its lion toward the center. Black can use this turn on the other wing, where a rat faces Red’s elephant. */
    bookInsideRatIntro: string;
    /** Now develop the black lion toward c9 along the back rank. */
    bookInsideRatLion: string;
    /** The rat advances on the a-file. Red can leave the elephant on a3 and keep working around its own dog with the lion. */
    bookInsideRatMistake: string;
    /** Keep the elephant on a3. Take Red’s inside route into the home trap. */
    bookInsideRatRed: string;
    /** Red kept developing the lion. An elephant advance to a4 would have allowed the black rat to chase it with a6–a5. The red tiger, cat and wolf still occupy its escape squares. */
    bookInsideRatSuccess: string;
    /** Answer the lion with the rat */
    bookInsideRatTitle: string;
    /** Which square would put the red lion next to Black’s lion on d6? */
    bookInsideRiverGoal: string;
    /** In this analysis line both lions have followed the central path. Red can now jump from d4 over either river. Compare the landing squares with the step straight ahead. */
    bookInsideRiverIntro: string;
    /** Jump to the bank on the same file as Red’s elephant. */
    bookInsideRiverJump: string;
    /** Look one step ahead on the d-file, then trace the two jumps sideways from d4 to dry land. */
    bookInsideRiverMistake: string;
    /** The lion landed on a4. The other jump ends on g4. Both cross a river in one move. A step to d5 would let Black’s lion take the red lion immediately. */
    bookInsideRiverSuccess: string;
    /** Two banks within reach */
    bookInsideRiverTitle: string;
    /** Play the matching move into Black’s own trap. */
    bookInsideRouteBlackTrap: string;
    /** Bring Black’s lion one rank forward too. */
    bookInsideRouteBlackTurn: string;
    /** Move the red lion one step along its back rank. */
    bookInsideRouteGoal: string;
    /** From g1 the lion can go up the edge or turn along its home rank. Try the inside route. Black’s lion can take a similar route from a9. */
    bookInsideRouteIntro: string;
    /** After the lions step sideways, the dogs on f2 and b8 block their paths forward. Each lion can keep going along its back rank. */
    bookInsideRouteMistake: string;
    /** Bring the black lion one square closer to the middle along its back rank. */
    bookInsideRouteReply: string;
    /** The lions can now head toward d2 and d8. Red could also have stepped the elephant from a3 to b3 on move two, taking it off the black rat’s file. */
    bookInsideRouteSuccess: string;
    /** Bring the lion in from the corner */
    bookInsideRouteTitle: string;
    /** Red’s dog occupies f2. Step sideways into Red’s own trap. */
    bookInsideRouteTrap: string;
    /** Leave the back rank with the red lion. */
    bookInsideRouteTurn: string;
    /** The lion’s inside route */
    bookInsideStage: string;
    /** Use the back rank to reach the central land route */
    bookInsideSub: string;
    /** Capture the red lion before it can jump away. */
    bookInsideTakeGoal: string;
    /** This time the red lion stepped into the gap. Black’s lion can travel a long way across the water, but look at the square right beside it first. */
    bookInsideTakeIntro: string;
    /** Two lions have the same rank. Here they meet on dry land outside either side’s traps. */
    bookInsideTakeMistake: string;
    /** Black has captured the red lion on d5. Look to either side of it. The paths across the water to a5 and g5 are both open. */
    bookInsideTakeSuccess: string;
    /** Meet the advance */
    bookInsideTakeTitle: string;
    /** Which friendly animal blocks the tiger’s step straight ahead? Select its square. */
    bookInsideTigerBlock: string;
    /** Start the black tiger along its back rank. */
    bookInsideTigerGoal: string;
    /** Now use the same inside-route idea with Black’s tiger. Find a path around its own pieces, then check where it can leave the back rank. */
    bookInsideTigerIntro: string;
    /** Look at the tiger’s own cat on f8. The back rank offers the tiger a path around it. */
    bookInsideTigerMistake: string;
    /** Play Red’s route into the home trap on e1. */
    bookInsideTigerRed: string;
    /** The tiger can now come out through e8. Black can also start the lion from a9. In each line, look for the back-rank square that lets the jumper get past its own pieces. */
    bookInsideTigerSuccess: string;
    /** Try the tiger instead */
    bookInsideTigerTitle: string;
    /** Find the back-rank trap the tiger can reach this turn. Move there. */
    bookInsideTigerTrap: string;
    /** Select the black animal that covers both d8 and e9. */
    botFinishGoal: string;
    /** In this engine game Red has a rat on d7, a tiger on c8 and a lion on f9. The finish took three Red turns. Look at Black’s two front-line defenders. */
    botFinishIntro: string;
    /** Which black animal could take either the rat on d8 or the lion on e9? */
    botFinishMistake: string;
    /** Replay the game’s choice. Offer Red’s rat on d8. */
    botFinishStep2: string;
    /** Use Black’s lion to take the rat and delay entry. */
    botFinishStep3: string;
    /** Use the entrance the black lion just left unguarded. */
    botFinishStep4: string;
    /** Black captured the tiger on c8. Play that reply. */
    botFinishStep5: string;
    /** Finish the game on Red’s third turn. */
    botFinishStep6: string;
    /** Black took the rat and the tiger. Neither capture could stop the red lion entering through e9. */
    botFinishSuccess: string;
    /** Find the same idea in a game */
    botFinishTitle: string;
    /** Read the 7 × 9 battlefield, dens, traps, and the eight animal ranks. */
    chapterBoardDesc: string;
    /** 1.1 · Board & Animal Ranks */
    chapterBoardName: string;
    /** First enter an open den. Then learn to remove a guard or draw it away. Always check the opponent’s reply. */
    chapterKillingDesc: string;
    /** 2 · Basic Killing Methods */
    chapterKillingName: string;
    /** Recognize every win and draw condition and read real Jungle game records. */
    chapterResultsDesc: string;
    /** 1.3 · Results & Game Scores */
    chapterResultsName: string;
    /** Create two threats, test the defense, then try a new position yourself. Before each capture, ask what can take back. */
    chapterTacticsDesc: string;
    /** 3 · Basic Tactics */
    chapterTacticsName: string;
    /** Swim with the rat, leap rivers with lions and tigers, and use the six traps. */
    chapterTerrainDesc: string;
    /** 1.2 · Rivers & Traps */
    chapterTerrainName: string;
    /** Choose the answer */
    chooseAnswerChip: string;
    /** Jump the lion from a4 to d4. */
    clearJumpGoal: string;
    /** Try the diagram again with Red to move. Only the rat’s square has changed. Both water squares between the lion and d4 are clear. */
    clearJumpIntro: string;
    /** A jumping lion lands on the first dry square, beyond both b4 and c4. */
    clearJumpMistake: string;
    /** The lion reached d4. A rat off the line does not block the jump. */
    clearJumpSuccess: string;
    /** Try the same jump again */
    clearJumpTitle: string;
    /** Counter-entry races, repetition, and quiet-clock play */
    comingDenThreatsSub: string;
    /** Advanced Den Threats */
    comingDenThreatsTitle: string;
    /** River interference, sacrifices, and forcing combinations */
    comingMiddlegameTacticsSub: string;
    /** Middlegame Tactics */
    comingMiddlegameTacticsTitle: string;
    /** Development, river control, symmetry, and tempo */
    comingOpeningsSub: string;
    /** Opening Principles */
    comingOpeningsTitle: string;
    /** Coming Soon */
    comingSoon: string;
    /** Long-term plans, exchanges, and corridor breakthroughs */
    comingStrategySub: string;
    /** Middlegame Strategy */
    comingStrategyTitle: string;
    /** %1$s / %2$s lessons */
    completedOf: I18nFormat;
    /** Read c3c7 and play it on the board. */
    coordinatesGoal: string;
    /** LiXiangQi writes the starting square first and the arrival square second. In c3c7 the first c3 tells you which animal moves. The final c7 tells you where it lands. The letters stay fixed when the board turns. */
    coordinatesIntro: string;
    /** Start at c3. The second pair, c7, is the destination. */
    coordinatesMistake: string;
    /** c3c7 records the tiger jumping from c3 to c7. */
    coordinatesSuccess: string;
    /** Two square names make a move */
    coordinatesTitle: string;
    /** Land routes */
    corridors: string;
    /** Take the middle route. Walk the wolf from d3 to d4. */
    corridorsGoal: string;
    /** Two rivers fill the middle three rows. One covers b4–c6 and one covers e4–f6. Animals can walk between them on the d-file or around them on the a- and g-files. A file is a column. */
    corridorsIntro: string;
    /** The squares on d stay dry all the way between the rivers. */
    corridorsMistake: string;
    /** The wolf stands between the rivers. The cat and dog have dry routes along the outside edges. */
    corridorsSuccess: string;
    /** Three dry routes */
    corridorsTitle: string;
    /** Select the square where Black can end the game this turn. */
    counterEntryGoal: string;
    /** The wolf attacks two Black animals near d7. Look at the whole board before responding. */
    counterEntryIntro: string;
    /** Black’s rat is already beside Red’s den. */
    counterEntryMistake: string;
    /** Play the winning entry. */
    counterEntryStep2Prompt: string;
    /** The rat entered d1. The game ended before Red could make either capture. */
    counterEntrySuccess: string;
    /** A reply at the other end */
    counterEntryTitle: string;
    /** Play Black’s den entry before Red gets another turn. */
    counterReplyGoal: string;
    /** Red’s cat has reached c9. The leopard on b8 cannot catch it this turn. Look at the black rat at the other end. */
    counterReplyIntro: string;
    /** Red’s den is d1. Which black animal is already beside it? */
    counterReplyMistake: string;
    /** The rat entered d1. Even an open entrance at c9 cannot give Red a second turn once Black has won. */
    counterReplySuccess: string;
    /** Look at the other den */
    counterReplyTitle: string;
    /** LEARN JUNGLE CHESS */
    courseBadge: string;
    /** Learn by playing */
    courseSubtitle: string;
    /** Fundamentals of Jungle Chess */
    courseTitle: string;
    /** Block the tiger’s jump from b3 as before. */
    cutGuardGoal: string;
    /** The rat can still shut out the tiger, but a Black elephant now stands on c7. Count every animal that can reach b7 after a capture. */
    cutGuardIntro: string;
    /** Blocking a river jump leaves every ordinary land step available. Check the animal standing next to b7. */
    cutGuardMistake: string;
    /** If the wolf takes the dog, select the Black defender that can still recapture on b7. */
    cutGuardStep2Prompt: string;
    /** Test a line where Black leaves the dog in place. Move the cat to g7. */
    cutGuardStep3Prompt: string;
    /** Take the dog with the wolf. */
    cutGuardStep4Prompt: string;
    /** Play Black’s immediate recapture. */
    cutGuardStep5Prompt: string;
    /** The elephant can take the wolf on b7 from c7. Cutting the tiger’s line removed one defender, but left another in place. */
    cutGuardSuccess: string;
    /** Look for another defender */
    cutGuardTitle: string;
    /** Select the square the rat can reach to cut the defender off from g5. */
    cutPracticeGoal: string;
    /** The Red leopard would like to take the Black dog. Check how Black could answer that capture before choosing a rat move. */
    cutPracticeIntro: string;
    /** Trace the lion’s route from d5 to g5 and find a water square the rat can reach in one step. */
    cutPracticeMistake: string;
    /** Play the move that cuts the defense. */
    cutPracticeStep2Prompt: string;
    /** From e5 the rat cuts the lion off from g5. The leopard threatens to take the dog there. Black can still move the dog before that capture. */
    cutPracticeSuccess: string;
    /** Across the right bank */
    cutPracticeTitle: string;
    /** Place the rat between the tiger and the dog it guards. */
    cutProtectionGoal: string;
    /** The wolf on a7 could take the dog on b7, but the tiger on b3 would jump across and take the wolf. Use the rat to break that connection. */
    cutProtectionIntro: string;
    /** The tiger guards its teammate by threatening to recapture on b7. Follow its jump through b4, b5 and b6. */
    cutProtectionMistake: string;
    /** The tiger can still jump over the rat to recapture. */
    cutProtectionStep2Choice1: string;
    /** Black can move the dog away from the wolf. */
    cutProtectionStep2Choice2: string;
    /** The wolf can take the dog before Black moves. */
    cutProtectionStep2Choice3: string;
    /** Which reply can still save the dog? */
    cutProtectionStep2Prompt: string;
    /** Test a line where Black leaves the dog in place. Move the cat to g7. */
    cutProtectionStep3Prompt: string;
    /** Take the dog with the wolf. */
    cutProtectionStep4Prompt: string;
    /** The rat on b5 cut the tiger’s protection. Black can still move the dog away to b8 or c7. Leaving it on b7 lets the wolf take it without an immediate recapture. */
    cutProtectionSuccess: string;
    /** Cut the line of defense */
    cutProtectionTitle: string;
    /** Draw the guard away */
    deflectGuardStage: string;
    /** Make one defender choose between two entrances. */
    deflectGuardSub: string;
    /** Play the defense that delays entry longest. */
    delayEntryGoal: string;
    /** Red has offered the cat on c9. Play from Black’s seat. One reply delays entry for one more Red turn. */
    delayEntryIntro: string;
    /** If the cat stays on c9, it can enter d9 immediately. */
    delayEntryMistake: string;
    /** Now play Red’s dog onto the entrance the leopard left unguarded. */
    delayEntryStep2: string;
    /** Try to bring Black’s leopard back to c8. */
    delayEntryStep3: string;
    /** Finish with the dog before the leopard gets another turn. */
    delayEntryStep4: string;
    /** Taking the cat bought one turn, but pulled the leopard away from the dog’s entrance. That is the point of the offer: the first animal opens a path for the second. */
    delayEntrySuccess: string;
    /** Make Red use its third turn */
    delayEntryTitle: string;
    /** Den */
    den: string;
    /** Take the dog on c7, as before. */
    denCoveredGoal: string;
    /** A Black cat now stands on e8. Follow the wolf’s capture and the elephant’s approach again. */
    denCoveredIntro: string;
    /** An animal in an enemy trap loses its rank. Check which Black animal still touches d8. */
    denCoveredMistake: string;
    /** Try the same elephant approach. */
    denCoveredStep2Prompt: string;
    /** Stop Red before it enters d9. */
    denCoveredStep3Prompt: string;
    /** The cat took the elephant in Black’s trap on d8. The wolf could afford to capture the dog because a second guard still covered the entrance. */
    denCoveredSuccess: string;
    /** A second guard */
    denCoveredTitle: string;
    /** Enter Black’s den on d9 with the cat. */
    denEntryGoal: string;
    /** The cat is one step from Black’s den. A trap weakens captures, but does not stop a step into an empty den. Make that final step. The quiet-move counter is also nearly full; watch which result takes priority. */
    denEntryIntro: string;
    /** From Black’s trap the cat cannot take the rat on d7, but it can enter the empty den on d9. */
    denEntryMistake: string;
    /** Red wins by den entry. An immediate win takes precedence on the hundredth quiet move. */
    denEntrySuccess: string;
    /** Win by den entry */
    denEntryTitle: string;
    /** Select the entrance where the rat can threaten d9 and survive Black’s reply. */
    denPracticeGoal: string;
    /** The Black wolf just captured a cat on c7. Look at the Red rat and Black’s den. */
    denPracticeIntro: string;
    /** The wolf no longer stands on c8. Count its steps back to the entrance next to b9. */
    denPracticeMistake: string;
    /** Play the approach you found. */
    denPracticeStep2Prompt: string;
    /** The rat reached c9. Even if the wolf returns to c8, Red enters d9 before the wolf can capture it. */
    denPracticeSuccess: string;
    /** Your turn at the den */
    denPracticeTitle: string;
    /** Select Black’s own den, in the middle of its back row. */
    densGoal: string;
    /** To win by den entry, move any animal into the other side’s den. You cannot enter your own. This time you are looking from Black’s seat. The square names stay the same. */
    densIntro: string;
    /** From Black’s seat, d9 is the den beside you and d1 is at the far end. */
    densMistake: string;
    /** Now select the den Black is trying to enter. */
    densStep2Prompt: string;
    /** Black defends d9 and wins by entering Red’s den on d1. */
    densSuccess: string;
    /** The two dens */
    densTitle: string;
    /** Take the dog with the wolf. */
    denTiedGoal: string;
    /** The Black wolf guards d8 from c8 and could also take the dog on c7. Try the capture and check what happens at the entrance. */
    denTiedIntro: string;
    /** After the wolf leaves c8, it is two steps from d8. Red’s elephant needs just one. */
    denTiedMistake: string;
    /** Where can the elephant step to force entry on Red’s following turn? */
    denTiedStep2Prompt: string;
    /** Move onto that entrance. */
    denTiedStep3Prompt: string;
    /** The elephant reaches d8. Black cannot capture it or enter Red’s den this turn, so Red enters d9 next. Moving the distant Black dog instead would have kept the wolf guarding d8. */
    denTiedSuccess: string;
    /** A guard has two jobs */
    denTiedTitle: string;
    /** As Red, capture Black’s last animal. */
    eliminationGoal: string;
    /** Black has just one animal left. Capturing the last enemy animal wins by elimination, even when both dens are empty. */
    eliminationIntro: string;
    /** Both animals are on ordinary land, so the rat can take the elephant. */
    eliminationMistake: string;
    /** Red won by elimination. Black has no animal left to move. */
    eliminationSuccess: string;
    /** Take the last animal */
    eliminationTitle: string;
    /** Find the cat’s only first move that holds the draw. */
    endCatOutsideGoal: string;
    /** The cat cannot fight the stronger dog head-on. Follow the outside route and see how threatening Black’s den can make the dog turn back. First find the way onto the open edge file. */
    endCatOutsideIntro: string;
    /** The cat needs a clear file beside the river. From f3, which step reaches that file at once? */
    endCatOutsideMistake: string;
    /** Take the outside route. */
    endCatOutsideStep2: string;
    /** Try the dog’s reply to a8. */
    endCatOutsideStep3: string;
    /** Continue up the edge. */
    endCatOutsideStep4: string;
    /** Keep going up the g-file. If the dog goes through a7 and c7 to d7, the cat reaches g7 in time to turn in at f7. Black has to defend its den. */
    endCatOutsideSuccess: string;
    /** Take the long way round */
    endCatOutsideTitle: string;
    /** Which moves from g7 keep the draw? Choose the complete answer. */
    endCatTurnGoal: string;
    /** We have skipped ahead along that outside route. The cat is now on g7 and the dog on d7. Compare turning toward the den now with taking one more step up the edge. */
    endCatTurnIntro: string;
    /** Check each forward route separately. Where could the cat turn toward the den next, and can the dog reach that route in time? */
    endCatTurnMistake: string;
    /** Only f7 */
    endCatTurnOption1: string;
    /** Only g8 */
    endCatTurnOption2: string;
    /** Both f7 and g8 */
    endCatTurnOption3: string;
    /** On f7 the cat can press toward the den from the side. On g8 it can turn in along rank eight. Going back to g6 gives the dog time to cut off those routes. */
    endCatTurnSuccess: string;
    /** At the far bank */
    endCatTurnTitle: string;
    /** With just one animal each, every turn matters. Count a race, test a river shortcut, and learn how a weaker animal can survive. */
    endChapterDesc: string;
    /** 4 · Endgame Basics */
    endChapterTitle: string;
    /** Save the weaker animal */
    endDefenseStage: string;
    /** Find a route that brings the stronger animal back to defend */
    endDefenseSub: string;
    /** Why does moving first turn the dog’s draw into a win? */
    endDogFirstGoal: string;
    /** Return to the starting diagram, but give Black the first turn. The cat still runs up the g-file while the dog goes via a7 along rank seven. Work out where the dog arrives when the cat reaches g7. */
    endDogFirstIntro: string;
    /** Compare the moment when the cat needs to turn off g7. How far along the seventh rank has the dog come? */
    endDogFirstMistake: string;
    /** The dog can reach d1 before the cat even gets to g7. */
    endDogFirstOption1: string;
    /** The dog gets to e7 in time to cut off the cat’s turn toward the den. */
    endDogFirstOption2: string;
    /** The cat has to abandon the g-file on its very first move. */
    endDogFirstOption3: string;
    /** When the cat needs to leave g7, the dog has reached e7. It takes a cat on f7 immediately. Against g8 it steps to f7 and cuts the cat off. With Red first the dog was still on d7. */
    endDogFirstSuccess: string;
    /** What does one turn buy the dog? */
    endDogFirstTitle: string;
    /** Which square starts Red’s quickest win? */
    endElephantAheadGoal: string;
    /** Move the red elephant’s starting square from d3 to d4. Black is still on d7. This time Red can approach and leave one empty square between the elephants. */
    endElephantAheadIntro: string;
    /** If Black then steps onto d6, Red should be able to take it. */
    endElephantAheadMistake: string;
    /** Take that square. */
    endElephantAheadStep2: string;
    /** From d5, Red meets a step to d6 with a capture. If Black gives ground, Red can advance. This is opposition: the empty square is dangerous for the side that steps onto it first. */
    endElephantAheadSuccess: string;
    /** Start a square farther up */
    endElephantAheadTitle: string;
    /** Advance the red elephant between the rivers. */
    endElephantFileGoal: string;
    /** Each elephant is six steps from the far den. Try the straight route and watch what happens on the square between them. */
    endElephantFileIntro: string;
    /** Two elephants can capture each other. Count who steps next to the other one first. */
    endElephantFileMistake: string;
    /** Bring Black one step closer, leaving d5 empty. */
    endElephantFileStep2: string;
    /** Test a tempting mistake: advance Red into the gap. See why the straight race fails. */
    endElephantFileStep3: string;
    /** Play Black’s reply. */
    endElephantFileStep4: string;
    /** Black captured because Red stepped next to an equal-ranked animal. Count more than distance to the den: check who controls the next square. Retreating would last longer, but still lets Black advance. */
    endElephantFileSuccess: string;
    /** Who gets the middle square? */
    endElephantFileTitle: string;
    /** Find Red’s winning step. */
    endElephantPracticeGoal: string;
    /** Red is on d6 and Black is on d4. Both dens are three steps away. Look at d5 before choosing which way to go. */
    endElephantPracticeIntro: string;
    /** On d5 the red elephant would be next to Black. Which way is the black den? */
    endElephantPracticeMistake: string;
    /** Put the elephant on its winning route. */
    endElephantPracticeStep2: string;
    /** Red can run through d7 and d8 to d9. If Black races, Red enters first. Turning back onto d5 would let Black capture at once. */
    endElephantPracticeSuccess: string;
    /** When to leave the file behind */
    endElephantPracticeTitle: string;
    /** Test the tempting shortcut: jump to the central file, then try Black’s defense. */
    endLionBlockedGoal: string;
    /** On an empty board the lion could jump to d5 and reach d9 in five turns. The elephant needs six turns to reach d1. Try the jump with the elephant on the board. */
    endLionBlockedIntro: string;
    /** Look one square beyond the landing. The lion cannot capture the elephant on ordinary ground. */
    endLionBlockedMistake: string;
    /** Block the lion’s route with the elephant. */
    endLionBlockedStep2: string;
    /** The elephant on d6 blocks the route and threatens the lion on d5. Black wins with best play even if Red chooses another first move. A race count assumes the road stays open. */
    endLionBlockedSuccess: string;
    /** Check the landing square */
    endLionBlockedTitle: string;
    /** Find the only move that saves the lion from defeat. */
    endLionFartherGoal: string;
    /** Start the lion one square farther up, on g6. The elephant is still on d7. The far end of the bank is now within reach. */
    endLionFartherIntro: string;
    /** A jump to d6 would land beside the elephant. Which step reaches the seventh rank safely? */
    endLionFartherMistake: string;
    /** Play the drawing move. */
    endLionFartherStep2: string;
    /** From g7 the lion can turn toward the black den. Black can hold the entrance, but can no longer force a win. A jump to d6 would lose the lion at once. */
    endLionFartherSuccess: string;
    /** One square up the bank */
    endLionFartherTitle: string;
    /** Opposition and river jumps */
    endOppositionStage: string;
    /** Win the middle square or change the timing with a jump */
    endOppositionSub: string;
    /** If both run for the den, who gets there first? */
    endRaceCountGoal: string;
    /** The cat can enter through c9 and the dog through e1. Count the step into the den as well as the step onto the trap. */
    endRaceCountIntro: string;
    /** Count in turn order. Red, Black, then Red again. */
    endRaceCountMistake: string;
    /** Red on its second turn */
    endRaceCountOption1: string;
    /** Black on its second turn */
    endRaceCountOption2: string;
    /** They arrive together */
    endRaceCountOption3: string;
    /** Take the cat to the entrance on the c-file. */
    endRaceCountStep2: string;
    /** Try the dog’s route through e1. */
    endRaceCountStep3: string;
    /** Finish the race. */
    endRaceCountStep4: string;
    /** The cat enters d9 on Red’s second turn. The dog is still one step from d1. */
    endRaceCountSuccess: string;
    /** Two turns each */
    endRaceCountTitle: string;
    /** Select the wolf’s first landing square on its shortest route to d9. */
    endRacePracticeGoal: string;
    /** The wolf starts on a9. The leopard on g2 needs four turns to enter d1 if it runs straight for the den. */
    endRacePracticeIntro: string;
    /** Count along the ninth rank, one square per turn. */
    endRacePracticeMistake: string;
    /** Start the wolf on that route. */
    endRacePracticeStep2: string;
    /** The wolf goes through b9 and c9, then enters d9 on its third turn. The leopard is too far away to cover c9. */
    endRacePracticeSuccess: string;
    /** Race along the back rank */
    endRacePracticeTitle: string;
    /** Count a den race */
    endRaceStage: string;
    /** Count each player’s turns to the den */
    endRaceSub: string;
    /** What changes in the race? */
    endRaceTurnGoal: string;
    /** The animals are on the same two squares. This time you have Black. */
    endRaceTurnIntro: string;
    /** Each route still takes two turns. Which animal gets its second turn first? */
    endRaceTurnMistake: string;
    /** The cat still gets to d9 first. */
    endRaceTurnOption1: string;
    /** The dog now gets to d1 first. */
    endRaceTurnOption2: string;
    /** The dog needs only one move. */
    endRaceTurnOption3: string;
    /** Black enters d1 before the cat gets a second turn. Moving first breaks the tie in distance. */
    endRaceTurnSuccess: string;
    /** Give the dog the first turn */
    endRaceTurnTitle: string;
    /** Step back to the riverbank. */
    endTigerBankGoal: string;
    /** The black tiger covers a8. The red tiger can change the timing of the race by reaching the bank on a6. */
    endTigerBankIntro: string;
    /** Look across the water from a6. A tiger can reach the middle file in a single jump. */
    endTigerBankMistake: string;
    /** Try Black’s reply down the a-file to a8. */
    endTigerBankStep2: string;
    /** Jump to the middle file. */
    endTigerBankStep3: string;
    /** A step backward opened a jump to d6. A useful shortcut can matter more than moving forward every turn. From here, if Black comes to a7, advance to d7 to keep the win. */
    endTigerBankSuccess: string;
    /** Step back to reach a jump */
    endTigerBankTitle: string;
    /** End the game in one move. */
    endTigerNearGoal: string;
    /** Bring the black tiger from a9 to a8. Before setting up a jump, look at what is already within reach. */
    endTigerNearIntro: string;
    /** An animal can capture an opposing animal of the same rank on ordinary land. */
    endTigerNearMistake: string;
    /** The capture on a8 removes Black’s last animal. Red can finish before either tiger jumps. */
    endTigerNearSuccess: string;
    /** A tiger one square closer */
    endTigerNearTitle: string;
    /** Select the landing square that wins for Red. */
    endTigerPracticeGoal: string;
    /** Red’s tiger is on c3. Black’s is on a3. From the south bank, compare a walk along the third rank with a jump to the far bank. */
    endTigerPracticeIntro: string;
    /** Trace the c-file beyond the three water squares. How close would the tiger be to d9? */
    endTigerPracticeMistake: string;
    /** Make the jump. */
    endTigerPracticeStep2: string;
    /** The jump to c7 takes one turn. From there the tiger can threaten d9 in three more turns. Every walking move from c3 gives Black the win. */
    endTigerPracticeSuccess: string;
    /** Choose a landing square */
    endTigerPracticeTitle: string;
    /** Which square keeps the draw for the wolf? */
    endWolfDrawGoal: string;
    /** The leopard is stronger than the wolf. Before retreating to protect d1, look for a threat the leopard must answer at the other end. */
    endWolfDrawIntro: string;
    /** The wolf has two steps available along the d-file. Which one brings it closer to threatening d8? */
    endWolfDrawMistake: string;
    /** Play the move that keeps the den threat alive. */
    endWolfDrawStep2: string;
    /** Moving to d6 keeps a threat against Black’s den, so the leopard must stay ready to defend. The weaker animal survives by making a threat. Retreating to d4 would let Black force a win. */
    endWolfDrawSuccess: string;
    /** Keep the leopard near its den */
    endWolfDrawTitle: string;
    /** Select the square that stops the lion from jumping to d4. */
    enemyBlockGoal: string;
    /** The rat in the river now belongs to Black. Does changing its side open the lion’s jump? Trace the jump and find out. */
    enemyBlockIntro: string;
    /** A swimming rat of either side blocks the line it occupies. Trace the water between the lion and its landing. */
    enemyBlockMistake: string;
    /** The black rat on b4 stops exactly the same jump as the red rat did. */
    enemyBlockSuccess: string;
    /** Does a black rat block too? */
    enemyBlockTitle: string;
    /** Capture the black cat with the red cat. */
    equalsGoal: string;
    /** An animal can also capture an enemy of its own rank. Here the two cats stand on neighboring land squares. */
    equalsIntro: string;
    /** Select the red cat on a3 first, then the black cat on a4. */
    equalsMistake: string;
    /** The red cat took the black cat and now occupies a4. */
    equalsSuccess: string;
    /** Two of the same rank */
    equalsTitle: string;
    /** Select the red animal your wolf can legally capture. */
    finalGoal: string;
    /** Put the rules together. Red has just played a2a3, and you have Black. First read the capture possibilities; then decide whether there is something better than taking an animal. */
    finalIntro: string;
    /** a2a3 brought Red’s dog to a3, next to Black’s higher-ranked wolf. */
    finalMistake: string;
    /** Black is aiming for Red’s den on d1. Which black animal is one step away? */
    finalStep2Mistake: string;
    /** Leave the dog on the board. Play the move that wins by den entry. */
    finalStep2Prompt: string;
    /** You found a legal capture, but chose the den and won immediately. Before chasing an animal, check whether either side can enter a den now. */
    finalSuccess: string;
    /** Read the position and win */
    finalTitle: string;
    /** Follow the arrow to the gold star. */
    followGoldStar: string;
    /** Follow the sections in order, or revisit a lesson. Gold stars guide examples; practice steps let you ask for a clue before showing the answer. Completion records that you finished, including with help. */
    footerBody: string;
    /** A living curriculum */
    footerTitle: string;
    /** Move the wolf between the cat and dog. */
    forkGainGoal: string;
    /** One animal can also threaten two captures at once. This is a fork. Look for a landing square that touches both smaller animals. */
    forkGainIntro: string;
    /** Find a square the wolf can reach that shares an edge with both targets. Then ask whether either target can capture it. */
    forkGainMistake: string;
    /** The wolf can capture both targets in one turn. */
    forkGainStep2Choice1: string;
    /** The wolf can take a target next turn and survive the immediate reply. */
    forkGainStep2Choice2: string;
    /** The dog can take the wolf now. */
    forkGainStep2Choice3: string;
    /** What can Red guarantee after Black replies? */
    forkGainStep2Prompt: string;
    /** Only one target can move away, and neither can take the wolf. The wolf wins the animal left behind. For a fork to work, check both the targets and any defenders nearby. */
    forkGainSuccess: string;
    /** One wolf attacks twice */
    forkGainTitle: string;
    /** Select the square where the elephant can defend both targets. */
    forkGuardGoal: string;
    /** The wolf on b8 threatens b7 and c8. Trace the elephant’s next step before choosing which target to save. */
    forkGuardIntro: string;
    /** The elephant needs a square touching both b7 and c8. It must be able to take the wolf after either capture. */
    forkGuardMistake: string;
    /** Move the elephant there. */
    forkGuardStep2Prompt: string;
    /** From c7 the elephant can recapture on b7 or c8. The wolf still attacks both targets, but either capture costs Black one animal and Red its wolf. */
    forkGuardSuccess: string;
    /** Guard both landing squares */
    forkGuardTitle: string;
    /** Select a square where the tiger will threaten both Black animals. */
    forkPracticeGoal: string;
    /** A tiger, a dog and a wolf share this corner of the board. It is Red’s turn. */
    forkPracticeIntro: string;
    /** Find the square sharing an edge with both c3 and d4 that the tiger can reach in one move. */
    forkPracticeMistake: string;
    /** Play the tiger move you found. */
    forkPracticeStep2Prompt: string;
    /** From d3 the tiger can take whichever animal stays. If the wolf runs to b3, the tiger can take the dog, but the wolf is closer to Red’s den. Look at the race after the capture. */
    forkPracticeSuccess: string;
    /** Find the landing square */
    forkPracticeTitle: string;
    /** Save both targets by capturing the wolf. */
    forkTakenGoal: string;
    /** The wolf still attacks the cat and dog. Black has one more animal on d8. */
    forkTakenIntro: string;
    /** The leopard on d8 is in its own trap and keeps its full rank. */
    forkTakenMistake: string;
    /** The leopard took the wolf on d7. Two attacked animals can both survive when a third animal removes their attacker. */
    forkTakenSuccess: string;
    /** Take the attacker */
    forkTakenTitle: string;
    /** Move the red rat one row aside, from b4 to b5. */
    friendlyBlockGoal: string;
    /** A lion or tiger can jump straight over a river to the first land square. Trace a4, b4, c4, d4. The red rat on b4 blocks the lion’s jump, even though it belongs to Red. */
    friendlyBlockIntro: string;
    /** The lion cannot jump over the rat on b4. Move the rat first. */
    friendlyBlockMistake: string;
    /** The rat is still swimming, but it has cleared row 4. */
    friendlyBlockSuccess: string;
    /** A rat in the lion’s path */
    friendlyBlockTitle: string;
    /** Guided reading */
    guidedReadingChip: string;
    /** Learn how the animals move, then use rivers, traps and threats to find a way into the enemy den. */
    heroDescription: string;
    /** LiXiangQi Variant Curriculum */
    heroEyebrow: string;
    /** Black to move. Replay b1b2. */
    humanReplayGoal: string;
    /** In a 2005 BrainKing correspondence game, blizz had the side we call Red and WhisperzQ had Black. Their square names match ours. Play the next two turns from their score. */
    humanReplayIntro: string;
    /** Start with the black lion on b1 and move it to b2. */
    humanReplayMistake: string;
    /** The red lion starts on g7 and the black tiger occupies its destination f7. */
    humanReplayStep2Mistake: string;
    /** Now play Red’s reply from the score, g7f7. */
    humanReplayStep2Prompt: string;
    /** The red lion captured the black tiger. */
    humanReplayStep3Choice1: string;
    /** The red lion entered Black’s den. */
    humanReplayStep3Choice2: string;
    /** The black tiger jumped the river. */
    humanReplayStep3Choice3: string;
    /** Look at the square where the lion landed. A black tiger occupied f7 before the move. */
    humanReplayStep3Mistake: string;
    /** What did Red’s move g7f7 accomplish? */
    humanReplayStep3Prompt: string;
    /** g7f7 means the red lion captured the black tiger on f7. The game continued. */
    humanReplaySuccess: string;
    /** Replay two turns from a human game */
    humanReplayTitle: string;
    /** Move the tiger from b2 to b1 and close the dog’s other exit. */
    immobileGoal: string;
    /** A side also loses if it still has animals but has no legal move on its turn. Black has only a dog in the corner on a1. It cannot take the red wolf on a2. */
    immobileIntro: string;
    /** The dog has only two neighboring squares, a2 and b1. */
    immobileMistake: string;
    /** Red won by immobilization. The dog is still on a1 and cannot capture the wolf or the tiger. */
    immobileSuccess: string;
    /** Leave the opponent without a move */
    immobileTitle: string;
    /** Jump from c3 to c7. */
    landingEmptyGoal: string;
    /** Look up the c-file. The tiger can jump the three empty water squares because the land on c7 is also clear. */
    landingEmptyIntro: string;
    /** The tiger must cross the whole river in one move. */
    landingEmptyMistake: string;
    /** The tiger landed on the first dry square. */
    landingEmptySuccess: string;
    /** An empty landing square */
    landingEmptyTitle: string;
    /** Clear the landing square by moving the dog from c7 to b7. */
    landingFriendGoal: string;
    /** A red dog now stands on c7. A jump has to end on the first land square, and two friendly animals cannot share it. */
    landingFriendIntro: string;
    /** The tiger cannot land on its own dog or jump past it to c8. */
    landingFriendMistake: string;
    /** The dog has vacated c7, the landing square for the tiger. */
    landingFriendSuccess: string;
    /** A friend on the far bank */
    landingFriendTitle: string;
    /** Jump the tiger and capture the black dog. */
    landingPreyGoal: string;
    /** The animal on the far bank has changed sides. Before jumping, check two things: is the river clear, and can your tiger capture the animal where it would land? */
    landingPreyIntro: string;
    /** A clear river is only half the check. Compare the tiger’s rank with the animal on the first land square. */
    landingPreyMistake: string;
    /** One move took the tiger over the river and removed the dog. */
    landingPreySuccess: string;
    /** Capture on landing */
    landingPreyTitle: string;
    /** Keep the tiger on this bank. Step from c3 to b3. */
    landingStrongGoal: string;
    /** Change just the animal on c7. The lion there outranks the tiger, so the tiger cannot land on it. */
    landingStrongIntro: string;
    /** The water is clear, but the tiger cannot capture the lion on c7. */
    landingStrongMistake: string;
    /** A jump requires both an open river line and a legal landing square. */
    landingStrongSuccess: string;
    /** A stronger animal on the bank */
    landingStrongTitle: string;
    /** Lesson complete */
    lessonComplete: string;
    /** Lesson %1$s of %2$s */
    lessonOf: I18nFormat;
    /** Make the dog’s only legal move. */
    mobileDogGoal: string;
    /** One detail has changed in the corner: a red cat has replaced the tiger. You are Black. Check the dog’s two neighboring squares before deciding whether it is trapped. */
    mobileDogIntro: string;
    /** The wolf on a2 is too strong, but the dog can take the cat beside it. */
    mobileDogMistake: string;
    /** The dog captured the cat, so this position did not end by immobilization. */
    mobileDogSuccess: string;
    /** One legal move keeps the game going */
    mobileDogTitle: string;
    /** Move and capture */
    movementStage: string;
    /** Take one step, compare ranks, and meet the rat’s surprise */
    movementSubtitle: string;
    /** Play the gold-star move */
    moveStarChip: string;
    /** Next lesson */
    nextExercise: string;
    /** Next section */
    nextSection: string;
    /** Read a game score */
    notationStage: string;
    /** Read a move, replay a game, then solve a final challenge */
    notationSubtitle: string;
    /** Use the lion to force den entry in two Red moves. */
    occupiedEntranceGoal: string;
    /** Black’s wolf stands in the front entrance. The rat on g3 is the only other black animal. Check whether it can recapture. */
    occupiedEntranceIntro: string;
    /** The lion outranks the wolf on d8. Which animal could take the lion there? */
    occupiedEntranceMistake: string;
    /** Try a reply with Black’s remaining animal. Move the rat to g4. */
    occupiedEntranceStep2: string;
    /** Finish with the lion on Red’s second turn. */
    occupiedEntranceStep3: string;
    /** The lion captured the wolf on d8 and then entered d9. Every rat move left the lion in place. */
    occupiedEntranceSuccess: string;
    /** Take the guard on the entrance */
    occupiedEntranceTitle: string;
    /** Enter Black’s den in one move. */
    oneStepGoal: string;
    /** Black’s leopard on c8 can take any red animal on c9. The cat is already there, and Red has the move. */
    oneStepIntro: string;
    /** The cat can step straight from c9 into the den. */
    oneStepMistake: string;
    /** The cat entered before the leopard could capture. A threat matters only if its owner gets a turn to carry it out. */
    oneStepSuccess: string;
    /** Who gets the next move? */
    oneStepTitle: string;
    /** Put the cat where it can enter the den on Red’s second turn. */
    openApproachGoal: string;
    /** Black’s leopard on b8 is close to c9. To catch a cat on c9 it would have to start its reply on b9 or c8. */
    openApproachIntro: string;
    /** From b9 the cat can reach a trap beside the den in one step. */
    openApproachMistake: string;
    /** Try Black’s reply. Bring the leopard to c8 to attack the cat. */
    openApproachStep2: string;
    /** The leopard now attacks c9. Finish before it can capture. */
    openApproachStep3: string;
    /** The leopard needed one turn to reach c8 and another to capture. The cat needed only one more turn to enter. */
    openApproachSuccess: string;
    /** Arrive one turn ahead */
    openApproachTitle: string;
    /** Find an open entrance */
    openEntranceStage: string;
    /** Check who moves first and who can take the intruder. */
    openEntranceSub: string;
    /** Capture the black cat beside the dog. */
    ownTrapGoal: string;
    /** Now the dog stands in a trap belonging to its own side. Does that weaken it? Use what you know about trap ownership to choose a capture. */
    ownTrapIntro: string;
    /** Your own den is off limits, but your own trap lets the dog capture normally. */
    ownTrapMistake: string;
    /** Only an enemy trap weakens an animal. The dog kept its rank in its own trap and could capture the cat. */
    ownTrapSuccess: string;
    /** Standing in your own trap */
    ownTrapTitle: string;
    /** Replay */
    playAgain: string;
    /** Animals on the board */
    positions: string;
    /** Compare the ranks, then check whether either animal is in an enemy trap. */
    practiceCaptureHint: string;
    /** Try it yourself */
    practiceChip: string;
    /** Check whose turn it is. Can a defender capture on the entrance before the attacker gets another move? */
    practiceDenHint: string;
    /** Count turns, including the final step into the den. Check whether the other animal can intercept the route. */
    practiceRaceHint: string;
    /** Trace each attacker’s next capture. Look for a move that leaves two different targets under threat. */
    practiceThreatHint: string;
    /** Move the rat from a3 to a2 without capturing. */
    quietGoal: string;
    /** The site counts each turn by either player as one move toward the quiet limit. A capture resets the count to zero. Here it is already 99 and neither animal is near the enemy den. */
    quietIntro: string;
    /** Only one quiet turn remains before the counter reaches 100. */
    quietMistake: string;
    /** The count reached 100 without a win, so the game is drawn. */
    quietSuccess: string;
    /** A hundred moves without a capture */
    quietTitle: string;
    /** Animal ranks */
    rankOrder: string;
    /** The wolf can take a lower rank. Capture the dog on a3. */
    ranksGoal: string;
    /** Think of ranks as a ladder: an animal normally captures its own rank or anything below it. Rat is 1 and elephant is 8; the rank list is open below for reference. To capture, move onto the enemy’s square and remove that animal. */
    ranksIntro: string;
    /** The leopard on c3 outranks the wolf, but the dog on a3 ranks below it. */
    ranksMistake: string;
    /** The wolf outranks the dog, so it can capture it. You can consult the rank list whenever you need it; you do not have to memorize all eight at once. */
    ranksSuccess: string;
    /** Read the animal ranks */
    ranksTitle: string;
    /** Make the legal capture for Red. */
    ratElephantGoal: string;
    /** The smallest animal has a surprise: on ordinary land, a rat can capture an elephant, but the elephant cannot capture the rat. Both pairs here are on land. Try applying that exception yourself. */
    ratElephantIntro: string;
    /** The elephant on g3 cannot take the rat on g4. Try the pair on the other edge. */
    ratElephantMistake: string;
    /** The rat moved from a3 to a4 and captured the elephant. */
    ratElephantSuccess: string;
    /** The rat and the elephant */
    ratElephantTitle: string;
    /** Red at the bottom */
    redPerspective: string;
    /** Red to move */
    redToMove: string;
    /** Remove the last guard */
    removeGuardStage: string;
    /** Before capturing, look for a defender that can take back. */
    removeGuardSub: string;
    /** Begin the first circuit. Play Red’s rat from a3 to a2. */
    repeatGoal: string;
    /** Remember this picture. Red’s rat is on a3, Black’s elephant is on g7 and Red is to move. The third occurrence of the same arrangement with the same side to move is a draw. */
    repeatIntro: string;
    /** Follow the given squares so both animals return to their starting places with Red to move. */
    repeatMistake: string;
    /** Black plays g7g8. */
    repeatStep2Prompt: string;
    /** Red returns the rat with a2a3. */
    repeatStep3Prompt: string;
    /** Black returns the elephant with g8g7. The starting position now appears for the second time. */
    repeatStep4Prompt: string;
    /** Repeat the circuit. Red plays a3a2. */
    repeatStep5Prompt: string;
    /** Black plays g7g8 again. */
    repeatStep6Prompt: string;
    /** Red plays a2a3 again. */
    repeatStep7Prompt: string;
    /** Black plays g8g7. Count this appearance of the starting position. */
    repeatStep8Prompt: string;
    /** The starting position appeared once at the start and once after each circuit. The third appearance drew the game. */
    repeatSuccess: string;
    /** The third appearance */
    repeatTitle: string;
    /** Reset all Fundamentals of Jungle Chess progress? */
    resetConfirm: string;
    /** Recognize the result */
    resultsStage: string;
    /** Know when you have won, and when the game is drawn */
    resultsSubtitle: string;
    /** Stop Red’s den entry by taking the lion. */
    retakeEntranceGoal: string;
    /** Add a black cat on e8. Red has just taken the wolf on d8, exactly as before. It is Black’s turn. */
    retakeEntranceIntro: string;
    /** The lion is standing in Black’s trap. The adjacent cat can capture it. */
    retakeEntranceMistake: string;
    /** The cat took the lion from e8. Before capturing an entrance guard, check who covers the square it will leave behind. */
    retakeEntranceSuccess: string;
    /** Who can take back? */
    retakeEntranceTitle: string;
    /** Move the rat ashore at a6. */
    riverGainGoal: string;
    /** One small move can wake up two attackers. The rat on b6 blocks its own tiger’s jump. Bring it ashore, then look for a target for each Red animal. */
    riverGainIntro: string;
    /** The tiger lands on the first dry square across the river. The rat can take an elephant when both stand on land. */
    riverGainMistake: string;
    /** Select the tiger’s target. */
    riverGainStep2Prompt: string;
    /** Select the rat’s target. */
    riverGainStep3Prompt: string;
    /** Try saving the elephant. Play its only legal move. */
    riverGainStep4Prompt: string;
    /** Take the original target that Red can still reach. */
    riverGainStep5Prompt: string;
    /** Black can save only one target: moving the elephant leaves the leopard to the tiger, and moving the leopard leaves the elephant to the rat. Clearing a teammate’s path can create a second threat. */
    riverGainSuccess: string;
    /** One move, two attackers */
    riverGainTitle: string;
    /** Before moving, select the square where the rat should land. */
    riverPracticeGoal: string;
    /** Look for a rat move that gives both Red animals a capture threat. */
    riverPracticeIntro: string;
    /** Find a land square next to the elephant that also clears rank 6. */
    riverPracticeMistake: string;
    /** Make that rat move. */
    riverPracticeStep2Prompt: string;
    /** Select the target the rat now threatens. */
    riverPracticeStep3Prompt: string;
    /** Select the target the lion now threatens. */
    riverPracticeStep4Prompt: string;
    /** From f7 the rat threatens the elephant on e7. The lion on d6 can jump to g6 to take the leopard. Each Red animal threatens a different target. */
    riverPracticeSuccess: string;
    /** Try the other river */
    riverPracticeTitle: string;
    /** Rivers */
    rivers: string;
    /** Play across the rivers */
    riversStage: string;
    /** Swimming rats, shore rules, and lion and tiger jumps */
    riversSubtitle: string;
    /** Capture one of the two Red attackers. */
    riverTradeGoal: string;
    /** Red has just cleared the river. This time Black also has a cat on a5. */
    riverTradeIntro: string;
    /** The cat and rat stand on the same bank. After the tiger jumps, check the square beside its landing. */
    riverTradeMistake: string;
    /** Try Red’s remaining capture. */
    riverTradeStep2Prompt: string;
    /** Now play Black’s recapture. */
    riverTradeStep3Prompt: string;
    /** Black took the rat, then recaptured the tiger after it took the leopard. Two threats are not enough on their own: always look one capture further. */
    riverTradeSuccess: string;
    /** Look one capture further */
    riverTradeTitle: string;
    /** The full Jungle Chess curriculum is mapped; these advanced sections are in preparation. */
    roadAheadDesc: string;
    /** The Road Ahead */
    roadAheadName: string;
    /** Keep the leopard on b7 and block the tiger’s jump with the rat. */
    screenBlockGoal: string;
    /** The tiger on b3 can jump to the leopard on b7. The Black rat is in the correct pond, one file away from the jump. */
    screenBlockIntro: string;
    /** A rat only blocks the straight line the tiger crosses. Look along b4, b5 and b6. */
    screenBlockMistake: string;
    /** The rat on b5 blocks the tiger’s exact route. Being somewhere in the same river is not enough: a blocker must sit on the line of the jump. */
    screenBlockSuccess: string;
    /** Put a rat in the jump lane */
    screenBlockTitle: string;
    /** Select a square where the rat can prevent the capture this turn. */
    screenPracticeGoal: string;
    /** The leopard is staying on g5. Black has one move before the Red lion can jump. */
    screenPracticeIntro: string;
    /** Trace the two water squares from d5 toward g5. Which one is one step from e6? */
    screenPracticeMistake: string;
    /** Play the saving rat move. */
    screenPracticeStep2Prompt: string;
    /** The rat reached e5 and the lion’s jump from d5 to g5 is blocked. Black saved the leopard without moving it. */
    screenPracticeSuccess: string;
    /** Hold the bank */
    screenPracticeTitle: string;
    /** Move the Black rat from b5 to c5. */
    screenSpareGoal: string;
    /** The Black rat on b5 screens the leopard on b7. A Red rat now swims on b4. Test what happens if Black swims aside. */
    screenSpareIntro: string;
    /** Trace every water square between the tiger and its landing. */
    screenSpareMistake: string;
    /** Which square still blocks the tiger? */
    screenSpareStep2Prompt: string;
    /** Moving aside was legal and the leopard is still safe from this jump. Red’s own rat on b4 blocks the tiger just as Black’s rat did. */
    screenSpareSuccess: string;
    /** Two rats in one lane */
    screenSpareTitle: string;
    /** Move the rat to b5 to block the tiger. Look for Red’s reply. */
    screenSwitchGoal: string;
    /** On c5 the rat blocks the lion on c3. The neighboring file has a tiger on b3 and a leopard on b7. */
    screenSwitchIntro: string;
    /** Switching files closes one jump and opens the other. Check the first dry square on the c-file. */
    screenSwitchMistake: string;
    /** Take the target the rat has just uncovered. */
    screenSwitchStep2Prompt: string;
    /** The leopard is safe from the tiger, but the lion took the cat on c7. One rat could cover either file. Moving it across could not cover both. */
    screenSwitchSuccess: string;
    /** Check the next file */
    screenSwitchTitle: string;
    /** Course section complete */
    sectionComplete: string;
    /** Select the target square */
    selectSquareChip: string;
    /** Only the cat on c9 */
    sharedGuardChoice1: string;
    /** Either the cat on c9 or the dog on d8 */
    sharedGuardChoice2: string;
    /** Only the dog on d8 */
    sharedGuardChoice3: string;
    /** Try the offers in the opposite order. Can the leopard capture on one trap and still cover the other? */
    sharedGuardChoiceMistake: string;
    /** Select the guard Red must draw away to force entry in three moves. */
    sharedGuardGoal: string;
    /** The cat can approach through c9 and the dog through d8. Neither can capture the leopard. Look at what the leopard must leave behind when it captures. */
    sharedGuardIntro: string;
    /** Look for one black animal one step away from both c9 and d8. */
    sharedGuardMistake: string;
    /** Which offer can Red play first to force entry by its third turn? */
    sharedGuardStep2: string;
    /** If Black declines the offer, that animal enters d9. If the leopard takes it, the other animal gets through the entrance it left unguarded. */
    sharedGuardSuccess: string;
    /** One leopard, two entrances */
    sharedGuardTitle: string;
    /** Leave the black rat in place. Move Red’s rat along the dry bank to a5. */
    shoreInGoal: string;
    /** These rats touch across a bank. A rat can cross the bank onto an empty square, but it cannot capture across that boundary. */
    shoreInIntro: string;
    /** a4 is land and b4 is water, so a4b4 cannot be a capture. */
    shoreInMistake: string;
    /** The rat stayed on land. The black rat still occupies b4. */
    shoreInSuccess: string;
    /** An occupied water square */
    shoreInTitle: string;
    /** Bring the red rat ashore on the empty square b3. */
    shoreOutGoal: string;
    /** The two rats have switched places. The same boundary applies on the way out. A swimming rat cannot capture a rat or an elephant on the bank. */
    shoreOutIntro: string;
    /** The black rat occupies a4, so use the empty bank square below b4. */
    shoreOutMistake: string;
    /** The rat reached land without capturing. */
    shoreOutSuccess: string;
    /** Coming ashore */
    shoreOutTitle: string;
    /** Show the answer on the board */
    showAnswer: string;
    /** Give me a hint */
    showHint: string;
    /** Start with a guided example. Then try a decision yourself and ask for a hint whenever you need one. */
    sideIntro: string;
    /** Move the front target, the Black wolf, from b7 to c7. */
    skewerBankGoal: string;
    /** The wolf stands in front of the cat on the far bank. If the wolf moves aside, can the tiger jump all the way to the cat? Move the wolf, then check where the jump ends. */
    skewerBankIntro: string;
    /** Count from b3 across b4, b5 and b6. The jump ends as soon as it reaches land. */
    skewerBankMistake: string;
    /** From b3, select the only landing square north across the river. */
    skewerBankStep2Prompt: string;
    /** The tiger must land on b7, the first dry square. The cat on b8 is still out of reach. A clear line across the river does not let a jumper continue across land. */
    skewerBankSuccess: string;
    /** A jump stops at the bank */
    skewerBankTitle: string;
    /** Try moving the Black rat ashore at a6. */
    skewerWaterGoal: string;
    /** The Black rat protects the leopard by blocking the b-file. The Red rat on c6 can capture it in the water when Red gets a turn. */
    skewerWaterIntro: string;
    /** Leaving the lane is a legal move. Look at the first dry square beyond the tiger. */
    skewerWaterMistake: string;
    /** Play the capture that leaving b6 allowed. */
    skewerWaterStep2Prompt: string;
    /** Black’s rat escaped, but Red’s tiger took the leopard. The screen was free to move. The cost of leaving was the exposed landing on b7. */
    skewerWaterSuccess: string;
    /** Can the screen leave? */
    skewerWaterTitle: string;
    /** Find your rat on g3. Move it one square forward to g4. */
    startGoal: string;
    /** Your goal is to enter Black’s den at the far end of the board. Each side has the same eight animals, and Red moves first. To find a square, use its letter along the edge and its number up the side. Let’s start with your rat. */
    startIntro: string;
    /** The red rat starts on g3, on the same edge as the red lion. */
    startMistake: string;
    /** Your rat is on g4, and Black moves next. Players take turns moving one animal at a time. */
    startSuccess: string;
    /** Meet the two sides */
    startTitle: string;
    /** Step %1$s of %2$s */
    stepOf: I18nFormat;
    /** Move the red rat from dry a4 into the river at b4. */
    swimGoal: string;
    /** Only a rat can stand in water. It can enter an empty water square, swim one square at a time and step back onto empty land. */
    swimIntro: string;
    /** The cat on a5 cannot enter b5. Choose the rat one row below it. */
    swimMistake: string;
    /** The rat entered the river in one sideways step. */
    swimSuccess: string;
    /** A rat can swim */
    swimTitle: string;
    /** Threats and replies */
    tacticsStage: string;
    /** Spot two threats, find a defense and check for a recapture */
    tacticsSubtitle: string;
    /** Only c9 */
    takeGuardChoice1: string;
    /** Either c9 or d8 */
    takeGuardChoice2: string;
    /** Only d8 */
    takeGuardChoice3: string;
    /** From c8 the lion can step up or right. Check the rat’s distance from both squares. */
    takeGuardChoiceMistake: string;
    /** Find the capture that forces den entry in three Red moves. */
    takeGuardGoal: string;
    /** The wolf on c8 protects two entrances. Trying to slip past it will not work. Look for a way to deal with the guard before approaching the den. */
    takeGuardIntro: string;
    /** Capture the animal that could take the lion on either c9 or d8. */
    takeGuardMistake: string;
    /** After the rat moves, which entrances can the lion use? */
    takeGuardStep2: string;
    /** First the lion removes the wolf, then it steps onto either entrance. On its third turn it enters d9. */
    takeGuardSuccess: string;
    /** Capture the guard beside the traps */
    takeGuardTitle: string;
    /** Stop the cat from entering d9 on its next turn. */
    takeInvaderGoal: string;
    /** Compare this with the last example. The leopard is already beside the entrance, and Black moves next. Can you stop the cat this time? */
    takeInvaderIntro: string;
    /** Moving away gives the cat time to enter. The cat stands in Black’s trap. */
    takeInvaderMistake: string;
    /** The leopard took the cat on c9. Red’s last animal is gone, so Black wins by elimination. */
    takeInvaderSuccess: string;
    /** A guard already in place */
    takeInvaderTitle: string;
    /** Select an animal, then its destination. */
    tapMove: string;
    /** Select a square on the board. */
    tapSquare: string;
    /** Only e9, the empty entrance */
    tournamentChoice1: string;
    /** Only d8, by taking the wolf */
    tournamentChoice2: string;
    /** Both e9 and d8 */
    tournamentChoice3: string;
    /** Check the other entrance too. After the lion arrives, who could capture it there on Black’s turn? */
    tournamentChoiceMistake: string;
    /** Select the animal that can force den entry next turn after its approach. */
    tournamentGoal: string;
    /** WhisperzQ has Red against furbster. On move 25 Black moved the elephant from d7 to e7. It is Red’s turn. */
    tournamentIntro: string;
    /** Look for an animal that can reach either the front entrance or the right entrance this turn. */
    tournamentMistake: string;
    /** Which list includes every entrance that wins on Red’s second turn? */
    tournamentStep2: string;
    /** WhisperzQ played e8–e9. Black replied e7–e8 and the lion entered d9. Taking the wolf on d8 also forced entry just as quickly. */
    tournamentSuccess: string;
    /** Two routes in a tournament game */
    tournamentTitle: string;
    /** Move the black elephant out of the trap to e2. */
    trappedAttackerGoal: string;
    /** Now play Black. Your elephant is on d2, a red trap. From there it cannot capture the red cat on d3. It can still step onto empty land. */
    trappedAttackerIntro: string;
    /** The elephant starts this move in an enemy trap, so d2d3 cannot capture the cat. */
    trappedAttackerMistake: string;
    /** Move the red cat sideways one square to e3. */
    trappedAttackerStep2Mistake: string;
    /** Test a mistake by Red: put the cat on e3 beside the elephant. Can Black capture now? */
    trappedAttackerStep2Prompt: string;
    /** The elephant on e2 is on ordinary land and can take the cat beside it. */
    trappedAttackerStep3Mistake: string;
    /** Now use the black elephant’s restored rank to capture the cat. */
    trappedAttackerStep3Prompt: string;
    /** Once outside the trap, the elephant could capture the cat using its usual rank. */
    trappedAttackerSuccess: string;
    /** Walk out to regain your rank */
    trappedAttackerTitle: string;
    /** Take the trapped rat with the elephant on c2. */
    trappedRatGoal: string;
    /** The black rat is on the very same trap. Here the trap takes precedence over the ordinary rat–elephant rule. */
    trappedRatIntro: string;
    /** The usual protection against the elephant is lost on a trap owned by the opposing side. */
    trappedRatMistake: string;
    /** The elephant took the rat on c1, a square owned by Red. */
    trappedRatSuccess: string;
    /** Even an elephant can take this rat */
    trappedRatTitle: string;
    /** Traps */
    traps: string;
    /** Select Red’s trap directly in front of its den. */
    trapsMapGoal: string;
    /** Each den shares an edge with three traps belonging to its side. Red’s traps are c1, d2 and e1. Black’s are c9, d8 and e9. */
    trapsMapIntro: string;
    /** The square one step from the den toward the rivers is a trap. */
    trapsMapMistake: string;
    /** Select the matching trap in front of Black’s den. */
    trapsMapStep2Prompt: string;
    /** d2 belongs to Red and d8 belongs to Black. */
    trapsMapSuccess: string;
    /** Who owns each trap? */
    trapsMapTitle: string;
    /** Use the traps */
    trapsStage: string;
    /** Capture intruders, step out to restore rank, and guard your den */
    trapsSubtitle: string;
    /** As Red, jump the lion up the board from c3 to c7. */
    twoAxesGoal: string;
    /** Lions and tigers can jump along a column or a row. Every water square on the straight line must be empty. */
    twoAxesIntro: string;
    /** The lion crosses c4, c5 and c6 before landing on c7. */
    twoAxesMistake: string;
    /** From g5 the tiger clears f5 and e5 and lands on d5. */
    twoAxesStep2Mistake: string;
    /** Now play Black. Jump the tiger from g5 across the other river to d5. */
    twoAxesStep2Prompt: string;
    /** The lion jumped along a column and the tiger jumped across a row. */
    twoAxesSuccess: string;
    /** Jump in either direction */
    twoAxesTitle: string;
    /** Yes, by offering the cat first */
    twoGuardsChoice1: string;
    /** Yes, by offering the dog first */
    twoGuardsChoice2: string;
    /** No, Black can meet both offers */
    twoGuardsChoice3: string;
    /** Can Red still force entry by its third turn? */
    twoGuardsGoal: string;
    /** Keep the cat, dog and leopard where they were. Add a black cat on e8. It can take a dog on d8 even while the leopard is away. */
    twoGuardsIntro: string;
    /** Count how many black animals can still defend an entrance after the first capture. */
    twoGuardsMistake: string;
    /** Test the cat offer. Move Red’s cat to c9. */
    twoGuardsStep2: string;
    /** Capture the offered cat with the leopard. */
    twoGuardsStep3: string;
    /** Try the second entrance with Red’s dog. */
    twoGuardsStep4: string;
    /** Stop the dog using the guard still on e8. */
    twoGuardsStep5: string;
    /** The leopard took the cat and the black cat took the dog. Dog first also fails because the black cat can take it while the leopard keeps c9 covered. */
    twoGuardsSuccess: string;
    /** A second guard stays home */
    twoGuardsTitle: string;
    /** Move the cat one square to the left, from c3 to b3. */
    walkGoal: string;
    /** An animal can step one square forward, backward or sideways on land. A diagonal square touches only at the corner and is out of reach. */
    walkIntro: string;
    /** b2 is diagonal from c3. Stay on row 3 to reach b3. */
    walkMistake: string;
    /** The cat stepped sideways, staying on the same row. */
    walkSuccess: string;
    /** One step on land */
    walkTitle: string;
    /** Capture the black rat on c4. */
    waterCaptureGoal: string;
    /** Both rats are swimming in the same river. With water on both squares, their usual equal-rank capture is legal. */
    waterCaptureIntro: string;
    /** Move from b4 to the neighboring water square c4, keeping the rat in the river. */
    waterCaptureMistake: string;
    /** Red captured on c4 without crossing a bank. */
    waterCaptureSuccess: string;
    /** Two rats in the water */
    waterCaptureTitle: string;
    /** Use the dog on c2 to capture the elephant. */
    weakenedTargetGoal: string;
    /** Look at c1, beside Red’s den. Black’s elephant is in Red’s trap. Any adjacent red animal that can reach c1 may capture it, even the much smaller dog. */
    weakenedTargetIntro: string;
    /** The dog cannot take the lion on ordinary c3, but the elephant on c1 stands in Red’s trap. */
    weakenedTargetMistake: string;
    /** The dog captured an elephant because the elephant stood in Red’s trap. */
    weakenedTargetSuccess: string;
    /** An intruder in your trap */
    weakenedTargetTitle: string;
  };
  keyboardMove: {
    /** Use the displayed move notation exactly when entering moves */
    bothTheLetterOAndTheDigitZero: string;
    /** Capitalization only matters in ambiguous situations involving a bishop and the b-pawn */
    capitalizationOnlyMattersInAmbiguousSituations: string;
    /** Drop a rook at b4 (Crazyhouse variant only) */
    dropARookAtB4: string;
    /** If it is legal to castle both ways, use enter to kingside castle */
    ifItIsLegalToCastleBothWays: string;
    /** If the above move notation is unfamiliar, learn more here: */
    ifTheAboveMoveNotationIsUnfamiliar: string;
    /** Including an "x" to indicate a capture is optional */
    includingAXToIndicateACapture: string;
    /** Keyboard input commands */
    keyboardInputCommands: string;
    /** Kingside castle */
    kingsideCastle: string;
    /** Move knight to c3 */
    moveKnightToC3: string;
    /** Move piece from e2 to e4 */
    movePieceFromE2ToE4: string;
    /** Offer or accept draw */
    offerOrAcceptDraw: string;
    /** Other commands */
    otherCommands: string;
    /** Perform a move */
    performAMove: string;
    /** Promote c8 to queen */
    promoteC8ToQueen: string;
    /** Queenside castle */
    queensideCastle: string;
    /** Read out clocks */
    readOutClocks: string;
    /** Read out opponent's name */
    readOutOpponentName: string;
    /** Tips */
    tips: string;
    /** To premove, simply type the desired premove before it is your turn */
    toPremoveSimplyTypeTheDesiredPremove: string;
  };
  lag: {
    /** And now, the long answer! Game lag is composed of two unrelated values (lower is better): */
    andNowTheLongAnswerLagComposedOfTwoValues: string;
    /** Is Lixiangqi lagging? */
    isLichessLagging: string;
    /** Lag compensation */
    lagCompensation: string;
    /** Lixiangqi compensates for network lag. This includes sustained lag and occasional lag spikes. Compensation limits and rules are based on time control and already-compensated lag, ensuring the game stays fair for both players. As a result, having a higher network lag than your opponent is not a handicap! */
    lagCompensationExplanation: string;
    /** Lixiangqi server latency */
    lichessServerLatency: string;
    /** The time it takes to process a move on the server. It's the same for everybody, and only depends on the servers load. The more players, the higher it gets, but Lixiangqi developers do their best to keep it low. It rarely exceeds 10ms. */
    lichessServerLatencyExplanation: string;
    /** Measurements in progress... */
    measurementInProgressThreeDot: string;
    /** Network between Lixiangqi and you */
    networkBetweenLichessAndYou: string;
    /** The time it takes to send a move from your computer to Lixiangqi's server, and get a response back. The ping depends on your distance to Lixiangqi (France) as well as the quality of your Internet connection. Lixiangqi developers cannot fix your Wi-Fi or make light go faster. */
    networkBetweenLichessAndYouExplanation: string;
    /** No. And your network is bad. */
    noAndYourNetworkIsBad: string;
    /** No. And your network is good. */
    noAndYourNetworkIsGood: string;
    /** The time it takes to process a move on the server. It's the same for everybody, and only depends on the server's load. The more players there are, the higher the load becomes, but we do our best to keep it low. It rarely exceeds 10ms. */
    serverLatencyAndLoadExplanation: string;
    /** Yes. It will be fixed soon! */
    yesItWillBeFixedSoon: string;
    /** You can find both these values at any time, by clicking your username in the top bar. */
    youCanFindTheseValuesAtAnyTimeByClickingOnYourUsername: string;
  };
  learn: {
    /** Advanced */
    advanced: string;
    /** A pawn on the second rank can move 2 squares at once! */
    aPawnOnTheSecondRank: string;
    /** Attack the opponent's king */
    attackTheOpponentsKing: string;
    /** Attack your opponent's king */
    attackYourOpponentsKing: string;
    /** Awesome! */
    awesome: string;
    /** Back to menu */
    backToMenu: string;
    /** Congratulations! You can command a bishop. */
    bishopComplete: string;
    /** Next we will learn how to manoeuvre a bishop! */
    bishopIntro: string;
    /** Black just moved the pawn */
    blackJustMovedThePawnByTwoSquares: string;
    /** Board setup */
    boardSetup: string;
    /** Congratulations! You know how to set up the Xiangqi board. */
    boardSetupComplete: string;
    /** The two armies face each other, ready for the battle. */
    boardSetupIntro: string;
    /** by playing! */
    byPlaying: string;
    /** Capture */
    capture: string;
    /** Capture and defend pieces */
    captureAndDefendPieces: string;
    /** Congratulations! You know how to fight with Xiangqi pieces! */
    captureComplete: string;
    /** Identify the opponent's undefended pieces, and capture them! */
    captureIntro: string;
    /** Capture, then promote! */
    captureThenPromote: string;
    /** Move your king two squares */
    castleKingSide: string;
    /** Castle king-side! */
    castleKingSideMovePiecesFirst: string;
    /** Move your king two squares */
    castleQueenSide: string;
    /** Castle queen-side! */
    castleQueenSideMovePiecesFirst: string;
    /** General safety */
    castling: string;
    /** Congratulations! You know how to keep the general safe. */
    castlingComplete: string;
    /** Keep your general safe while preparing your pieces for attack! */
    castlingIntro: string;
    /** Check in one */
    checkInOne: string;
    /** Congratulations! You checked your opponent, forcing them to defend their king! */
    checkInOneComplete: string;
    /** Aim at the opponent's king */
    checkInOneGoal: string;
    /** To check your opponent, attack their king. They must defend it! */
    checkInOneIntro: string;
    /** Check in two */
    checkInTwo: string;
    /** Congratulations! You checked your opponent, forcing them to defend their king! */
    checkInTwoComplete: string;
    /** Threaten the opponent's king */
    checkInTwoGoal: string;
    /** Find the right combination of two moves that checks the opponent's king! */
    checkInTwoIntro: string;
    /** Xiangqi pieces */
    chessPieces: string;
    /** Combat */
    combat: string;
    /** Congratulations! You know how to fight with Xiangqi pieces! */
    combatComplete: string;
    /** A good warrior knows both attack and defence! */
    combatIntro: string;
    /** Defeat the opponent's king */
    defeatTheOpponentsKing: string;
    /** Defend your king */
    defendYourKing: string;
    /** Don't let them take */
    dontLetThemTakeAnyUndefendedPiece: string;
    /** Congratulations! You understand this soldier tactic. */
    enPassantComplete: string;
    /** When the opponent's pawn moves two squares, you can still take it as if it had only moved one square. */
    enPassantIntro: string;
    /** This tactic only works */
    enPassantOnlyWorksImmediately: string;
    /** This tactic only works */
    enPassantOnlyWorksOnFifthRank: string;
    /** You're under attack! */
    escape: string;
    /** Escape with the king */
    escapeOrBlock: string;
    /** Escape with the king! */
    escapeWithTheKing: string;
    /** Evaluate piece strength */
    evaluatePieceStrength: string;
    /** Excellent! */
    excellent: string;
    /** Exercise your tactical skills */
    exerciseYourTacticalSkills: string;
    /** Find a way to */
    findAWayToCastleKingSide: string;
    /** Find a way to */
    findAWayToCastleQueenSide: string;
    /** First place the rooks! */
    firstPlaceTheRooks: string;
    /** Fundamentals */
    fundamentals: string;
    /** Get a free Lixiangqi account */
    getAFreeLichessAccount: string;
    /** Grab all the stars! */
    grabAllTheStars: string;
    /** Grab all the stars! */
    grabAllTheStarsNoNeedToPromote: string;
    /** Great job! */
    greatJob: string;
    /** How the game starts */
    howTheGameStarts: string;
    /** Intermediate */
    intermediate: string;
    /** It moves diagonally */
    itMovesDiagonally: string;
    /** It moves forward only */
    itMovesForwardOnly: string;
    /** It moves in an L shape */
    itMovesInAnLShape: string;
    /** It moves in straight lines */
    itMovesInStraightLines: string;
    /** It now promotes to a stronger piece. */
    itNowPromotesToAStrongerPiece: string;
    /** Keep your pieces safe */
    keepYourPiecesSafe: string;
    /** You can now command the commander! */
    kingComplete: string;
    /** You are the king. If you fall in battle, the game is lost. */
    kingIntro: string;
    /** Congratulations! You have mastered the knight. */
    knightComplete: string;
    /** Here's a challenge for you. The knight is... a tricky piece. */
    knightIntro: string;
    /** Knights can jump over obstacles! */
    knightsCanJumpOverObstacles: string;
    /** Knights have a fancy way */
    knightsHaveAFancyWay: string;
    /** Last one! */
    lastOne: string;
    /** Learn Xiangqi */
    learnChess: string;
    /** Let's go! */
    letsGo: string;
    /** Mate in one */
    mateInOne: string;
    /** Congratulations! That is how you win Xiangqi games! */
    mateInOneComplete: string;
    /** You win when your opponent cannot defend against a check. */
    mateInOneIntro: string;
    /** Menu */
    menu: string;
    /** Most of the time promoting to a queen is the best. */
    mostOfTheTimePromotingToAQueenIsBest: string;
    /** Nailed it. */
    nailedIt: string;
    /** Next */
    next: string;
    /** Next: %s */
    nextX: I18nFormat;
    /** There is no escape, */
    noEscape: string;
    /** Opponents from around the world */
    opponentsFromAroundTheWorld: string;
    /** Out of check */
    outOfCheck: string;
    /** Congratulations! Your king must never be taken, so make sure you can defend against a check! */
    outOfCheckComplete: string;
    /** You are in check! You must escape or block the attack. */
    outOfCheckIntro: string;
    /** Outstanding! */
    outstanding: string;
    /** Congratulations! Pawns have no secrets for you. */
    pawnComplete: string;
    /** Pawns are weak, but they pack a lot of potential. */
    pawnIntro: string;
    /** Pawn promotion */
    pawnPromotion: string;
    /** Pawns form the front line. */
    pawnsFormTheFrontLine: string;
    /** Pawns move forward, */
    pawnsMoveForward: string;
    /** Pawns move one square only. */
    pawnsMoveOneSquareOnly: string;
    /** Perfect! */
    perfect: string;
    /** Piece value */
    pieceValue: string;
    /** Congratulations! You know the value of material! */
    pieceValueComplete: string;
    /** Take the piece with the highest value! */
    pieceValueExchange: string;
    /** Pieces with high mobility have a higher value! */
    pieceValueIntro: string;
    /** Take the piece */
    pieceValueLegal: string;
    /** Place the bishops! */
    placeTheBishops: string;
    /** Place the king! */
    placeTheKing: string;
    /** Place the queen! */
    placeTheQueen: string;
    /** play! */
    play: string;
    /** Play machine */
    playMachine: string;
    /** Play people */
    playPeople: string;
    /** Progress: %s */
    progressX: I18nFormat;
    /** Protection */
    protection: string;
    /** Congratulations! A piece you don't lose is a piece you win! */
    protectionComplete: string;
    /** Identify the pieces your opponent attacks, and defend them! */
    protectionIntro: string;
    /** Puzzle failed! */
    puzzleFailed: string;
    /** Puzzles */
    puzzles: string;
    /** Queen = rook + bishop */
    queenCombinesRookAndBishop: string;
    /** Congratulations! Queens have no secrets for you. */
    queenComplete: string;
    /** The most powerful Xiangqi piece enters. Her majesty the queen! */
    queenIntro: string;
    /** >Take the piece */
    queenOverBishop: string;
    /** Register */
    register: string;
    /** Reset my progress */
    resetMyProgress: string;
    /** Retry */
    retry: string;
    /** Right on! */
    rightOn: string;
    /** Congratulations! You have successfully mastered the rook. */
    rookComplete: string;
    /** Click on the rook */
    rookGoal: string;
    /** The rook is a powerful piece. Are you ready to command it? */
    rookIntro: string;
    /** Select the piece you want! */
    selectThePieceYouWant: string;
    /** Stage %s */
    stageX: I18nFormat;
    /** Stage %s complete */
    stageXComplete: I18nFormat;
    /** Stalemate */
    stalemate: string;
    /** Congratulations! Better be stalemated than checkmated! */
    stalemateComplete: string;
    /** To stalemate black: */
    stalemateGoal: string;
    /** When a player is not in check and does not have a legal move, it's a stalemate. The game is drawn: no one wins, no one loses. */
    stalemateIntro: string;
    /** Use every soldier tactic! */
    takeAllThePawnsEnPassant: string;
    /** Take the black pieces! */
    takeTheBlackPieces: string;
    /** Take the black pieces! */
    takeTheBlackPiecesAndDontLoseYours: string;
    /** Take the enemy pieces */
    takeTheEnemyPieces: string;
    /** Take the piece */
    takeThePieceWithTheHighestValue: string;
    /** Test your skills with the computer */
    testYourSkillsWithTheComputer: string;
    /** The bishop */
    theBishop: string;
    /** The fewer moves you make, */
    theFewerMoves: string;
    /** The game is a draw */
    theGameIsADraw: string;
    /** The king */
    theKing: string;
    /** The king cannot escape, */
    theKingCannotEscapeButBlock: string;
    /** The king is slow. */
    theKingIsSlow: string;
    /** The knight */
    theKnight: string;
    /** The knight is in the way! */
    theKnightIsInTheWay: string;
    /** The most important piece */
    theMostImportantPiece: string;
    /** Then place the knights! */
    thenPlaceTheKnights: string;
    /** The pawn */
    thePawn: string;
    /** The queen */
    theQueen: string;
    /** The rook */
    theRook: string;
    /** The special king move */
    theSpecialKingMove: string;
    /** The special pawn move */
    theSpecialPawnMove: string;
    /** This is the initial position */
    thisIsTheInitialPosition: string;
    /** This knight is checking */
    thisKnightIsCheckingThroughYourDefenses: string;
    /** Two moves to give a check */
    twoMovesToGiveCheck: string;
    /** Use all the pawns! */
    useAllThePawns: string;
    /** Use two rooks */
    useTwoRooks: string;
    /** Videos */
    videos: string;
    /** Watch instructive Xiangqi videos */
    watchInstructiveChessVideos: string;
    /** Way to go! */
    wayToGo: string;
    /** What next? */
    whatNext: string;
    /** Yes, yes, yes! */
    yesYesYes: string;
    /** You can get out of check */
    youCanGetOutOfCheckByTaking: string;
    /** You cannot castle if */
    youCannotCastleIfAttacked: string;
    /** You cannot castle if */
    youCannotCastleIfMoved: string;
    /** You know how to play Xiangqi, congratulations! Do you want to become a stronger player? */
    youKnowHowToPlayChess: string;
    /** One light-squared bishop, */
    youNeedBothBishops: string;
    /** You're good at this! */
    youreGoodAtThis: string;
    /** Your pawn reached the end of the board! */
    yourPawnReachedTheEndOfTheBoard: string;
    /** You will lose all your progress! */
    youWillLoseAllYourProgress: string;
  };
  msg: {
    /** There is a new Lixiangqi mobile app available! */
    lichobileNewAppAvailable: string;
    /** Please download the new official Lixiangqi app at %s. */
    lichobileNewAppDownload: I18nFormat;
  };
  notation: {
    /** Average score from Black's side: %s */
    averageScoreFromBlackX: I18nFormat;
    /** Average score with both perspectives: %s */
    averageScoreFromBothX: I18nFormat;
    /** Average score from Red's side: %s */
    averageScoreFromRedX: I18nFormat;
    /** Black */
    black: string;
    /** Black side */
    blackSide: string;
    /** Board perspective */
    boardPerspective: string;
    /** Both */
    both: string;
    /** Check */
    checkAnswer: string;
    /** Practice without a time limit. */
    goAsLongAsYouWant: string;
    /** Move from Notation */
    moveFromNotation: string;
    /** Move from Notation shows a valid move; play that move on the board. */
    moveFromNotationExplanation: string;
    /** What move was played? */
    nameTheMove: string;
    /** Xiangqi notation training board */
    notationBoard: string;
    /** Move notation is the language used to record, study, and discuss Xiangqi games. */
    notationIntroduction: string;
    /** A notation move identifies the piece, its starting file or order, its direction, and its destination. */
    notationStructure: string;
    /** Notation system */
    notationSystem: string;
    /** Notation Trainer */
    notationTrainer: string;
    /** Play this move */
    playThisMove: string;
    /** Practice time */
    practiceTime: string;
    /** Red */
    red: string;
    /** Red side */
    redSide: string;
    /** Show board coordinates */
    showBoardCoordinates: string;
    /** Side to move */
    sideToMove: string;
    /** Start training */
    startTraining: string;
    /** WXF Chinese (炮二平五) */
    traditionalNotation: string;
    /** Training mode */
    trainingMode: string;
    /** Write Notation */
    writeNotation: string;
    /** Write Notation plays a valid move; enter the notation that describes it. */
    writeNotationExplanation: string;
    /** WXF (C2=5) */
    wxfNotation: string;
    /** Xiangqi Notation */
    xiangqiNotation: string;
    /** Xiangqi Notation training */
    xiangqiNotationTraining: string;
    /** You have 30 seconds to solve as many notation exercises as possible. */
    youHaveThirtySeconds: string;
    /** Your notation */
    yourNotation: string;
  };
  nvui: {
    /** Actions */
    actions: string;
    /** advisor */
    advisor: string;
    /** Announce current square. */
    announceCurrentSquare: string;
    /** Announce last move. */
    announceLastMove: string;
    /** Announce piece captured in last move. */
    announceLastMoveCapture: string;
    /** Announce locations of pieces. Example: p capital N for Red knights, p lowercase k for Black king, p capital A for all Red pieces. */
    announcePieceLocations: string;
    /** Announce pieces on a rank or a file. Example: s a, s 1. */
    announcePiecesOnRankOrFile: string;
    /** Announce possible captures with selected piece. */
    announcePossibleCaptures: string;
    /** Announce possible moves for the selected piece. */
    announcePossibleMoves: string;
    /** bishop */
    bishop: string;
    /** black bishop */
    blackBishop: string;
    /** black king */
    blackKing: string;
    /** black knight */
    blackKnight: string;
    /** black pawn */
    blackPawn: string;
    /** black queen */
    blackQueen: string;
    /** black rook */
    blackRook: string;
    /** Command list when the board has focus */
    boardCommandList: string;
    /** cannon */
    cannon: string;
    /** chariot */
    chariot: string;
    /** face-down piece */
    concealedPiece: string;
    /** %s copied to clipboard */
    copiedToClipboard: I18nFormat;
    /** Copy %s to clipboard */
    copyToClipboard: I18nFormat;
    /** elephant */
    elephant: string;
    /** empty */
    emptyLocation: string;
    /** Featured events */
    featuredEvents: string;
    /** Game info */
    gameInfo: string;
    /** Game start */
    gameStart: string;
    /** Game status */
    gameStatus: string;
    /** general */
    general: string;
    /** Go to the board. Default square is e-4. You can specify a square: board a-1 or b a-1 will take you to square a-1. */
    goToBoard: string;
    /** Go to the command input form. */
    goToInputForm: string;
    /** horse */
    horse: string;
    /** Command input form */
    inputForm: string;
    /** Type these commands in the command input form. */
    inputFormCommandList: string;
    /** Invalid move */
    invalidMove: string;
    /** king */
    king: string;
    /** knight */
    knight: string;
    /** Last move */
    lastMove: string;
    /** %1$s to %2$s */
    moveFromTo: I18nFormat;
    /** Move list */
    moveList: string;
    /** To move a piece, use standard algebraic notation. */
    movePiece: string;
    /** Move to file a to h. */
    moveToFile: string;
    /** Move to squares using piece names. For example: repeated n will move to every square where there is a knight. Use uppercase to invert order. */
    moveToPieceByType: string;
    /** Move to rank 1 to 8. */
    moveToRank: string;
    /** Move to adjacent square left, right, up or down. */
    moveWithArrows: string;
    /** Opponent clock */
    opponentClock: string;
    /** pawn */
    pawn: string;
    /** PGN and FEN */
    pgnAndFen: string;
    /** Piece letter */
    pieceLetter: string;
    /** Piece name */
    pieceName: string;
    /** Pieces */
    pieces: string;
    /** Plain board layout */
    plainBoard: string;
    /** Pockets */
    pockets: string;
    /** Coordinate after piece */
    positionAfter: string;
    /** Coordinate before piece */
    positionBefore: string;
    /** Premove cancelled */
    premoveCancelled: string;
    /** Premove recorded: %s. Hit enter to cancel */
    premoveRecorded: I18nFormat;
    /** To promote to anything else than a queen, use equals. For example a-8-equals-n promotes to a knight. */
    promotion: string;
    /** queen */
    queen: string;
    /** Red uppercase letter */
    redUppercaseLetter: string;
    /** Red uppercase name */
    redUppercaseName: string;
    /** rook */
    rook: string;
    /** check */
    sanCheck: string;
    /** checkmate */
    sanCheckmate: string;
    /** is dropped on */
    sanDroppedOn: string;
    /** long move */
    sanLongCastling: string;
    /** promotes to */
    sanPromotesTo: string;
    /** short move */
    sanShortCastling: string;
    /** K Q R B N x */
    sanSymbols: string;
    /** takes */
    sanTakes: string;
    /** Side letter */
    sideLetter: string;
    /** Side name */
    sideName: string;
    /** soldier */
    soldier: string;
    /** Table with rank and file headings */
    tableBoard: string;
    /** Red bishop */
    whiteBishop: string;
    /** Red king */
    whiteKing: string;
    /** Red knight */
    whiteKnight: string;
    /** Red pawn */
    whitePawn: string;
    /** Red queen */
    whiteQueen: string;
    /** Red rook */
    whiteRook: string;
    /** Your clock */
    yourClock: string;
  };
  oauthScope: {
    /** You already have played games! */
    alreadyHavePlayedGames: string;
    /** API access tokens */
    apiAccessTokens: string;
    /** API documentation */
    apiDocumentation: string;
    /** Here's a %1$s and the %2$s. */
    apiDocumentationLinks: I18nFormat;
    /** Note for the attention of developers only: */
    attentionOfDevelopers: string;
    /** authorization code flow */
    authorizationCodeFlow: string;
    /** Play games using the Board API */
    boardPlay: string;
    /** Play games using the Bot API */
    botPlay: string;
    /** You can make OAuth requests without going through the %s. */
    canMakeOauthRequests: I18nFormat;
    /** Carefully select what it is allowed to do on your behalf. */
    carefullySelect: string;
    /** Create many games at once for other players */
    challengeBulk: string;
    /** Read incoming challenges */
    challengeRead: string;
    /** Send, accept and reject challenges */
    challengeWrite: string;
    /** Make sure to copy your new personal access token now. You won’t be able to see it again! */
    copyTokenNow: string;
    /** Created %s */
    created: I18nFormat;
    /** The token will grant access to your account. Do NOT share it with anyone! */
    doNotShareIt: string;
    /** Read email address */
    emailRead: string;
    /** View and use your external engines */
    engineRead: string;
    /** Create and update external engines */
    engineWrite: string;
    /** Read followed players */
    followRead: string;
    /** Follow and unfollow other players */
    followWrite: string;
    /** For example: %s */
    forExample: I18nFormat;
    /** generate a personal access token */
    generatePersonalToken: string;
    /** Giving these pre-filled URLs to your users will help them get the right token scopes. */
    givingPrefilledUrls: string;
    /** Guard these tokens carefully! They are like passwords. The advantage to using tokens over putting your password into a script is that tokens can be revoked, and you can generate lots of them. */
    guardTokensCarefully: string;
    /** Instead, %s that you can directly use in API requests. */
    insteadGenerateToken: I18nFormat;
    /** Last used %s */
    lastUsed: I18nFormat;
    /** Send private messages to other players */
    msgWrite: string;
    /** New personal API access token */
    newAccessToken: string;
    /** New access token */
    newToken: string;
    /** Personal API access tokens */
    personalAccessTokens: string;
    /** personal token app example */
    personalTokenAppExample: string;
    /** It is possible to pre-fill this form by tweaking the query parameters of the URL. */
    possibleToPrefill: string;
    /** Read preferences */
    preferenceRead: string;
    /** Write preference */
    preferenceWrite: string;
    /** Publish puzzle content */
    puzzlePublish: string;
    /** Read puzzle activity */
    puzzleRead: string;
    /** Create and join puzzle races */
    racerWrite: string;
    /** So you remember what this token is for */
    rememberTokenUse: string;
    /** Read private studies and broadcasts */
    studyRead: string;
    /** Create, update, delete studies and broadcasts */
    studyWrite: string;
    /** Manage teams you lead: send PMs, kick members */
    teamLead: string;
    /** Read private team information */
    teamRead: string;
    /** Join and leave teams */
    teamWrite: string;
    /** ticks the %1$s and %2$s scopes, and sets the token description. */
    ticksTheScopes: I18nFormat;
    /** Token description */
    tokenDescription: string;
    /** A token grants other people permission to use your account. */
    tokenGrantsPermission: string;
    /** Create, update, and join tournaments */
    tournamentWrite: string;
    /** Use moderator tools (within bounds of your permission) */
    webMod: string;
    /** What the token can do on your behalf: */
    whatTheTokenCanDo: string;
  };
  onboarding: {
    /** Configure Lixiangqi to your liking. */
    configureLichess: string;
    /** Will a child use this account? You might want to enable %s. */
    enabledKidModeSuggestion: I18nFormat;
    /** Explore the site and have fun :) */
    exploreTheSiteAndHaveFun: string;
    /** Follow your friends on Lixiangqi. */
    followYourFriendsOnLichess: string;
    /** Improve with Xiangqi tactics puzzles. */
    improveWithChessTacticsPuzzles: string;
    /** Learn the rules of Xiangqi. */
    learnChessRules: string;
    /** Learn from %1$s and %2$s. */
    learnFromXAndY: I18nFormat;
    /** Log in as %s */
    logInAsUsername: I18nFormat;
    /** Play in tournaments. */
    playInTournaments: string;
    /** Play opponents from around the world. */
    playOpponentsFromAroundTheWorld: string;
    /** Play the Artificial Intelligence. */
    playTheArtificialIntelligence: string;
    /** This is your profile page. */
    thisIsYourProfilePage: string;
    /** Welcome! */
    welcome: string;
    /** Welcome to Lixiangqi! */
    welcomeToLichess: string;
    /** What now? Here are a few suggestions: */
    whatNowSuggestions: string;
  };
  openingTrainer: {
    /** First try: %1$s of %2$s correct (%3$s%%) */
    accuracy: I18nFormat;
    /** Add repertoire */
    addBook: string;
    /** Add folder */
    addFolder: string;
    /** The cannon moves onto an advisor’s file at a palace corner. */
    advisorCannonIdea: string;
    /** Palace Corner Cannon */
    advisorCannonName: string;
    /** Bring an advisor onto the center point of the palace. */
    advisorStartIdea: string;
    /** Advisor Opening */
    advisorStartName: string;
    /** All moves */
    all: string;
    /** The move appears in master games. Try the reply you prepared here. */
    alternate: string;
    /** Always pause */
    always: string;
    /** Analyze this position */
    analysis: string;
    /** Anonymous opponent */
    anonymousOpponent: string;
    /** You replayed the prepared move. */
    assisted: string;
    /** Continue automatically */
    auto: string;
    /** Autofill from master games */
    autofill: string;
    /** Take back */
    back: string;
    /** Back to repertoire */
    backToBook: string;
    /** Black repertoire */
    black: string;
    /** Black Openings */
    blackOpenings: string;
    /** Opening training board */
    board: string;
    /** Try a bonus move */
    bonus: string;
    /** See my results */
    bonusDone: string;
    /** You played a legal continuation outside your saved line. */
    bonusLegal: string;
    /** This move appears in %s master games from here. */
    bonusRecorded: I18nFormat;
    /** The opponent continued with %s. What would you play here? */
    bonusText: I18nFormat;
    /** %1$s moves · %2$s%% mastery · %3$s due */
    bookStats: I18nFormat;
    /** Explore saved lines */
    branches: string;
    /** Follow a saved branch, then practice from that position. */
    branchHelp: string;
    /** Build repertoire */
    build: string;
    /** Your first opening */
    buildFirst: string;
    /** Candidate moves */
    candidates: string;
    /** You’re caught up. You can still practice or add a line. */
    caughtUp: string;
    /** The cannon takes the central file and attacks the opposing central soldier. */
    centralIdea: string;
    /** Central Cannon */
    centralName: string;
    /** Choose an opponent reply to prepare against. */
    chooseOpponent: string;
    /** Which move would you like to prepare here? */
    chooseOwn: string;
    /** Selected side */
    chosenSide: string;
    /** See where your recent finished games followed or left this repertoire. */
    compareGames: string;
    /** Continue */
    continue: string;
    /** Add to repertoire */
    copy: string;
    /** You recalled this move. */
    correct: string;
    /** Correct moves: %s */
    correctCount: I18nFormat;
    /** Black answers the soldier advance with an advance on the other wing. */
    counterPawnIdea: string;
    /** Counter Pawn */
    counterPawnName: string;
    /** %1$s of %2$s master games */
    counts: I18nFormat;
    /** %1$s%% coverage at a goal of 1 in %2$s games */
    coverage: I18nFormat;
    /** Prepared positions */
    coverageCaption: string;
    /** Prepare for 1 in %s games */
    coverageGoal: I18nFormat;
    /** Advance the cannon four ranks across the river. */
    crossRiverIdea: string;
    /** Cross-River Cannon */
    crossRiverName: string;
    /** Recommended practice */
    daily: string;
    /** You’ve reached your daily goal. More practice is available in your repertoire. */
    dailyComplete: string;
    /** Daily practice · %s moves */
    dailyCount: I18nFormat;
    /** Review the moves due today, or choose a repertoire to build. */
    dailyIntro: string;
    /** Practiced today: %1$s of %2$s · Streak: %3$s */
    dailyProgress: I18nFormat;
    /** Practice goal */
    dailyTarget: string;
    /** Daily tasks */
    dailyTasks: string;
    /** My openings */
    defaultFolder: string;
    /** Inspect this position */
    details: string;
    /** The horse comes out toward the center and clears the file next to the chariot. */
    developHorseIdea: string;
    /** Develop the horse */
    developHorseName: string;
    /** Bring the chariot onto the open file so it can enter play quickly. */
    directChariotIdea: string;
    /** Direct chariot */
    directChariotName: string;
    /** Pause this answer */
    disable: string;
    /** Discard draft */
    discard: string;
    /** Everything due */
    due: string;
    /** Moves due now: %s */
    dueCount: I18nFormat;
    /** Review ahead */
    early: string;
    /** Move the cannon sideways to the edge file. */
    edgeCannonIdea: string;
    /** Edge Cannon Opening */
    edgeCannonName: string;
    /** Develop the horse to the outermost file. */
    edgeHorseIdea: string;
    /** Edge Horse Opening */
    edgeHorseName: string;
    /** Advance the soldier on an outside file. */
    edgeSoldierIdea: string;
    /** Edge Soldier Opening */
    edgeSoldierName: string;
    /** Build from here */
    editHere: string;
    /** Develop the elephant toward the center to consolidate before attacking. */
    elephantIdea: string;
    /** Elephant Opening */
    elephantName: string;
    /** Enable this answer */
    enable: string;
    /** The trainer couldn’t load. Your saved moves are safe. */
    error: string;
    /** Exclude this reply */
    exclude: string;
    /** Excluded from coverage */
    excluded: string;
    /** After each answer */
    feedbackMode: string;
    /** Fewer moves */
    fewer: string;
    /** Keep your choices and prepare the most frequent master reply at unanswered positions within your coverage goal. */
    fillHelp: string;
    /** %1$s positions explored · %2$s draft lines · %3$s positions to explore */
    fillProgress: I18nFormat;
    /** Start autofill */
    fillStep: string;
    /** Finish this line */
    finish: string;
    /** How would you like to open? Choose a move below or play it on the board. */
    firstMove: string;
    /** Folder */
    folder: string;
    /** Move %1$s · You played %2$s. Open the position to prepare a reply. */
    gameDeparture: I18nFormat;
    /** You played your prepared replies throughout this opening. */
    gameMatched: string;
    /** Find the biggest gap */
    gap: string;
    /** A gap is a likely opponent move you haven’t prepared for. Open a repertoire to find yours. */
    gapsIntro: string;
    /** Fill in the gaps */
    gapsTitle: string;
    /** Bring one cannon across to the soldier beside the other cannon. */
    goldenHookIdea: string;
    /** Golden Hook Cannon */
    goldenHookName: string;
    /** Hide statistics */
    hideStats: string;
    /** Hint */
    hint: string;
    /** Trainer home */
    home: string;
    /** Openings Trainer */
    homeTitle: string;
    /** The horse protects the central soldier against the cannon. */
    horseGuardIdea: string;
    /** Horse defends the center */
    horseGuardName: string;
    /** Bring one horse toward the center on the first move. */
    horseStartIdea: string;
    /** Horse Opening */
    horseStartName: string;
    /** Individual moves */
    individual: string;
    /** Play %s to reach the position you are practicing. */
    lead: I18nFormat;
    /** Prepared openings */
    library: string;
    /** Preview a short master line before adding it to your repertoire. */
    libraryText: string;
    /** Find a gap in this opening */
    localGap: string;
    /** %s%% mastered */
    masteredPercent: I18nFormat;
    /** Mastery: %s%% */
    mastery: I18nFormat;
    /** Mastery */
    masteryCaption: string;
    /** Pause after a miss */
    miss: string;
    /** Missed moves: %s */
    missedCount: I18nFormat;
    /** Master games from here */
    model: string;
    /** Open full game analysis */
    modelAnalysis: string;
    /** End of the master game. */
    modelEnd: string;
    /** What would you play? Try a move on the board or show the game continuation. */
    modelGuess: string;
    /** The master played a different move. Try again or ask for a hint. */
    modelMiss: string;
    /** Show next move */
    modelNext: string;
    /** Previous move */
    modelPrev: string;
    /** Game position %1$s of %2$s */
    modelProgress: I18nFormat;
    /** More moves */
    more: string;
    /** Moves: %s */
    moveCount: I18nFormat;
    /** My recent games */
    myGames: string;
    /** Repertoire name */
    name: string;
    /** New Black repertoire */
    newBlack: string;
    /** Name your repertoire */
    newName: string;
    /** New Red repertoire */
    newRed: string;
    /** Next practice in %s days */
    nextDays: I18nFormat;
    /** Master continuations run out in %s branches. */
    noBookEvidence: I18nFormat;
    /** The master database has no continuation here. You can still play a legal move or save your line. */
    noData: string;
    /** There are no recent finished games with this side. */
    noFinishedGames: string;
    /** No recorded examples */
    noGames: string;
    /** There are no master games at this position. */
    noModel: string;
    /** Position note */
    note: string;
    /** Pause when a position has a note */
    notes: string;
    /** Play through the line once per session */
    once: string;
    /** About 1 in %s games */
    oneIn: I18nFormat;
    /** Black played %1$s. Choose Red’s move %2$s of 5. */
    opponentPlayed: I18nFormat;
    /** Black brings the cannon from the opposite flank to the center. */
    oppositeCannonIdea: string;
    /** Opposite Direction Cannons */
    oppositeCannonName: string;
    /** Look at the piece on %s. */
    originHint: I18nFormat;
    /** That is another move in your repertoire. Now try the focused reply. */
    otherReply: string;
    /** Red wins %1$s · draws %2$s · Black wins %3$s */
    outcomes: I18nFormat;
    /** The cannon crosses the palace to the other side of the central file. */
    palaceCannonIdea: string;
    /** Cross Palace Cannon */
    palaceCannonName: string;
    /** A horse and a palace-corner cannon form the basis of this defense. */
    palaceHorseIdea: string;
    /** Palace Corner Horse Defense */
    palaceHorseName: string;
    /** Pause */
    pause: string;
    /** Paused */
    pausedMove: string;
    /** Black places the cannon behind the soldier facing Red’s advanced soldier. */
    pawnCannonIdea: string;
    /** Pawn’s Base Cannon */
    pawnCannonName: string;
    /** Give the horse room before deciding when to bring out the chariot. */
    pawnFirstIdea: string;
    /** Advance the soldier first */
    pawnFirstName: string;
    /** Advance a soldier and see how Black responds before committing the cannon or elephant. */
    pawnIdea: string;
    /** Immortal Guides the Way */
    pawnName: string;
    /** Play %s on the board. */
    playShown: I18nFormat;
    /** Practice */
    practice: string;
    /** Practice from here */
    practiceHere: string;
    /** Practice sequence */
    practicePath: string;
    /** %s%% prepared */
    preparedPercent: I18nFormat;
    /** Master line */
    preview: string;
    /** %1$s · %2$s new moves · %3$s already saved. Existing replies stay available. */
    previewText: I18nFormat;
    /** %1$s of %2$s moves reviewed */
    progress: I18nFormat;
    /** Session progress */
    progressCaption: string;
    /** Time to try it from memory */
    ready: string;
    /** Practice this line */
    recall: string;
    /** Red repertoire */
    red: string;
    /** Red Openings */
    redOpenings: string;
    /** Remove autofilled lines */
    removeFill: string;
    /** Remove generated lines from this repertoire? Your hand-built lines and review history are kept. */
    removeFillHelp: string;
    /** Repeat this session */
    repeat: string;
    /** Repertoires */
    repertoires: string;
    /** Start over */
    restart: string;
    /** Include this reply */
    restore: string;
    /** Practice complete */
    results: string;
    /** Resume autofill */
    resume: string;
    /** Return to practice */
    resumeReview: string;
    /** Try again */
    retry: string;
    /** Show my move */
    reveal: string;
    /** Practiced today: %s */
    reviewedToday: I18nFormat;
    /** Review my openings */
    reviewGames: string;
    /** Advance the cannon two ranks to your own riverbank. */
    riverPatrolIdea: string;
    /** Riverbank Cannon */
    riverPatrolName: string;
    /** Black brings the cannon from the same flank to the center for counterplay. */
    sameCannonIdea: string;
    /** Same Direction Cannons */
    sameCannonName: string;
    /** Save line */
    save: string;
    /** Line saved */
    saved: string;
    /** Saved moves: %s */
    savedCount: I18nFormat;
    /** In your repertoire */
    savedMove: string;
    /** Practice your moves or prepare a reply to another continuation. */
    savedText: string;
    /** These are the moves you’ll be asked to play from memory. */
    saveText: string;
    /** Save this line? */
    saveTitle: string;
    /** The two developed horses protect Black’s central soldier. */
    screenIdea: string;
    /** Screen Horse Defense */
    screenName: string;
    /** Selected */
    selected: string;
    /** Session results */
    sessionResults: string;
    /** Training settings */
    settings: string;
    /** Red's other horse joins the opening on the seventh file against the Screen Horses. */
    seventhHorseIdea: string;
    /** Seventh-file horse */
    seventhHorseName: string;
    /** Learn this move. Play %s on the board, then recall it later in this session. */
    showFirst: I18nFormat;
    /** Skip */
    skip: string;
    /** Place the cannon immediately behind a soldier. */
    soldierBaseIdea: string;
    /** Soldier’s Base Cannon */
    soldierBaseName: string;
    /** Master Games Database */
    source: string;
    /** Play your own moves again. Spaced repetition brings them back as you’re about to forget them. */
    spaced: string;
    /** Play the computer from here */
    spar: string;
    /** Choose an opening */
    specific: string;
    /** Build my first line */
    start: string;
    /** Show master statistics */
    stats: string;
    /** Day streak: %s */
    streakDays: I18nFormat;
    /** Sign in to sync my repertoire */
    sync: string;
    /** Preparation goal */
    targetCoverage: string;
    /** This position falls below your 1 in %s preparation goal. */
    threshold: I18nFormat;
    /** Opening Trainer */
    title: string;
    /** Due now */
    today: string;
    /** Next practice tomorrow */
    tomorrow: string;
    /** Repertoire tools */
    tools: string;
    /** You already reach this position by another move order. Your saved replies are available here. */
    transposed: string;
    /** Try your saved move again. */
    tryAgain: string;
    /** Frequently missed moves */
    weak: string;
    /** Choose five moves for Red. You’ll see how masters reply, then play your line again from memory. */
    welcome: string;
    /** Play through the line every time */
    whole: string;
    /** Your turn. Play the move you prepared. */
    yourMove: string;
  };
  patron: {
    /** Domain registration, nonprofit organization formation fees, and other setup costs. */
    alphaAdministration: string;
    /** Server costs. */
    alphaServers: string;
    /** Alpha stage (current) */
    alphaStage: string;
    /** Development tools, such as a Codex subscription. All development work is voluntary; no developer salaries are paid at this stage. */
    alphaTools: string;
    /** Amount */
    amount: string;
    /** Become a Lixiangqi Patron */
    becomePatron: string;
    /** App development and associated fees, such as Apple Developer Program membership. */
    betaApps: string;
    /** Advertising to build an active player pool, including outreach to the Vietnamese community. */
    betaOutreach: string;
    /** More server capacity as the community grows. */
    betaServers: string;
    /** Beta stage */
    betaStage: string;
    /** Continued funding for development tools. */
    betaTools: string;
    /** Cancel your support */
    cancelSupport: string;
    /** The celebrated Patrons who make Lixiangqi possible */
    celebratedPatrons: string;
    /** Change currency */
    changeCurrency: string;
    /** Change the monthly amount (%s) */
    changeMonthlyAmount: I18nFormat;
    /** Can I change/cancel my monthly support? */
    changeMonthlySupport: string;
    /** If your payments are processed by PayPal, you can cancel/change your support through your own PayPal account, or you can %1$s and we can do it for you. If you didn't use PayPal, then your payments are processed by Stripe, and you cancel your donation or change the amount on %2$s. */
    changeSupport: I18nFormat;
    /** Check out your profile page! */
    checkOutProfile: string;
    /** LiXiangQi is a community project built by volunteers. We believe everyone should have access to a free, world-class xiangqi platform. */
    communityProject: string;
    /** contact Lixiangqi support */
    contactSupport: string;
    /** I'll add %s to help cover the cost of processing this transaction */
    coverFees: I18nFormat;
    /** Current status */
    currentStatus: string;
    /** Date */
    date: string;
    /** Decide what Lixiangqi is worth to you: */
    decideHowMuch: string;
    /** Donate */
    donate: string;
    /** Donate as %s */
    donateAsX: I18nFormat;
    /** In one month, you will NOT be charged again, and your Lixiangqi account will revert to a regular account. */
    downgradeNextMonth: string;
    /** See the detailed feature comparison */
    featuresComparison: string;
    /** Free account */
    freeAccount: string;
    /** Free Xiangqi for everyone, forever! */
    freeChess: string;
    /** Our costs and priorities will change as the project grows: */
    fundingPriorities: string;
    /** Pursuing app publication in China, which may require significant funding to hire a specialist firm. */
    futureChina: string;
    /** A full-time developer. */
    futureDeveloper: string;
    /** Bigger servers—we hope to need them because that means lots of people are playing xiangqi! */
    futureServers: string;
    /** Future */
    futureStage: string;
    /** is now a lifetime LiXiangQi Patron, thanks to you! */
    giftLifetimeConfirmation: string;
    /** is now a LiXiangQi Patron for one month, thanks to you! */
    giftMonthConfirmation: string;
    /** Gift Patron wings to a player */
    giftPatronWings: string;
    /** Gift Patron wings */
    giftPatronWingsShort: string;
    /** If not renewed, your account will then revert to a regular account. */
    ifNotRenewedThenAccountWillRevert: string;
    /** Lixiangqi Patron */
    lichessPatron: string;
    /** Lifetime */
    lifetime: string;
    /** Lifetime Lixiangqi Patron */
    lifetimePatron: string;
    /** Sign in to donate */
    logInToDonate: string;
    /** Make an additional donation */
    makeAdditionalDonation: string;
    /** Monthly */
    monthly: string;
    /** New Patrons */
    newPatrons: string;
    /** Next payment */
    nextPayment: string;
    /** No ads, no subscriptions; but open-source and passion. */
    noAdsNoSubs: string;
    /** No longer support Lixiangqi */
    noLongerSupport: string;
    /** Not yet. We plan to establish a nonprofit organization in the future. */
    nonProfitPlans: string;
    /** No, because Lixiangqi is entirely free, forever, and for everyone. That's a promise. */
    noPatronFeatures: string;
    /** You are now a lifetime Lixiangqi Patron! */
    nowLifetime: string;
    /** You are now a Lixiangqi Patron for one month! */
    nowOneMonth: string;
    /** Is Lixiangqi an official non-profit? */
    officialNonProfit: string;
    /** One-time */
    onetime: string;
    /** Other */
    otherAmount: string;
    /** Are some features reserved to Patrons? */
    patronFeatures: string;
    /** Lixiangqi Patron for %s months */
    patronForMonths: I18nPlural;
    /** the patron page */
    patronPage: string;
    /** Patron since %s */
    patronSince: I18nFormat;
    /** You have a Patron account until %s. */
    patronUntil: I18nFormat;
    /** Pay %s once. Be a Lixiangqi Patron forever! */
    payLifetimeOnce: I18nFormat;
    /** Payment details */
    paymentDetails: string;
    /** We could not confirm your payment. Please check your PayPal activity before trying again. If a payment completed, your Patron status will update automatically. */
    paymentError: string;
    /** Choose a payment option below. Availability depends on your device and currency. */
    paymentOptions: string;
    /** Your subscription was approved. PayPal is still processing the first payment. Your Patron wings will appear when the payment completes. */
    paymentPending: string;
    /** Donations are currently unavailable in this currency. Please try another currency or check back later. */
    paymentsUnavailable: string;
    /** You now have a permanent Patron account. */
    permanentPatron: string;
    /** Please enter an amount in %s */
    pleaseEnterAmountInX: I18nFormat;
    /** Recurring billing, renewing your Patron wings every month. */
    recurringBilling: string;
    /** A single donation that grants you the Patron wings for one month. */
    singleDonation: string;
    /** Withdraw your credit card and stop payments: */
    stopPayments: string;
    /** Cancel PayPal subscription and stop payments: */
    stopPaymentsPayPal: string;
    /** Thank you for your donation! */
    thankYou: string;
    /** Your transaction has been completed, and a receipt for your donation has been emailed to you. */
    transactionCompleted: string;
    /** Thank you very much for your help. You rock! */
    tyvm: string;
    /** Update */
    update: string;
    /** Update payment method */
    updatePaymentMethod: string;
    /** View other Lixiangqi Patrons */
    viewOthers: string;
    /** We are a small team, so your support makes a huge difference! */
    weAreSmallTeam: string;
    /** We rely on support from people like you to make it possible. If you enjoy using Lixiangqi, please consider supporting us by donating and becoming a Patron! */
    weRelyOnSupport: string;
    /** Where does the money go? */
    whereMoneyGoes: string;
    /** Credit Card */
    withCreditCard: string;
    /** %s became a Lixiangqi Patron */
    xBecamePatron: I18nFormat;
    /** %1$s is a Lixiangqi Patron for %2$s months */
    xIsPatronForNbMonths: I18nPlural;
    /** %1$s or %2$s */
    xOrY: I18nFormat;
    /** You have a Lifetime Patron account. That's pretty awesome! */
    youHaveLifetime: string;
    /** You support lixiangqi with %s per month. */
    youSupportWith: I18nFormat;
    /** You will be charged %1$s on %2$s. */
    youWillBeChargedXOnY: I18nFormat;
  };
  perfStat: {
    /** Average opponent */
    averageOpponent: string;
    /** Berserked games */
    berserkedGames: string;
    /** Best rated victories */
    bestRated: string;
    /** Current streak: %s */
    currentStreak: I18nFormat;
    /** Defeats */
    defeats: string;
    /** Disconnections */
    disconnections: string;
    /** from %1$s to %2$s */
    fromXToY: I18nFormat;
    /** Games played in a row */
    gamesInARow: string;
    /** Highest rating: %s */
    highestRating: I18nFormat;
    /** Less than one hour between games */
    lessThanOneHour: string;
    /** Longest streak: %s */
    longestStreak: I18nFormat;
    /** Losing streak */
    losingStreak: string;
    /** Lowest rating: %s */
    lowestRating: I18nFormat;
    /** Max time spent playing */
    maxTimePlaying: string;
    /** Not enough games played */
    notEnoughGames: string;
    /** Not enough rated games have been played to establish a reliable rating. */
    notEnoughRatedGames: string;
    /** now */
    now: string;
    /** %s stats */
    perfStats: I18nFormat;
    /** Progression over the last %s games: */
    progressOverLastXGames: I18nFormat;
    /** provisional */
    provisional: string;
    /** Rated games */
    ratedGames: string;
    /** Rating deviation: %s. */
    ratingDeviation: I18nFormat;
    /** Lower value means the rating is more stable. Above %1$s, the rating is considered provisional. To be included in the rankings, this value should be below %2$s (standard Xiangqi) or %3$s (variants). */
    ratingDeviationTooltip: I18nFormat;
    /** Time spent playing */
    timeSpentPlaying: string;
    /** Total games */
    totalGames: string;
    /** Tournament games */
    tournamentGames: string;
    /** Victories */
    victories: string;
    /** View the games */
    viewTheGames: string;
    /** Winning streak */
    winningStreak: string;
  };
  preferences: {
    /** Analysis settings */
    analysisSettings: string;
    /** Automatic (based on site language) */
    automaticNotation: string;
    /** Bell notification sound */
    bellNotificationSound: string;
    /** Blindfold */
    blindfold: string;
    /** Custom */
    boardAnimationsCustom: string;
    /** Off */
    boardAnimationsOff: string;
    /** On */
    boardAnimationsOn: string;
    /** Board coordinates (1-9, 一-九) */
    boardCoordinates: string;
    /** Opening, capture, check, and checkmate animations */
    boardEventAnimations: string;
    /** Board highlights (last move and check) */
    boardHighlights: string;
    /** Board */
    boardSettings: string;
    /** Either */
    bothClicksAndDrag: string;
    /** Capture */
    captureAnimation: string;
    /** Move onto the target piece */
    castleByMovingOntoTheRook: string;
    /** Special move method */
    castleByMovingTheKingTwoSquaresOrOntoTheRook: string;
    /** Move king two squares */
    castleByMovingTwoSquares: string;
    /** Check */
    checkAnimation: string;
    /** Checkmate */
    checkmateAnimation: string;
    /** Xiangqi clock */
    chessClock: string;
    /** Xiangqi piece symbol */
    chessPieceSymbol: string;
    /** Claim draw on threefold repetition automatically */
    claimDrawOnThreefoldRepetitionAutomatically: string;
    /** Click two squares */
    clickTwoSquares: string;
    /** Confirm resignation and draw offers */
    confirmResignationAndDrawOffers: string;
    /** Correspondence and unlimited */
    correspondenceAndUnlimited: string;
    /** Daily email listing your correspondence games */
    correspondenceEmailNotification: string;
    /** Enable variation hiding */
    disclosureMode: string;
    /** Expand or collapse move branches to focus on the line you are studying. */
    disclosureModeHelp: string;
    /** Display */
    display: string;
    /** Show board resize handle */
    displayBoardResizeHandle: string;
    /** Drag a piece */
    dragPiece: string;
    /** Except in-game */
    exceptInGame: string;
    /** Can be disabled during a game with the board menu */
    explainCanThenBeTemporarilyDisabled: string;
    /** Hold the <ctrl> key to temporarily disable auto-promotion */
    explainPromoteToQueenAutomatically: string;
    /** Hides player rank titles from Lixiangqi, to help you focus on the game. */
    explainShowPlayerRatings: string;
    /** Game behaviour */
    gameBehavior: string;
    /** General */
    generalSettings: string;
    /** Give more time */
    giveMoreTime: string;
    /** Horizontal green progress bars */
    horizontalGreenProgressBars: string;
    /** Hover over setting labels for help */
    hoverOverSettingLabelsForHelp: string;
    /** How do you move pieces? */
    howDoYouMovePieces: string;
    /** In casual games only */
    inCasualGamesOnly: string;
    /** Correspondence games */
    inCorrespondenceGames: string;
    /** In-game only */
    inGameOnly: string;
    /** Display moves in a continuous line, including variations and comments. */
    inlineHelp: string;
    /** Inline notation */
    inlineNotation: string;
    /** Input moves with the keyboard */
    inputMovesWithTheKeyboard: string;
    /** Input moves with your voice */
    inputMovesWithVoice: string;
    /** Sequence of engine moves for one piece */
    maneuverArrowsHelp: string;
    /** Material difference */
    materialDifference: string;
    /** Move confirmation */
    moveConfirmation: string;
    /** Move list */
    moveListSettings: string;
    /** Move list while playing */
    moveListWhilePlaying: string;
    /** Notifications */
    notifications: string;
    /** Notification within Lixiangqi */
    notifyBell: string;
    /** Broadcasts */
    notifyBroadcasts: string;
    /** Challenges */
    notifyChallenge: string;
    /** Device */
    notifyDevice: string;
    /** New direct message */
    notifyDirectMessage: string;
    /** Forum comment mentions you */
    notifyForumMention: string;
    /** Forum mentions */
    notifyForumMentions: string;
    /** Correspondence game updates */
    notifyGameEvent: string;
    /** New inbox message */
    notifyInboxMsg: string;
    /** Study invite */
    notifyInvitedStudy: string;
    /** Device notification when you're not on Lixiangqi */
    notifyPush: string;
    /** Streamer goes live */
    notifyStreamStart: string;
    /** Study invites */
    notifyStudyInvites: string;
    /** Correspondence time running out */
    notifyTimeAlarm: string;
    /** Tournament starting soon */
    notifyTournamentSoon: string;
    /** Tournaments start reminders */
    notifyTournamentStartReminders: string;
    /** Browser */
    notifyWeb: string;
    /** Only on initial position */
    onlyOnInitialPosition: string;
    /** Opening */
    openingAnimation: string;
    /** Letter (K, Q, R, B, N) */
    pgnLetter: string;
    /** Move notation */
    pgnPieceNotation: string;
    /** Piece animation */
    pieceAnimation: string;
    /** Piece destinations (valid moves and premoves) */
    pieceDestinations: string;
    /** Preferences */
    preferences: string;
    /** Premoves (playing during opponent turn) */
    premovesPlayingDuringOpponentTurn: string;
    /** Privacy */
    privacy: string;
    /** Auto-promote when available */
    promoteToQueenAutomatically: string;
    /** Say "Good game, well played" upon defeat or draw */
    sayGgWpAfterLosingOrDrawing: string;
    /** Scroll on the board to replay moves */
    scrollOnTheBoardToReplayMoves: string;
    /** Show best move arrows */
    showBestMoveArrows: string;
    /** Show the engine’s highest-ranked move as an arrow on the board. */
    showBestMoveArrowsHelp: string;
    /** Show checkable general */
    showCheckableGeneral: string;
    /** Highlight generals that can be checked, with an arrow for the checking move. */
    showCheckableGeneralHelp: string;
    /** Show checkable king */
    showCheckableKing: string;
    /** Show on the left on mobile devices */
    showClockOnTheLeft: string;
    /** Show player flairs */
    showFlairs: string;
    /** Show evaluation gauge */
    showGauge: string;
    /** The gauge shows which side the engine favors: Red or Black. */
    showGaugeHelp: string;
    /** Show move-quality symbols from the current engine analysis. */
    showLiveAnnotationsHelp: string;
    /** Live engine annotations */
    showLiveGlyphs: string;
    /** Show maneuver arrows */
    showManeuverArrows: string;
    /** Show consecutive engine moves by the same piece. */
    showManeuverMoveArrowsHelp: string;
    /** Show move annotations */
    showMoveAnnotationsOnBoard: string;
    /** Show annotation symbols beside the piece that moved. */
    showMoveAnnotationsOnBoardHelp: string;
    /** Show pinned pieces */
    showPinnedPieces: string;
    /** Highlight pieces shielding a more valuable piece from an attack. */
    showPinnedPiecesHelp: string;
    /** Show player ranks */
    showPlayerRatings: string;
    /** Show server analysis */
    showServerAnalysis: string;
    /** Show saved engine evaluations, the evaluation graph, and annotations. */
    showStaticAnalysisHelp: string;
    /** Show undefended pieces */
    showUndefendedPieces: string;
    /** Highlight pieces that an opponent can capture with a material gain. */
    showUndefendedPiecesHelp: string;
    /** Show variation arrows */
    showVariationArrows: string;
    /** Show arrows for engine alternatives. Use Shift to cycle between them. */
    showVariationArrowsHelp: string;
    /** Snap arrows to valid moves */
    snapArrowsToValidMoves: string;
    /** Sound when time gets critical */
    soundWhenTimeGetsCritical: string;
    /** Takebacks (with opponent approval) */
    takebacksWithOpponentApproval: string;
    /** Tenths of seconds */
    tenthsOfSeconds: string;
    /** When premoving */
    whenPremoving: string;
    /** When time remaining < 10 seconds */
    whenTimeRemainingLessThanTenSeconds: string;
    /** When time remaining < 30 seconds */
    whenTimeRemainingLessThanThirtySeconds: string;
    /** WXF (Chinese) */
    wxfChineseNotation: string;
    /** WXF (English) */
    wxfEnglishNotation: string;
    /** Your preferences have been saved. */
    yourPreferencesHaveBeenSaved: string;
    /** Zen mode */
    zenMode: string;
  };
  puzzle: {
    /** Add another theme */
    addAnotherTheme: string;
    /** Advanced */
    advanced: string;
    /** Too much advantage lost */
    advantageLost: string;
    /** Could not verify this move. Retry or choose another move. No result recorded. */
    alternativeEvaluationUnavailable: string;
    /** Analyze */
    analyze: string;
    /** Best move! */
    bestMove: string;
    /** By openings */
    byOpenings: string;
    /** Click to solve */
    clickToSolve: string;
    /** Not the most efficient move, but continuation allowed. */
    continuationAllowed: string;
    /** Continue the streak */
    continueTheStreak: string;
    /** Continue training */
    continueTraining: string;
    /** Daily Puzzle */
    dailyPuzzle: string;
    /** Did you like this puzzle? */
    didYouLikeThisPuzzle: string;
    /** Difficulty level */
    difficultyLevel: string;
    /** Bad puzzle! */
    downVote: string;
    /** Easier */
    easier: string;
    /** Easiest */
    easiest: string;
    /** Evaluating Move */
    evaluatingMove: string;
    /** Example */
    example: string;
    /** incorrect */
    failed: string;
    /** Find the best move for black. */
    findTheBestMoveForBlack: string;
    /** Find the best move for red. */
    findTheBestMoveForRed: string;
    /** Find the best move for red. */
    findTheBestMoveForWhite: string;
    /** Forced mate lost */
    forcedMateLost: string;
    /** From game %s */
    fromGameLink: I18nFormat;
    /** From my games */
    fromMyGames: string;
    /** You have no puzzles in the database, but Lixiangqi still loves you very much. */
    fromMyGamesNone: string;
    /** Goals */
    goals: string;
    /** Good move */
    goodMove: string;
    /** Harder */
    harder: string;
    /** Hardest */
    hardest: string;
    /** hidden */
    hidden: string;
    /** Hint */
    hint: string;
    /** Puzzle history */
    history: string;
    /** Improvement areas */
    improvementAreas: string;
    /** Train these to optimise your progress! */
    improvementAreasDescription: string;
    /** Jump to next puzzle immediately */
    jumpToNextPuzzleImmediately: string;
    /** Keep going. */
    keepGoing: string;
    /** Lengths */
    lengths: string;
    /** This line draws */
    lineDrawn: string;
    /** This line loses */
    lineLost: string;
    /** View puzzles from a player's games */
    lookupOfPlayer: string;
    /** Still winning, but too many moves: M%1$s → M%2$s */
    mateAllowanceDetail: I18nFormat;
    /** Still winning, but too many moves */
    mateExceedsAllowance: string;
    /** Mates */
    mates: string;
    /** Mate themes */
    mateThemes: string;
    /** Motifs */
    motifs: string;
    /** Move allowance reached */
    moveAllowanceExceeded: string;
    /** %s played */
    nbPlayed: I18nPlural;
    /** %s points above your puzzle rating */
    nbPointsAboveYourPuzzleRating: I18nPlural;
    /** %s points below your puzzle rating */
    nbPointsBelowYourPuzzleRating: I18nPlural;
    /** %s to replay */
    nbToReplay: I18nPlural;
    /** New streak */
    newStreak: string;
    /** Next puzzle */
    nextPuzzle: string;
    /** Nothing to show, go play some puzzles first! */
    noPuzzlesToShow: string;
    /** No themes qualify for this comparison in the selected period. */
    noQualifyingThemes: string;
    /** Normal */
    normal: string;
    /** That's not the move! */
    notTheMove: string;
    /** Openings you played the most in rated games */
    openingsYouPlayedTheMost: string;
    /** Origin */
    origin: string;
    /** %s solved */
    percentSolved: I18nFormat;
    /** Phases */
    phases: string;
    /** Played %s times */
    playedXTimes: I18nPlural;
    /** Puzzle complete! */
    puzzleComplete: string;
    /** Puzzle Dashboard */
    puzzleDashboard: string;
    /** Train, analyse, improve */
    puzzleDashboardDescription: string;
    /** Puzzle %s */
    puzzleId: I18nFormat;
    /** Puzzle of the day */
    puzzleOfTheDay: string;
    /** Puzzles */
    puzzles: string;
    /** Puzzles by openings */
    puzzlesByOpenings: string;
    /** %1$s puzzles found in games by %2$s */
    puzzlesFoundInUserGames: I18nPlural;
    /** Success! */
    puzzleSuccess: string;
    /** Puzzle Themes */
    puzzleThemes: string;
    /** Rating: %s */
    ratingX: I18nFormat;
    /** Recommended */
    recommended: string;
    /** Reference solution: %s moves. */
    referenceSolutionMoves: I18nPlural;
    /** Restart */
    restart: string;
    /** Restart puzzle */
    restartPuzzle: string;
    /** Search puzzles */
    searchPuzzles: string;
    /** The main solution is ready. Some alternative lines could not load. Select Retry to load them. */
    solutionBranchesUnavailable: string;
    /** solved */
    solved: string;
    /** Puzzle solved in %s moves. */
    solvedInMoves: I18nPlural;
    /** Special moves */
    specialMoves: string;
    /** Solve progressively harder puzzles and build a win streak. There is no clock, so take your time. One wrong move, and it's game over! But you can skip one move per session. */
    streakDescription: string;
    /** Skip this move to preserve your streak! Only works once per run. */
    streakSkipExplanation: string;
    /** You perform the best in these themes */
    strengthDescription: string;
    /** Strengths */
    strengths: string;
    /** This is the best move */
    thisIsTheBestMove: string;
    /** To get personalised puzzles: */
    toGetPersonalizedPuzzles: string;
    /** Try again */
    tryAgain: string;
    /** Try another move */
    tryAnotherMove: string;
    /** Try something else. */
    trySomethingElse: string;
    /** Great puzzle! */
    upVote: string;
    /** Use Ctrl+f to find your favourite opening! */
    useCtrlF: string;
    /** Use "Find in page" in the browser menu to find your favourite opening! */
    useFindInPage: string;
    /** Your puzzle rating will not change. Note that puzzles are not a competition. Your rating helps select the most appropriate puzzles for your skill level. */
    yourPuzzleRatingWillNotChange: string;
    /** Your streak: %s */
    yourStreakX: I18nFormat;
  };
  puzzleTheme: {
    /** Advanced pawn */
    advancedPawn: string;
    /** One of your pawns is deep into the opponent position, maybe threatening to promote. */
    advancedPawnDescription: string;
    /** Advantage */
    advantage: string;
    /** Seize your chance to get a decisive advantage. (200cp ≤ eval ≤ 600cp) */
    advantageDescription: string;
    /** Anastasia's mate */
    anastasiaMate: string;
    /** A knight and rook or queen team up to trap the opposing king between the side of the board and a friendly piece. */
    anastasiaMateDescription: string;
    /** Angler Horse (钓鱼马) */
    anglerHorse: string;
    /** The horse casts the net; a chariot lands the general who can no longer slip away. */
    anglerHorseDescription: string;
    /** The soldier removes the advisor; the cannon checks while the horse prevents capture and escape. */
    anglerHorseFinish: string;
    /** An angler horse guards the palace center and a back-rank entry square. */
    anglerHorseLesson: string;
    /** Arabian mate */
    arabianMate: string;
    /** A knight and a rook team up to trap the opposing king on a corner of the board. */
    arabianMateDescription: string;
    /** Assisting King Attack (御驾亲征) */
    assistingKingAttack: string;
    /** Leave the throne, not the palace: the general joins the final assault. */
    assistingKingAttackDescription: string;
    /** Here, move the general to pin one cannon, then advance the chariot to capture the other cannon and continue the attack. */
    assistingKingAttackFinish: string;
    /** Bring the general onto a useful file to restrict the opposing general or pin a key defender. */
    assistingKingAttackLesson: string;
    /** Attacking f2 or f7 */
    attackingF2F7: string;
    /** An attack focusing on the f2 or f7 pawn, such as in the fried liver opening. */
    attackingF2F7Description: string;
    /** Attraction */
    attraction: string;
    /** An exchange or sacrifice encouraging or forcing an opponent piece to a square that allows a follow-up tactic. */
    attractionDescription: string;
    /** Back rank mate */
    backRankMate: string;
    /** Checkmate the king on the home rank, when it is trapped there by its own pieces. */
    backRankMateDescription: string;
    /** Back to lesson */
    backToLesson: string;
    /** Balestra mate */
    balestraMate: string;
    /** A bishop delivers the checkmate, while a queen blocks the remaining escape squares */
    balestraMateDescription: string;
    /** Basic Kills */
    basicKills: string;
    /** Basic Tactics */
    basicTactic: string;
    /** Bishop endgame */
    bishopEndgame: string;
    /** An endgame with only bishops and pawns. */
    bishopEndgameDescription: string;
    /** Blind Swine mate */
    blindSwineMate: string;
    /** Two rooks team up to mate the king in an area of 2 by 2 squares. */
    blindSwineMateDescription: string;
    /** Boden's mate */
    bodenMate: string;
    /** Two attacking bishops on criss-crossing diagonals deliver mate to a king obstructed by friendly pieces. */
    bodenMateDescription: string;
    /** Bold Chariot Attack (大胆车) */
    boldChariotAttack: string;
    /** Offer the chariot without flinching: taking it opens the road to mate. */
    boldChariotAttackDescription: string;
    /** Here, capture the advisor; the remaining chariot and cannons drive the general into mate. */
    boldChariotAttackFinish: string;
    /** Offer a chariot to remove a defender or open the lines needed for a decisive attack. */
    boldChariotAttackLesson: string;
    /** Cannon Chariot Discovered Attack (车炮抽扯) */
    cannonChariotDiscoveredAttack: string;
    /** The chariot moves and the cannon speaks; the forced reply prepares the next blow. */
    cannonChariotDiscoveredAttackDescription: string;
    /** Here, the defender must answer the cannon check, leaving its chariot to be captured. The example wins material. */
    cannonChariotDiscoveredAttackFinish: string;
    /** Move a chariot away from the cannon’s line to uncover check, gaining time to attack another enemy piece. */
    cannonChariotDiscoveredAttackLesson: string;
    /** Cannon Killing Methods */
    cannonKillingMethods: string;
    /** Cannon */
    cannonMatingMethods: string;
    /** Practice mating attacks using cannons. */
    cannonMatingMethodsDescription: string;
    /** Cannon and soldier */
    cannonSoldierMatingMethods: string;
    /** Practice mating attacks using cannons and soldiers. */
    cannonSoldierMatingMethodsDescription: string;
    /** Cannons Sandwiching Chariot (夹车炮) */
    cannonsSandwichingChariot: string;
    /** The chariot threads between the cannons; each attack prepares the next. */
    cannonsSandwichingChariotDescription: string;
    /** The chariot checks on the next rank while the cannons prevent the general’s return. */
    cannonsSandwichingChariotFinish: string;
    /** A chariot moves out from between two cannons, uncovering a double-cannon check. */
    cannonsSandwichingChariotLesson: string;
    /** Capture the defender */
    capturingDefender: string;
    /** Removing a piece that is critical to defence of another piece, allowing the now undefended piece to be captured on a following move. */
    capturingDefenderDescription: string;
    /** General safety */
    castling: string;
    /** Keep the general safe while preparing a counterattack. */
    castlingDescription: string;
    /** Centroid Pawn Attack (小鬼坐龙廷) */
    centroidPawnMate: string;
    /** A little ghost takes the dragon throne; the rightful ruler is trapped in his own palace. */
    centroidPawnMateDescription: string;
    /** The horse gives check while the central soldier prevents escape. */
    centroidPawnMateFinish: string;
    /** A soldier in the palace center confines the general to a corner by controlling its exits. */
    centroidPawnMateLesson: string;
    /** Chariot and cannon */
    chariotCannonMatingMethods: string;
    /** Practice mating attacks using chariots and cannons. */
    chariotCannonMatingMethodsDescription: string;
    /** Chariot, cannon, and soldier */
    chariotCannonSoldierMatingMethods: string;
    /** Practice mating attacks using chariots, cannons, and soldiers. */
    chariotCannonSoldierMatingMethodsDescription: string;
    /** Chariot, horse, and cannon */
    chariotHorseCannonMatingMethods: string;
    /** Practice mating attacks using chariots, horses, and cannons. */
    chariotHorseCannonMatingMethodsDescription: string;
    /** Chariot, horse, cannon, and soldier */
    chariotHorseCannonSoldierMatingMethods: string;
    /** Practice mating attacks using chariots, horses, cannons, and soldiers. */
    chariotHorseCannonSoldierMatingMethodsDescription: string;
    /** Chariot and horse */
    chariotHorseMatingMethods: string;
    /** Practice mating attacks using chariots and horses. */
    chariotHorseMatingMethodsDescription: string;
    /** Chariot, horse, and soldier */
    chariotHorseSoldierMatingMethods: string;
    /** Practice mating attacks using chariots, horses, and soldiers. */
    chariotHorseSoldierMatingMethodsDescription: string;
    /** Chariot Killing Methods */
    chariotKillingMethods: string;
    /** Chariot */
    chariotMatingMethods: string;
    /** Practice mating attacks using chariots. */
    chariotMatingMethodsDescription: string;
    /** Chariot and soldier */
    chariotSoldierMatingMethods: string;
    /** Practice mating attacks using chariots and soldiers. */
    chariotSoldierMatingMethodsDescription: string;
    /** Child Worships Buddha (童子拜佛) */
    childWorshipsBuddha: string;
    /** A little club over the head. */
    childWorshipsBuddhaDescription: string;
    /** Here, the soldier advances directly in front of the general; the flying-general rule protects it and completes the mate. */
    childWorshipsBuddhaFinish: string;
    /** A soldier attacks the general at close range, supported by the general or other friendly pieces. */
    childWorshipsBuddhaLesson: string;
    /** Clearance */
    clearance: string;
    /** A move, often with tempo, that clears a square, file or diagonal for a follow-up tactical idea. */
    clearanceDescription: string;
    /** Collinear move */
    collinearMove: string;
    /** Two opposing pieces face each other, and one slides along the line of attack without capturing the enemy piece. */
    collinearMoveDescription: string;
    /** Corner mate */
    cornerMate: string;
    /** Confine the king to the corner using a rook or queen and a knight to engage the checkmate. */
    cornerMateDescription: string;
    /** Cross-Check Attack (解杀还杀) */
    crossCheckAttack: string;
    /** Turn the parry into the killing stroke: the move that saves your general threatens theirs. */
    crossCheckAttackDescription: string;
    /** Here, the chariot blocks the enemy chariot’s check while clearing the horse’s leg for a countercheck. */
    crossCheckAttackFinish: string;
    /** Resolve a check against your general with a move that also checks the enemy general. */
    crossCheckAttackLesson: string;
    /** Crowning Checkmate (平顶冠) */
    crowningMate: string;
    /** Crown the general with a chariot; the cannon behind it turns the coronation into a double check. */
    crowningMateDescription: string;
    /** Advisor captures cannot stop the cannon’s check. */
    crowningMateFinish: string;
    /** One chariot protects the other as it crowns the general, backed by a cannon. */
    crowningMateLesson: string;
    /** Crushing */
    crushing: string;
    /** Spot the opponent blunder to obtain a crushing advantage. (eval ≥ 600cp) */
    crushingDescription: string;
    /** Defensive move */
    defensiveMove: string;
    /** A precise move or sequence of moves that is needed to avoid losing material or another advantage. */
    defensiveMoveDescription: string;
    /** Deflection */
    deflection: string;
    /** A move that distracts an opposing piece from another duty that it performs, such as guarding a key square. Sometimes also called "overloading". */
    deflectionDescription: string;
    /** Detonating Mine Attack (炮辗丹沙) */
    detonatingMineAttack: string;
    /** A chariot hiding behind a cannon becomes leaps into action. */
    detonatingMineAttackDescription: string;
    /** Here, the defender blocks the chariot check, then the cannon captures the enemy chariot using an enemy horse as a screen. */
    detonatingMineAttackFinish: string;
    /** Move a cannon off the chariot’s line to uncover check and aim the cannon at another valuable piece. */
    detonatingMineAttackLesson: string;
    /** Discovered attack */
    discoveredAttack: string;
    /** Moving a piece (such as a knight), that previously blocked an attack by a long range piece (such as a rook), out of the way of that piece. */
    discoveredAttackDescription: string;
    /** Discovered check */
    discoveredCheck: string;
    /** Move a piece to reveal a check from a hidden attacking piece, which often leads to a decisive advantage. */
    discoveredCheckDescription: string;
    /** Double bishop mate */
    doubleBishopMate: string;
    /** Two attacking bishops on adjacent diagonals deliver mate to a king obstructed by friendly pieces. */
    doubleBishopMateDescription: string;
    /** Double Cannons (重炮杀) */
    doubleCannons: string;
    /** Stack the cannons: one becomes the other’s bridge, and the palace falls. */
    doubleCannonsDescription: string;
    /** Blocking activates the front cannon instead, and the general has no escape. */
    doubleCannonsFinish: string;
    /** Two cannons align with the general; the front cannon provides the rear cannon’s screen. */
    doubleCannonsLesson: string;
    /** Double Chariots Checkmate (双车错) */
    doubleChariotsMate: string;
    /** One chariot bars the way; the other delivers the blow. */
    doubleChariotsMateDescription: string;
    /** Use one chariot to block escape while the other delivers checkmate. */
    doubleChariotsMateFinish: string;
    /** Alternate checks on adjacent ranks or files to drive the general back. */
    doubleChariotsMateLesson: string;
    /** Double Chariots Threatening the Advisor (双车胁士) */
    doubleChariotsThreateningAdvisor: string;
    /** Without advisors, fear two chariots. */
    doubleChariotsThreateningAdvisorDescription: string;
    /** One captures the advisor; the other finishes while its partner blocks escape. */
    doubleChariotsThreateningAdvisorFinish: string;
    /** Two chariots flank the central advisor, supporting each other as they break into the palace. */
    doubleChariotsThreateningAdvisorLesson: string;
    /** Double check */
    doubleCheck: string;
    /** Checking with two pieces at once, as a result of a discovered attack where both the moving piece and the unveiled piece attack the opponent's king. */
    doubleCheckDescription: string;
    /** Double Check Checkmate (双照将) */
    doubleCheckMate: string;
    /** Move once and let two attackers speak; the reply must silence both. */
    doubleCheckMateDescription: string;
    /** Here, the horse moves with check and uncovers the cannon’s check; together they cover every escape. */
    doubleCheckMateFinish: string;
    /** One move gives check from two pieces at the same time, leaving the general unable to answer both threats. */
    doubleCheckMateLesson: string;
    /** Double Ghosts Knocking (二鬼拍门) */
    doubleGhostsKnocking: string;
    /** Two little ghosts pound the palace’s side doors; the advisors cannot keep them both out. */
    doubleGhostsKnockingDescription: string;
    /** The cannon and horse block escape; the horse protects the mating soldier. */
    doubleGhostsKnockingFinish: string;
    /** Two soldiers flank the advisor and take turns breaking through. */
    doubleGhostsKnockingLesson: string;
    /** Double Horses Checkmate (双马饮泉) */
    doubleHorsesMate: string;
    /** Leap in loops; circle and strike. */
    doubleHorsesMateDescription: string;
    /** The cannon forces the retreat that allows the second horse to mate. */
    doubleHorsesMateFinish: string;
    /** Two horses divide the work: one controls the general’s escape, and the other gives check. */
    doubleHorsesMateLesson: string;
    /** Double Toast Checkmate (双杯献酒) */
    doubleToastMate: string;
    /** Offer the first cannon as a cup of wine; the second delivers the fatal toast. */
    doubleToastMateDescription: string;
    /** The second recaptures, trapping the general behind its advisors. */
    doubleToastMateFinish: string;
    /** Two cannons attack one square in turn, sacrificing the first to remove a defender. */
    doubleToastMateLesson: string;
    /** Dovetail mate */
    dovetailMate: string;
    /** A queen delivers mate to an adjacent king, whose only two escape squares are obstructed by friendly pieces. */
    dovetailMateDescription: string;
    /** Drawer Checkmate (拉抽屉) */
    drawerMate: string;
    /** The golden rooster nods three times. */
    drawerMateDescription: string;
    /** Here, sacrifice a chariot to remove the advisor, then advance the other chariot until the general and cannon secure the mate. */
    drawerMateFinish: string;
    /** Chariot and cannon checks force the general in and out along the same file, like opening and closing a drawer. */
    drawerMateLesson: string;
    /** Elbow Horse (卧槽马) */
    elbowHorse: string;
    /** From its stable beside the palace, the horse attacks while its allies close the exits. */
    elbowHorseDescription: string;
    /** A chariot attacks along the middle palace rank to finish. */
    elbowHorseFinish: string;
    /** A horse on the elbow square checks the general and controls its forward and backward escapes. */
    elbowHorseLesson: string;
    /** Endgame */
    endgame: string;
    /** A tactic during the last phase of the game. */
    endgameDescription: string;
    /** A tactic involving an advanced soldier that has crossed the river and attacks horizontally. */
    enPassantAdjacentCaptureDescription: string;
    /** A tactic involving a soldier that has crossed the river and can create direct threats. */
    enPassantDescription: string;
    /** Epaulette mate */
    epauletteMate: string;
    /** Two adjacent escape squares for a checked king are occupied by other pieces. */
    epauletteMateDescription: string;
    /** Equality */
    equality: string;
    /** Come back from a losing position, and secure a draw or a balanced position. (eval ≤ 200cp) */
    equalityDescription: string;
    /** Eunuch Chasing Emperor Kill (太监追皇帝) */
    eunuchChasingEmperorKill: string;
    /** The servant gives chase; the sovereign runs out of palace. */
    eunuchChasingEmperorKillDescription: string;
    /** Use the chariot to restrict escape while the soldier continues the pursuit. */
    eunuchChasingEmperorKillFinish: string;
    /** A soldier inside the palace pursues the general with checks, driving it toward a mating position. */
    eunuchChasingEmperorKillLesson: string;
    /** Exchanging to Relieve Pressure (兑子解围) */
    exchangingToRelievePressure: string;
    /** Practice exchanging to relieve pressure (兑子解围). */
    exchangingToRelievePressureDescription: string;
    /** Exchanging to Seize the Initiative (兑子争先) */
    exchangingToSeizeInitiative: string;
    /** Practice exchanging to seize the initiative (兑子争先). */
    exchangingToSeizeInitiativeDescription: string;
    /** Exchanging to Win Material (兑子得子) */
    exchangingToWinMaterial: string;
    /** Practice exchanging to win material (兑子得子). */
    exchangingToWinMaterialDescription: string;
    /** Exposed king */
    exposedKing: string;
    /** A tactic involving a king with few defenders around it, often leading to checkmate. */
    exposedKingDescription: string;
    /** Flanking Trio Checkmate (三子归边) */
    flankingTrioMate: string;
    /** Bring three attackers to one flank; where their threats converge, the palace wall gives way. */
    flankingTrioMateDescription: string;
    /** Here, the chariot, horse, and cannon combine: the horse seals the exits while the chariot and cannon deliver the final check. */
    flankingTrioMateFinish: string;
    /** Coordinate three pieces on one flank in enemy territory to build an attack; the formation alone does not guarantee mate. */
    flankingTrioMateLesson: string;
    /** Fork */
    fork: string;
    /** A move where the moved piece attacks two opponent pieces at once. */
    forkDescription: string;
    /** A move where a piece attacks two or more opposing pieces simultaneously. */
    forkOpposingPiecesDescription: string;
    /** General Disrobing Attack (三把手) */
    generalDisrobingAttack: string;
    /** Cast off the general’s robe: move his own guards aside and let his uncovered gaze join the attack. */
    generalDisrobingAttackDescription: string;
    /** Here, retreat the elephant to pin the advisor, then check with the horse; the advisor can no longer capture it. */
    generalDisrobingAttackFinish: string;
    /** Move a friendly piece off the general’s file so the flying-general rule pins an enemy defender. */
    generalDisrobingAttackLesson: string;
    /** General Killing Methods */
    generalKillingMethods: string;
    /** Hanging piece */
    hangingPiece: string;
    /** A tactic involving an opponent piece being undefended or insufficiently defended and free to capture. */
    hangingPieceDescription: string;
    /** Headhunter Cannon Attack (空头炮杀法) */
    headhunterCannonAttack: string;
    /** The cannon watches the throne in silence; one piece gives it a voice. */
    headhunterCannonAttackDescription: string;
    /** This formation supports an attack rather than guaranteeing mate. Here, the horse checks and the chariot covers the escape. */
    headhunterCannonAttackFinish: string;
    /** A cannon faces the enemy general with no intervening piece; defenders cannot step into that line without giving check. */
    headhunterCannonAttackLesson: string;
    /** Heaven and Earth Cannons (天地炮) */
    heavenAndEarthCannons: string;
    /** Heaven’s thunder calls forth Earth’s fire. */
    heavenAndEarthCannonsDescription: string;
    /** The chariot captures an advisor; cannon protection prevents the general from taking it. */
    heavenAndEarthCannonsFinish: string;
    /** Cannons on the central file and back rank pin the palace defenders. */
    heavenAndEarthCannonsLesson: string;
    /** High Angler Horse (高钓马) */
    highAnglerHorse: string;
    /** A tiger waits beside the palace: the high horse and chariot hunt an exposed general from the flank. */
    highAnglerHorseDescription: string;
    /** The horse seals its escapes while a chariot attacks the exposed file. */
    highAnglerHorseFinish: string;
    /** A high angler horse checks from the soldier rank, drawing the general forward into a trap. */
    highAnglerHorseLesson: string;
    /** Hook mate */
    hookMate: string;
    /** Checkmate with a rook, knight, and pawn along with one enemy pawn to limit the enemy king's escape. */
    hookMateDescription: string;
    /** Checkmate using a rook, knight, and pawn, where an opposing pawn blocks the king's escape. */
    hookMateOpposingPawnDescription: string;
    /** Horse Cannon Checkmate (马后炮) */
    horseCannonMate: string;
    /** The horse bars the side doors; the cannon fires over its back. */
    horseCannonMateDescription: string;
    /** A chariot sacrifice draws the general onto the horse’s file, completing the mating alignment. */
    horseCannonMateFinish: string;
    /** A cannon fires over a horse that controls the general’s sideways escape. */
    horseCannonMateLesson: string;
    /** Horse and cannon */
    horseCannonMatingMethods: string;
    /** Practice mating attacks using horses and cannons. */
    horseCannonMatingMethodsDescription: string;
    /** Horse, cannon, and soldier */
    horseCannonSoldierMatingMethods: string;
    /** Practice mating attacks using horses, cannons, and soldiers. */
    horseCannonSoldierMatingMethodsDescription: string;
    /** Horse Killing Methods */
    horseKillingMethods: string;
    /** Horse */
    horseMatingMethods: string;
    /** Practice mating attacks using horses. */
    horseMatingMethodsDescription: string;
    /** Horse and soldier */
    horseSoldierMatingMethods: string;
    /** Practice mating attacks using horses and soldiers. */
    horseSoldierMatingMethodsDescription: string;
    /** Interference */
    interference: string;
    /** Moving a piece between two opponent pieces to leave one or both opponent pieces undefended, such as a knight on a defended square between two rooks. */
    interferenceDescription: string;
    /** Intermezzo */
    intermezzo: string;
    /** Instead of playing the expected move, first interpose another move posing an immediate threat that the opponent must answer. Also known as "Zwischenzug" or "In between". */
    intermezzoDescription: string;
    /** Iron Bolt (铁门栓) */
    ironBolt: string;
    /** With the cannon facing the center, lay the chariot across the general’s road. */
    ironBoltDescription: string;
    /** Your general protects the chariot; the pinned advisor cannot capture it. */
    ironBoltFinish: string;
    /** A central cannon pins the defenders, letting a chariot invade the palace. */
    ironBoltLesson: string;
    /** Kill box mate */
    killBoxMate: string;
    /** A rook is next to the enemy king and supported by a queen that also blocks the king's escape squares. The rook and the queen catch the enemy king in a 3 by 3 "kill box". */
    killBoxMateDescription: string;
    /** Kingside attack */
    kingsideAttack: string;
    /** An attack of the opponent's king, after they castled on the king side. */
    kingsideAttackDescription: string;
    /** Knight endgame */
    knightEndgame: string;
    /** An endgame with only knights and pawns. */
    knightEndgameDescription: string;
    /** Leisurely Stroll Checkmate (闲庭散步) */
    leisurelyStrollMate: string;
    /** One quiet move by the general can settle the whole game. */
    leisurelyStrollMateDescription: string;
    /** Here, the general takes a quiet step while the soldier and cannon keep Black immobilized. Stalemate wins in xiangqi. */
    leisurelyStrollMateFinish: string;
    /** When every enemy piece is trapped or pinned, a harmless waiting move can leave the opponent with no legal reply. */
    leisurelyStrollMateLesson: string;
    /** The pattern */
    lessonPattern: string;
    /** Long puzzle */
    long: string;
    /** Three moves to win. */
    longDescription: string;
    /** Master games */
    master: string;
    /** Puzzles from games played by titled players. */
    masterDescription: string;
    /** Master vs Master games */
    masterVsMaster: string;
    /** Puzzles from games between two titled players. */
    masterVsMasterDescription: string;
    /** Checkmate */
    mate: string;
    /** Win the game with style. */
    mateDescription: string;
    /** Mate in 1 */
    mateIn1: string;
    /** Deliver checkmate in one move. */
    mateIn1Description: string;
    /** Mate in 2 */
    mateIn2: string;
    /** Deliver checkmate in two moves. */
    mateIn2Description: string;
    /** Mate in 3 */
    mateIn3: string;
    /** Deliver checkmate in three moves. */
    mateIn3Description: string;
    /** Mate in 4 */
    mateIn4: string;
    /** Deliver checkmate in four moves. */
    mateIn4Description: string;
    /** Mate in 5 */
    mateIn5: string;
    /** Figure out a long mating sequence. */
    mateIn5Description: string;
    /** Mate in 6 */
    mateIn6: string;
    /** Deliver checkmate in six moves. */
    mateIn6Description: string;
    /** Mate in 7 */
    mateIn7: string;
    /** Deliver checkmate in seven moves. */
    mateIn7Description: string;
    /** Mate in 8 */
    mateIn8: string;
    /** Deliver checkmate in eight moves. */
    mateIn8Description: string;
    /** Material Gain (得子) */
    materialGain: string;
    /** Mating Methods by Piece Type */
    matingMethodsByPieceType: string;
    /** Healthy mix */
    mix: string;
    /** A bit of everything. You don't know what to expect, so be ready for anything! Just like in real games. */
    mixDescription: string;
    /** Moon Scooping Checkmate (海底捞月) */
    moonScoopingMate: string;
    /** Drive the tiger from its cave; scoop the moon from the depths. */
    moonScoopingMateDescription: string;
    /** The general blocks sideways escape as your chariot delivers mate. */
    moonScoopingMateFinish: string;
    /** Control the central file and bring a cannon behind the enemy general to dislodge its defending chariot. */
    moonScoopingMateLesson: string;
    /** Morphy's mate */
    morphysMate: string;
    /** Use the bishop to check the king, while your rook helps to confine it. */
    morphysMateDescription: string;
    /** Octagonal Horse (八角马) */
    octagonalHorse: string;
    /** Chariot overhead, horse at the corner—the old general cannot survive. */
    octagonalHorseDescription: string;
    /** A protected soldier steps in to check; the horse prevents capture and escape. */
    octagonalHorseFinish: string;
    /** A horse occupies the palace corner diagonally opposite the general, controlling both exits. */
    octagonalHorseLesson: string;
    /** Old Pawn Searching Mountain (老卒搜山) */
    oldPawnSearchingMountain: string;
    /** At the far edge of the battlefield, the old soldier turns sideways and hunts through the general’s last refuges. */
    oldPawnSearchingMountainDescription: string;
    /** Here, the horse and cannon seal the exits; the old soldier steps sideways to deliver mate. */
    oldPawnSearchingMountainFinish: string;
    /** A soldier on the back rank cannot advance or promote, but it can still check sideways. */
    oldPawnSearchingMountainLesson: string;
    /** One-move puzzle */
    oneMove: string;
    /** A puzzle that is only one move long. */
    oneMoveDescription: string;
    /** Opera mate */
    operaMate: string;
    /** Check the king with a rook and use a bishop to defend the rook. */
    operaMateDescription: string;
    /** Other Named Basic Kills */
    otherNamedBasicKills: string;
    /** Palcorner Horse (挂角马) */
    palcornerHorse: string;
    /** Chariot overhead, horse at the corner—the old general cannot survive. */
    palcornerHorseDescription: string;
    /** The cannon and your general seal the remaining escape squares. */
    palcornerHorseFinish: string;
    /** A horse checks from a front palace corner after a sacrifice draws the advisor away. */
    palcornerHorseLesson: string;
    /** Pawn endgame */
    pawnEndgame: string;
    /** An endgame with only pawns. */
    pawnEndgameDescription: string;
    /** Pawn Triple Advancement Attack (三進兵) */
    pawnTripleAdvancementAttack: string;
    /** The pawn advances, the palace shrinks—three steps, and no escape. */
    pawnTripleAdvancementAttackDescription: string;
    /** Here, two soldiers share the advances; a soldier seals the escape while the chariot delivers mate. */
    pawnTripleAdvancementAttackFinish: string;
    /** Repeated soldier advances, often three in total, force the general into a mating net. */
    pawnTripleAdvancementAttackLesson: string;
    /** Piece Exchanges (兑换) */
    pieceExchanges: string;
    /** Pillsbury's mate */
    pillsburysMate: string;
    /** The rook delivers checkmate, while the bishop helps to confine it. */
    pillsburysMateDescription: string;
    /** Pin */
    pin: string;
    /** A tactic involving pins, where a piece is unable to move without revealing an attack on a higher value piece. */
    pinDescription: string;
    /** Player games */
    playerGames: string;
    /** View puzzles generated from your games, or from another player's games */
    playerGamesDescription: string;
    /** Practice Now */
    practiceNow: string;
    /** Promotion */
    promotion: string;
    /** Promote one of your pawn to a queen or minor piece. */
    promotionDescription: string;
    /** These puzzles are in the public domain, and can be downloaded from %s. */
    puzzleDownloadInformation: I18nFormat;
    /** Quadruple Check Checkmate (四照将) */
    quadrupleCheckMate: string;
    /** Four attacks spell death. */
    quadrupleCheckMateDescription: string;
    /** Here, a sideways chariot move gives check, clears both horses’ legs, and supplies a screen for the cannon’s check. */
    quadrupleCheckMateFinish: string;
    /** Four simultaneous checks are possible in a composed xiangqi position, although this is exceptionally unlikely in play. */
    quadrupleCheckMateLesson: string;
    /** Queen endgame */
    queenEndgame: string;
    /** An endgame with only queens and pawns. */
    queenEndgameDescription: string;
    /** Queen and Rook */
    queenRookEndgame: string;
    /** An endgame with only queens, rooks and pawns. */
    queenRookEndgameDescription: string;
    /** Queenside attack */
    queensideAttack: string;
    /** An attack of the opponent's king, after they castled on the queen side. */
    queensideAttackDescription: string;
    /** Quiet move */
    quietMove: string;
    /** A move that does not check, capture, or create an immediate threat to capture. Instead, it prepares a hidden and unavoidable threat for a later move. */
    quietMoveDescription: string;
    /** Repatriation of the Buddha (送佛归殿) */
    repatriationOfBuddha: string;
    /** Escort the Buddha back to his hall—one forcing pawn-step at a time, until there is nowhere farther to retreat. */
    repatriationOfBuddhaDescription: string;
    /** Cannons prevent capture and escape as the soldier gives the final check. */
    repatriationOfBuddhaFinish: string;
    /** A cannon protects a soldier’s advance, driving the general toward the back rank. */
    repatriationOfBuddhaLesson: string;
    /** Rook endgame */
    rookEndgame: string;
    /** An endgame with only rooks and pawns. */
    rookEndgameDescription: string;
    /** Sacrifice */
    sacrifice: string;
    /** A tactic involving giving up material in the short-term, to gain an advantage again after a forced sequence of moves. */
    sacrificeDescription: string;
    /** Servant Crowding Master Attack (臣压君) */
    servantCrowdingMasterAttack: string;
    /** The servant presses so close that the sovereign has no room to breathe. */
    servantCrowdingMasterAttackDescription: string;
    /** Here, the cannon checks along the back rank; the crowded advisor cannot move away to remove the cannon’s screen. */
    servantCrowdingMasterAttackFinish: string;
    /** The general’s own pieces occupy its escape squares, allowing a cannon, horse, or another attacker to deliver mate. */
    servantCrowdingMasterAttackLesson: string;
    /** Short puzzle */
    short: string;
    /** Two moves to win. */
    shortDescription: string;
    /** Single Horse Captures the King (单马擒王) */
    singleHorseCapturesKing: string;
    /** One horse lays siege to Youzhou. */
    singleHorseCapturesKingDescription: string;
    /** A quiet general move leaves no legal reply: stalemate wins in xiangqi. */
    singleHorseCapturesKingFinish: string;
    /** A horse controls the palace’s middle rank while your general blocks sideways escape. */
    singleHorseCapturesKingLesson: string;
    /** Skewer */
    skewer: string;
    /** A motif involving a high value piece being attacked, moving out the way, and allowing a lower value piece behind it to be captured or attacked, the inverse of a pin. */
    skewerDescription: string;
    /** Small Iron Bolt (小铁门栓) */
    smallIronBolt: string;
    /** The cannon commands the center; little ghosts knock at the gate. */
    smallIronBoltDescription: string;
    /** Small Throat Cutting Checkmate (小刀剜心) */
    smallThroatCuttingMate: string;
    /** The little blade pierces the heart. */
    smallThroatCuttingMateDescription: string;
    /** Here, the cannon pins the defenders; the other soldier prevents capture and escape. */
    smallThroatCuttingMateFinish: string;
    /** Invade the rank just ahead of the general’s back rank with a soldier. */
    smallThroatCuttingMateLesson: string;
    /** Smothered Cannon (闷宫) */
    smotheredCannon: string;
    /** A general sheltering behind an advisor must beware the cannon. */
    smotheredCannonDescription: string;
    /** The advisor serving as the cannon’s screen cannot move because the other advisor blocks its destination. */
    smotheredCannonFinish: string;
    /** A cannon checks a general boxed in by its own defenders. */
    smotheredCannonLesson: string;
    /** Smothered mate */
    smotheredMate: string;
    /** A checkmate delivered by a knight in which the mated king is unable to move because it is surrounded (or smothered) by its own pieces. */
    smotheredMateDescription: string;
    /** Soldier (Pawn) Killing Methods */
    soldierKillingMethods: string;
    /** Soldier */
    soldierMatingMethods: string;
    /** Practice mating attacks using soldiers. */
    soldierMatingMethodsDescription: string;
    /** Spring Horse Checkmate (拔簧马) */
    springHorseMate: string;
    /** The chariot borrows the horse’s strength. */
    springHorseMateDescription: string;
    /** The chariot seals escape squares as the unblocked horse delivers mate. */
    springHorseMateFinish: string;
    /** A chariot temporarily blocks its own horse’s leg, then moves away to release a discovered check. */
    springHorseMateLesson: string;
    /** Stalemate Checkmate (禁闭杀) */
    stalemateMate: string;
    /** Seal every road and leave the general untouched; the prison itself delivers the sentence. */
    stalemateMateDescription: string;
    /** Here, move the horse to the palace corner to cover the general’s remaining exits and force stalemate. */
    stalemateMateFinish: string;
    /** In xiangqi, a player with no legal move loses even when the general is not in check. */
    stalemateMateLesson: string;
    /** Super GM games */
    superGM: string;
    /** Puzzles from games played by the best players in the world. */
    superGMDescription: string;
    /** Swallow's tail mate */
    swallowstailMate: string;
    /** A checkmate pattern that visually resembles the appearance of a swallow’s tail, similar to a V shape. */
    swallowstailMateDescription: string;
    /** Three Chariots Harassing Advisor (三车闹士) */
    threeChariotsHarassingAdvisor: string;
    /** The pawns join the chariots’ work; three attackers throw the court into uproar. */
    threeChariotsHarassingAdvisorDescription: string;
    /** The chariot pins the advisor while one soldier mates, protected by the other. */
    threeChariotsHarassingAdvisorFinish: string;
    /** A chariot and two advanced soldiers cooperate against the palace as three powerful attackers. */
    threeChariotsHarassingAdvisorLesson: string;
    /** Three Immortals Refining the Elixir (三仙炼丹) */
    threeImmortalsRefiningTheElixir: string;
    /** Three humble soldiers become immortals around the furnace, tending the attack until the palace gives way. */
    threeImmortalsRefiningTheElixirDescription: string;
    /** Here, the general supports the final soldier check while another soldier closes the escape route. */
    threeImmortalsRefiningTheElixirFinish: string;
    /** Three soldiers maneuver around the palace, forcing the defenders to rearrange until a mating net forms. */
    threeImmortalsRefiningTheElixirLesson: string;
    /** Throat Cutting Checkmate (大刀剜心) */
    throatCuttingMate: string;
    /** The great blade gouges the heart; the old general writhes. */
    throatCuttingMateDescription: string;
    /** Here, sacrifice a chariot; your general pins the advisor for the other chariot’s mate. */
    throatCuttingMateFinish: string;
    /** Invade the throat rank, just in front of the general’s back rank. */
    throatCuttingMateLesson: string;
    /** Trapped piece */
    trappedPiece: string;
    /** A piece is unable to escape capture as it has limited moves. */
    trappedPieceDescription: string;
    /** Triangle mate */
    triangleMate: string;
    /** The queen and rook, one square away from the enemy king, are on the same rank or file, separated by one square, forming a triangle. */
    triangleMateDescription: string;
    /** Triple Check Checkmate (三照将) */
    tripleCheckMate: string;
    /** Lift one obstruction, and three threats spring free. */
    tripleCheckMateDescription: string;
    /** Here, the soldier steps sideways to check, freeing the horse and becoming the cannon’s screen. The other cannon protects the soldier. */
    tripleCheckMateFinish: string;
    /** A single move can give three checks by attacking directly, clearing a horse’s leg, and supplying a cannon screen. */
    tripleCheckMateLesson: string;
    /** Underpromotion */
    underPromotion: string;
    /** Promotion to a knight, bishop, or rook. */
    underPromotionDescription: string;
    /** Very long puzzle */
    veryLong: string;
    /** Four moves or more to win. */
    veryLongDescription: string;
    /** Vuković mate */
    vukovicMate: string;
    /** A rook and knight team up to mate the king. The rook delivers mate while supported by a third piece, and the knight is used to block the king's escape squares. */
    vukovicMateDescription: string;
    /** Watch the lesson */
    watchLesson: string;
    /** White Faced General (白脸将) */
    whiteFacedGeneral: string;
    /** The generals smile across the board; one unbroken gaze closes the other’s escape. */
    whiteFacedGeneralDescription: string;
    /** A sacrifice removes a defender; the chariot captures the blockers and mates. */
    whiteFacedGeneralFinish: string;
    /** Your general controls the central file, blocking sideways escape. */
    whiteFacedGeneralLesson: string;
    /** White Horse Checkmate (白马现蹄) */
    whiteHorseMate: string;
    /** A backward leap reveals the hoof: the horse checks from the corner, and the chariot strikes. */
    whiteHorseMateDescription: string;
    /** Here, sacrifice a chariot for the advisor, then bring the horse to the palace corner so the other chariot can mate. */
    whiteHorseMateFinish: string;
    /** Place a horse on the throat rank in front of an enemy horse’s starting square, supporting an attack on an advisor. */
    whiteHorseMateLesson: string;
    /** Winning Material by Double Attack (捉双得子) */
    winningMaterialByDoubleAttack: string;
    /** Practice winning material by double attack (捉双得子). */
    winningMaterialByDoubleAttackDescription: string;
    /** Winning Material by Restraint (牵制得子) */
    winningMaterialByRestraint: string;
    /** Practice winning material by restraint (牵制得子). */
    winningMaterialByRestraintDescription: string;
    /** Winning Material by Skewer (串打得子) */
    winningMaterialBySkewer: string;
    /** Practice winning material by skewer (串打得子). */
    winningMaterialBySkewerDescription: string;
    /** Winning Material by Trapping (困子得子) */
    winningMaterialByTrapping: string;
    /** Practice winning material by trapping (困子得子). */
    winningMaterialByTrappingDescription: string;
    /** X-Ray attack */
    xRayAttack: string;
    /** A piece attacks or defends a square, through an enemy piece. */
    xRayAttackDescription: string;
    /** Zugzwang */
    zugzwang: string;
    /** The opponent is limited in the moves they can make, and all moves worsen their position. */
    zugzwangDescription: string;
  };
  recap: {
    /** What have you been up to this year? */
    awaitQuestion: string;
    /** is how you started %s of your games as Red */
    firstMoveStats: I18nFormat;
    /** What did it take to get there? */
    gamesNextQuestion: string;
    /** And you won %s! */
    gamesYouWon: I18nFormat;
    /** Hi, %s */
    hiUser: I18nFormat;
    /** What a Xiangqi year you've had! */
    initTitle: string;
    /** We didn't use your device against you */
    malwareNoAbuse: string;
    /** %s ads and trackers loaded */
    malwareNoneLoaded: I18nFormat;
    /** We didn't sell your personal data */
    malwareNoSell: string;
    /** be careful */
    malwareWarningCta: string;
    /** But other websites do, so please %s. */
    malwareWarningPrefix: I18nFormat;
    /** %s moves */
    nbMoves: I18nPlural;
    /** %s moves played */
    nbMovesPlayed: I18nPlural;
    /** Wanna play now? */
    noGamesCta: string;
    /** You did not play any games this year. */
    noGamesText: string;
    /** We're a charity, running purely on donations. */
    patronCharity: string;
    /** If we helped entertain you this year, or you believe in our work, please consider %s! */
    patronConsiderDonating: I18nFormat;
    /** costs */
    patronCosts: string;
    /** Lixiangqi's %1$s this year were %2$s. */
    patronCostsThisYear: I18nFormat;
    /** supporting us with a donation */
    patronMakeDonation: string;
    /** What time controls did you play? */
    perfsTitle: string;
    /** You also helped tag %s of them. */
    puzzlesHelpedTagging: I18nFormat;
    /** You did not solve any puzzles this year. */
    puzzlesNone: string;
    /** Thank you for voting on %s puzzles. */
    puzzlesThanksVoting: I18nPlural;
    /** Wanna try some now? */
    puzzlesTryNow: string;
    /** You won %s of them on the first try! */
    puzzlesYouWonOnFirstTry: I18nFormat;
    /** Your %s recap is ready! */
    recapReady: I18nFormat;
    /** favourite time control */
    shareableFavouriteTimeControl: string;
    /** favourite variant */
    shareableFavouriteVariant: string;
    /** most played opponent */
    shareableMostPlayedOpponent: string;
    /** %s puzzles solved */
    shareableNbPuzzlesSolved: I18nPlural;
    /** spent playing */
    shareableSpentPlaying: string;
    /** My %s recap */
    shareableTitle: I18nFormat;
    /** Where did you find games? */
    sourcesTitle: string;
    /** We're glad you're here. Have a great %s! */
    thanksHaveAGreat: I18nFormat;
    /** Thank you for playing on Lixiangqi! */
    thanksTitle: string;
    /** That is a lot of Xiangqi. */
    timeALot: string;
    /** How many moves did you play in all that time? */
    timeHowManyMoves: string;
    /** That seems like a reasonable amount of Xiangqi. */
    timeReasonable: string;
    /** %s spent playing! */
    timeSpentPlayingExclam: I18nFormat;
    /** That is way too much Xiangqi. */
    timeTooMuch: string;
    /** Your most frequent Xiangqi opponents */
    xiangqiFoes: string;
  };
  search: {
    /** Advanced search */
    advancedSearch: string;
    /** A.I. level */
    aiLevel: string;
    /** All */
    all: string;
    /** Analysis */
    analysis: string;
    /** Ascending */
    ascending: string;
    /** Colour */
    color: string;
    /** Date */
    date: string;
    /** Descending */
    descending: string;
    /** Evaluation */
    evaluation: string;
    /** From */
    from: string;
    /** %s games found */
    gamesFound: I18nPlural;
    /** Whether the player's opponent was human or a computer */
    humanOrComputer: string;
    /** Include */
    include: string;
    /** The start date and time must be before the end date and time. */
    invalidDateRange: string;
    /** Loser */
    loser: string;
    /** Maximum number */
    maxNumber: string;
    /** The maximum number of games to return */
    maxNumberExplanation: string;
    /** Number of turns */
    nbTurns: string;
    /** Only games where a computer analysis is available */
    onlyAnalysed: string;
    /** Opponent name */
    opponentName: string;
    /** The average rating of both players */
    ratingExplanation: string;
    /** Result */
    result: string;
    /** Search */
    search: string;
    /** Search in %s Xiangqi games */
    searchInXGames: I18nPlural;
    /** Sort by */
    sortBy: string;
    /** Source */
    source: string;
    /** To */
    to: string;
    /** Winner colour */
    winnerColor: string;
    /** %s games found */
    xGamesFound: I18nPlural;
  };
  settings: {
    /** Cancel and keep my account */
    cancelKeepAccount: string;
    /** The username will NOT be available for registration again. */
    cantOpenSimilarAccount: string;
    /** Close account */
    closeAccount: string;
    /** Are you sure you want to close your account? */
    closeAccountAreYouSure: string;
    /** Your account is managed, and cannot be closed. */
    managedAccountCannotBeClosed: string;
    /** Settings */
    settings: string;
    /** This account is closed. */
    thisAccountIsClosed: string;
  };
  site: {
    /** Abort game */
    abortGame: string;
    /** Abort the game */
    abortTheGame: string;
    /** About */
    about: string;
    /** Simuls involve a single player facing several players at once. */
    aboutSimul: string;
    /** Out of 50 opponents, Fischer won 47 games, drew 2 and lost 1. */
    aboutSimulImage: string;
    /** The concept is taken from real world events. In real life, this involves the simul host moving from table to table to play a single move. */
    aboutSimulRealLife: string;
    /** When the simul starts, every player starts a game with the host. The simul ends when all games are complete. */
    aboutSimulRules: string;
    /** Simuls are always casual. Rematches, takebacks and adding time are disabled. */
    aboutSimulSettings: string;
    /** About %s */
    aboutX: I18nFormat;
    /** Accept */
    accept: string;
    /** Accessibility */
    accessibility: string;
    /** You can login right now as %s. */
    accountCanLogin: I18nFormat;
    /** The account %s is closed. */
    accountClosed: I18nFormat;
    /** You do not need a confirmation email. */
    accountConfirmationEmailNotNeeded: string;
    /** The user %s is successfully confirmed. */
    accountConfirmed: I18nFormat;
    /** The account %s was registered without an email. */
    accountRegisteredWithoutEmail: I18nFormat;
    /** Accuracy */
    accuracy: string;
    /** Active players */
    activePlayers: string;
    /** Site activity and support */
    activityAndSupport: string;
    /** Add current variation */
    addCurrentVariation: string;
    /** Add password */
    addPassword: string;
    /** Advanced settings */
    advancedSettings: string;
    /** Advantage */
    advantage: string;
    /** I agree that I will at no time receive assistance during my games (from a Xiangqi computer, book, database or another person). */
    agreementAssistance: string;
    /** I agree that I will not create multiple accounts (except for the reasons stated in the %s). */
    agreementMultipleAccounts: I18nFormat;
    /** I agree that I will always be respectful to other players. */
    agreementNice: string;
    /** AI difficulty */
    aiDifficulty: string;
    /** %1$s level %2$s */
    aiNameLevelAiLevel: I18nFormat;
    /** All information is public and optional. */
    allInformationIsPublicAndOptional: string;
    /** All languages */
    allLanguages: string;
    /** All set! */
    allSet: string;
    /** All squares */
    allSquaresOfTheBoard: string;
    /** All variants */
    allVariants: string;
    /** Always */
    always: string;
    /** Amateur Rank */
    amateurRank: string;
    /** Amateur Shogi Rank */
    amateurShogiRank: string;
    /** Analysis board */
    analysis: string;
    /** Engine */
    analysisEngine: string;
    /** Analysis options */
    analysisOptions: string;
    /** Position (FEN) */
    analysisPositionFen: string;
    /** Game notation (variations in parentheses) */
    analysisRecordLabel: string;
    /** Press right-click (or shift+click) to draw circles and arrows on the board. For other colours, combine the following with right-click: */
    analysisShapesHowTo: string;
    /** Classical Xiangqi Manuals */
    ancientXiangqiManuals: string;
    /** and save %s premove lines */
    andSaveNbPremoveLines: I18nPlural;
    /** Anonymous */
    anonymous: string;
    /** Another was %s */
    anotherWasX: I18nFormat;
    /** Could not save the theme. Please try again. */
    appearanceSaveFailed: string;
    /** Submit */
    apply: string;
    /** Arrow updates */
    arrowUpdates: string;
    /** Show arrows after depth 5, then at evenly spaced depths up to the target; 1 update shows arrows only at the final depth */
    arrowUpdatesDescription: string;
    /** Artwork credits */
    artworkCredits: string;
    /** as black */
    asBlack: string;
    /** Your account is managed. Ask your Xiangqi teacher about removing kid mode. */
    askYourChessTeacherAboutLiftingKidMode: string;
    /** as Red */
    asWhite: string;
    /** Add an attachment */
    attachMedia: string;
    /** Automatically proceed to next game after moving */
    automaticallyProceedToNextGameAfterMoving: string;
    /** Auto switch */
    autoSwitch: string;
    /** Available in %s languages! */
    availableInNbLanguages: I18nPlural;
    /** Average centipawn loss */
    averageCentipawnLoss: string;
    /** Average rating */
    averageElo: string;
    /** Average opponent */
    averageOpponent: string;
    /** Average rating: %s */
    averageRatingX: I18nFormat;
    /** Background */
    background: string;
    /** Background Image */
    backgroundImage: string;
    /** Background image URL: */
    backgroundImageUrl: string;
    /** Background Music */
    backgroundMusic: string;
    /** Music Style */
    backgroundMusicStyle: string;
    /** Back to game */
    backToGame: string;
    /** Back to homepage */
    backToHomepage: string;
    /** Back to tournament */
    backToTournament: string;
    /** Banqi */
    banqi: string;
    /** Banqi analysis board */
    banqiAnalysisBoard: string;
    /** %1$s plays %2$s */
    banqiArmy: I18nFormat;
    /** Covered inventory */
    banqiBag: string;
    /** %1$s %2$s captured, %3$s of %4$s */
    banqiCaptured: I18nFormat;
    /** All opposing pieces captured */
    banqiElimination: string;
    /** Evaluation for %s */
    banqiEngineScore: I18nFormat;
    /** First player */
    banqiFirstSeat: string;
    /** Flip %s */
    banqiFlip: I18nFormat;
    /** General */
    banqiGeneral: string;
    /** Jumps */
    banqiGuideCannonBadge: string;
    /** Beats General */
    banqiGuideSoldierBadge: string;
    /** The opponent has no legal action */
    banqiImmobilization: string;
    /** Banqi leaderboard */
    banqiLeaderboard: string;
    /** How to play Banqi */
    banqiLearnToPlay: string;
    /** Flip a covered piece or step one square horizontally or vertically. Capture an exposed enemy of equal or lower rank. The order is general, advisor, elephant, chariot, horse, cannon, soldier. A soldier captures a general or soldier. A general cannot capture a soldier. A cannon captures any exposed enemy across exactly one intervening piece, even a covered one. */
    banqiMovementText: string;
    /** Capture all of your opponent’s pieces, or leave them with no legal move. */
    banqiObjectiveText: string;
    /** Banqi / Dark Chess */
    banqiPickerLabel: string;
    /** Play Guide */
    banqiPlayGuide: string;
    /** %s/30 quiet turns */
    banqiQuietCount: I18nFormat;
    /** Draw after 30 plies without a flip or capture */
    banqiQuietDraw: string;
    /** Banqi starts at 0 points. Your first rated result establishes your 暗 rank. Live and correspondence games have separate standings. */
    banqiRankExplanation: string;
    /** Banqi record (moves such as a4-a5 and flips such as b3(n)) */
    banqiRecordLabel: string;
    /** Resignation */
    banqiResignation: string;
    /** Cannon moves 1 square to an empty square, but captures by jumping over exactly one piece (face-up or face-down) in a straight line onto any revealed enemy piece of any rank. */
    banqiRuleCannon: string;
    /** Cannon jump: */
    banqiRuleCannonLead: string;
    /** 30 consecutive moves without a flip or capture, or threefold repetition, draws the game. */
    banqiRuleDraws: string;
    /** Draws: */
    banqiRuleDrawsLead: string;
    /** Pieces move 1 square orthogonally to an empty square or capture an equal- or lower-ranked revealed enemy piece. */
    banqiRuleRanks: string;
    /** Movement & ranks: */
    banqiRuleRanksLead: string;
    /** All 32 pieces start face-down. On your turn, flip any hidden piece or move a revealed one; the first flip sets each player’s color. */
    banqiRuleSetup: string;
    /** Setup & turns: */
    banqiRuleSetupLead: string;
    /** Soldier (1) can capture General (7), and General cannot capture Soldier. */
    banqiRuleSoldier: string;
    /** Soldier vs. General: */
    banqiRuleSoldierLead: string;
    /** %s to act */
    banqiSeatTurn: I18nFormat;
    /** Second player */
    banqiSecondSeat: string;
    /** All 32 pieces start covered on a four-file, eight-rank board. The first player flips any piece and takes its army. The second player then acts. Each flip uses a whole turn. */
    banqiSetupText: string;
    /** Show Play Guide */
    banqiShowPlayGuide: string;
    /** 7 strongest → 1 */
    banqiStrongestToWeakest: string;
    /** Draw by threefold repetition */
    banqiThreefold: string;
    /** Time expired */
    banqiTimeout: string;
    /** Banqi / Dark Chess (暗棋) */
    banqiTitle: string;
    /** %s wins */
    banqiWinner: I18nFormat;
    /** Under the 2014 Taiwanese competition rules, losing all your pieces or having no legal action loses the game. Capturing a general alone does not win. A position appearing three times with the same seat to move, or 30 individual turns without a capture or flip, draws the game. */
    banqiWinningText: string;
    /** Best move arrow */
    bestMoveArrow: string;
    /** Best was %s */
    bestWasX: I18nFormat;
    /** Better than %1$s of %2$s players */
    betterThanPercentPlayers: I18nFormat;
    /** Beware, the game is rated but has no clock! */
    bewareTheGameIsRatedButHasNoClock: string;
    /** Biography */
    biography: string;
    /** Talk about yourself, your interests, what you like in Xiangqi, your favourite openings, players, ... */
    biographyDescription: string;
    /** Black */
    black: string;
    /** Black aborted the game */
    blackAborted: string;
    /** Black accepts takeback */
    blackAcceptsTakeback: string;
    /** Black cancels takeback */
    blackCancelsTakeback: string;
    /** Black option */
    blackCastlingKingside: string;
    /** Black to checkmate in one move */
    blackCheckmatesInOneMove: string;
    /** Black declines draw */
    blackDeclinesDraw: string;
    /** Black declines takeback */
    blackDeclinesTakeback: string;
    /** Black didn't move */
    blackDidntMove: string;
    /** Black is victorious */
    blackIsVictorious: string;
    /** Black left the game */
    blackLeftTheGame: string;
    /** Black offers draw */
    blackOffersDraw: string;
    /** Black to play */
    blackPlays: string;
    /** Black proposes takeback */
    blackProposesTakeback: string;
    /** Black resigned */
    blackResigned: string;
    /** Black time out */
    blackTimeOut: string;
    /** Black wins */
    blackWins: string;
    /** Black wins */
    blackWinsGame: string;
    /** You have used the same password on another site, and that site has been compromised. To ensure the safety of your Lixiangqi account, we need you to set a new password. Thank you for your understanding. */
    blankedPassword: string;
    /** Blitz */
    blitz: string;
    /** Fast games: 3 to 8 minutes */
    blitzDesc: string;
    /** Block */
    block: string;
    /** Block ads */
    blockAds: string;
    /** Blocked */
    blocked: string;
    /** %s blocks */
    blocks: I18nPlural;
    /** Blog */
    blog: string;
    /** Blunder */
    blunder: string;
    /** Board */
    board: string;
    /** Board editor */
    boardEditor: string;
    /** Board Pieces */
    boardPieces: string;
    /** Reset colours to default */
    boardReset: string;
    /** Board Style */
    boardStyle: string;
    /** Bookmark this game */
    bookmarkThisGame: string;
    /** Level %s cleared */
    botLevelCleared: I18nFormat;
    /** Level %s locked */
    botLevelLocked: I18nFormat;
    /** Brightness */
    brightness: string;
    /** Explore All */
    browseAllVariants: string;
    /** Bullet */
    bullet: string;
    /** Very fast games: less than 3 minutes */
    bulletDesc: string;
    /** by %s */
    by: I18nFormat;
    /** By CPL */
    byCPL: string;
    /** By registering, you agree to the %s. */
    byRegisteringYouAgreeToBeBoundByOur: I18nFormat;
    /** Calculating moves... */
    calculatingMoves: string;
    /** Cancel */
    cancel: string;
    /** Cancel rematch offer */
    cancelRematchOffer: string;
    /** Cancel the simul */
    cancelSimul: string;
    /** Cancel the tournament */
    cancelTournament: string;
    /** Please solve the Xiangqi captcha. */
    'captcha.fail': string;
    /** Capture */
    capture: string;
    /** Capture, Check, and Checkmate Sounds */
    captureCheckAndCheckmateSounds: string;
    /** Captured pieces */
    capturedPieces: string;
    /** Special move rights */
    castling: string;
    /** Casual */
    casual: string;
    /** Casual */
    casualTournament: string;
    /** Challenge a friend */
    challengeAFriend: string;
    /** Challenge a Higher Level */
    challengeHigherLevel: string;
    /** Challenge %s */
    challengeX: I18nFormat;
    /** Change email */
    changeEmail: string;
    /** Change password */
    changePassword: string;
    /** Change username */
    changeUsername: string;
    /** Change your username. This can only be done once and you are only allowed to change the case of the letters in your username. */
    changeUsernameDescription: string;
    /** Only the case of the letters can change. For example "johndoe" to "JohnDoe". */
    changeUsernameNotSame: string;
    /** Chat */
    chat: string;
    /** Chat Notifications */
    chatNotificationSounds: string;
    /** Chat room */
    chatRoom: string;
    /** Cheat */
    cheat: string;
    /** Cheat Detected */
    cheatDetected: string;
    /** Checkable king */
    checkableKing: string;
    /** Check all junk, spam, and other folders */
    checkAllEmailFolders: string;
    /** Checkmate */
    checkmate: string;
    /** Also check your spam folder, it might end up there. If so, mark it as not spam. */
    checkSpamFolder: string;
    /** If you do not receive a confirmation email, check your Spam or Junk folder. Be sure to indicate messages from lichess.org as safe and "not spam", so you can stay informed of important communications. */
    checkSpamOrJunkFolder: string;
    /** Check your Email */
    checkYourEmail: string;
    /** Randomized start position: %s */
    chess960StartPosition: I18nFormat;
    /** Fundamentals of Xiangqi */
    chessBasics: string;
    /** Chess Performance */
    chessPerformance: string;
    /** Choose the hypothetical reveal */
    chooseReveal: string;
    /** Claim a draw */
    claimADraw: string;
    /** Classical */
    classical: string;
    /** Classical games: 25 minutes and more */
    classicalDesc: string;
    /** Clear board */
    clearBoard: string;
    /** Clear field */
    clearField: string;
    /** Clear moves */
    clearSavedMoves: string;
    /** Clear search */
    clearSearch: string;
    /** Click here to read it */
    clickHereToReadIt: string;
    /** Click on the board to make your move, and prove you are human. */
    clickOnTheBoardToMakeYourMove: string;
    /** [Click to reveal email address] */
    clickToRevealEmailAddress: string;
    /** Clock */
    clock: string;
    /** Clock increment */
    clockIncrement: string;
    /** Clock initial time */
    clockInitialTime: string;
    /** Close */
    close: string;
    /** Closing your account will withdraw your appeal */
    closingAccountWithdrawAppeal: string;
    /** Cloud analysis */
    cloudAnalysis: string;
    /** Coaches */
    coaches: string;
    /** Coach manager */
    coachManager: string;
    /** Collapse variations */
    collapseVariations: string;
    /** Coming Soon */
    comingSoon: string;
    /** Community */
    community: string;
    /** Community highlights */
    communityHighlights: string;
    /** Message */
    composeMessage: string;
    /** Computer */
    computer: string;
    /** Computer analysis */
    computerAnalysis: string;
    /** Computer analysis available */
    computerAnalysisAvailable: string;
    /** Computer analysis disabled */
    computerAnalysisDisabled: string;
    /** Bot games */
    computerGames: string;
    /** Computers and computer-assisted players are not allowed to play. Please do not get assistance from Xiangqi engines, databases, or from other players while playing. Also note that making multiple accounts is strongly discouraged and excessive multi-accounting will lead to being banned. */
    computersAreNotAllowedToPlay: string;
    /** Computer thinking ... */
    computerThinking: string;
    /** Concealed piece */
    concealedPiece: string;
    /** Conditional premoves */
    conditionalPremoves: string;
    /** Entry requirements: */
    conditionOfEntry: string;
    /** Verify it’s you */
    confirmIdentity: string;
    /** Verify using a sign-in method already connected to your LiXiangQi account. */
    confirmIdentityHelp: string;
    /** Confirm move */
    confirmMove: string;
    /** Or confirm your identity with a linked account */
    confirmWithLinkedAccount: string;
    /** Congratulations, you won! */
    congratsYouWon: string;
    /** Continue from here */
    continueFromHere: string;
    /** Continue with %s */
    continueWithProvider: I18nFormat;
    /** Contrast */
    contrast: string;
    /** Contribute */
    contribute: string;
    /** Copy main line PGN */
    copyMainLinePgn: string;
    /** Copy to clipboard */
    copyToClipboard: string;
    /** Copy variation PGN */
    copyVariationPgn: string;
    /** Correspondence */
    correspondence: string;
    /** Correspondence games: one or several days per move */
    correspondenceDesc: string;
    /** Country or region */
    countryRegion: string;
    /** CPUs */
    cpus: string;
    /** Create */
    create: string;
    /** Create an account with email */
    createAccountWithEmail: string;
    /** Create a game */
    createAGame: string;
    /** Create a new topic */
    createANewTopic: string;
    /** Create a new tournament */
    createANewTournament: string;
    /** Create Correspondence Game */
    createCorrespondenceGame: string;
    /** Create Custom Game */
    createCustomGame: string;
    /** Newly created simuls */
    createdSimuls: string;
    /** Create lobby game */
    createLobbyGame: string;
    /** Create the game */
    createTheGame: string;
    /** Create the topic */
    createTheTopic: string;
    /** Creating a simul lets you play against multiple opponents at the same time. */
    creatingASimul: string;
    /** Crosstable */
    crosstable: string;
    /** Cumulative */
    cumulative: string;
    /** Current games */
    currentGames: string;
    /** Current match score */
    currentMatchScore: string;
    /** Current password */
    currentPassword: string;
    /** Custom */
    custom: string;
    /** Custom Colors */
    customColors: string;
    /** Custom game */
    customGame: string;
    /** Custom image URL */
    customImageUrl: string;
    /** Custom position */
    customPosition: string;
    /** Cycle previous/next variation */
    cyclePreviousOrNextVariation: string;
    /** Dark */
    dark: string;
    /** Dark / Flip Xiangqi */
    darkFlipXiangqi: string;
    /** Database */
    database: string;
    /** Days per turn */
    daysPerTurn: string;
    /** Decline */
    decline: string;
    /** Defeat */
    defeat: string;
    /** %1$s vs %2$s in %3$s */
    defeatVsYInZ: I18nFormat;
    /** Delete */
    delete: string;
    /** Delete from here */
    deleteFromHere: string;
    /** Delete this imported game? */
    deleteThisImportedGame: string;
    /** Depth %s */
    depthX: I18nFormat;
    /** Private description */
    descPrivate: string;
    /** Text that only the team members will see. If set, replaces the public description for team members. */
    descPrivateHelp: string;
    /** Description */
    description: string;
    /** Device theme */
    deviceTheme: string;
    /** Different limit for opening moves */
    differentLimitForOpeningMoves: string;
    /** Difficulty */
    difficulty: string;
    /** Disable blind mode */
    disableBlindMode: string;
    /** Disable Kid mode */
    disableKidMode: string;
    /** Conversations */
    discussions: string;
    /** Do it again */
    doItAgain: string;
    /** Done reviewing black's mistakes */
    doneReviewingBlackMistakes: string;
    /** Done reviewing Red mistakes */
    doneReviewingRedMistakes: string;
    /** Done reviewing Red's mistakes */
    doneReviewingWhiteMistakes: string;
    /** Download */
    download: string;
    /** Download all games */
    downloadAllGames: string;
    /** Download annotated */
    downloadAnnotated: string;
    /** Download imported */
    downloadImported: string;
    /** Download raw */
    downloadRaw: string;
    /** Draw */
    draw: string;
    /** The game has been drawn by the fifty-move rule. */
    drawByFiftyMoves: string;
    /** Draw by agreement */
    drawByMutualAgreement: string;
    /** Draw claimed */
    drawClaimed: string;
    /** Drawn */
    drawn: string;
    /** Draw offer accepted */
    drawOfferAccepted: string;
    /** Draw offer sent */
    drawOfferSent: string;
    /** Draw rate */
    drawRate: string;
    /** Draw: no change */
    drawRatingChange: string;
    /** Draws */
    draws: string;
    /** %1$s vs %2$s in %3$s */
    drawVsYInZ: I18nFormat;
    /** DTZ50′′ with rounding, based on number of half-moves until next capture or pawn move */
    dtzWithRounding: string;
    /** Duration */
    duration: string;
    /** Edit */
    edit: string;
    /** Army control */
    editorArmyControl: string;
    /** Removed */
    editorArmyRemoved: string;
    /** Concealed piece */
    editorConcealedPiece: string;
    /** Valid position; the game is over */
    editorGameOver: string;
    /** Drag pieces, or choose a piece and tap the board to place it. Use the eraser to remove pieces. */
    editorHelp: string;
    /** Invalid position. Check the piece placement and side to move. */
    editorInvalid: string;
    /** Enter a position matching the selected variant: FEN for rectangular boards, or TK1 for Three Kingdoms. */
    editorInvalidFen: string;
    /** Edited Jieqi positions can be analysed. New games require a fresh concealed deal. */
    editorJieqiAnalysisOnly: string;
    /** Edited Three Kingdoms positions can be analysed. Computer games and friend challenges start from the initial position. */
    editorKingdomsAnalysisOnly: string;
    /** Move pieces */
    editorMovePieces: string;
    /** Advisor */
    editorPiece_advisor: string;
    /** Banner */
    editorPiece_banner: string;
    /** Cannon */
    editorPiece_cannon: string;
    /** Cat */
    editorPiece_cat: string;
    /** Chariot */
    editorPiece_chariot: string;
    /** Dog */
    editorPiece_dog: string;
    /** Elephant */
    editorPiece_elephant: string;
    /** General */
    editorPiece_general: string;
    /** Horse */
    editorPiece_horse: string;
    /** Leopard */
    editorPiece_leopard: string;
    /** Lion */
    editorPiece_lion: string;
    /** Rat */
    editorPiece_rat: string;
    /** Soldier */
    editorPiece_soldier: string;
    /** Tiger */
    editorPiece_tiger: string;
    /** Wolf */
    editorPiece_wolf: string;
    /** Valid position with legal moves */
    editorPlayable: string;
    /** Remove pieces */
    editorRemovePieces: string;
    /** Side to move */
    editorSideToMove: string;
    /** Position validation is unavailable. Please try again. */
    editorValidationUnavailable: string;
    /** Edit profile */
    editProfile: string;
    /** Edit profile picture */
    editProfilePicture: string;
    /** Email */
    email: string;
    /** Email address associated to the account */
    emailAssociatedToaccount: string;
    /** It can take some time to arrive. */
    emailCanTakeSomeTime: string;
    /** Help with email confirmation */
    emailConfirmHelp: string;
    /** Didn't receive your confirmation email after signing up? */
    emailConfirmNotReceived: string;
    /** Email me a link */
    emailMeALink: string;
    /** Email me a sign-in link */
    emailMeSignInLink: string;
    /** We have sent an email to %s. */
    emailSent: I18nFormat;
    /** Do not set an email address suggested by someone else. They can use it to steal your account. */
    emailSuggestion: string;
    /** Embed your game */
    embedGame: string;
    /** Embed HTML */
    embedHtml: string;
    /** Embed in your website */
    embedInYourWebsite: string;
    /** Paste a game URL or a study chapter URL to embed it. */
    embedsAvailable: string;
    /** Leave empty to name the tournament after a notable Xiangqi player. */
    emptyTournamentName: string;
    /** Enable */
    enable: string;
    /** Enable blind mode */
    enableBlindMode: string;
    /** Enable Kid mode */
    enableKidMode: string;
    /** Encyclopedia */
    encyclopedia: string;
    /** Endgame */
    endgame: string;
    /** Endgame positions */
    endgamePositions: string;
    /** %s analysis */
    engineAnalysisName: I18nFormat;
    /** %s is calculating… */
    engineCalculating: I18nFormat;
    /** Candidate moves */
    engineCandidateMoves: string;
    /** Downloading engine: %1$s (%2$s / %3$s MB) */
    engineDownloadProgress: I18nFormat;
    /** Downloading engine: %s MB */
    engineDownloadSize: I18nFormat;
    /** Error loading engine */
    engineFailed: string;
    /** Could not load the engine. Retry to continue. */
    engineLoadingFailed: string;
    /** Move notation could not be loaded. Restart analysis to retry. */
    engineMoveLabelsFailed: string;
    /** %1$s of %2$s nodes */
    engineNodeProgress: I18nFormat;
    /** %s · on your device */
    engineOnDevice: I18nFormat;
    /** %s evaluation from Red’s perspective */
    engineRedEvaluation: I18nFormat;
    /** Refreshing cached %s evaluation… */
    engineRefreshing: I18nFormat;
    /** Search complete */
    engineSearchComplete: string;
    /** %1$s · %2$s nodes */
    engineSearchStatus: I18nFormat;
    /** %s settings */
    engineSettingsName: I18nFormat;
    /** Special move rights */
    enPassant: string;
    /** Enter a coordinate, WXF, or Chinese move */
    enterXiangqiMove: string;
    /** This email address is invalid */
    'error.email': string;
    /** This email address is not acceptable. Please double-check it, and try again. */
    'error.email_acceptable': string;
    /** This is already your email address */
    'error.email_different': string;
    /** Email address invalid or already taken */
    'error.email_unique': string;
    /** Must be at most %s */
    'error.max': I18nFormat;
    /** Must be at most %s characters long */
    'error.maxLength': I18nFormat;
    /** Must be at least %s */
    'error.min': I18nFormat;
    /** Must be at least %s characters long */
    'error.minLength': I18nFormat;
    /** Please don't use your username as your password. */
    'error.namePassword': string;
    /** Please provide at least one link to a game for review. */
    'error.provideOneCheatedGameLink': string;
    /** This field is required */
    'error.required': string;
    /** Invalid value */
    'error.unknown': string;
    /** This password is extremely common and too easy to guess. */
    'error.weakPassword': string;
    /** Estimated Elo */
    estimatedElo: string;
    /** Completed games from the normal starting position between registered humans count towards Estimated Elo at any time control. Games with assistance or accepted takebacks do not count. */
    estimatedEloEligibility: string;
    /** Human results across all time controls estimate your strength relative to players of this variant on LiXiangQi. Early estimates can change substantially. */
    estimatedEloInfo: string;
    /** Estimated start time */
    estimatedStart: string;
    /** Evaluating your move ... */
    evaluatingYourMove: string;
    /** Evaluation */
    evaluation: string;
    /** Playing now */
    eventInProgress: string;
    /** Everybody gets all features for free */
    everybodyGetsAllFeaturesForFree: string;
    /** Expand variations */
    expandVariations: string;
    /** Export games */
    exportGames: string;
    /** Unable to complete sign-in */
    externalLoginFailed: string;
    /** Please start again. The request may have expired, the account may be closed, or this provider account may already belong to another LiXiangQi user. */
    externalLoginFailedHelp: string;
    /** Your public name on LiXiangQi. No password needed. */
    externalSignupHelp: string;
    /** Failed to save %s preference */
    failedToSaveAppearancePreference: I18nFormat;
    /** Fast */
    fast: string;
    /** Favourite opponents */
    favoriteOpponents: string;
    /** Fifty moves without progress */
    fiftyMovesWithoutProgress: string;
    /** Filter games */
    filterGames: string;
    /** Find a better move for black */
    findBetterMoveForBlack: string;
    /** Find a better move for Red */
    findBetterMoveForRed: string;
    /** Find a better move for Red */
    findBetterMoveForWhite: string;
    /** Finish creating your account */
    finishCreatingAccount: string;
    /** Finished */
    finished: string;
    /** First */
    first: string;
    /** First position */
    firstPosition: string;
    /** Flair */
    flair: string;
    /** Flip board */
    flipBoard: string;
    /** Focus chat */
    focusChat: string;
    /** Press m to enter a move */
    focusMoveInput: string;
    /** Follow */
    follow: string;
    /** Following */
    following: string;
    /** Follow %s */
    followX: I18nFormat;
    /** Call draw */
    forceDraw: string;
    /** Claim victory */
    forceResignation: string;
    /** Convert to variation */
    forceVariation: string;
    /** Forgot password? */
    forgotPassword: string;
    /** Forum */
    forum: string;
    /** Friends */
    friends: string;
    /** Game aborted */
    gameAborted: string;
    /** Game as GIF */
    gameAsGIF: string;
    /** Game history */
    gameHistory: string;
    /** You have a game in progress with %s. */
    gameInProgress: I18nFormat;
    /** Game mode */
    gameMode: string;
    /** Game Over */
    gameOver: string;
    /** Games */
    games: string;
    /** Game setup */
    gameSetup: string;
    /** Games played */
    gamesPlayed: string;
    /** Game style */
    gameStyle: string;
    /** Game vs %1$s */
    gameVsX: I18nFormat;
    /** Get a hint */
    getAHint: string;
    /** Give %s seconds */
    giveNbSeconds: I18nPlural;
    /** Glicko-2 rating */
    glicko2Rating: string;
    /** Go deeper */
    goDeeper: string;
    /** To that effect, we must ensure that all players follow good practice. */
    goodPractice: string;
    /** Graph */
    graph: string;
    /** Graphical Symbols */
    graphicalSymbols: string;
    /** Green */
    green: string;
    /** Hang on! */
    hangOn: string;
    /** Help: */
    help: string;
    /** Hide best move */
    hideBestMove: string;
    /** Higher rank beats an adjacent rank: +5 / −5 */
    higherRankWin: string;
    /** Highest Bot Level */
    highestBotBeaten: string;
    /** Historical variants */
    historicalVariants: string;
    /** All */
    historyAll: string;
    /** Graph date range */
    historyDateRange: string;
    /** 1M */
    historyOneMonth: string;
    /** 1Y */
    historyOneYear: string;
    /** 6M */
    historySixMonths: string;
    /** 3M */
    historyThreeMonths: string;
    /** YTD */
    historyYearToDate: string;
    /** Host */
    host: string;
    /** Host a new simul */
    hostANewSimul: string;
    /** Host colour: %s */
    hostColorX: I18nFormat;
    /** How to avoid this? */
    howToAvoidThis: string;
    /** Hue */
    hue: string;
    /** Human */
    human: string;
    /** Human games */
    humanGames: string;
    /** Identity confirmed. You can continue without entering your password for five minutes. */
    identityConfirmed: string;
    /** If none, leave empty */
    ifNoneLeaveEmpty: string;
    /** If rating is ± %s */
    ifRatingIsPlusMinusX: I18nFormat;
    /** If registered */
    ifRegistered: string;
    /** If you do not get the email within 5 minutes: */
    ifYouDoNotGetTheEmail: string;
    /** If you don't see the email, check other places it might be, like your junk, spam, social, or other folders. */
    ifYouDoNotSeeTheEmailCheckOtherPlaces: string;
    /** Important */
    important: string;
    /** Imported by %s */
    importedByX: I18nFormat;
    /** Import game */
    importGame: string;
    /** This PGN can be accessed by the public. To import a game privately, use a study. */
    importGameDataPrivacyWarning: string;
    /** Paste a game PGN to get a browsable replay, computer analysis, game chat, and a shareable link. */
    importGameExplanation: string;
    /** Import PGN */
    importPgn: string;
    /** Inaccuracy */
    inaccuracy: string;
    /** Anything even slightly inappropriate could get your account closed. */
    inappropriateNameWarning: string;
    /** Inbox */
    inbox: string;
    /** Incorrect password */
    incorrectPassword: string;
    /** Increment */
    increment: string;
    /** Increment in seconds */
    incrementInSeconds: string;
    /** Infinite analysis */
    infiniteAnalysis: string;
    /** In kid mode, the Lixiangqi logo gets a %s icon, so you know your kids are safe. */
    inKidModeTheLichessLogoGetsIconX: I18nFormat;
    /** Inline notation */
    inlineNotation: string;
    /** in local browser */
    inLocalBrowser: string;
    /** Inside the board */
    insideTheBoard: string;
    /** Instructions */
    instructions: string;
    /** Insufficient material */
    insufficientMaterial: string;
    /** in the FAQ */
    inTheFAQ: string;
    /** Invalid authentication code */
    invalidAuthenticationCode: string;
    /** Invalid FEN */
    invalidFen: string;
    /** Invalid PGN */
    invalidPgn: string;
    /** Invalid username or password */
    invalidUsernameOrPassword: string;
    /** invited you to "%1$s". */
    invitedYouToX: I18nFormat;
    /** In your own local timezone */
    inYourLocalTimezone: string;
    /** Private */
    isPrivate: string;
    /** It's your turn! */
    itsYourTurn: string;
    /** Janggi */
    janggi: string;
    /** Cho (blue) */
    janggiCho: string;
    /** Cho (blue) to play */
    janggiChoPlays: string;
    /** Korean chess. Blue moves first on a riverless board, and both armies can follow the diagonal lines in the palaces. */
    janggiDescription: string;
    /** Checkmate wins. To pass, select your general twice. When the generals face each other, break the line or accept bikjang by passing. Two consecutive passes also end the game. Tournament points decide these endings, with 1½ extra points for Han. */
    janggiEnding: string;
    /** Choose your starting formation */
    janggiFormation: string;
    /** Han (red) */
    janggiHan: string;
    /** Blue traditional */
    janggiHanja: string;
    /** Han (red) to play */
    janggiHanPlays: string;
    /** Soldiers can move forward or sideways. Elephants cross the whole board and can be blocked at either step. A cannon must jump exactly one piece to move or capture. It cannot jump or capture another cannon. */
    janggiMovement: string;
    /** Game decided by Janggi material points. */
    janggiPoints: string;
    /** Each player can exchange the horse and elephant on either flank before play. Han (red) sets up first. Cho (blue) makes the first move. */
    janggiSetup: string;
    /** Could not save the formation. Reload the game and try again. */
    janggiSetupFailed: string;
    /** Exchange the left horse and elephant */
    janggiSwapLeft: string;
    /** Exchange the right horse and elephant */
    janggiSwapRight: string;
    /** Blue graphical symbols */
    janggiSymbols: string;
    /** Janggi (장기) */
    janggiTitle: string;
    /** Your opponent is choosing a starting formation. */
    janggiWaiting: string;
    /** You play the blue pieces (Cho) */
    janggiYouPlayCho: string;
    /** You play the red pieces (Han) */
    janggiYouPlayHan: string;
    /** Jieqi */
    jieqi: string;
    /** Advisor */
    jieqiAdvisor: string;
    /** Jieqi Analysis Board */
    jieqiAnalysisBoard: string;
    /** Expected value over the remaining hidden pieces */
    jieqiAnalysisEstimate: string;
    /** A candidate move, not a predicted reveal. Select it to explore a possible outcome. */
    jieqiCandidateMoveHelp: string;
    /** Cannon */
    jieqiCannon: string;
    /** Captures and hidden information */
    jieqiCapturesHeading: string;
    /** Capture by moving onto an enemy piece’s square. A piece captured while concealed stays hidden from both players and spectators during play. After the game, review shows its identity with a faded appearance. Keep track of revealed pieces and captures to reason about what remains hidden. */
    jieqiCapturesText: string;
    /** Chariot */
    jieqiChariot: string;
    /** Elephant */
    jieqiElephant: string;
    /** Evaluations use visible pieces and the remaining hidden-piece inventory without predicting future reveals. */
    jieqiEngineHelp: string;
    /** Horse */
    jieqiHorse: string;
    /** Jieqi leaderboard */
    jieqiLeaderboard: string;
    /** Learn how to play */
    jieqiLearnToPlay: string;
    /** Revealed pieces */
    jieqiMovementHeading: string;
    /** Revealed advisors move one diagonal step anywhere on the board, without the palace restriction. Revealed elephants move two diagonal steps and may cross the river, but their midpoint must be empty. Other revealed pieces follow their usual Xiangqi movement rules. Generals remain in their palaces, and you may not leave your general in check or leave the two generals facing each other along an open file. */
    jieqiMovementText: string;
    /** Jieqi / Reveal Chess */
    jieqiPickerLabel: string;
    /** Jieqi has its own ranks, from 揭1-1 to 揭9-4. The first number identifies the rating group; the second identifies progress within that group. */
    jieqiRankExplanation: string;
    /** Start at 0 points. Players in the same rating group gain or lose 10 points. Against an adjacent group, the lower group gains 15 for a win and loses 5 for a loss. Draws change no points. Scores cannot fall below −30. */
    jieqiRatingExplanation: string;
    /** Move, then reveal */
    jieqiRevealHeading: string;
    /** On its first move, a concealed piece moves like the Xiangqi piece that normally starts on its square. After the move, it turns face up and uses its true movement rules for the rest of the game. You cannot turn over a piece without moving it. Red moves first, and the players take turns. */
    jieqiRevealText: string;
    /** The starting position */
    jieqiSetupHeading: string;
    /** Jieqi uses the Xiangqi board and armies. The generals start face up in their usual positions. Each side’s other 15 pieces are shuffled and placed face down on the remaining starting squares. Neither player knows the identities of the pieces on the board. */
    jieqiSetupText: string;
    /** Soldier */
    jieqiSoldier: string;
    /** 10 minutes · 60 seconds per move · first 3 moves: 30 seconds */
    jieqiTimeControl: string;
    /** Jieqi / Reveal Chess (揭棋) */
    jieqiTitle: string;
    /** Winning and playing here */
    jieqiWinningHeading: string;
    /** Win by checkmating your opponent or leaving them with no legal move. Resignation and running out of time also lose the game. Rated Jieqi has its own ranks. Quick pairing gives each player 10 minutes, with a 60-second move limit and a 30-second limit for each of the first three moves. You can also play against the computer, challenge a friend, or create a custom game. */
    jieqiWinningText: string;
    /** Join */
    join: string;
    /** Joined %s */
    joinedX: I18nFormat;
    /** Join the game */
    joinTheGame: string;
    /** Join the %1$s, to post in this forum */
    joinTheTeamXToPost: I18nFormat;
    /** Animal calls on selection */
    jungleAnimalCalls: string;
    /** Animal sounds */
    jungleAnimalSounds: string;
    /** Bamboo Creek */
    jungleBamboo: string;
    /** Chinese characters */
    jungleCharacters: string;
    /** Jungle Chess */
    jungleChess: string;
    /** Show board coordinates (a–g, 1–9) */
    jungleCoordinates: string;
    /** Artwork and sound credits */
    jungleCredits: string;
    /** Enemy den occupied */
    jungleDenWin: string;
    /** Lead your animals across two rivers and into the opposing den. */
    jungleDescription: string;
    /** Animal emblems */
    jungleEmblems: string;
    /** Win by entering the enemy den, taking the last enemy animal, or leaving your opponent without a legal move. Three occurrences of the same position with the same side to move, or 100 consecutive plies without a capture, draw the game. */
    jungleEnding: string;
    /** Hide */
    jungleHidePlayGuide: string;
    /** Hong Kong */
    jungleHongKong: string;
    /** Move one square horizontally or vertically. An animal may take an equal or weaker enemy. On land the rat can take the elephant and the elephant cannot take the rat. An animal in an enemy trap loses its rank until it leaves. Any defender can take it. Leave your own den empty. */
    jungleMovement: string;
    /** Objective: */
    jungleObjectiveLabel: string;
    /** Get any of your pieces into your opponent’s den. */
    jungleObjectiveText: string;
    /** Piece ranks */
    junglePieceRanks: string;
    /** Play Guide & Settings */
    junglePlayGuide: string;
    /** Animal portraits */
    junglePortraits: string;
    /** Draw after 100 plies without a capture */
    jungleQuietDraw: string;
    /** Only rats can swim. Rats can capture each other in water, but captures cannot cross a riverbank. Lions and tigers can leap a river in a straight line if no rat of either side blocks the route. */
    jungleRiver: string;
    /** Higher-ranked animals capture or block lower ranks (e.g., Wolf eats Cat, not vice versa). */
    jungleRuleRanks: string;
    /** Ranks: */
    jungleRuleRanksLead: string;
    /** Rat can block or capture Elephant. */
    jungleRuleRatElephant: string;
    /** Rat vs. Elephant: */
    jungleRuleRatElephantLead: string;
    /** Rat cannot capture Elephant when jumping from water to land. */
    jungleRuleRatWater: string;
    /** Water limit: */
    jungleRuleRatWaterLead: string;
    /** Lion and Tiger can jump across a river horizontally or vertically and capture on landing, unless a Rat in the water blocks their path. */
    jungleRuleRiverJump: string;
    /** River jump: */
    jungleRuleRiverJumpLead: string;
    /** Animals in traps have rank 0 and can be captured by any piece. */
    jungleRuleTraps: string;
    /** Traps: */
    jungleRuleTrapsLead: string;
    /** Each side starts with eight animals. From strongest to weakest they are elephant, lion, tiger, leopard, wolf, dog, cat and rat. Red moves first. */
    jungleSetup: string;
    /** Show Play Guide & Settings */
    jungleShowPlayGuide: string;
    /** 8 strongest → 1 */
    jungleStrongestToWeakest: string;
    /** Theme */
    jungleThemePresets: string;
    /** Jungle Chess (斗兽棋) */
    jungleTitle: string;
    /** Traditional */
    jungleTraditional: string;
    /** Add another sign-in method before unlinking this account. */
    keepOneLoginMethod: string;
    /** Keyboard shortcuts */
    keyboardShortcuts: string;
    /** Cycle selected variation */
    keyCycleSelectedVariation: string;
    /** enter/exit variation */
    keyEnterOrExitVariation: string;
    /** go to start/end */
    keyGoToStartOrEnd: string;
    /** move backward/forward */
    keyMoveBackwardOrForward: string;
    /** Next branch */
    keyNextBranch: string;
    /** Previous branch */
    keyPreviousBranch: string;
    /** show/hide comments */
    keyShowOrHideComments: string;
    /** Kid mode */
    kidMode: string;
    /** This is about safety. In kid mode, all site communications are disabled. Enable this for your children and school students, to protect them from other internet users. */
    kidModeExplanation: string;
    /** Kid mode is enabled. */
    kidModeIsEnabled: string;
    /** King in the centre */
    kingInTheCenter: string;
    /** Language */
    language: string;
    /** Last */
    last: string;
    /** Last position */
    lastPosition: string;
    /** Last post */
    lastPost: string;
    /** Active %s */
    lastSeenActive: I18nFormat;
    /** Latest forum posts */
    latestForumPosts: string;
    /** Leaderboard */
    leaderboard: string;
    /** Learn from this mistake */
    learnFromThisMistake: string;
    /** Learn from your mistakes */
    learnFromYourMistakes: string;
    /** Learn */
    learnMenu: string;
    /** Learn More */
    learnMoreRanks: string;
    /** Learn this variant */
    learnThisVariant: string;
    /** Let other players challenge you */
    letOtherPlayersChallengeYou: string;
    /** Let other players follow you */
    letOtherPlayersFollowYou: string;
    /** Let other players invite you to study */
    letOtherPlayersInviteYouToStudy: string;
    /** Let other players message you */
    letOtherPlayersMessageYou: string;
    /** Level */
    level: string;
    /** Ranked games played on Lixiangqi */
    lichessDbExplanation: string;
    /** Lichess Swag Store */
    lichessMerchandise: string;
    /** Merchandise from Lichess */
    lichessMerchandiseDescription: string;
    /** Lixiangqi is a charity and entirely free/libre open source software. We depend on user donations to support our operating costs, development, and content. Without our generous community, we would not be able to keep the site running. Thank you for joining us! */
    lichessPatronInfo: string;
    /** Lixiangqi tournaments */
    lichessTournaments: string;
    /** Lifetime score */
    lifetimeScore: string;
    /** Light */
    light: string;
    /** Like */
    like: string;
    /** Liked */
    liked: string;
    /** That account is not linked to your LiXiangQi account. Try again using an account already linked here. */
    linkedAccountRequired: string;
    /** Link account */
    linkProvider: string;
    /** Link %1$s to your LiXiangQi account %2$s? Your games and ratings stay the same. */
    linkProviderToAccount: I18nFormat;
    /** List */
    list: string;
    /** List players you have blocked */
    listBlockedPlayers: string;
    /** Live */
    livePlay: string;
    /** Live ranked games */
    liveRatedGames: string;
    /** Loading… */
    loading: string;
    /** Loading engine... */
    loadingEngine: string;
    /** Load position */
    loadPosition: string;
    /** Lobby */
    lobby: string;
    /** Location */
    location: string;
    /** Log in by email */
    logInByEmail: string;
    /** Sign-in methods */
    loginMethods: string;
    /** Choose how you sign in to LiXiangQi. Linked accounts use the same username, games and ratings. */
    loginMethodsHelp: string;
    /** Sign in to chat */
    loginToChat: string;
    /** Login to see your ranking */
    loginToSeeYourRanking: string;
    /** Sign out */
    logOut: string;
    /** Losing */
    losing: string;
    /** Losses */
    losses: string;
    /** Loss or 50 moves by prior mistake */
    lossOr50MovesByPriorMistake: string;
    /** Loss prevented by 50-move rule */
    lossSavedBy50MoveRule: string;
    /** You lost rating points to someone who violated the Lixiangqi TOS */
    lostAgainstTOSViolator: string;
    /** You lost Xiangqi rank points to someone who violated the Lixiangqi TOS */
    lostRankPointsToTOSViolator: string;
    /** Lower rank beats an adjacent rank: +15 / −15 */
    lowerRankWin: string;
    /** For safekeeping and sharing, consider making a study. */
    makeAStudy: string;
    /** Make main line */
    makeMainLine: string;
    /** Make the tournament private, and restrict access with a password */
    makePrivateTournament: string;
    /** Make sure to read %1$s */
    makeSureToRead: I18nFormat;
    /** Your account is managed. Ask your teacher before changing login methods. */
    managedLoginMethods: string;
    /** Manchu+ */
    manchu: string;
    /** Manchu+ analysis board */
    manchuAnalysisBoard: string;
    /** Manchu+ leaderboard */
    manchuLeaderboard: string;
    /** How to play Manchu+ */
    manchuLearnToPlay: string;
    /** The Banner combines a chariot, a cannon, and a horse: it slides along open ranks or files, captures over exactly one intervening piece, or makes a horse move when its leg is clear. It uses one of these moves per turn. All other pieces follow Xiangqi movement rules, including the river, palaces, and flying generals. */
    manchuMovementText: string;
    /** Manchu+ has its own ranks, from 旗1-1 to 旗9-4, using the same thresholds and rating calculations as Jieqi. Rated quick pairing gives each player 10 minutes, with a 60-second move limit and a 30-second limit for each of the first three moves. */
    manchuRankExplanation: string;
    /** Manchu+ uses the balanced setup played on PyChess. Red has the usual Xiangqi army. Black has no horses or cannons, and its chariot on a10 is replaced by a Banner (旗). Black keeps its other chariot on i10, both advisors, both elephants, five soldiers, and its general. */
    manchuSetupText: string;
    /** One powerful Banner piece leads an asymmetric army against a full Xiangqi force. */
    manchuShortDescription: string;
    /** Manchu+ (满洲棋) */
    manchuTitle: string;
    /** Checkmate and stalemate both win. Three repetitions draw unless exactly one side gives perpetual check, in which case that side loses. Fifty moves by each player without a capture also draw. Manchu+ does not use Tiantian chasing adjudication. */
    manchuWinningText: string;
    /** %s is available for formatting. */
    markdownIsAvailable: I18nFormat;
    /** OTB games of %1$s+ WXF-rated players from %2$s to %3$s */
    masterDbExplanation: I18nFormat;
    /** Matching opponent */
    matchingOpponent: string;
    /** Mate in %s half-moves */
    mateInXHalfMoves: I18nPlural;
    /** Max depth reached! */
    maxDepthReached: string;
    /** Maximum: %s characters. */
    maximumNbCharacters: I18nPlural;
    /** Maximum weekly rating */
    maximumWeeklyRating: string;
    /** Maximum rating of %s */
    maxRatingX: I18nFormat;
    /** Maybe include more games from the preferences menu? */
    maybeIncludeMoreGamesFromThePreferencesMenu: string;
    /** Blocked. Remove this file to continue. */
    mediaBlocked: string;
    /** Take photo */
    mediaCamera: string;
    /** Checking… */
    mediaChecking: string;
    /** Before you upload, LiXiangQi checks files for safety. Photos are sent to OpenAI for moderation. Only approved attachments can be sent. */
    mediaDisclosure: string;
    /** Download file */
    mediaDownload: string;
    /** Files */
    mediaFiles: string;
    /** File too large. Photos can be up to %1$s and other files up to %2$s. */
    mediaInboxSizeLimits: I18nFormat;
    /** Attachment limit reached */
    mediaLimit: string;
    /** View attachment */
    mediaOpen: string;
    /** Photos */
    mediaPhotos: string;
    /** Upload limit reached. Try again later. */
    mediaRateLimited: string;
    /** Ready to send */
    mediaReady: string;
    /** Remove attachment */
    mediaRemove: string;
    /** Report and block */
    mediaReportBlock: string;
    /** This image is too large to process. Resize it or send a single frame. */
    mediaResize: string;
    /** Check unavailable. Try again. */
    mediaRetry: string;
    /** Try again */
    mediaRetryAction: string;
    /** Request review */
    mediaReview: string;
    /** This conversation allows text only. */
    mediaTextOnly: string;
    /** File too large. Choose a file of %s or less. */
    mediaTooLarge: I18nFormat;
    /** Attachments are unavailable here. */
    mediaUnavailable: string;
    /** Remove the blocked link and try sending again. */
    mediaUnsafeLink: string;
    /** Your submission wasn’t sent. Check the draft and try again. */
    mediaUnsent: string;
    /** This file could not be read. For a photo, try saving it as JPEG or PNG. */
    mediaUnsupported: string;
    /** Uploading… */
    mediaUploading: string;
    /** Upload rejected as too large. Choose a smaller file. */
    mediaUploadRejectedSize: string;
    /** Member since */
    memberSince: string;
    /** Memory */
    memory: string;
    /** Higher values may improve performance */
    memoryDescription: string;
    /** mentioned you in "%1$s". */
    mentionedYouInX: I18nFormat;
    /** Menu */
    menu: string;
    /** Message */
    message: string;
    /** Middlegame */
    middlegame: string;
    /** Minimum rated games */
    minimumRatedGames: string;
    /** Minimum rating */
    minimumRating: string;
    /** Mini Xiangqi */
    miniXiangqi: string;
    /** Mini Xiangqi analysis board */
    miniXiangqiAnalysisBoard: string;
    /** Mini Xiangqi leaderboard */
    miniXiangqiLeaderboard: string;
    /** How to play Mini Xiangqi */
    miniXiangqiLearnToPlay: string;
    /** Chariots, horses, and cannons move and capture as in Xiangqi. Generals stay inside their 3 × 3 palaces and cannot face one another along an open file. Soldiers move one point forward or sideways from the start, and never move backward or promote. */
    miniXiangqiMovementText: string;
    /** Mini Xiangqi has its own ranks, from 迷1-1 to 迷9-4. It uses the same thresholds and rating calculations as Jieqi. Rated quick pairing gives each player 10 minutes, with a 60-second move limit and a 30-second limit for each of the first three moves. */
    miniXiangqiRankExplanation: string;
    /** Mini Xiangqi is played on seven files and seven ranks, with no river. Each side has a general, two chariots, two horses, two cannons, and five soldiers. There are no advisors or elephants. */
    miniXiangqiSetupText: string;
    /** Mini Xiangqi (迷你象棋) */
    miniXiangqiTitle: string;
    /** Checkmate and stalemate both win. Three repetitions draw unless exactly one side gives perpetual check, in which case that side loses. Fifty moves by each player without a capture also draw. */
    miniXiangqiWinningText: string;
    /** Minimum rating of %s */
    minRatingX: I18nFormat;
    /** Minutes per side */
    minutesPerSide: string;
    /** %s min */
    minutesShort: I18nFormat;
    /** Mistake */
    mistake: string;
    /** Mixed games */
    mixedGames: string;
    /** Mobile */
    mobile: string;
    /** Mobile App */
    mobileApp: string;
    /** Mode */
    mode: string;
    /** More */
    more: string;
    /** ≥ %1$s rated %2$s games */
    moreThanNbPerfRatedGames: I18nPlural;
    /** ≥ %s rated games */
    moreThanNbRatedGames: I18nPlural;
    /** More Variants */
    moreVariants: string;
    /** Mouse tricks */
    mouseTricks: string;
    /** Move */
    move: string;
    /** Move annotations */
    moveAnnotations: string;
    /** Move list navigation */
    moveListNavigation: string;
    /** moves */
    moves: string;
    /** Moves played */
    movesPlayed: string;
    /** Limit */
    moveTimeLimit: string;
    /** %1$ss for first %2$s moves, then %3$ss per move */
    moveTimeLimitDescription: I18nFormat;
    /** First %2$s: %1$ss · then %3$ss/move */
    moveTimeLimitShort: I18nFormat;
    /** Move times */
    moveTimes: string;
    /** Multiple lines */
    multipleLines: string;
    /** Set number of evaluation lines and move arrows on the board */
    multipleLinesDescription: string;
    /** Must be in team %s */
    mustBeInTeam: I18nFormat;
    /** My performance against %s */
    myPerformanceAgainst: I18nFormat;
    /** Name */
    name: string;
    /** Navigate the move tree */
    navigateMoveTree: string;
    /** Anonymous (%s) */
    nbAnonymous: I18nPlural;
    /** %s blunders */
    nbBlunders: I18nPlural;
    /** %s bookmarks */
    nbBookmarks: I18nPlural;
    /** %s days */
    nbDays: I18nPlural;
    /** %s draws */
    nbDraws: I18nPlural;
    /** %s followers */
    nbFollowers: I18nPlural;
    /** %s following */
    nbFollowing: I18nPlural;
    /** %s forum posts */
    nbForumPosts: I18nPlural;
    /** %s friends online */
    nbFriendsOnline: I18nPlural;
    /** %s games */
    nbGames: I18nPlural;
    /** %s games in play */
    nbGamesInPlay: I18nPlural;
    /** %s games played all-time */
    nbGamesPlayedAllTime: I18nPlural;
    /** %s games played today */
    nbGamesPlayedToday: I18nPlural;
    /** %s games with you */
    nbGamesWithYou: I18nPlural;
    /** %s hours */
    nbHours: I18nPlural;
    /** %s imported games */
    nbImportedGames: I18nPlural;
    /** %s inaccuracies */
    nbInaccuracies: I18nPlural;
    /** %s losses */
    nbLosses: I18nPlural;
    /** %s minutes */
    nbMinutes: I18nPlural;
    /** %s mistakes */
    nbMistakes: I18nPlural;
    /** %1$s %2$s players this week. */
    nbPerfTypePlayersThisWeek: I18nPlural;
    /** %s players */
    nbPlayers: I18nPlural;
    /** %s players online */
    nbPlayersOnline: I18nPlural;
    /** %s playing */
    nbPlaying: I18nPlural;
    /** %s puzzles */
    nbPuzzles: I18nPlural;
    /** %s ranked games */
    nbRanked: I18nPlural;
    /** %s rated */
    nbRated: I18nPlural;
    /** %s registered users */
    nbRegisteredUsers: I18nPlural;
    /** %s seconds */
    nbSeconds: I18nPlural;
    /** %s seconds to play the first move */
    nbSecondsToPlayTheFirstMove: I18nPlural;
    /** %s simuls */
    nbSimuls: I18nPlural;
    /** %s studies */
    nbStudies: I18nPlural;
    /** %s tournament points */
    nbTournamentPoints: I18nPlural;
    /** %s wins */
    nbWins: I18nPlural;
    /** You need to play %s more rated games */
    needNbMoreGames: I18nPlural;
    /** You need to play %1$s more %2$s rated games */
    needNbMorePerfGames: I18nPlural;
    /** Network lag between you and Lixiangqi */
    networkLagBetweenYouAndLichess: string;
    /** Never */
    never: string;
    /** Never type your Lixiangqi password on another site! */
    neverTypeYourPassword: string;
    /** New */
    newFeature: string;
    /** New opponent */
    newOpponent: string;
    /** New password */
    newPassword: string;
    /** New password (again) */
    newPasswordAgain: string;
    /** The new passwords don't match */
    newPasswordsDontMatch: string;
    /** Password strength */
    newPasswordStrength: string;
    /** New tournament */
    newTournament: string;
    /** Next */
    next: string;
    /** Next move */
    nextMove: string;
    /** No */
    no: string;
    /** No challenges. */
    noChallenges: string;
    /** No chat */
    noChat: string;
    /** No conditional premoves */
    noConditionalPremoves: string;
    /** You cannot draw before 30 moves are played in a Swiss tournament. */
    noDrawBeforeSwissLimit: string;
    /** No games found */
    noGameFound: string;
    /** No games played yet */
    noGamesPlayed: string;
    /** No mistakes found for black */
    noMistakesFoundForBlack: string;
    /** No mistakes found for Red */
    noMistakesFoundForRed: string;
    /** No mistakes found for Red */
    noMistakesFoundForWhite: string;
    /** None */
    none: string;
    /** Offline */
    noNetwork: string;
    /** No note yet */
    noNoteYet: string;
    /** No restriction */
    noRestriction: string;
    /** Normal */
    normal: string;
    /** No tournaments are scheduled. */
    noScheduledTournaments: string;
    /** This simultaneous exhibition does not exist. */
    noSimulExplanation: string;
    /** Simul not found */
    noSimulFound: string;
    /** Not a checkmate */
    notACheckmate: string;
    /** Notes */
    notes: string;
    /** Nothing to see here at the moment. */
    nothingToSeeHere: string;
    /** Notifications */
    notifications: string;
    /** Notifications: %1$s */
    notificationsX: I18nFormat;
    /** %s Blunders */
    numberBlunders: I18nPlural;
    /** %s Inaccuracies */
    numberInaccuracies: I18nPlural;
    /** %s Mistakes */
    numberMistakes: I18nPlural;
    /** Offer draw */
    offerDraw: string;
    /** offline */
    offline: string;
    /** OK */
    ok: string;
    /** One day */
    oneDay: string;
    /** One URL per line. */
    oneUrlPerLine: string;
    /** online */
    online: string;
    /** Online bots */
    onlineBots: string;
    /** Online players */
    onlinePlayers: string;
    /** Only existing conversations */
    onlyExistingConversations: string;
    /** Only friends */
    onlyFriends: string;
    /** Only members of team */
    onlyMembersOfTeam: string;
    /** Only team leaders */
    onlyTeamLeaders: string;
    /** Only team members */
    onlyTeamMembers: string;
    /** On slow games */
    onSlowGames: string;
    /** Opacity */
    opacity: string;
    /** Open games available */
    openGamesAvailable: string;
    /** Opening */
    opening: string;
    /** Opening/endgame explorer */
    openingEndgameExplorer: string;
    /** Opening explorer */
    openingExplorer: string;
    /** Opening explorer & tablebase */
    openingExplorerAndTablebase: string;
    /** Openings */
    openings: string;
    /** Open tournaments */
    openTournaments: string;
    /** Opponent */
    opponent: string;
    /** Your opponent left the game. You can claim victory, call the game a draw, or wait. */
    opponentLeftChoices: string;
    /** Your opponent left the game. You can claim victory in %s seconds. */
    opponentLeftCounter: I18nPlural;
    /** Or let your opponent scan this QR code */
    orLetYourOpponentScanQrCode: string;
    /** Or */
    orSeparator: string;
    /** Or upload a PGN file */
    orUploadPgnFile: string;
    /** Other */
    other: string;
    /** Other Chess Ratings (Optional) */
    otherChessRatings: string;
    /** other players */
    otherPlayers: string;
    /** Other sign-in options */
    otherSignInOptions: string;
    /** Other Time Controls */
    otherTimeControls: string;
    /** Other Variants */
    otherVariants: string;
    /** Play against bots, challenge other players, or explore a position on the analysis board. These variants generally have their own appearance options and do not support rated pools, tournaments, or site-wide themes. Your Estimated Elo reflects how you fare against other people in each variant across all time controls. It's an unofficial LiXiangQi estimate, just for fun. Don't take it too seriously! */
    otherVariantsIntro: string;
    /** Other variants do not have officially rated pools and have some feature limitations. Estimated Elo is a LiXiangQi-specific calculation that combines human performance across multiple time controls. It is not an officially recognized Elo rating method. This leaderboard is just for fun. Don't take it too seriously! */
    otherVariantsLeaderboardInfo: string;
    /** Our tips for organising events */
    ourEventTips: string;
    /** Outside the board */
    outsideTheBoard: string;
    /** Pass rate */
    passRate: string;
    /** Pass */
    passTurn: string;
    /** Password */
    password: string;
    /** Not set */
    passwordNotSet: string;
    /** Password reset */
    passwordReset: string;
    /** Password set */
    passwordSet: string;
    /** Do not set a password suggested by someone else. They can use it to steal your account. */
    passwordSuggestion: string;
    /** Paste the FEN text here */
    pasteTheFenStringHere: string;
    /** Paste the PGN text here */
    pasteThePgnStringHere: string;
    /** Pause */
    pause: string;
    /** How do soldiers capture? */
    pawnCaptures: string;
    /** Pawn move */
    pawnMove: string;
    /** Performance */
    performance: string;
    /** Rating: %s */
    perfRatingX: I18nFormat;
    /** A permanent link for anyone to challenge you with these exact settings. */
    permanentLinkForAnyoneToChallengeYou: string;
    /** Piece set */
    pieceSet: string;
    /** Pinned pieces */
    pinnedPieces: string;
    /** Place */
    place: string;
    /** Play */
    play: string;
    /** Play against computer */
    playAgainstComputer: string;
    /** Play a human */
    playAHuman: string;
    /** Play Casual Xiangqi */
    playCasualXiangqi: string;
    /** Play Xiangqi everywhere */
    playChessEverywhere: string;
    /** Play Xiangqi in style */
    playChessInStyle: string;
    /** Play best computer move */
    playComputerMove: string;
    /** Player */
    player: string;
    /** Player names */
    playerNames: string;
    /** Players */
    players: string;
    /** Play every game you start. */
    playEveryGame: string;
    /** Play first opening/endgame-explorer move */
    playFirstOpeningEndgameExplorerMove: string;
    /** Play humans */
    playHumans: string;
    /** Playing right now */
    playingRightNow: string;
    /** Play Now */
    playNow: string;
    /** Play rated Banqi */
    playRatedBanqi: string;
    /** Play a rated game to get ranked */
    playRatedGameToGetRanked: string;
    /** Play Rated Jieqi */
    playRatedJieqi: string;
    /** Play Rated Mini Xiangqi */
    playRatedMiniXiangqi: string;
    /** Play Rated Xiangqi (棋力评测) */
    playRatedXiangqi: string;
    /** play selected move */
    playSelectedMove: string;
    /** Play a variation to create conditional premoves */
    playVariationToCreateConditionalPremoves: string;
    /** Play %s */
    playX: I18nFormat;
    /** Play Xiangqi (Chinese Chess) Online for Free */
    playXiangqiOnline: string;
    /** Play xiangqi online against friends or the computer. Solve Chinese chess puzzles, study master games, and analyse positions with Pikafish. */
    playXiangqiOnlineDescription: string;
    /** We aim to provide a pleasant Xiangqi experience for everyone. */
    pleasantChessExperience: string;
    /** Please be nice in the forum. */
    pleaseBeNiceInTheForum: string;
    /** Points */
    points: string;
    /** Popular openings */
    popularOpenings: string;
    /** Paste a valid FEN to start every game from a given position. */
    positionInputHelp: I18nFormat;
    /** edited */
    postEdited: string;
    /** Posts */
    posts: string;
    /** When a potential problem is detected, we display this message. */
    potentialProblem: string;
    /** Practice */
    practice: string;
    /** Practice with computer */
    practiceWithComputer: string;
    /** Previous */
    previous: string;
    /** Previously on Lixiangqi TV */
    previouslyOnLichessTV: string;
    /** Previous move */
    previousMove: string;
    /** Ctrl or shift = red; command, alt, or meta = blue; a key from each = yellow. */
    primaryColorArrowsHowTo: string;
    /** Privacy */
    privacy: string;
    /** Privacy policy */
    privacyPolicy: string;
    /** Amounts in USD, for example $500/$250/$100/$50/$25. */
    prizePayoutAmounts: string;
    /** Only enter prizes that LiXiangQi is responsible for paying. */
    prizePayoutHelp: string;
    /** Prize payouts */
    prizePayouts: string;
    /** Proceed to %s */
    proceedToX: I18nFormat;
    /** We can process your report faster if you write in English. */
    processReportFasterInEnglish: string;
    /** Professional Rank */
    professionalRank: string;
    /** Profile */
    profile: string;
    /** Profile completion: %s */
    profileCompletion: I18nFormat;
    /** Profile picture */
    profilePicture: string;
    /** Checking your picture… */
    profilePictureChecking: string;
    /** Choose a single JPG, PNG or WebP photo up to 8 MiB. */
    profilePictureFormat: string;
    /** Optional. Choose a JPG, PNG or WebP up to 8 MiB. OpenAI screens the picture before it appears on your profile and in the inbox. */
    profilePictureHelp: string;
    /** This picture could not be approved. Choose another photo. */
    profilePictureRejected: string;
    /** Picture checks are unavailable. Try again later. */
    profilePictureUnavailable: string;
    /** Show less */
    profileShowLess: string;
    /** Promote variation */
    promoteVariation: string;
    /** Propose a takeback */
    proposeATakeback: string;
    /** Linked */
    providerLinked: string;
    /** Not linked */
    providerNotLinked: string;
    /** Xiangqi tactics trainer */
    puzzleDesc: string;
    /** Puzzles */
    puzzles: string;
    /** Quick pairing */
    quickPairing: string;
    /** Quote */
    quote: string;
    /** Race finished */
    raceFinished: string;
    /** Random */
    random: string;
    /** Randomized start position */
    randomChess960Position: string;
    /** Random side */
    randomColor: string;
    /** Randomly choose based on probability */
    randomReveal: string;
    /** Rank */
    rank: string;
    /** Ranked */
    ranked: string;
    /** About Xiangqi ranks */
    rankHelp: string;
    /** Rank is updated every %s minutes */
    rankIsUpdatedEveryNbMinutes: I18nPlural;
    /** Xiangqi ranks are categorized into three levels: */
    rankLevels: string;
    /** Each level is divided into multiple sub-levels: */
    rankSublevels: string;
    /** Rank: %s */
    rankX: I18nFormat;
    /** Rapid */
    rapid: string;
    /** Rapid games: 8 to 25 minutes */
    rapidDesc: string;
    /** Rated */
    rated: string;
    /** Games are rated and impact players ratings */
    ratedFormHelp: string;
    /** Rated ≤ %1$s in %2$s for the last week */
    ratedLessThanInPerf: I18nFormat;
    /** Rated ≥ %1$s in %2$s */
    ratedMoreThanInPerf: I18nFormat;
    /** Could not post your rated game. Please try again. */
    ratedOfferFailed: string;
    /** Rated */
    ratedTournament: string;
    /** Rated Xiangqi */
    ratedXiangqi: string;
    /** Rating */
    rating: string;
    /** Rating filter */
    ratingFilter: string;
    /** How Xiangqi ratings change */
    ratingHelp: string;
    /** Rating filters are locked because your rating is not stable. Playing rated games will increase stability. */
    ratingRangeIsDisabledBecauseYourRatingIsProvisional: string;
    /** Rating stats */
    ratingStats: string;
    /** %1$s rating over %2$s games */
    ratingXOverYGames: I18nPlural;
    /** Read about our %s. */
    readAboutOur: I18nFormat;
    /** really */
    really: string;
    /** Real name */
    realName: string;
    /** Real time */
    realTime: string;
    /** Realtime */
    realtimeReplay: string;
    /** Reason */
    reason: string;
    /** Receive notifications when mentioned in the forum */
    receiveForumNotifications: string;
    /** Recent games */
    recentGames: string;
    /** Reconnecting */
    reconnecting: string;
    /** Recovery email from Google: %s */
    recoveryEmailFromGoogle: I18nFormat;
    /** Red */
    red: string;
    /** Red is victorious */
    redIsVictorious: string;
    /** Red wins */
    redWinsGame: string;
    /** Wait 5 minutes and refresh your email inbox. */
    refreshInboxAfterFiveMinutes: string;
    /** Refund: %1$s %2$s rating points. */
    refundXpointsTimeControlY: I18nFormat;
    /** Restored: %s Xiangqi rank points. */
    refundXrankPoints: I18nFormat;
    /** You can still sign in using: */
    remainingLoginMethods: string;
    /** Rematch */
    rematch: string;
    /** Rematch offer accepted */
    rematchOfferAccepted: string;
    /** Rematch offer cancelled */
    rematchOfferCanceled: string;
    /** Rematch offer declined */
    rematchOfferDeclined: string;
    /** Rematch offer sent */
    rematchOfferSent: string;
    /** Keep me logged in */
    rememberMe: string;
    /** Removes the depth limit, and keeps your computer warm */
    removesTheDepthLimit: string;
    /** Reopen */
    reopen: string;
    /** Reopen your account */
    reopenYourAccount: string;
    /** If you closed your account, but have since changed your mind, you get a chance of getting your account back. */
    reopenYourAccountDescription: string;
    /** Replay mode */
    replayMode: string;
    /** Replies */
    replies: string;
    /** Reply */
    reply: string;
    /** Reply to this topic */
    replyToThisTopic: string;
    /** Report a user */
    reportAUser: string;
    /** Paste the link to the game(s) and explain what is wrong about this user's behaviour. Don't just say "they cheat", but tell us how you came to this conclusion. */
    reportCheatBoostHelp: string;
    /** Your report will be processed faster if written in English. */
    reportProcessedFasterInEnglish: string;
    /** Explain why this username is offensive. Don't just say "it's offensive/inappropriate," but tell us how you came to this conclusion, especially if the offense is obscure, not in English, in slang, or a historical/cultural reference. */
    reportUsernameHelp: string;
    /** Report %s to moderators */
    reportXToModerators: I18nFormat;
    /** Request a computer analysis */
    requestAComputerAnalysis: string;
    /** Required. */
    required: string;
    /** Reset */
    reset: string;
    /** Resign */
    resign: string;
    /** Resign lost games (don't let the clock run down). */
    resignLostGames: string;
    /** Resign the game */
    resignTheGame: string;
    /** Resume */
    resume: string;
    /** Resume learning */
    resumeLearning: string;
    /** Resume practice */
    resumePractice: string;
    /** %1$s vs %2$s */
    resVsX: I18nFormat;
    /** Retry */
    retry: string;
    /** Return to the LiXiangQi app to finish verification. */
    returnToMobileApp: string;
    /** Return to simul homepage */
    returnToSimulHomepage: string;
    /** Return to tournaments homepage */
    returnToTournamentsHomepage: string;
    /** Reusable challenge URL */
    reusableChallengeUrl: string;
    /** Review black's mistakes */
    reviewBlackMistakes: string;
    /** Review Red's mistakes */
    reviewRedMistakes: string;
    /** Review Red's mistakes */
    reviewWhiteMistakes: string;
    /** revoke all sessions */
    revokeAllSessions: string;
    /** Pick a very safe name for the tournament. */
    safeTournamentName: string;
    /** Same-rank win: +10 / −10 */
    sameRankWin: string;
    /** Saturation */
    saturation: string;
    /** Save */
    save: string;
    /** Save password */
    savePassword: string;
    /** Screenshot current position */
    screenshotCurrentPosition: string;
    /** Scroll over computer variations to preview them. */
    scrollOverComputerVariationsToPreviewThem: string;
    /** Search */
    search: string;
    /** Search or start new conversation */
    searchOrStartNewDiscussion: string;
    /** Search time */
    searchTime: string;
    /** Set time to evaluate fresh positions */
    searchTimeDescription: string;
    /** seconds */
    seconds: string;
    /** seconds each */
    secondsEach: string;
    /** %s seconds per move */
    secondsPerMove: I18nFormat;
    /** Security */
    security: string;
    /** See best move */
    seeBestMove: string;
    /** Select matching pieces */
    selectMatchingPieces: string;
    /** Xiangqi Ratings (Self-Reported) */
    selfReportedXiangqiRatings: string;
    /** Send */
    send: string;
    /** If you can't find your confirmation email, send an email to %s and we'll confirm your account for you. */
    sendEmailForAccountVerification: I18nFormat;
    /** We've sent you an email with a link. */
    sentEmailWithLink: string;
    /** Sessions */
    sessions: string;
    /** Set your flair */
    setFlair: string;
    /** Set the board */
    setTheBoard: string;
    /** Settings */
    settings: string;
    /** Share your Xiangqi insights data */
    shareYourInsightsData: string;
    /** Shogi */
    shogiRatings: string;
    /** Show all */
    showAll: string;
    /** View this help overlay */
    showHelpDialog: string;
    /** Show me everything */
    showMeEverything: string;
    /** Show threat */
    showThreat: string;
    /** You have received a private message from Lixiangqi. */
    showUnreadLichessMessage: string;
    /** Show variation arrows */
    showVariationArrows: string;
    /** Side */
    side: string;
    /** %s resigned */
    sideResigned: I18nFormat;
    /** Sign in */
    signIn: string;
    /** Sign in or create an account */
    signInOrCreateAccount: string;
    /** Sign in or register to track your win rate */
    signInOrRegisterToTrackWinRate: string;
    /** Already have an account? Sign in to link it */
    signInToLinkExisting: string;
    /** Sign-in to play rated games. */
    signInToPlayRatedXiangqi: string;
    /** Sign in with a password */
    signInWithPassword: string;
    /** Sign in with %s */
    signInWithProvider: I18nFormat;
    /** Register */
    signUp: string;
    /** Opt out */
    signupCountryOptOut: string;
    /** Add your country and flag to your profile, or choose “Opt out”. */
    signupCountryRequired: string;
    /** We will only send you emails about your account and never share your email. */
    signupEmailPromise: string;
    /** Register to join or host a simul */
    signUpToHostOrJoinASimul: string;
    /** Be sure to choose a username appropriate for all ages. You cannot change it later, and accounts with inappropriate usernames will be closed! */
    signupUsernameHint: string;
    /** You may add extra initial time to your clock to help you cope with the simul. */
    simulAddExtraTime: string;
    /** Add initial time to your clock for each player joining the simul. */
    simulAddExtraTimePerPlayer: string;
    /** The more players you take on, the more time you may need. */
    simulClockHint: string;
    /** Simul description */
    simulDescription: string;
    /** Anything you want to tell the participants? */
    simulDescriptionHelp: string;
    /** Feature on %s */
    simulFeatured: I18nFormat;
    /** Show your simul to everyone on %s. Disable for private simuls. */
    simulFeaturedHelp: I18nFormat;
    /** Host colour for each game */
    simulHostcolor: string;
    /** Host extra initial clock time */
    simulHostExtraTime: string;
    /** Host extra clock time per player */
    simulHostExtraTimePerPlayer: string;
    /** Simultaneous exhibitions */
    simultaneousExhibitions: string;
    /** If you select several variants, each player gets to choose which one to play. */
    simulVariantsHint: string;
    /** Since */
    since: string;
    /** LiXiangQi links */
    siteLinks: string;
    /** Site statistics */
    siteStatistics: string;
    /** Size */
    size: string;
    /** Skip this move */
    skipThisMove: string;
    /** Slow */
    slow: string;
    /** Social media links */
    socialMediaLinks: string;
    /** Solution */
    solution: string;
    /** Someone you reported was banned */
    someoneYouReportedWasBanned: string;
    /** Sorry :( */
    sorry: string;
    /** Sound */
    sound: string;
    /** Sound effects */
    soundEffects: string;
    /** Source Code */
    sourceCode: string;
    /** Spectator room */
    spectatorRoom: string;
    /** Stalemate */
    stalemate: string;
    /** Standard */
    standard: string;
    /** Standard Xiangqi */
    standardXiangqiHome: string;
    /** Stand by %s, pairing players, get ready! */
    standByX: I18nFormat;
    /** Standings */
    standings: string;
    /** Start */
    start: string;
    /** started streaming */
    startedStreaming: string;
    /** Starting: */
    starting: string;
    /** Starting engine... */
    startingEngine: string;
    /** Starting in */
    startingIn: string;
    /** Start */
    startMatchmaking: string;
    /** Starting position */
    startPosition: string;
    /** Start the challenge */
    startTheChallenge: string;
    /** Statistics are temporarily unavailable */
    statisticsUnavailable: string;
    /** Stats */
    stats: string;
    /** Streamer manager */
    streamerManager: string;
    /** Streamers */
    streamersMenu: string;
    /** Strength */
    strength: string;
    /** Student Rank */
    studentRank: string;
    /** Study */
    studyMenu: string;
    /** Subject */
    subject: string;
    /** Subscribe */
    subscribe: string;
    /** Success */
    success: string;
    /** Switch sides */
    switchSides: string;
    /** Tactic */
    tactic: string;
    /** Tags */
    tags: string;
    /** Takeback */
    takeback: string;
    /** Takeback sent */
    takebackPropositionSent: string;
    /** Please be nice in the chat! */
    talkInChat: string;
    /** %1$s team */
    teamNamedX: I18nFormat;
    /** We apologise for the temporary inconvenience, */
    temporaryInconvenience: string;
    /** Terms of Service */
    termsOfService: string;
    /** Thank you! */
    thankYou: string;
    /** Thank you for reading! */
    thankYouForReading: string;
    /** The first person to come to this URL will play with you. */
    theFirstPersonToComeOnThisUrlWillPlayWithYou: string;
    /** the forum etiquette */
    theForumEtiquette: string;
    /** The game is a draw. */
    theGameIsADraw: string;
    /** Theme default */
    themeDefault: string;
    /** No results for "%s" */
    thereAreNoResultsForX: I18nFormat;
    /** The Lixiangqi Terms of Service were violated on this account */
    thisAccountViolatedTos: string;
    /** This game is rated */
    thisGameIsRated: string;
    /** This is a Xiangqi CAPTCHA. */
    thisIsAChessCaptcha: string;
    /** This topic has been archived and can no longer be replied to. */
    thisTopicIsArchived: string;
    /** This topic is now closed. */
    thisTopicIsNowClosed: string;
    /** Threads */
    threads: string;
    /** Set this below your CPU's thread count, the ticks mark a good safe choice */
    threadsDescription: string;
    /** More threads will use more battery for better analysis */
    threadsDescriptionMobile: string;
    /** Three checks */
    threeChecks: string;
    /** Threefold repetition */
    threefoldRepetition: string;
    /** Game of the Three Kingdoms */
    threeKingdoms: string;
    /** Three Kingdoms analysis board */
    threeKingdomsAnalysisBoard: string;
    /** %s invited you to a Three Kingdoms game */
    threeKingdomsInvitation: I18nFormat;
    /** All three players accepted. Your Three Kingdoms game is ready. */
    threeKingdomsReady: string;
    /** Three armies compete on a shared board, taking control of defeated kingdoms. */
    threeKingdomsShortDescription: string;
    /** 15 min · 60 sec per move */
    threeKingdomsTimeControl: string;
    /** Game of the Three Kingdoms (三国棋) */
    threeKingdomsTitle: string;
    /** Tiantian Xiangqi Category */
    tiantianCategory: string;
    /** Tiantian Xiangqi Rank */
    tiantianRank: string;
    /** Time */
    time: string;
    /** Time is almost up! */
    timeAlmostUp: string;
    /** Time before tournament starts */
    timeBeforeTournamentStarts: string;
    /** Time control */
    timeControl: string;
    /** Time controls */
    timeControls: string;
    /** Timeline */
    timeline: string;
    /** Time per move */
    timePerMove: string;
    /** Time to process a move on Lixiangqi's server */
    timeToProcessAMoveOnLichessServer: string;
    /** Title verification */
    titleVerification: string;
    /** Today */
    today: string;
    /** Toggle all computer analysis */
    toggleAllAnalysis: string;
    /** Toggle move annotations */
    toggleGlyphAnnotations: string;
    /** Toggle local computer analysis */
    toggleLocalAnalysis: string;
    /** Toggle local evaluation */
    toggleLocalEvaluation: string;
    /** Toggle observation annotations */
    toggleObservationAnnotations: string;
    /** Toggle position annotations */
    togglePositionAnnotations: string;
    /** Toggle the chat */
    toggleTheChat: string;
    /** Toggle variation arrows */
    toggleVariationArrows: string;
    /** To invite someone to play, give this URL */
    toInviteSomeoneToPlayGiveThisUrl: string;
    /** Tools */
    tools: string;
    /** Top games */
    topGames: string;
    /** Topics */
    topics: string;
    /** To report a user for cheating or bad behaviour, %1$s */
    toReportSomeoneForCheatingOrBadBehavior: I18nFormat;
    /** To request support, %1$s */
    toRequestSupport: I18nFormat;
    /** Study */
    toStudy: string;
    /** Tournament */
    tournament: string;
    /** Tournament calendar */
    tournamentCalendar: string;
    /** Tournament complete */
    tournamentComplete: string;
    /** This tournament does not exist. */
    tournamentDoesNotExist: string;
    /** Tournament entry code */
    tournamentEntryCode: string;
    /** Arena tournament FAQ */
    tournamentFAQ: string;
    /** Play casual Xiangqi tournaments! Join an official scheduled tournament or create your own event with the clock you prefer. */
    tournamentHomeDescription: string;
    /** Xiangqi tournaments featuring various time controls and variants */
    tournamentHomeTitle: string;
    /** The tournament may have been cancelled if all players left before it started. */
    tournamentMayHaveBeenCanceled: string;
    /** Tournament not found */
    tournamentNotFound: string;
    /** Tournament points */
    tournamentPoints: string;
    /** Tournaments */
    tournaments: string;
    /** Tournament chat */
    tournChat: string;
    /** Tournament description */
    tournDescription: string;
    /** Anything special you want to tell the participants? Try to keep it short. Markdown links are available: [name](https://url) */
    tournDescriptionHelp: string;
    /** Time featured on TV: %s */
    tpTimeSpentOnTV: I18nFormat;
    /** Time spent playing: %s */
    tpTimeSpentPlaying: I18nFormat;
    /** Traditional */
    traditional: string;
    /** Transparent */
    transparent: string;
    /** Troll */
    troll: string;
    /** Try another move for black */
    tryAnotherMoveForBlack: string;
    /** Try another move for Red */
    tryAnotherMoveForRed: string;
    /** Try another move for Red */
    tryAnotherMoveForWhite: string;
    /** try the contact page */
    tryTheContactPage: string;
    /** Try to win (or at least draw) every game you play. */
    tryToWin: string;
    /** Type private notes here */
    typePrivateNotesHere: string;
    /** UI Theme */
    uiTheme: string;
    /** UltraBullet */
    ultraBullet: string;
    /** Insanely fast games: less than 30 seconds */
    ultraBulletDesc: string;
    /** Unblock */
    unblock: string;
    /** Undefended pieces */
    undefendedPieces: string;
    /** Unfollow */
    unfollow: string;
    /** Unfollow %s */
    unfollowX: I18nFormat;
    /** Unknown */
    unknown: string;
    /** Due to possible rounding of DTZ values in Syzygy tablebases, a win/loss is only guaranteed if the recommended tablebase line has been followed since the last capture or pawn move. */
    unknownDueToRounding: string;
    /** Unlimited */
    unlimited: string;
    /** Take all the time you need */
    unlimitedDescription: string;
    /** Unlink %s? */
    unlinkNamedProvider: I18nFormat;
    /** Unlink account */
    unlinkProvider: string;
    /** You will no longer be able to sign in to this LiXiangQi account with %s. Your games and ratings will stay the same. */
    unlinkProviderHelp: I18nFormat;
    /** Unranked */
    unranked: string;
    /** Unsubscribe */
    unsubscribe: string;
    /** Until */
    until: string;
    /** Updates */
    updates: string;
    /** User */
    user: string;
    /** %1$s is better than %2$s of %3$s players. */
    userIsBetterThanPercentOfPerfTypePlayers: I18nFormat;
    /** Username */
    username: string;
    /** This username is already in use, please try another one. */
    usernameAlreadyUsed: string;
    /** You can use this username to create a new account */
    usernameCanBeUsedForNewAccount: string;
    /** The username must only contain English letters, Chinese characters, digits, underscores, and hyphens. Consecutive underscores and hyphens are not allowed. */
    usernameCharsInvalid: string;
    /** We couldn't find any user by this name: %s. */
    usernameNotFound: I18nFormat;
    /** Username or email */
    usernameOrEmail: string;
    /** The username must start with an English letter or Chinese character. */
    usernamePrefixInvalid: string;
    /** The username must end with an English letter, Chinese character, or digit. */
    usernameSuffixInvalid: string;
    /** This username is not acceptable. */
    usernameUnacceptable: string;
    /** use the report form */
    useTheReportForm: string;
    /** Using server analysis */
    usingServerAnalysis: string;
    /** Variant */
    variant: string;
    /** Bot */
    variantBot: string;
    /** Details and themes */
    variantDetailsAndThemes: string;
    /** Variant ending */
    variantEnding: string;
    /** Variant loss */
    variantLoss: string;
    /** Piece movement */
    variantPieceMovement: string;
    /** Variants */
    variants: string;
    /** More ways to play */
    variantsDescription: string;
    /** Variant win */
    variantWin: string;
    /** Variation arrows let you navigate without using the move list. */
    variationArrowsInfo: string;
    /** Verify and continue */
    verifyAndContinue: string;
    /** For your security, we may ask you to verify your identity before making changes. */
    verifyBeforeChanges: string;
    /** Before linking your %s account, verify using a method already connected to LiXiangQi. */
    verifyLink: I18nFormat;
    /** Before setting a new password, verify using a method already connected to LiXiangQi. */
    verifyPasswordChange: string;
    /** Before unlinking your %s account, verify using a method already connected to LiXiangQi. */
    verifyUnlink: I18nFormat;
    /** Verify that %s is your email address */
    verifyYourAddress: I18nFormat;
    /** Victory */
    victory: string;
    /** %1$s vs %2$s in %3$s */
    victoryVsYInZ: I18nFormat;
    /** Video library */
    videoLibrary: string;
    /** View in full size */
    viewInFullSize: string;
    /** View rematch */
    viewRematch: string;
    /** Views */
    views: string;
    /** View the solution */
    viewTheSolution: string;
    /** View tournament */
    viewTournament: string;
    /** Visual motifs */
    visualMotifs: string;
    /** Waiting */
    waiting: string;
    /** Waiting for analysis */
    waitingForAnalysis: string;
    /** Waiting for opponent */
    waitingForOpponent: string;
    /** Watch */
    watch: string;
    /** Watch games */
    watchGames: string;
    /** Webmasters */
    webmasters: string;
    /** Website */
    website: string;
    /** Weekly %s rating distribution */
    weeklyPerfTypeRatingDistribution: I18nFormat;
    /** We had to time you out for a while. */
    weHadToTimeYouOutForAWhile: string;
    /** We've sent you an email. Click the link in the email to activate your account. */
    weHaveSentYouAnEmailClickTheLink: string;
    /** We've sent an email to %s. Click the link in the email to reset your password. */
    weHaveSentYouAnEmailTo: I18nFormat;
    /** Welcome to LiXiangQi */
    welcomeToLiXiangQi: string;
    /** What's the matter? */
    whatIsIheMatter: string;
    /** What username did you register with? */
    whatSignupUsername: string;
    /** When you create a simul, you get to play several players at once. */
    whenCreateSimul: string;
    /** Red */
    white: string;
    /** Red aborted the game */
    whiteAborted: string;
    /** Red accepts takeback */
    whiteAcceptsTakeback: string;
    /** Red cancels takeback */
    whiteCancelsTakeback: string;
    /** Red option */
    whiteCastlingKingside: string;
    /** Red to checkmate in one move */
    whiteCheckmatesInOneMove: string;
    /** Red declines draw */
    whiteDeclinesDraw: string;
    /** Red declines takeback */
    whiteDeclinesTakeback: string;
    /** Red didn't move */
    whiteDidntMove: string;
    /** Red / Draw / Black */
    whiteDrawBlack: string;
    /** Red is victorious */
    whiteIsVictorious: string;
    /** Red left the game */
    whiteLeftTheGame: string;
    /** Red offers draw */
    whiteOffersDraw: string;
    /** Red to play */
    whitePlays: string;
    /** Red proposes takeback */
    whiteProposesTakeback: string;
    /** Red resigned */
    whiteResigned: string;
    /** Red time out */
    whiteTimeOut: string;
    /** Red wins */
    whiteWins: string;
    /** Red wins */
    whiteWinsGame: string;
    /** Why? */
    why: string;
    /** Winner */
    winner: string;
    /** Winning */
    winning: string;
    /** Win or 50 moves by prior mistake */
    winOr50MovesByPriorMistake: string;
    /** Win prevented by 50-move rule */
    winPreventedBy50MoveRule: string;
    /** Win rate */
    winRate: string;
    /** Wins */
    wins: string;
    /** and wish you great games on lixiangqi. */
    wishYouGreatGames: string;
    /** Withdraw */
    withdraw: string;
    /** With everybody */
    withEverybody: string;
    /** With friends */
    withFriends: string;
    /** With nobody */
    withNobody: string;
    /** Write a private note about this user */
    writeAPrivateNoteAboutThisUser: string;
    /** %1$s competes in %2$s */
    xCompetesInY: I18nFormat;
    /** %1$s created team %2$s */
    xCreatedTeamY: I18nFormat;
    /** %1$s hosts %2$s */
    xHostsY: I18nFormat;
    /** Xiangqi */
    xiangqi: string;
    /** Analyse Chinese chess games with Pikafish, explore opening moves, and build variations. Import a game or FEN position, replay moves in WXF or Chinese notation, and save your analysis. */
    xiangqiAnalysisDescription: string;
    /** Xiangqi Analysis Board */
    xiangqiAnalysisTitle: string;
    /** Empty Xiangqi board, ready to play */
    xiangqiBoardReady: string;
    /** Xiangqi.com Elo */
    xiangqiComRating: string;
    /** Search Chinese chess master games, classical manuals and online game collections. Browse records by player or event, replay the moves, and open a game on the analysis board to study its opening and tactics. */
    xiangqiDatabaseDescription: string;
    /** Xiangqi Games Database */
    xiangqiDatabaseTitle: string;
    /** Set up a Chinese chess position by placing and moving pieces, choose the side to move, and copy its FEN. Open your position on the analysis board to explore continuations. Xiangqi variants have their own boards and rules. */
    xiangqiEditorDescription: string;
    /** Xiangqi Board Editor */
    xiangqiEditorTitle: string;
    /** Xiangqi Encyclopedia */
    xiangqiEncyclopedia: string;
    /** Learn to read and write Chinese chess moves in WXF or Chinese notation. Practise finding a move from its notation or naming a move shown on the board, from either player's perspective, with timed or untimed exercises. */
    xiangqiNotationDescription: string;
    /** A soldier moves and captures one intersection forward. After crossing the river, it can also move and capture one intersection sideways. It cannot move backward. Xiangqi has no initial two-step soldier move and no en passant capture. */
    xiangqiPawnCaptureRules: string;
    /** Practise Chinese chess tactics by finding the best moves. Solve checkmates and material-winning combinations, review the solution, and choose a theme to train a particular pattern. */
    xiangqiPuzzlesDescription: string;
    /** Xiangqi Puzzles */
    xiangqiPuzzlesTitle: string;
    /** Explore Chinese chess mating patterns and tactical themes. Read the available lessons, replay their examples, and practise themes with published puzzles. */
    xiangqiPuzzleThemesDescription: string;
    /** Repetition rules */
    xiangqiRules: string;
    /** Lixiangqi default rules */
    xiangqiRulesTiantian: string;
    /** No repetition adjudication */
    xiangqiRulesUnrestricted: string;
    /** Xiangqi Special Rules */
    xiangqiSpecialRules: string;
    /** LiXiangQi TV */
    xiangqiTvHome: string;
    /** %1$s invited you to "%2$s". */
    xInvitedYouToY: I18nFormat;
    /** %1$s is a free (%2$s), libre, no-ads, open source Xiangqi server. */
    xIsAFreeYLibreOpenSourceChessServer: I18nFormat;
    /** %1$s joined team %2$s */
    xJoinedTeamY: I18nFormat;
    /** %1$s joins %2$s */
    xJoinsY: I18nFormat;
    /** %1$s likes %2$s */
    xLikesY: I18nFormat;
    /** %1$s mentioned you in "%2$s". */
    xMentionedYouInY: I18nFormat;
    /** %s opening explorer */
    xOpeningExplorer: I18nFormat;
    /** %1$s posted in topic %2$s */
    xPostedInForumY: I18nFormat;
    /** %s rating */
    xRating: I18nFormat;
    /** %1$s started following %2$s */
    xStartedFollowingY: I18nFormat;
    /** %s started streaming */
    xStartedStreaming: I18nFormat;
    /** %s was played */
    xWasPlayed: I18nFormat;
    /** Yes */
    yes: string;
    /** Yesterday */
    yesterday: string;
    /** You are better than %1$s of %2$s players. */
    youAreBetterThanPercentOfPerfTypePlayers: I18nFormat;
    /** You are leaving Lixiangqi */
    youAreLeavingLichess: string;
    /** You are not in the team %s */
    youAreNotInTeam: I18nFormat;
    /** You are now part of the team. */
    youAreNowPartOfTeam: string;
    /** You are playing! */
    youArePlaying: string;
    /** You browsed away */
    youBrowsedAway: string;
    /** Scroll over the board to move in the game. */
    youCanAlsoScrollOverTheBoardToMoveInTheGame: string;
    /** You can do better */
    youCanDoBetter: string;
    /** You can format text using %s. */
    youCanFormatTextUsing: I18nFormat;
    /** There is a setting to hide all user flairs across the entire site. */
    youCanHideFlair: string;
    /** You can't post in the forums yet. Play some games! */
    youCannotPostYetPlaySomeGames: string;
    /** You can't start a new game while it's your turn. */
    youCantStartNewGame: string;
    /** You do not have an established %s rating. */
    youDoNotHaveAnEstablishedPerfTypeRating: I18nFormat;
    /** You have been timed out. */
    youHaveBeenTimedOut: string;
    /** You have joined "%1$s". */
    youHaveJoinedTeamX: I18nFormat;
    /** You need an account to do that */
    youNeedAnAccountToDoThat: string;
    /** You play the black pieces */
    youPlayTheBlackPieces: string;
    /** You play the Red pieces */
    youPlayTheWhitePieces: string;
    /** Your opponent offers a draw */
    yourOpponentOffersADraw: string;
    /** Your opponent proposes a takeback */
    yourOpponentProposesATakeback: string;
    /** Your opponent wants to play a new game with you */
    yourOpponentWantsToPlayANewGameWithYou: string;
    /** Your pending simuls */
    yourPendingSimuls: string;
    /** Your %s rating is provisional */
    yourPerfRatingIsProvisional: I18nFormat;
    /** Your %1$s rating (%2$s) is too high */
    yourPerfRatingIsTooHigh: I18nFormat;
    /** Your %1$s rating (%2$s) is too low */
    yourPerfRatingIsTooLow: I18nFormat;
    /** Your %1$s rating is %2$s. */
    yourPerfTypeRatingIsRating: I18nFormat;
    /** Your question may already have an answer %1$s */
    yourQuestionMayHaveBeenAnswered: I18nFormat;
    /** Your rating */
    yourRating: string;
    /** Your rating is %s */
    yourRatingIsX: I18nFormat;
    /** Your score: %s */
    yourScore: I18nFormat;
    /** Your top weekly %1$s rating (%2$s) is too high */
    yourTopWeeklyPerfRatingIsTooHigh: I18nFormat;
    /** Your turn */
    yourTurn: string;
    /** Ratings are zero-sum: points gained by one player are lost by the other. */
    zeroSumRatings: string;
  };
  storm: {
    /** Accuracy */
    accuracy: string;
    /** All-time */
    allTime: string;
    /** Best run of day */
    bestRunOfDay: string;
    /** Click to reload */
    clickToReload: string;
    /** Combo */
    combo: string;
    /** Create a new game */
    createNewGame: string;
    /** End run (hotkey: Enter) */
    endRun: string;
    /** Failed puzzles */
    failedPuzzles: string;
    /** Get ready! */
    getReady: string;
    /** Highest solved */
    highestSolved: string;
    /** Highscores */
    highscores: string;
    /** Highscore: %s */
    highscoreX: I18nFormat;
    /** Join a public race */
    joinPublicRace: string;
    /** Join rematch */
    joinRematch: string;
    /** Join the race! */
    joinTheRace: string;
    /** Moves */
    moves: string;
    /** Move to start */
    moveToStart: string;
    /** New all-time highscore! */
    newAllTimeHighscore: string;
    /** New daily highscore! */
    newDailyHighscore: string;
    /** New monthly highscore! */
    newMonthlyHighscore: string;
    /** New run (hotkey: Space) */
    newRun: string;
    /** New weekly highscore! */
    newWeeklyHighscore: string;
    /** Next race */
    nextRace: string;
    /** Play again */
    playAgain: string;
    /** Played %1$s runs of %2$s */
    playedNbRunsOfPuzzleStorm: I18nPlural;
    /** Previous highscore was %s */
    previousHighscoreWasX: I18nFormat;
    /** Puzzles played */
    puzzlesPlayed: string;
    /** puzzles solved */
    puzzlesSolved: string;
    /** Race complete! */
    raceComplete: string;
    /** Race your friends */
    raceYourFriends: string;
    /** Runs */
    runs: string;
    /** Score */
    score: string;
    /** skip */
    skip: string;
    /** Skip this move to preserve your combo! Only works once per race. */
    skipExplanation: string;
    /** You can skip one move per race: */
    skipHelp: string;
    /** Skipped puzzle */
    skippedPuzzle: string;
    /** Slow puzzles */
    slowPuzzles: string;
    /** Spectating */
    spectating: string;
    /** Start the race */
    startTheRace: string;
    /** This month */
    thisMonth: string;
    /** This run has expired! */
    thisRunHasExpired: string;
    /** This run was opened in another tab! */
    thisRunWasOpenedInAnotherTab: string;
    /** This week */
    thisWeek: string;
    /** Time */
    time: string;
    /** Time per move */
    timePerMove: string;
    /** View best runs */
    viewBestRuns: string;
    /** Wait for rematch */
    waitForRematch: string;
    /** Waiting for more players to join... */
    waitingForMorePlayers: string;
    /** Waiting to start */
    waitingToStart: string;
    /** %s runs */
    xRuns: I18nPlural;
    /** You play the black pieces in all puzzles */
    youPlayTheBlackPiecesInAllPuzzles: string;
    /** You play the Red pieces in all puzzles */
    youPlayTheWhitePiecesInAllPuzzles: string;
    /** Your rank: %s */
    yourRankX: I18nFormat;
  };
  streamer: {
    /** All streamers */
    allStreamers: string;
    /** Your stream is approved. */
    approved: string;
    /** Become a Lixiangqi streamer */
    becomeStreamer: string;
    /** Change/delete your picture */
    changePicture: string;
    /** Choose the YouTube channel you will use on Lixiangqi. */
    chooseYoutubeChannel: string;
    /** Connect */
    connect: string;
    /** Currently streaming: %s */
    currentlyStreaming: I18nFormat;
    /** Disconnect */
    disconnect: string;
    /** Download streamer kit */
    downloadKit: string;
    /** Do you have a Twitch or YouTube channel? */
    doYouHaveStream: string;
    /** Edit streamer page */
    editPage: string;
    /** Headline */
    headline: string;
    /** Here we go! */
    hereWeGo: string;
    /** Keep it short: %s characters max */
    keepItShort: I18nPlural;
    /** Last stream %s */
    lastStream: I18nFormat;
    /** Lixiangqi streamer */
    lichessStreamer: string;
    /** Lixiangqi streamers */
    lichessStreamers: string;
    /** LIVE! */
    live: string;
    /** Long description */
    longDescription: string;
    /** Max size: %s */
    maxSize: I18nFormat;
    /** OFFLINE */
    offline: string;
    /** Your stream is being reviewed by moderators. */
    pendingReview: string;
    /** Get a flaming streamer icon on your Lixiangqi profile. */
    perk1: string;
    /** Get bumped up to the top of the streamers list. */
    perk2: string;
    /** Notify your Lixiangqi followers. */
    perk3: string;
    /** Show your stream in your games, tournaments and studies. */
    perk4: string;
    /** Benefits of streaming with the keyword */
    perks: string;
    /** Please allow up to 72 hours before your streamer badge and listing are approved. */
    pleaseAllow: string;
    /** Please fill in your streamer information, and upload a picture. */
    pleaseFillIn: string;
    /** Include the keyword "lixiangqi" in your stream title and use the category "Xiangqi" when you stream on Lixiangqi. */
    rule1: string;
    /** Remove the keyword when you stream non-Lixiangqi stuff. */
    rule2: string;
    /** Lixiangqi will detect your stream automatically and enable the following perks: */
    rule3: string;
    /** Read our %s to ensure fair play for everyone during your stream. */
    rule4: I18nFormat;
    /** Streaming rules */
    rules: string;
    /** The Lixiangqi streamer page targets your audience with the language provided by your streaming platform. Set the correct default language for your Xiangqi streams in the app or service you use to broadcast. */
    streamerLanguageSettings: string;
    /** Your streamer name on Lixiangqi */
    streamerName: string;
    /** streaming Fairplay FAQ */
    streamingFairplayFAQ: string;
    /** Submit for review */
    submitForReview: string;
    /** Tell us about your stream in one sentence */
    tellUsAboutTheStream: string;
    /** Upload a picture */
    uploadPicture: string;
    /** Visible on the streamers page */
    visibility: string;
    /** When approved by moderators */
    whenApproved: string;
    /** When you are ready to be listed as a Lixiangqi streamer, %s */
    whenReady: I18nFormat;
    /** %s is streaming */
    xIsStreaming: I18nFormat;
    /** %s streamer picture */
    xStreamerPicture: I18nFormat;
    /** Your streamer page */
    yourPage: string;
  };
  study: {
    /** Add in-line title */
    addInlineTitle: string;
    /** Add members */
    addMembers: string;
    /** Select %s.<br>Then decide who will be allowed to contribute. */
    addMembersText: I18nFormat;
    /** Add a new chapter */
    addNewChapter: string;
    /** Allow cloning */
    allowCloning: string;
    /** All studies */
    allStudies: string;
    /** All SYNC members remain on the same position */
    allSyncMembersRemainOnTheSamePosition: string;
    /** All */
    allVariations: string;
    /** Alphabetical */
    alphabetical: string;
    /** Analysis mode */
    analysisMode: string;
    /** Analysis Settings */
    analysisSettings: string;
    /** Analyze All Variations */
    analyzeAllVariations: string;
    /** Analyze Main Line */
    analyzeMainLine: string;
    /** Click the !? button, or right-click on the move list.<br>Annotation glyphs are shared and saved. */
    annotatePositionText: string;
    /** Annotate a position */
    annotatePositionTitle: string;
    /** Annotate with glyphs */
    annotateWithGlyphs: string;
    /** Attack */
    attack: string;
    /** Automatic */
    automatic: string;
    /** Auto-saves */
    autoSaves: string;
    /** Back */
    back: string;
    /** Black defeat, but Red can't win */
    blackDefeatRedCanNotWin: string;
    /** Black defeat, but Red can't win */
    blackDefeatWhiteCanNotWin: string;
    /** Black is better */
    blackIsBetter: string;
    /** Black is slightly better */
    blackIsSlightlyBetter: string;
    /** Black is winning */
    blackIsWinning: string;
    /** Blunder */
    blunder: string;
    /** Brilliant move */
    brilliantMove: string;
    /** Analyse the main line with Pikafish on your device. Keep this chapter open until the results are saved. */
    browserAnalysisDescription: string;
    /** Chapters are saved forever.<br>Have fun organizing your Xiangqi content! */
    chapterConclusionText: string;
    /** Chapter PGN */
    chapterPgn: string;
    /** Chapter %s */
    chapterX: I18nFormat;
    /** Clear all comments, glyphs and drawn shapes in this chapter */
    clearAllCommentsInThisChapter: string;
    /** Clear annotations */
    clearAnnotations: string;
    /** Clear chat */
    clearChat: string;
    /** Clear comment */
    clearComment: string;
    /** Clear variations */
    clearVariations: string;
    /** Click to jump */
    clickToJump: string;
    /** Clone */
    cloneStudy: string;
    /** Collapse analysis */
    collapseAnalysis: string;
    /** Collapse sidebar */
    collapseSidebar: string;
    /** Comment on %s */
    commentOnMove: I18nFormat;
    /** Click the %s button, or right-click on the move list.<br>Comments are shared and saved. */
    commentPositionText: I18nFormat;
    /** Comment on a position */
    commentPositionTitle: string;
    /** Comment on this move */
    commentThisMove: string;
    /** Comment on this position */
    commentThisPosition: string;
    /** You can find your <a href='/study/mine/hot'>previous studies</a> on your profile page.<br>There is also a <a href='/study/what-are-studies'>guide to Lixiangqi studies</a>.<br>Power users might want to press "?" to see keyboard shortcuts.<br>Have fun! */
    conclusionText: string;
    /** Thanks for your time */
    conclusionTitle: string;
    /** Delete the entire study? There is no going back! Type the name of the study to confirm: %s */
    confirmDeleteStudy: I18nFormat;
    /** Contributor */
    contributor: string;
    /** Contributors */
    contributors: string;
    /** Copy PGN */
    copyChapterPgn: string;
    /** Copy Raw PGN */
    copyRawChapterPgn: string;
    /** Counterplay */
    counterplay: string;
    /** Create chapter */
    createChapter: string;
    /** A study can have several chapters.<br>Each chapter has a distinct move tree <br>and can be created in various ways. */
    createChapterText: string;
    /** Let's create a study chapter */
    createChapterTitle: string;
    /** Create study */
    createStudy: string;
    /** Current chapter URL */
    currentChapterUrl: string;
    /** Current line */
    currentLine: string;
    /** Current move */
    currentMove: string;
    /** Set up the board your way.<br>Suited to explore endgames. */
    customPositionText: string;
    /** Custom position */
    customPositionTitle: string;
    /** Date added (newest) */
    dateAddedNewest: string;
    /** Date added (oldest) */
    dateAddedOldest: string;
    /** Delete chapter */
    deleteChapter: string;
    /** Delete pinned comment? */
    deletePinnedComment: string;
    /** Delete study */
    deleteStudy: string;
    /** Delete the study chat history? There is no going back! */
    deleteTheStudyChatHistory: string;
    /** Delete this chapter. There is no going back! */
    deleteThisChapter: string;
    /** Development */
    development: string;
    /** Distance to conversion */
    distanceToConversion: string;
    /** Distance to mate */
    distanceToMate: string;
    /** Double defeat */
    doubleDefeat: string;
    /** Download game */
    downloadGame: string;
    /** Drag to resize (drag past edge to collapse) */
    dragToResizeOrCollapse: string;
    /** Dubious move */
    dubiousMove: string;
    /** Edit chapter */
    editChapter: string;
    /** Edit in-line title */
    editInlineTitle: string;
    /** Editor */
    editor: string;
    /** Edit study */
    editStudy: string;
    /** Embed in your website */
    embedInYourWebsite: string;
    /** Empty */
    empty: string;
    /** Enable sync */
    enableSync: string;
    /** Endgame tablebase */
    endgameTablebase: string;
    /** Equal position */
    equalPosition: string;
    /** All variants */
    evalGraphAllVariants: string;
    /** Main line */
    evalGraphMainLine: string;
    /** Evaluating… */
    evaluating: string;
    /** Everyone */
    everyone: string;
    /** Computer analysis */
    expandAnalysis: string;
    /** Show chapters & chat */
    expandSidebar: string;
    /** Paste a position in FEN format<br><i>4k4/9/9/9/9/4P4/9/9/9/4K4 w - - 0 1</i><br>to start the chapter from a position. */
    fromFenStringText: string;
    /** From a FEN string */
    fromFenStringTitle: string;
    /** A board set up for a new game.<br>Useful for exploring openings. */
    fromInitialPositionText: string;
    /** From initial position */
    fromInitialPositionTitle: string;
    /** Paste a game in Xiangqi notation<br>to load moves, comments and variations in the chapter. */
    fromPgnGameText: string;
    /** From a PGN game */
    fromPgnGameTitle: string;
    /** Get a full server-side computer analysis of the main line. */
    getAFullComputerAnalysis: string;
    /** Need help? Get the tour! */
    getTheTour: string;
    /** Could not load annotation glyphs. */
    glyphsFailedToLoad: string;
    /** Good move */
    goodMove: string;
    /** Has comment */
    hasComment: string;
    /** Has hint */
    hasHint: string;
    /** Hide next moves */
    hideNextMoves: string;
    /** Hot */
    hot: string;
    /** Import from %s */
    importFromChapterX: I18nFormat;
    /** Initial position */
    initialPosition: string;
    /** Initiative */
    initiative: string;
    /** Short title shown inline in the move list… */
    inlineTitlePlaceholder: string;
    /** Insert as a chapter */
    insertChapter: string;
    /** Insert in this chapter */
    insertLine: string;
    /** Interactive lesson */
    interactiveLesson: string;
    /** Interesting move */
    interestingMove: string;
    /** Invite only */
    inviteOnly: string;
    /** Invite to the study */
    inviteToTheStudy: string;
    /** Download untouched original file */
    keepOriginalPgnFile: string;
    /** Kick */
    kick: string;
    /** Leave the study */
    leaveTheStudy: string;
    /** Add variation moves to explain why specific other moves are wrong. */
    lessonAddVariations: string;
    /** Add wrong move */
    lessonAddWrongMove: string;
    /** Comment on the player's correct move, or leave empty to continue to the next move. */
    lessonCorrectMoveComment: string;
    /** Explain why all other moves are wrong. */
    lessonExplainOtherMoves: string;
    /** Feedback (%s) */
    lessonFeedbackOnMove: I18nFormat;
    /** Hints & Wrong moves: use Hint before the player's turn for an on-demand clue, and Wrong moves after a player's turn for any unlisted move. */
    lessonGuideHints: string;
    /** Main line: the correct sequence. Write prompts after opponent moves and feedback after player moves. */
    lessonGuideMainline: string;
    /** Interactive lesson guide */
    lessonGuideTitle: string;
    /** Variations: specific wrong moves the player might try, each with its own explanation. */
    lessonGuideVariations: string;
    /** Hint */
    lessonHint: string;
    /** Give the player a tip so they can find the right move. */
    lessonHintPlaceholder: string;
    /** Help the player find the initial move, with a comment. */
    lessonInitialComment: string;
    /** Introduce the lesson with a comment. */
    lessonIntroduction: string;
    /** Introduction */
    lessonIntroLabel: string;
    /** Make correct move */
    lessonMakeCorrectMove: string;
    /** Explain the opponent move, and help the player find the next move, with a comment. */
    lessonNextMoveComment: string;
    /** Put the opponent's first move on the board. */
    lessonOpponentFirstMove: string;
    /** Optional, on-demand hint for the player: */
    lessonOptionalHint: string;
    /** When any other wrong move is played: */
    lessonOtherWrongMoves: string;
    /** Or promote it as the main line if it is the right move. */
    lessonPromoteCorrectMove: string;
    /** Prompt */
    lessonPromptLabel: string;
    /** Prompt (%s) */
    lessonPromptOnMove: I18nFormat;
    /** Explain why this move is wrong in a comment. */
    lessonWrongMoveComment: string;
    /** Wrong move (%s) */
    lessonWrongMoveOnMove: I18nFormat;
    /** Wrong moves */
    lessonWrongMoves: string;
    /** Like */
    like: string;
    /** Load games by URLs */
    loadAGameByUrl: string;
    /** Load games from PGN */
    loadAGameFromPgn: string;
    /** Load a position from FEN */
    loadAPositionFromFen: string;
    /** Paste a Lixiangqi game URL<br>(like lixiangqi.com/7fHIU0XI)<br>to load the game moves in the chapter. */
    loadExistingLichessGameText: string;
    /** Load an existing Lixiangqi game */
    loadExistingLichessGameTitle: string;
    /** Analysis could not be completed or saved. Check your connection and browser support, then retry. If the chapter changed, cancel and start again. */
    localAnalysisFailed: string;
    /** Make sure the chapter is complete. You can only request analysis once. */
    makeSureTheChapterIsComplete: string;
    /** Manage topics */
    manageTopics: string;
    /** Members */
    members: string;
    /** Mistake */
    mistake: string;
    /** Most popular */
    mostPopular: string;
    /** My favourite studies */
    myFavoriteStudies: string;
    /** My private studies */
    myPrivateStudies: string;
    /** My public studies */
    myPublicStudies: string;
    /** My studies */
    myStudies: string;
    /** My topics */
    myTopics: string;
    /** %s Chapters */
    nbChapters: I18nPlural;
    /** %s Games */
    nbGames: I18nPlural;
    /** %s Members */
    nbMembers: I18nPlural;
    /** New chapter */
    newChapter: string;
    /** New tag */
    newTag: string;
    /** Next */
    next: string;
    /** Next chapter */
    nextChapter: string;
    /** Nobody */
    nobody: string;
    /** No matching database position. */
    noBookPosition: string;
    /** No: let people browse freely */
    noLetPeopleBrowseFreely: string;
    /** None yet. */
    noneYet: string;
    /** None */
    noPinnedComment: string;
    /** Normal analysis */
    normalAnalysis: string;
    /** Novelty */
    novelty: string;
    /** Older PGN export with a multiline description? */
    olderPgnExport: string;
    /** Some older exports put line breaks inside a quoted description. They cannot be imported safely: a missing closing quote can make another game's moves look like description text. Your input has been kept. */
    olderPgnExportExplanation: string;
    /** Keep the original file. Open the original study and download its Study PGN or Chapter PGN again, then select the new file here. You can also enter the original study or chapter URL below to download it directly. */
    olderPgnExportInstructions: string;
    /** If the original study is unavailable, ask its author for a new export. This form cannot automatically recover an orphaned legacy file. Keep it for manual review; do not remove line breaks to force an import. */
    olderPgnWithoutOriginal: string;
    /** Only the study contributors can request a computer analysis. */
    onlyContributorsCanRequestAnalysis: string;
    /** Only me */
    onlyMe: string;
    /** Only move */
    onlyMove: string;
    /** Only public studies can be embedded! */
    onlyPublicStudiesCanBeEmbedded: string;
    /** Open */
    open: string;
    /** Opening book */
    openingBook: string;
    /** Orientation */
    orientation: string;
    /** Original study or chapter URL */
    originalStudyUrl: string;
    /** Enter a study or chapter URL from this site. */
    originalStudyUrlHelp: string;
    /** Paste games as Xiangqi notation here. For each game, a new chapter is created. The study can have up to %s chapters. */
    pasteYourPgnTextHereUpToNbGames: I18nPlural;
    /** %s per page */
    perPage: I18nFormat;
    /** PGN tags */
    pgnTags: string;
    /** Pinned chapter comment */
    pinnedChapterComment: string;
    /** Pinned study comment */
    pinnedStudyComment: string;
    /** Play again */
    playAgain: string;
    /** Playing */
    playing: string;
    /** Please only invite people who know you, and who actively want to join this study. */
    pleaseOnlyInvitePeopleYouKnow: string;
    /** Popular topics */
    popularTopics: string;
    /** Previous chapter */
    prevChapter: string;
    /** The previous import completed. Any newer input shown here has not been submitted. */
    previousPgnImportCompleted: string;
    /** The previous import failed or could not be confirmed. Your current input has been kept. Check the study's chapters before submitting again, especially if the connection was lost. */
    previousPgnImportUnconfirmed: string;
    /** Private */
    private: string;
    /** Public */
    public: string;
    /** Read more about embedding */
    readMoreAboutEmbedding: string;
    /** Re-analyze */
    reanalyze: string;
    /** Re-analyze all */
    reanalyzeAll: string;
    /** Re-analyze current line */
    reanalyzeCurrentLine: string;
    /** Re-analyze main line */
    reanalyzeMainLine: string;
    /** Recently updated */
    recentlyUpdated: string;
    /** Recorded result */
    recordedResult: string;
    /** Red defeat, but Black can't win */
    redDefeatBlackCanNotWin: string;
    /** Red is better */
    redIsBetter: string;
    /** Red is slightly better */
    redIsSlightlyBetter: string;
    /** Red is winning */
    redIsWinning: string;
    /** Relevant */
    relevant: string;
    /** Remove title */
    removeInlineTitle: string;
    /** Above the board */
    rightUnderTheBoard: string;
    /** Save */
    save: string;
    /** Save and close */
    saveAndClose: string;
    /** Save chapter */
    saveChapter: string;
    /** Saving analysis… */
    savingAnalysis: string;
    /** Search by username */
    searchByUsername: string;
    /** Share & export */
    shareAndExport: string;
    /** Share changes with spectators and save them on the server */
    shareChanges: string;
    /** Other members can see your moves in real time!<br>Plus, everything is saved forever. */
    sharedAndSavedText: string;
    /** Shared and saved */
    sharedAndSaveTitle: string;
    /** Evaluation bars */
    showEvalBar: string;
    /** Show hidden variations */
    showHiddenVariations: string;
    /** Results */
    showResults: string;
    /** Spectator */
    spectator: string;
    /** Start */
    start: string;
    /** Start at initial position */
    startAtInitialPosition: string;
    /** Start at %s */
    startAtX: I18nFormat;
    /** Start from custom position */
    startFromCustomPosition: string;
    /** Start from initial position */
    startFromInitialPosition: string;
    /** Studies created by %s */
    studiesCreatedByX: I18nFormat;
    /** Studies I contribute to */
    studiesIContributeTo: string;
    /** Study actions */
    studyActions: string;
    /** A study can contain several chapters.<br>Each chapter has a distinct initial position and move tree. */
    studyChaptersText: string;
    /** Study chapters */
    studyChaptersTitle: string;
    /** %1$s Spectators can view the study and talk in the chat.<br><br>%2$s Contributors can make moves and update the study. */
    studyMembersText: I18nFormat;
    /** Study members */
    studyMembersTitle: string;
    /** Study not found */
    studyNotFound: string;
    /** Study PGN */
    studyPgn: string;
    /** Chapters & chat */
    studySidebar: string;
    /** Study URL */
    studyUrl: string;
    /** Draw */
    tablebaseDraw: string;
    /** Loss */
    tablebaseLoss: string;
    /** Database evaluations use AXF rules. Your chapter’s rules and complete move history determine legal moves and game outcomes. */
    tablebaseRulesExplanation: string;
    /** Win */
    tablebaseWin: string;
    /** The chapter is too short to be analysed. */
    theChapterIsTooShortToBeAnalysed: string;
    /** Time trouble */
    timeTrouble: string;
    /** Topics */
    topics: string;
    /** Unclear position */
    unclearPosition: string;
    /** Unlisted */
    unlisted: string;
    /** URL of the games, one per line */
    urlOfTheGame: string;
    /** Yes, you can study crazyhouse<br>and all lixiangqi variants! */
    variantsAreSupportedText: string;
    /** Studies support variants */
    variantsAreSupportedTitle: string;
    /** Variation %s */
    variationNumber: I18nFormat;
    /** Visibility */
    visibility: string;
    /** This is a shared analysis board.<br><br>Use it to analyse and annotate games,<br>to discuss positions with friends,<br>and of course for Xiangqi lessons!<br><br>It's a powerful tool. Let's take some time to see how it works. */
    welcomeToLichessStudyText: string;
    /** Welcome to Lixiangqi Study! */
    welcomeToLichessStudyTitle: string;
    /** What are studies? */
    whatAreStudies: string;
    /** What would you play in this position? */
    whatWouldYouPlay: string;
    /** Where do you want to study that? */
    whereDoYouWantToStudyThat: string;
    /** Red defeat, but Black can't win */
    whiteDefeatBlackCanNotWin: string;
    /** Red is better */
    whiteIsBetter: string;
    /** Red is slightly better */
    whiteIsSlightlyBetter: string;
    /** Red is winning */
    whiteIsWinning: string;
    /** With compensation */
    withCompensation: string;
    /** With the idea */
    withTheIdea: string;
    /** %1$s, brought to you by %2$s */
    xBroughtToYouByY: I18nFormat;
    /** Xiangqi Cloud Database */
    xiangqiCloudDatabase: string;
    /** Yes: keep everyone on the same position */
    yesKeepEveryoneOnTheSamePosition: string;
    /** You are now a contributor */
    youAreNowAContributor: string;
    /** You are now a spectator */
    youAreNowASpectator: string;
    /** You can paste this in the forum or your Lixiangqi blog to embed */
    youCanPasteThisInTheForumToEmbed: string;
    /** Congratulations! You completed this lesson. */
    youCompletedThisLesson: string;
    /** Zugzwang */
    zugzwang: string;
  };
  swiss: {
    /** Absences */
    absences: string;
    /** Byes */
    byes: string;
    /** Comparison */
    comparison: string;
    /** Predefined max rounds, but duration unknown */
    durationUnknown: string;
    /** Dutch system */
    dutchSystem: string;
    /** In Swiss games, players cannot draw before 30 moves are played. While this measure cannot prevent pre-arranged draws, it does make it harder to agree to a draw on the fly. */
    earlyDrawsAnswer: string;
    /** What happens with early draws? */
    earlyDrawsQ: string;
    /** WXF handbook */
    FIDEHandbook: string;
    /** If this list is non-empty, then users absent from this list will be forbidden to join. One username per line. */
    forbiddedUsers: string;
    /** Forbidden pairings */
    forbiddenPairings: string;
    /** Usernames of players who should not be paired (siblings, for instance). Two usernames per line, separated by a space. */
    forbiddenPairingsHelp: string;
    /** Forbidden */
    identicalForbidden: string;
    /** Identical pairing */
    identicalPairing: string;
    /** Join or create a team */
    joinOrCreateTeam: string;
    /** Late join */
    lateJoin: string;
    /** Yes, until more than half the rounds have started. For example in an 11-round Swiss tournament, players can join before round 6 starts. In a 12-round tournament, players can join before round 7 starts. */
    lateJoinA: string;
    /** Can players late-join? */
    lateJoinQ: string;
    /** Yes until more than half the rounds have started */
    lateJoinUntil: string;
    /** Manual pairings in next round */
    manualPairings: string;
    /** Manually specify all pairings for the next round. One player pair per line. Example: */
    manualPairingsHelp: string;
    /** When all possible pairings have been played, the tournament will be ended and a winner declared. */
    moreRoundsThanPlayersA: string;
    /** What happens if the tournament has more rounds than players? */
    moreRoundsThanPlayersQ: string;
    /** Must have played their last swiss game */
    mustHavePlayedTheirLastSwissGame: string;
    /** Only let players join if they have played their last swiss game. If they failed to show up in a recent swiss event, they won't be able to enter yours. This results in a better swiss experience for the players who actually show up. */
    mustHavePlayedTheirLastSwissGameHelp: string;
    /** %s rounds */
    nbRounds: I18nPlural;
    /** New Swiss tournament */
    newSwiss: string;
    /** Next round */
    nextRound: string;
    /** Now playing */
    nowPlaying: string;
    /** A player gets a bye of one point every time the pairing system can't find a pairing for them. */
    numberOfByesA: string;
    /** How many byes can a player get? */
    numberOfByesQ: string;
    /** Number of games */
    numberOfGames: string;
    /** As many as can be played in the allotted duration */
    numberOfGamesAsManyAsPossible: string;
    /** Decided in advance, same for all players */
    numberOfGamesPreDefined: string;
    /** Number of rounds */
    numberOfRounds: string;
    /** An odd number of rounds allows optimal colour balance. */
    numberOfRoundsHelp: string;
    /** One round every %s days */
    oneRoundEveryXDays: I18nPlural;
    /** Ongoing games */
    ongoingGames: I18nPlural;
    /** We don't plan to add more tournament systems to Lixiangqi at the moment. */
    otherSystemsA: string;
    /** What about other tournament systems? */
    otherSystemsQ: string;
    /** With the %1$s, implemented by %2$s, in accordance with the %3$s. */
    pairingsA: I18nFormat;
    /** How are pairings decided? */
    pairingsQ: string;
    /** Pairing system */
    pairingSystem: string;
    /** Any available opponent with similar ranking */
    pairingSystemArena: string;
    /** Best pairing based on points and tie breaks */
    pairingSystemSwiss: string;
    /** Pairing wait time */
    pairingWaitTime: string;
    /** Fast: doesn't wait for all players */
    pairingWaitTimeArena: string;
    /** Slow: waits for all players */
    pairingWaitTimeSwiss: string;
    /** Pause */
    pause: string;
    /** Yes but might reduce the number of rounds */
    pauseSwiss: string;
    /** Play your games */
    playYourGames: string;
    /** A win is worth one point, a draw is a half point, and a loss is zero points. */
    pointsCalculationA: string;
    /** How are points calculated? */
    pointsCalculationQ: string;
    /** Possible, but not consecutive */
    possibleButNotConsecutive: string;
    /** Predefined duration in minutes */
    predefinedDuration: string;
    /** Only allow specific players to join */
    predefinedUsers: string;
    /** Enter one username per line. Only these players will be allowed to join. */
    predefinedUsersHelp: string;
    /** Players who sign up for Swiss events but don't play their games can be problematic. */
    protectionAgainstNoShowA: string;
    /** What is done regarding no-shows? */
    protectionAgainstNoShowQ: string;
    /** Swiss tournaments were not designed for online Xiangqi. They demand punctuality, dedication and patience from players. */
    restrictedToTeamsA: string;
    /** Why is it restricted to teams? */
    restrictedToTeamsQ: string;
    /** Interval between rounds */
    roundInterval: string;
    /** We'd like to add it, but unfortunately Round Robin doesn't work online. */
    roundRobinA: string;
    /** What about Round Robin? */
    roundRobinQ: string;
    /** Rounds are started manually */
    roundsAreStartedManually: string;
    /** Similar to in-person tournaments */
    similarToOTB: string;
    /** Sonneborn–Berger score */
    sonnebornBergerScore: string;
    /** Starting soon */
    startingSoon: string;
    /** Streaks and Berserk */
    streaksAndBerserk: string;
    /** Swiss */
    swiss: string;
    /** In a Swiss tournament %1$s, each competitor does not necessarily play all other entrants. Competitors meet one-on-one in each round and are paired using a set of rules designed to ensure that each competitor plays opponents with a similar running score, but not the same opponent more than once. The winner is the competitor with the highest aggregate points earned in all rounds. All competitors play in each round unless there is an odd number of players. */
    swissDescription: I18nFormat;
    /** Swiss tournaments */
    swissTournaments: string;
    /** In a Swiss tournament, all participants play the same number of games, and can only play each other once. */
    swissVsArenaA: string;
    /** When to use Swiss tournaments instead of arenas? */
    swissVsArenaQ: string;
    /** Swiss tournaments can only be created by team leaders, and can only be played by team members. */
    teamOnly: I18nFormat;
    /** Tie Break */
    tieBreak: string;
    /** With the %s. */
    tiebreaksCalculationA: I18nFormat;
    /** How are tie breaks calculated? */
    tiebreaksCalculationQ: string;
    /** Duration of the tournament */
    tournDuration: string;
    /** Tournament start date */
    tournStartDate: string;
    /** Unlimited and free */
    unlimitedAndFree: string;
    /** View all %s rounds */
    viewAllXRounds: I18nPlural;
    /** Their clock will start, they will run out of time, and lose the game. */
    whatIfOneDoesntPlayA: string;
    /** What happens if a player doesn't play a game? */
    whatIfOneDoesntPlayQ: string;
    /** No. They're complementary features. */
    willSwissReplaceArenasA: string;
    /** Will Swiss replace arena tournaments? */
    willSwissReplaceArenasQ: string;
    /** %s minutes between rounds */
    xMinutesBetweenRounds: I18nPlural;
    /** %s-round Swiss */
    xRoundsSwiss: I18nPlural;
    /** %s seconds between rounds */
    xSecondsBetweenRounds: I18nPlural;
  };
  team: {
    /** All teams */
    allTeams: string;
    /** Battle of %s teams */
    battleOfNbTeams: I18nPlural;
    /** Your join request is being reviewed by a team leader. */
    beingReviewed: string;
    /** Close team */
    closeTeam: string;
    /** Closes the team forever. */
    closeTeamDescription: string;
    /** Completed tournaments */
    completedTourns: string;
    /** Declined Requests */
    declinedRequests: string;
    /** Team entry code */
    entryCode: string;
    /** (Optional) An entry code that new members must know to join this team. */
    entryCodeDescriptionForLeader: string;
    /** Incorrect entry code. */
    incorrectEntryCode: string;
    /** Inner team */
    innerTeam: string;
    /** Introduction */
    introduction: string;
    /** Join the official %s team for news and events */
    joinLichessVariantTeam: I18nFormat;
    /** Join team */
    joinTeam: string;
    /** Kick someone out of the team */
    kickSomeone: string;
    /** Leaders chat */
    leadersChat: string;
    /** Leader teams */
    leaderTeams: string;
    /** List the teams that will compete in this battle. */
    listTheTeamsThatWillCompete: string;
    /** Manually review admission requests */
    manuallyReviewAdmissionRequests: string;
    /** If checked, players will need to request to join the team, which you can accept or decline. */
    manuallyReviewAdmissionRequestsHelp: string;
    /** Message all members */
    messageAllMembers: string;
    /** Send a private message to ALL members of the team. */
    messageAllMembersLongDescription: string;
    /** Send a private message to every member of the team */
    messageAllMembersOverview: string;
    /** My teams */
    myTeams: string;
    /** %s leaders per team */
    nbLeadersPerTeam: I18nPlural;
    /** %s members */
    nbMembers: I18nPlural;
    /** New team */
    newTeam: string;
    /** No team found */
    noTeamFound: string;
    /** Number of leaders per team. The sum of their score is the score of the team. */
    numberOfLeadsPerTeam: string;
    /** You really shouldn't change this value after the tournament has started! */
    numberOfLeadsPerTeamHelp: string;
    /** One team per line. Use the auto-completion. */
    oneTeamPerLine: string;
    /** You can copy-paste this list from one tournament to another! */
    oneTeamPerLineHelp: string;
    /** Please add a new team leader before leaving, or close the team. */
    onlyLeaderLeavesTeam: string;
    /** Leave team */
    quitTeam: string;
    /** Your join request was declined by a team leader. */
    requestDeclined: string;
    /** Subscribe to team messages */
    subToTeamMessages: string;
    /** A Swiss tournament that only members of your team can join */
    swissTournamentOverview: string;
    /** Team */
    team: string;
    /** This team already exists. */
    teamAlreadyExists: string;
    /** Team Battle */
    teamBattle: string;
    /** A battle of multiple teams, each player scores points for their team */
    teamBattleOverview: string;
    /** Full description visible on the team page. */
    teamDescriptionHelp: string;
    /** Brief description visible in team listings. Up to 200 chars. */
    teamIntroductionHelp: string;
    /** Team leaders */
    teamLeaders: I18nPlural;
    /** Recent members */
    teamRecentMembers: string;
    /** Teams */
    teams: string;
    /** Teams I lead */
    teamsIlead: string;
    /** Team tournament */
    teamTournament: string;
    /** An Arena tournament that only members of your team can join */
    teamTournamentOverview: string;
    /** This tournament is over, and the teams can no longer be updated. */
    thisTeamBattleIsOver: string;
    /** Upcoming tournaments */
    upcomingTournaments: string;
    /** Who do you want to kick out of the team? */
    whoToKick: string;
    /** Your join request will be reviewed by a team leader. */
    willBeReviewed: string;
    /** %s join requests */
    xJoinRequests: I18nPlural;
    /** You may want to link one of these upcoming tournaments? */
    youWayWantToLinkOneOfTheseTournaments: string;
  };
  tfa: {
    /** Authentication code */
    authenticationCode: string;
    /** Disable two-factor authentication */
    disableTwoFactor: string;
    /** Enable two-factor authentication */
    enableTwoFactor: string;
    /** Enter your password and the authentication code generated by the app to complete the setup. You will need an authentication code every time you log in. */
    enterPassword: string;
    /** If you cannot scan the code, enter the secret key %s manually into your app. */
    ifYouCannotScanEnterX: I18nFormat;
    /** Note: If you lose access to your two-factor authentication codes, you can do a %s via email. */
    ifYouLoseAccessTwoFactor: I18nFormat;
    /** Open the two-factor authentication app on your device to view your authentication code and verify your identity. */
    openTwoFactorApp: string;
    /** Scan the QR code with the app. */
    scanTheCode: string;
    /** Please enable two-factor authentication to secure your account at https://lixiangqi.com/account/twofactor. */
    setupReminder: string;
    /** Get an app for two-factor authentication. We recommend the following apps: */
    twoFactorAppRecommend: string;
    /** Two-factor authentication */
    twoFactorAuth: string;
    /** Two-factor authentication enabled */
    twoFactorEnabled: string;
    /** Two-factor authentication adds another layer of security to your account. */
    twoFactorHelp: string;
    /** You need your password and an authentication code from your authenticator app to disable two-factor authentication. */
    twoFactorToDisable: string;
  };
  threeKingdoms: {
    /** Accept invitation */
    accept: string;
    /** Accepted */
    accepted: string;
    /** %1$s. %2$s alternative */
    alternativeAt: I18nFormat;
    /** Analyse line */
    analyseLine: string;
    /** Three Kingdoms analysis board */
    analysis: string;
    /** Analysing selected line %1$s/%2$s… */
    analysisProgress: I18nFormat;
    /** Relative strength along the engine’s best line, not win probabilities. Equal positions share the bar equally. Eliminated kingdoms receive no share; a final draw splits the share between the remaining kingdoms. */
    balanceHelp: string;
    /** Wei — black */
    black: string;
    /** Board theme */
    boardTheme: string;
    /** Cancel */
    cancel: string;
    /** General captured; army appropriated */
    capture: string;
    /** Casual */
    casual: string;
    /** These players’ challenge or blocking preferences prevent this invitation. */
    challengeNotAllowed: string;
    /** This challenge is no longer available. */
    challengeUnavailable: string;
    /** Checkmate */
    checkmate: string;
    /** Choose two different players other than yourself. */
    chooseTwoDifferentPlayers: string;
    /** Your time has expired. */
    clockExpired: string;
    /** Play against computer */
    computer: string;
    /** Resign this game? */
    confirmResign: string;
    /** Continue variation */
    continueVariation: string;
    /** Army controlled by: %s */
    controls: I18nFormat;
    /** Link copied */
    copied: string;
    /** Decline invitation */
    decline: string;
    /** Depth %1$s · %2$s nodes */
    depth: I18nFormat;
    /** Download board image */
    downloadImage: string;
    /** Offer / accept draw */
    draw: string;
    /** Draw offered by: %s */
    drawOffered: I18nFormat;
    /** Edit board */
    edit: string;
    /** Eliminated — you can keep watching or leave at any time. */
    eliminated: string;
    /** Eliminated */
    eliminatedPlayer: string;
    /** No Three Kingdoms games yet. */
    emptyHistory: string;
    /** Engine analysis */
    engine: string;
    /** A functional Three Kingdoms engine. Its strength is experimental. */
    engineDescription: string;
    /** Thinking… */
    engineThinking: string;
    /** The engine could not load. Retry to continue. */
    engineUnavailable: string;
    /** The request could not be completed. Please try again. */
    error: string;
    /** Evaluation by kingdom */
    evaluation: string;
    /** Download game record */
    export: string;
    /** Fallen general — blocks movement; cannot move */
    fallenGeneral: string;
    /** Game finished */
    finished: string;
    /** Validate position */
    finishEditing: string;
    /** First position */
    first: string;
    /** Challenge Friend(s) */
    friends: string;
    /** Game not found. */
    gameNotFound: string;
    /** Wu — green */
    green: string;
    /** Game history */
    history: string;
    /** Import game record */
    import: string;
    /** That move is not legal. */
    invalidMove: string;
    /** Send both invitations */
    invite: string;
    /** Enable JavaScript to play or analyze Three Kingdoms. */
    javascriptRequired: string;
    /** Last position */
    last: string;
    /** Leave spectating */
    leave: string;
    /** Computer level */
    level: string;
    /** Watch live games */
    live: string;
    /** Load position */
    loadPosition: string;
    /** Play locally */
    localComputer: string;
    /** Sign in to play with other players and save games to your history. */
    login: string;
    /** Main line */
    mainLine: string;
    /** Main time (minutes per player) */
    mainTime: string;
    /** Older games */
    more: string;
    /** Move deadline (seconds) */
    moveTime: string;
    /** You must resolve check. Choose a safe destination. */
    mustResolveCheck: string;
    /** Next move */
    next: string;
    /** No safe escape. Play continues until your general is captured. */
    noSafeEscape: string;
    /** You have been eliminated. */
    notAnActivePlayer: string;
    /** You are spectating this game. */
    notAPlayer: string;
    /** Files run 1–9 from each territory’s left to right. Ranks run from riverbank to back rank: Shu A–E, Wu F–J, Wei K–O. Coordinates stay with the territory when the board rotates. */
    notationCoordinates: string;
    /** + advances toward the river in a piece’s own territory and toward the back rank in an opponent’s territory; − retreats. Army takeovers do not change these directions. A river crossing uses > and the exact destination: C2C>8K. Captures use the same notation. K, A, E, H, R, C, P mean general, advisor, elephant, horse, chariot, cannon, soldier. */
    notationCrossing: string;
    /** How to read the moves */
    notationGuide: string;
    /** The piece symbol shows its army; the column shows the player moving it. Every move starts with its file and rank: H2E+3 moves the horse on 2E forward to file 3; C2C=5 moves the cannon on 2C sideways to file 5. For straight advances or retreats, the final number counts steps. */
    notationLocal: string;
    /** It is not your turn. */
    notYourTurn: string;
    /** Finish your current real-time game before joining another queue. */
    ongoingGame: string;
    /** First friend’s username */
    opponentOne: string;
    /** Second friend’s username */
    opponentTwo: string;
    /** Waiting for acceptance */
    pending: string;
    /** Lost by perpetual check */
    perpetualcheck: string;
    /** Repeated checking can lose the game. Vary your attack. */
    perpetualWarning: string;
    /** Piece set */
    pieceSet: string;
    /** Place: %s */
    place: I18nFormat;
    /** Matchmaking is temporarily unavailable while your play restriction is active. */
    playbanned: string;
    /** One or both players are unavailable. */
    playersUnavailable: string;
    /** Position (TK1) */
    position: string;
    /** Position balance */
    positionBalance: string;
    /** Position %s */
    positionNumber: I18nFormat;
    /** Previous move */
    previous: string;
    /** Rated Three Kingdoms */
    rated: string;
    /** This account cannot join rated matchmaking. */
    ratedUnavailable: string;
    /** Read your message from the moderators before joining a rated game. */
    readModeratorMessage: string;
    /** Reconnecting… */
    reconnecting: string;
    /** Shu — red */
    red: string;
    /** Invite everyone to a rematch */
    rematch: string;
    /** Army removed */
    removedArmy: string;
    /** Remove piece */
    removePiece: string;
    /** Initial position */
    reset: string;
    /** Resign */
    resign: string;
    /** Resigned */
    resignation: string;
    /** Retry */
    retry: string;
    /** Return to live game */
    returnLive: string;
    /** Rotate board */
    rotate: string;
    /** Rules and how to play */
    rules: string;
    /** The generals are Shu 蜀 (red), Wu 吳 (green), and Wei 魏 (black). Green pieces use 向 for elephant, 礮 for cannon, and 勇 for soldier. Each army has one general, two advisors, two elephants, two horses, two chariots, two cannons, and five soldiers. */
    rulesArmies: string;
    /** Keep your general safe. If checked, you must remove every attack whenever a safe response exists. With three active players only, if no safe response exists, you may continue with a mechanically valid move even while checked. A general capture must still leave the captor safe after takeover. The captor receives every army controlled by the defeated player, without an extra turn or time award. Pieces retain their colors and movement directions. */
    rulesCapture: string;
    /** These are LiXiangQi’s published rules for this release. Historical and online three-player xiangqi games use several incompatible rule sets. */
    rulesConvention: string;
    /** All active players must accept an agreed draw. Otherwise threefold repetition draws, except for unilateral perpetual check. A position includes the player to move, pieces, controllers, active generals, and stalemate credit. After 180 quiet moves with three players, or 120 in the duel, the game draws. Captures, soldier moves, and eliminations reset the count. The match also draws at 1,500 moves. Decisive results take precedence over move-limit draws. */
    rulesDraw: string;
    /** Once two players remain, moves exposing your general are illegal. Complete all ownership and removal changes, then judge the player whose turn begins. Checkmate or stalemate loses immediately; the general need not be captured. Placements are first, second, and third. Eliminated players may watch or leave freely. */
    rulesDuel: string;
    /** An uncaptured general left after an awarded army transfer becomes a fallen general. It stays on its square as an inactive blocker and cannon screen. It cannot move, attack, or create a facing-generals restriction. An enemy may capture it, but this does not eliminate its controller or transfer the army again. Only the controller’s original active general remains royal. */
    rulesFallen: string;
    /** A general may capture an unobstructed opposing general along a logical file, including across the river. It then occupies that palace; ordinary general moves must stay within a palace. */
    rulesFlyingGeneral: string;
    /** Three armies of 16 pieces compete on the existing 135-point board. Red Shu moves first, then green Wu, then black Wei. There are no bannermen or promotions. */
    rulesIntro: string;
    /** Chariots and cannons follow logical ranks and files, including their bends. Cannons need one screen to capture. Horses have blocked legs; elephants have blocked eyes and stay in their original territory. Advisors stay in their original palace. The center file can cross toward either opponent. */
    rulesMovement: string;
    /** On a third occurrence of the same position, a player who checked the same opponent on every one of their own turns through both repetition cycles is a perpetual checker. If exactly one player qualifies, that player loses and the continuously checked opponent receives the army. If there are multiple qualifying players, the result is a draw. If more than one opponent was continuously checked, next-turn order decides the recipient. Repeated chasing uses the ordinary threefold draw. These are the variant’s own repetition rules, not the ordinary Tiantian chase rules. */
    rulesPerpetual: string;
    /** Rated matchmaking uses a separate Three Kingdoms rank. Placements are compared with both opponents once; equally ranked players receive +20, 0, and −20 points before the rank floor. A tied final duel preserves third place and shares first and second. Friends can choose rated play with three human players and the pool clock. Computer games are casual. */
    rulesRating: string;
    /** Soldiers advance toward the river. After crossing, they can move sideways or toward the entered territory’s home edge. They cannot return across a river or cross into a third territory. Appropriation does not change this direction. */
    rulesSoldier: string;
    /** Stalemate is a loss, not a draw: when your turn begins, if you are not checked but have no safe move, you lose. The opponent whose move removed the last safe move receives the army, unless another move restored an escape in the meantime. An unrelated intervening move does not steal credit. If no opponent caused the condition, the army is removed. There are no pass turns. A checked player with no safe response and no mechanically valid continuation also loses; allocation follows the checked-timeout rule. */
    rulesStalemate: string;
    /** Turns remain Shu, Wu, Wei, skipping eliminated players. Check does not interrupt turn order or grant immunity. The third player may rescue an opponent by changing the position, or may capture an exposed general before its owner gets a turn. Reassess safe responses when the player’s turn arrives. */
    rulesTurnOrder: string;
    /** Timeout or resignation eliminates a player immediately. If one opponent is checking that player, that opponent receives the army. If both are checking, the checking player due to move first receives it. If neither is checking, the departing army is removed. Disconnection alone does not eliminate a player: the clock continues. Expiry of either the main clock or move deadline loses. Off-turn resignation never restarts another player’s clock. */
    rulesWithdrawal: string;
    /** Save analysis */
    save: string;
    /** Analysis saved */
    saved: string;
    /** Search depth */
    searchDepth: string;
    /** Search runs on this device, up to the selected depth and a bounded work limit. The displayed depth is the last fully completed search. */
    searchHelp: string;
    /** Waiting for two opponents… */
    searching: string;
    /** Use a bot as the second opponent */
    secondOpponentBot: string;
    /** Select a position in the evaluation graph */
    selectPosition: string;
    /** Copy position link */
    share: string;
    /** Shu */
    shu: string;
    /** Spectating */
    spectating: string;
    /** No legal moves */
    stalemate: string;
    /** The game changed. The latest position has been loaded. */
    staleRevision: string;
    /** Start game */
    start: string;
    /** Request / accept takeback */
    takeback: string;
    /** Takeback requested by: %s */
    takebackOffered: I18nFormat;
    /** A takeback is unavailable here. */
    takebackUnavailable: string;
    /** 15 minutes per player · 60 seconds per move · no increment */
    timeControl: string;
    /** Time expired */
    timeout: string;
    /** Game of the Three Kingdoms */
    title: string;
    /** Choose 7, 10, or 15 minutes, with no increment and a 60-second move limit. All tournament games are casual. Team battles require three different teams in each game. */
    tournamentClock: string;
    /** Three players per game. First place earns 4 points, second 2, and third 0. Tied places share their points. There are no streak or berserk bonuses. Only games finished before the tournament ends count. Games still in progress may continue afterward. */
    tournamentRules: string;
    /** To move: %s */
    turn: I18nFormat;
    /** Variation */
    variation: string;
    /** Players waiting: %s */
    waitingCount: I18nFormat;
    /** Wei */
    wei: string;
    /** Wu */
    wu: string;
    /** Your kingdom */
    yourKingdom: string;
  };
  timeago: {
    /** completed */
    completed: string;
    /** in %s days */
    inNbDays: I18nPlural;
    /** in %s hours */
    inNbHours: I18nPlural;
    /** in %s minutes */
    inNbMinutes: I18nPlural;
    /** in %s months */
    inNbMonths: I18nPlural;
    /** in %s seconds */
    inNbSeconds: I18nPlural;
    /** in %s weeks */
    inNbWeeks: I18nPlural;
    /** in %s years */
    inNbYears: I18nPlural;
    /** just now */
    justNow: string;
    /** %s days ago */
    nbDaysAgo: I18nPlural;
    /** %s hours ago */
    nbHoursAgo: I18nPlural;
    /** %s hours remaining */
    nbHoursRemaining: I18nPlural;
    /** %s minutes ago */
    nbMinutesAgo: I18nPlural;
    /** %s minutes remaining */
    nbMinutesRemaining: I18nPlural;
    /** %s months ago */
    nbMonthsAgo: I18nPlural;
    /** %s weeks ago */
    nbWeeksAgo: I18nPlural;
    /** %s years ago */
    nbYearsAgo: I18nPlural;
    /** right now */
    rightNow: string;
  };
  tourname: {
    /** Classical Shield */
    classicalShield: string;
    /** Classical Shield Arena */
    classicalShieldArena: string;
    /** Daily Classical */
    dailyClassical: string;
    /** Daily Classical Arena */
    dailyClassicalArena: string;
    /** Daily Rapid */
    dailyRapid: string;
    /** Daily Rapid Arena */
    dailyRapidArena: string;
    /** Daily %s */
    dailyX: I18nFormat;
    /** Daily %s Arena */
    dailyXArena: I18nFormat;
    /** Eastern Classical */
    easternClassical: string;
    /** Eastern Classical Arena */
    easternClassicalArena: string;
    /** Eastern Rapid */
    easternRapid: string;
    /** Eastern Rapid Arena */
    easternRapidArena: string;
    /** Eastern %s */
    easternX: I18nFormat;
    /** Eastern %s Arena */
    easternXArena: I18nFormat;
    /** Elite %s */
    eliteX: I18nFormat;
    /** Elite %s Arena */
    eliteXArena: I18nFormat;
    /** Hourly Rapid */
    hourlyRapid: string;
    /** Hourly Rapid Arena */
    hourlyRapidArena: string;
    /** Hourly %s */
    hourlyX: I18nFormat;
    /** Hourly %s Arena */
    hourlyXArena: I18nFormat;
    /** Monthly Classical */
    monthlyClassical: string;
    /** Monthly Classical Arena */
    monthlyClassicalArena: string;
    /** Monthly Rapid */
    monthlyRapid: string;
    /** Monthly Rapid Arena */
    monthlyRapidArena: string;
    /** Monthly %s */
    monthlyX: I18nFormat;
    /** Monthly %s Arena */
    monthlyXArena: I18nFormat;
    /** Rapid Shield */
    rapidShield: string;
    /** Rapid Shield Arena */
    rapidShieldArena: string;
    /** Weekly Classical */
    weeklyClassical: string;
    /** Weekly Classical Arena */
    weeklyClassicalArena: string;
    /** Weekly Rapid */
    weeklyRapid: string;
    /** Weekly Rapid Arena */
    weeklyRapidArena: string;
    /** Weekly %s */
    weeklyX: I18nFormat;
    /** Weekly %s Arena */
    weeklyXArena: I18nFormat;
    /** %s Arena */
    xArena: I18nFormat;
    /** %s Shield */
    xShield: I18nFormat;
    /** %s Shield Arena */
    xShieldArena: I18nFormat;
    /** %s Team Battle */
    xTeamBattle: I18nFormat;
    /** Yearly Classical */
    yearlyClassical: string;
    /** Yearly Classical Arena */
    yearlyClassicalArena: string;
    /** Yearly Rapid */
    yearlyRapid: string;
    /** Yearly Rapid Arena */
    yearlyRapidArena: string;
    /** Yearly %s */
    yearlyX: I18nFormat;
    /** Yearly %s Arena */
    yearlyXArena: I18nFormat;
  };
  traffic: {
    /** Game aborted */
    aborted: string;
    /** Accepted */
    accepted: string;
    /** Registrations */
    accounts: string;
    /** Registrations are successful account creations. Historical registrations are reconstructed from remaining account records; deleted accounts cannot be reconstructed. The saved-account census below includes defaults and distinguishes enabled non-bot accounts from the full recorded account population. */
    accountsHelp: string;
    /** Traffic & acquisition */
    acquisition: string;
    /** Compare sources by engagement and successful activity as well as visitor counts. Country, region and city are approximate network locations; unknown locations stay visible. Sources are session-attributed when collection is available. */
    acquisitionHelp: string;
    /** Accounts with observed activation */
    activated: string;
    /** Activity */
    activity: string;
    /** All categories */
    all: string;
    /** Anonymous visitors */
    anonymous: string;
    /** Appearance */
    appearance: string;
    /** Appearance changes */
    appearance_changed: string;
    /** Compare board time, users, selection changes and saved-account share. A short-lived selection may reflect experimentation or poor fit; compare meaningful usage before retiring an option. All options and labels come from the site catalogs automatically. */
    appearanceHelp: string;
    /** Apply filters */
    apply: string;
    /** Search attempt cohort */
    attemptCohort: string;
    /** Audience */
    audience: string;
    /** Audio */
    audio: string;
    /** Audio setting changes */
    audio_changed: string;
    /** Enabled music, enabled effects, selected packs and actual music playback are separate measurements. Playback depends on volume, browser autoplay and tab ownership. Percentages of time use measured engaged time as the denominator; they do not describe all registered accounts. */
    audioHelp: string;
    /** Latest observed setting per registered browser in the last 30 days. Account counts deduplicate people across their observed browsers and count enabled if any recent browser is enabled. Users can have different settings on different browsers. This is not a census of all accounts. */
    audioSnapshotHelp: string;
    /** Background image */
    background: string;
    /** Mean observed use before switching */
    beforeSwitch: string;
    /** Board style */
    board: string;
    /** Active board time */
    boardMs: string;
    /** Board + pieces */
    boardPieces: string;
    /** Server events waiting in memory */
    buffered: string;
    /** Campaign */
    campaign: string;
    /** City */
    city: string;
    /** Collection errors */
    client_error: string;
    /** Mean CLS (sampled) */
    clsMilli: string;
    /** Attempts accepted in the selected period, with outcomes as of now. Repeated observations are deduplicated by attempt. Unresolved includes interrupted collection or service restarts and is not automatically counted as abandonment. */
    cohortNotes: string;
    /** Cohort size */
    cohortSize: string;
    /** Resolved color scheme */
    colorScheme: string;
    /** Full appearance combination */
    combination: string;
    /** Compare previous period */
    compare: string;
    /** Changed component */
    component: string;
    /** Country */
    country: string;
    /** Known crawlers, optional browser privacy opt-outs and administrators are excluded from browser collection by default. Anonymous identities cannot be reliably linked across devices or cleared storage. Tracking provides evidence for investigation, not proof of a design problem. */
    coverageNotes: string;
    /** Button clicks */
    cta_clicked: string;
    /** Button exposures */
    cta_exposed: string;
    /** Cumulative total */
    cumulative: string;
    /** All-audience registration charts include observed registrations before the selected period. Category charts accumulate within the selected period. Historical backfill covers surviving account records only. */
    cumulativeNotes: string;
    /** Recent registered browser settings */
    currentAudio: string;
    /** Daily */
    day: string;
    /** Day 1 return */
    dayOne: string;
    /** Day 7 return */
    daySeven: string;
    /** Day 30 return */
    dayThirty: string;
    /** Definitions and limitations */
    definitions: string;
    /** Device class */
    device: string;
    /** Puzzle difficulty */
    difficulty: string;
    /** Break down by */
    dimension: string;
    /** Server events dropped since restart */
    dropped: string;
    /** Accounts with effects enabled on a recent browser */
    effectsAccounts: string;
    /** Effects enabled */
    effectsEnabled: string;
    /** Time with effects enabled */
    effectsEnabledMs: string;
    /** Engaged time with effects enabled */
    effectsShare: string;
    /** Collector enabled */
    enabled: string;
    /** Engaged time */
    engagedMs: string;
    /** Engaged / visible time */
    engagement: string;
    /** Error category */
    error: string;
    /** Approximate 95% interval */
    estimateRange: string;
    /** Everyone */
    everyone: string;
    /** Export categories (CSV) */
    exportCsv: string;
    /** Game reached first move */
    firstMove: string;
    /** From */
    from: string;
    /** Games ended */
    game_completed: string;
    /** IP Geolocation by DB-IP */
    geoAttribution: string;
    /** Geography database available */
    geoAvailable: string;
    /** Interval */
    grain: string;
    /** Hourly */
    hour: string;
    /** hours */
    hoursUnit: string;
    /** Mean INP (sampled) */
    inpMs: string;
    /** Investigate high-traffic pages with low engagement before smaller pages. */
    insightPage: string;
    /** Use larger samples and compare periods before deciding to remove a style. */
    insightSamples: string;
    /** Understand where visitors come from, what they do, and where their experience can improve. */
    intro: string;
    /** Site language */
    language: string;
    /** Mean LCP (sampled) */
    lcpMs: string;
    /** Left queue */
    left: string;
    /** Lesson practice actions */
    lesson_practice: string;
    /** Lessons started */
    lesson_started: string;
    /** Unable to load this report. Try a shorter date range or a coarser interval, then retry. */
    loadError: string;
    /** Loading report… */
    loading: string;
    /** Matchmaking */
    matchmaking: string;
    /** Follow exposure → click → room → accepted search → pairing → round ready. These time-window counts are not a conversion funnel: attempts can cross the selected dates. Use the attempt cohort below for pairing rates and unresolved searches. Wait percentiles are histogram upper bounds among paired searches, not promises about future waits. */
    matchmakingHelp: string;
    /** Mean visible visit duration */
    meanVisit: string;
    /** Measurement */
    measurement: string;
    /** Engagement ends after two minutes without interaction, excludes hidden tabs and gives one tab attention ownership. Visible time can include reading or thinking. Sleeping-device gaps are discarded. Unique estimates are merged across time, never summed. Cumulative charts are available only for additive measures. */
    measurementNotes: string;
    /** Measurement installed */
    measurementStartedAt: string;
    /** Campaign medium */
    medium: string;
    /** Mode */
    mode: string;
    /** Monthly */
    month: string;
    /** Music track */
    music: string;
    /** Accounts with music enabled on a recent browser */
    musicAccounts: string;
    /** Music enabled */
    musicEnabled: string;
    /** Time with music enabled */
    musicEnabledMs: string;
    /** Actual music playback time */
    musicPlayingMs: string;
    /** Engaged time with music enabled */
    musicShare: string;
    /** No previous-period baseline */
    noBaseline: string;
    /** No observations match these filters. Check collection health and the measurement start date. */
    noData: string;
    /** Notation sessions finished */
    notation_finished: string;
    /** Notation sessions started */
    notation_started: string;
    /** Recently observed accounts */
    observedAccounts: string;
    /** Oldest unprocessed event */
    oldestPendingAt: string;
    /** Outcome */
    outcome: string;
    /** Overview */
    overview: string;
    /** Start with the trend, then compare the previous period and open a category. Visitor estimates identify browsers, not individual people. A person using multiple devices can appear more than once. */
    overviewHelp: string;
    /** Page views */
    page: string;
    /** Pages & engagement */
    pages: string;
    /** Find pages with substantial traffic but little engagement. A quick exit is a completed observed visit with under 10 seconds of visible time and no tracked activity. Visible reading time and active interaction time are separate; short visits can also mean visitors found what they needed. */
    pagesHelp: string;
    /** Paired */
    paired: string;
    /** Pairing rate */
    pairingRate: string;
    /** Observed identities (estimated) */
    participants: string;
    /** Not available yet */
    pending: string;
    /** Performance observations */
    performance: string;
    /** Performance is sampled on 10% of page loads using web-vitals. Each metric uses its first finalized observation per navigation; later visibility periods can differ. Missing/unsupported measurements are excluded, not zeros. Browser coverage and small samples limit comparisons. */
    performanceNotes: string;
    /** Piece style */
    pieces: string;
    /** Button placement */
    placement: string;
    /** Engaged time with music playing */
    playingShare: string;
    /** Time control */
    pool: string;
    /** Previous period */
    previousPeriod: string;
    /** LiXiangQi measures page usage, approximate network location, gameplay and appearance preferences to improve the site. Optional browser measurement uses a pseudonymous browser identifier. It does not record keystroke contents, custom image URLs, full referrer URLs or session recordings. Browser privacy signals are respected. */
    privacyDescription: string;
    /** Disable optional traffic measurement on this browser */
    privacyDisable: string;
    /** Analytics records are kept indefinitely. Disabling optional browser measurement stops future browser observations on this browser; it does not erase previously recorded data. Aggregate operational activity and saved-account preference statistics remain available to administrators. */
    privacyRetention: string;
    /** Traffic measurement preferences */
    privacyTitle: string;
    /** Last processing check */
    processedAt: string;
    /** Puzzle results submitted */
    puzzle_completed: string;
    /** Next-puzzle actions */
    puzzle_next: string;
    /** Puzzles presented */
    puzzle_presented: string;
    /** Practice retries */
    puzzle_retry: string;
    /** Solutions revealed */
    puzzle_revealed: string;
    /** Puzzle review entries */
    puzzle_review: string;
    /** Puzzles with a first move */
    puzzle_started: string;
    /** Puzzles & learning */
    puzzles: string;
    /** Puzzle presentations, first moves, submitted results, solution reveals and next-puzzle actions answer different questions. Solving time excludes review and hidden tabs. A selected puzzle theme differs from the puzzle’s overlapping classification tags. Notation sessions include anonymous practice. */
    puzzlesHelp: string;
    /** Data quality */
    quality: string;
    /** Check processing freshness, collection loss and unknown categories before interpreting changes. Collection is optional and can be blocked. Server outcomes and browser observations have different coverage; the absence of a browser event does not prove the absence of activity. */
    qualityHelp: string;
    /** Quick-exit visits */
    quickExit: string;
    /** Referring domain */
    referrer: string;
    /** Region */
    region: string;
    /** Registered users */
    registered: string;
    /** Recently observed registered browsers */
    registeredBrowsers: string;
    /** Rejected batches since restart */
    rejected: string;
    /** Retention */
    retention: string;
    /** Return activity */
    retentionCohort: string;
    /** Accounts created since measurement began, within the selected range, and meaningful activity on reporting-calendar days 1, 7 and 30 after signup. Only fully elapsed follow-up days enter each denominator. This cohort covers all accounts regardless of the audience/category controls above; cells smaller than ten are withheld. Activation means an accepted puzzle result, a played game, a completed lesson or a completed notation session. Historical or blocked browser activity is unobservable, not proof that a person never returned. */
    retentionHelp: string;
    /** Events, durations, hourly summaries and historical snapshots are retained indefinitely. No age-based deletion or TTL index is used. */
    retentionNotes: string;
    /** Room entries */
    room_entered: string;
    /** Round handoff failures */
    round_failed: string;
    /** Round interface ready */
    round_ready: string;
    /** Game board ready */
    roundReady: string;
    /** Save */
    save: string;
    /** Saved account preferences */
    savedPreferences: string;
    /** Accepted searches */
    search_accepted: string;
    /** Client cancellations */
    search_cancelled: string;
    /** Search clicks */
    search_clicked: string;
    /** Failed search requests */
    search_failed: string;
    /** Cancelled / disconnected searches */
    search_left: string;
    /** Paired searches */
    search_paired: string;
    /** seconds */
    secondsUnit: string;
    /** Observed selection episodes ending in a switch */
    selectionEpisodes: string;
    /** Switch durations measure observed use on this browser before switching: board-visible engagement for boards/pieces, foreground engagement for other options. Episodes can span page loads. Ongoing selections, cleared storage, offline periods and other devices are incomplete evidence; this is not time since an account saved a preference. Use the transition breakdown to identify the previous and next option. */
    selectionNotes: string;
    /** Sessions (estimated) */
    sessions: string;
    /** Share of category total */
    share: string;
    /** City categories and timeline buckets with fewer than 10 measured subjects are withheld. Missing buckets are not evidence of zero traffic. */
    smallCellsNotes: string;
    /** Fewer than 10 eligible accounts */
    smallSample: string;
    /** Last completed census (UTC) */
    snapshotDate: string;
    /** Daily census of enabled, non-bot accounts, including accounts using default settings. Country here is a self-selected profile flag, not a measured network location. Local browser audio toggles are not saved account preferences. */
    snapshotNotes: string;
    /** Puzzle solving time */
    solvingMs: string;
    /** Sound effects pack */
    sound: string;
    /** Campaign source */
    source: string;
    /** Top 100 categories, ordered by the selected measurement. Click a category to view its timeline. Category visitor shares can overlap when a browser uses multiple options or visits multiple pages. Export includes all matching categories within the query budget. */
    tableNotes: string;
    /** Selected puzzle theme */
    theme: string;
    /** UI + background */
    themeBackground: string;
    /** Traffic Stats */
    title: string;
    /** Through */
    to: string;
    /** Style transition */
    transition: string;
    /** UI theme */
    uiTheme: string;
    /** Unresolved */
    unresolved: string;
    /** Last processing check */
    updated: string;
    /** New registrations */
    user_registered: string;
    /** Calendar boundaries: UTC */
    utc: string;
    /** versus previous period */
    versusPrevious: string;
    /** Visible page time */
    visibleMs: string;
    /** Completed observed visits */
    visit_closed: string;
    /** Distinct browsers (estimated) */
    visitors: string;
    /** Median paired wait (upper bound) */
    waitP50: string;
    /** 90th percentile paired wait (upper bound) */
    waitP90: string;
    /** 95th percentile paired wait (upper bound) */
    waitP95: string;
    /** Weekly */
    week: string;
    /** Yearly */
    year: string;
  };
  ublog: {
    /** Article language */
    articleLanguage: string;
    /** %s blog posts */
    blogPosts: I18nPlural;
    /** Our simple tips to write great blog posts */
    blogTips: string;
    /** By Lixiangqi */
    byLichess: string;
    /** By month */
    byMonth: string;
    /** By topic */
    byTopic: string;
    /** Community */
    community: string;
    /** Continue reading this post */
    continueReadingPost: string;
    /** Enable comments */
    createBlogDiscussion: string;
    /** A forum topic will be created for people to comment on your post */
    createBlogDiscussionHelp: string;
    /** Delete this blog post permanently */
    deleteBlog: string;
    /** Discuss this blog post in the forum */
    discussThisBlogPostInTheForum: string;
    /** Drafts */
    drafts: string;
    /** Edit your blog post */
    editYourBlogPost: string;
    /** Image alternative text */
    imageAlt: string;
    /** Image credit */
    imageCredit: string;
    /** Anything inappropriate could get your account closed. */
    inappropriateContentAccountClosed: string;
    /** Latest blog posts */
    latestBlogPosts: string;
    /** Lixiangqi blog posts in %s */
    lichessBlogPostsFromXYear: I18nFormat;
    /** Liked blog posts */
    likedBlogs: string;
    /** My blog */
    myBlog: string;
    /** My friends */
    myFriends: string;
    /** My likes */
    myLikes: string;
    /** %s views */
    nbViews: I18nPlural;
    /** New post */
    newPost: string;
    /** No drafts to show. */
    noDrafts: string;
    /** No posts in this blog, yet. */
    noPostsInThisBlogYet: string;
    /** LiXiangQi */
    officialBlog: string;
    /** Official LiXiangQi post */
    officialPost: string;
    /** Blog moderators can promote community posts. Changing an existing official designation or publishing an official draft requires the author's official posting permission. */
    officialPostPermissionRequired: string;
    /** Original article */
    originalArticle: string;
    /** Post body */
    postBody: string;
    /** Post intro */
    postIntro: string;
    /** Post title */
    postTitle: string;
    /** Previous blog posts */
    previousBlogPosts: string;
    /** Publish as an official LiXiangQi post */
    publishAsOfficial: string;
    /** Published posts appear in the LiXiangQi blog. The original author is preserved; other official publishers cannot edit the post. */
    publishAsOfficialHelp: string;
    /** Published */
    published: string;
    /** Published %s blog posts */
    publishedNbBlogPosts: I18nPlural;
    /** If checked, the post will be listed on your blog. If not, it will be private and remain in your draft posts */
    publishHelp: string;
    /** Publish on your blog */
    publishOnYourBlog: string;
    /** Publish translation */
    publishTranslation: string;
    /** Review: %s */
    reviewedBy: I18nFormat;
    /** Please only post safe and respectful content. Do not copy someone else's content. */
    safeAndRespectfulContent: string;
    /** It is safe to use images from the following websites: */
    safeToUseImages: string;
    /** Save draft */
    saveDraft: string;
    /** Select the topics your post is about */
    selectPostTopics: string;
    /** Sticky post */
    stickyPost: string;
    /** When selected, this post will be listed first on your blog and on your profile. */
    stickyPostHelp: string;
    /** This is a draft */
    thisIsADraft: string;
    /** This post is published */
    thisPostIsPublished: string;
    /** Translation: %s */
    translatedBy: I18nFormat;
    /** The article or translation changed. Reload the editor before saving. */
    translationConflict: string;
    /** The original has changed. This translation is awaiting review. */
    translationNeedsReview: string;
    /** Translation first published */
    translationPublished: string;
    /** I have reviewed this edition against the current original for language, technical accuracy, and rendered content. */
    translationReviewed: string;
    /** Review this edition before publishing it. */
    translationReviewRequired: string;
    /** Translations */
    translations: string;
    /** This article is not available in your preferred language. Choose an available edition below. */
    translationUnavailable: string;
    /** Translation updated */
    translationUpdated: string;
    /** Translator */
    translator: string;
    /** Unpublish translation */
    unpublishTranslation: string;
    /** Upload an image for your post */
    uploadAnImageForYourPost: string;
    /** You can also use images that you made yourself, pictures you took, screenshots of Lixiangqi... anything that is not copyrighted by someone else. */
    useImagesYouMadeYourself: string;
    /** View all %s posts */
    viewAllNbPosts: I18nPlural;
    /** %s's Blog */
    xBlog: I18nFormat;
    /** %1$s published %2$s */
    xPublishedY: I18nFormat;
    /** You are blocked by the blog author. */
    youBlockedByBlogAuthor: string;
  };
  variant: {
    /** Giveaway Xiangqi */
    antichess: string;
    /** Lose all your pieces (or get stalemated) to win the game. */
    antichessTitle: string;
    /** Atomic */
    atomic: string;
    /** Nuke your opponent's king to win. */
    atomicTitle: string;
    /** Randomized Xiangqi */
    chess960: string;
    /** The starting position of the home rank pieces is randomised. */
    chess960Title: string;
    /** Crazyhouse */
    crazyhouse: string;
    /** Captured pieces can be dropped back on the board instead of moving a piece. */
    crazyhouseTitle: string;
    /** From Position */
    fromPosition: string;
    /** Standard Xiangqi from a custom position */
    fromPositionTitle: string;
    /** Horde */
    horde: string;
    /** One side has a large number of pawns, the other has a normal army. */
    hordeTitle: string;
    /** King of the Hill */
    kingOfTheHill: string;
    /** Bring your King to the centre to win the game. */
    kingOfTheHillTitle: string;
    /** Racing Kings */
    racingKings: string;
    /** Get your king to the other side of the board to win. */
    racingKingsTitle: string;
    /** Standard */
    standard: string;
    /** Chinese chess */
    standardTitle: string;
    /** Three-Check */
    threeCheck: string;
    /** Check your opponent 3 times to win the game. */
    threeCheckTitle: string;
  };
  video: {
    /** All %s video tags */
    allNbVideoTags: I18nFormat;
    /** All videos are free for everyone. */
    allVideosAreFree: string;
    /** Back to videos */
    backToVideos: string;
    /** Explore videos by level and topic. */
    browseByLevel: string;
    /** Xiangqi videos */
    chessVideos: string;
    /** Recommended order */
    curatedOrder: string;
    /** Edit tag */
    editTag: string;
    /** Free Xiangqi videos */
    freeChessVideos: string;
    /** free for all */
    freeForAll: string;
    /** Views count signed-in viewers on LiXiangQi. */
    libraryViewsHelp: string;
    /** Manage tags */
    manageTags: string;
    /** Most viewed on LiXiangQi */
    mostViewed: string;
    /** Move down */
    moveDown: string;
    /** Move up */
    moveUp: string;
    /** %s videos found */
    nbVideosFound: I18nPlural;
    /** No videos for these tags: */
    noVideosForTheseTags: string;
    /** Reorder videos */
    reorderVideos: string;
    /** Save order */
    saveOrder: string;
    /** See all */
    seeAll: string;
    /** Select tags to filter the videos. */
    selectTagsToFilter: string;
    /** Tag description */
    tagDescription: string;
    /** Arrange the sections on the Videos page. Drag rows by their handles or use the arrow buttons. Select a tag to edit its description and video order. */
    tagOrderHelp: string;
    /** That's all we have for these tags: */
    thatsAllWeGotForTheseTags: string;
    /** That's all we have for this search: "%s" */
    thatsAllWeGotForThisSearchX: I18nFormat;
    /** Title */
    titleOrder: string;
    /** Videos with an unknown upload date appear last. */
    uploadDateHelp: string;
    /** Upload date (newest) */
    uploadNewest: string;
    /** Upload date (oldest) */
    uploadOldest: string;
    /** Video not found! */
    videoNotFound: string;
    /** Set the recommended order within this tag. Drag rows by their handles or use the arrow buttons. */
    videoOrderHelp: string;
    /** View more tags */
    viewMoreTags: string;
    /** We have carefully selected %s videos so far! */
    weHaveCarefullySelectedX: I18nFormat;
    /** %1$s by %2$s */
    xByY: I18nFormat;
    /** %s curated Xiangqi videos */
    xCuratedChessVideos: I18nFormat;
    /** %s free, carefully curated Xiangqi videos */
    xFreeCarefullyCurated: I18nFormat;
    /** %1$s with tags %2$s */
    xWithTagsY: I18nFormat;
  };
  voiceCommands: {
    /** Cancel timer or deny a request */
    cancelTimerOrDenyARequest: string;
    /** Castle (either side) */
    castle: string;
    /** Use the %1$s button to toggle voice recognition, the %2$s button to open this help dialog, and the %3$s menu to change speech settings. */
    instructions1: I18nFormat;
    /** We show arrows for multiple moves when we are not sure. Speak the colour or number of a move arrow to select it. */
    instructions2: string;
    /** If an arrow shows a sweeping radar, that move will be played when the circle is complete. During this time, you may only say %1$s to play the move immediately, %2$s to cancel, or speak the colour/number of a different arrow. This timer can be adjusted or turned off in settings. */
    instructions3: I18nFormat;
    /** Enable %s in noisy surroundings. Hold Shift when speaking commands while this option is active. */
    instructions4: I18nFormat;
    /** Use the phonetic alphabet to improve recognition of Xiangqiboard files. */
    instructions5: string;
    /** %s explains the voice move settings in detail. */
    instructions6: I18nFormat;
    /** Move to e4 or select e4 piece */
    moveToE4OrSelectE4Piece: string;
    /** Phonetic alphabet is best */
    phoneticAlphabetIsBest: string;
    /** Play preferred move or confirm something */
    playPreferredMoveOrConfirmSomething: string;
    /** Select or capture a bishop */
    selectOrCaptureABishop: string;
    /** Show puzzle solution */
    showPuzzleSolution: string;
    /** Sleep (if wake word enabled) */
    sleep: string;
    /** Take rook with queen */
    takeRookWithQueen: string;
    /** This blog post */
    thisBlogPost: string;
    /** Turn off voice recognition */
    turnOffVoiceRecognition: string;
    /** Voice commands */
    voiceCommands: string;
    /** Watch the video tutorial */
    watchTheVideoTutorial: string;
  };
}
