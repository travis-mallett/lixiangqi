import { h, type VNode } from 'snabbdom';

import { timeago } from 'lib/i18n';
import { chatPath, inboxDisplayName } from 'lib/inboxUrl';
import { licon } from 'lib/licon';
import { svgIcon, type DataIcon } from 'lib/svgIcon';
import { icon } from 'lib/view';

import type { Notification, Renderer, Renderers } from './interfaces';

export default function makeRenderers(): Renderers {
  return {
    threeKingdomsChallenge: {
      html: n =>
        generic(n, n.content.url, svgIcon.Challenge, [
          h('span', [h('strong', i18n.site.threeKingdoms), drawTime(n)]),
          h(
            'span',
            n.content.started
              ? i18n.site.threeKingdomsReady
              : i18n.site.threeKingdomsInvitation(userFullName(n.content.invitedBy)),
          ),
        ]),
      text: n =>
        n.content.started
          ? i18n.site.threeKingdomsReady
          : i18n.site.threeKingdomsInvitation(userFullName(n.content.invitedBy)),
    },
    streamStart: {
      html: n =>
        generic(n, `/streamer/${n.content.sid}?redirect=1`, licon.Mic, [
          h('span', [h('strong', n.content.name), drawTime(n)]),
          h('span', i18n.site.startedStreaming),
        ]),
      text: n => i18n.site.xStartedStreaming(n.content.streamerName),
    },
    genericLink: {
      html: n =>
        generic(n, n.content.url, n.content.icon, [
          h('span', [h('strong', n.content.title), drawTime(n)]),
          h('span', n.content.text),
        ]),
      text: n => n.content.title || n.content.text,
    },
    broadcastRound: {
      html: n =>
        generic(n, n.content.url, licon.RadioTower, [
          h('span', [h('strong', n.content.title), drawTime(n)]),
          h('span', n.content.text),
        ]),
      text: n => n.content.title || n.content.text,
    },
    mention: {
      html: n =>
        generic(n, `/forum/redirect/post/${n.content.postId}`, licon.BubbleConvo, [
          h('span', [h('strong', userFullName(n.content.mentionedBy)), drawTime(n)]),
          h('span', i18n.site.mentionedYouInX(n.content.topic)),
        ]),
      text: n => i18n.site.xMentionedYouInY(userFullName(n.content.mentionedBy), n.content.topic),
    },
    invitedStudy: {
      html: n =>
        generic(n, '/study/' + n.content.studyId, licon.StudyBoard, [
          h('span', [h('strong', userFullName(n.content.invitedBy)), drawTime(n)]),
          h('span', i18n.site.invitedYouToX(n.content.studyName)),
        ]),
      text: n => i18n.site.xInvitedYouToY(userFullName(n.content.invitedBy), n.content.studyName),
    },
    privateMessage: {
      html: n =>
        generic(n, chatPath(n.content.thread ?? n.content.user!.name), licon.BubbleSpeech, [
          h('span', [h('strong', messageSender(n)), drawTime(n)]),
          h('span', n.content.text),
        ]),
      text: n => messageSender(n) + ': ' + n.content.text,
    },
    teamJoined: {
      html: n =>
        generic(n, '/team/' + n.content.id, licon.Group, [
          h('span', [h('strong', n.content.name), drawTime(n)]),
          h('span', i18n.site.youAreNowPartOfTeam),
        ]),
      text: n => i18n.site.youHaveJoinedTeamX(n.content.name),
    },
    titledTourney: {
      html: n =>
        generic(n, '/tournament/' + n.content.id, licon.Trophy, [
          h('span', [h('strong', i18n.site.titledArenaNotification), drawTime(n)]),
          h('span', n.content.text),
        ]),
      text: _ => i18n.site.titledArenaNotification,
    },
    reportedBanned: {
      html: n =>
        generic(n, undefined, licon.InfoCircle, [
          h('span', [h('strong', i18n.site.someoneYouReportedWasBanned)]),
          h('span', i18n.site.thankYou),
        ]),
      text: _ => i18n.site.someoneYouReportedWasBanned,
    },
    gameEnd: {
      html: n => {
        let result;
        switch (n.content.win) {
          case true:
            result = i18n.site.congratsYouWon;
            break;
          case false:
            result = i18n.site.defeat;
            break;
          default:
            result = i18n.site.draw;
        }
        return generic(n, '/' + n.content.id, licon.PaperAirplane, [
          h('span', [h('strong', i18n.site.gameVsX(userFullName(n.content.opponent))), drawTime(n)]),
          h('span', result),
        ]);
      },
      text: n => {
        let result;
        switch (n.content.win) {
          case true:
            result = i18n.site.victory;
            break;
          case false:
            result = i18n.site.defeat;
            break;
          default:
            result = i18n.site.draw;
        }
        return i18n.site.resVsX(result, userFullName(n.content.opponent));
      },
    },
    planStart: {
      html: n =>
        generic(n, '/patron', licon.Wings, [
          h('span', [h('strong', i18n.site.becamePatronNotification), drawTime(n)]),
        ]),
      text: _ => i18n.site.becamePatronNotification,
    },
    planExpire: {
      html: n =>
        generic(n, '/patron', licon.Wings, [
          h('span', [h('strong', i18n.site.patronAccountExpired), drawTime(n)]),
        ]),
      text: _ => i18n.site.patronAccountExpired,
    },
    rankRefund: {
      html: n =>
        generic(n, '/faq#rank-refund', licon.InfoCircle, [
          h('span', [h('strong', i18n.site.lostRankPointsToTOSViolator), drawTime(n)]),
          h('span', i18n.site.refundXrankPoints(n.content.points)),
        ]),
      text: n => i18n.site.refundXrankPoints(n.content.points),
    },
    ratingRefund: {
      html: n =>
        generic(n, '/faq#rating-refund', licon.InfoCircle, [
          h('span', [h('strong', i18n.site.lostAgainstTOSViolator), drawTime(n)]),
          h('span', i18n.site.refundXpointsTimeControlY(n.content.points, n.content.perf)),
        ]),
      text: n => i18n.site.refundXpointsTimeControlY(n.content.points, n.content.perf),
    },
    corresAlarm: {
      html: n =>
        generic(n, '/' + n.content.id, licon.PaperAirplane, [
          h('span', [h('strong', i18n.site.timeAlmostUp), drawTime(n)]),
          // not a `LightUser`, could be a game against a computer opponent
          h('span', i18n.site.gameVsX(n.content.op)),
        ]),
      text: _ => i18n.site.timeAlmostUp,
    },
    irwinDone: jobDone('Irwin'),
    kaladinDone: jobDone('Kaladin'),
    recap: {
      html: n => {
        site.asset.loadI18n('recap');
        const title =
          i18n.recap?.recapReady?.(n.content.year) || i18n.site.recapNotificationReady(n.content.year);
        const text = i18n.recap?.awaitQuestion || i18n.site.recapNotificationQuestion;
        return generic(n, '/recap', licon.Logo, [h('span', h('strong', title)), h('span', text)]);
      },
      text: n => {
        site.asset.loadI18n('recap');
        return i18n.recap?.recapReady?.(n.content.year) || i18n.site.recapNotificationReady(n.content.year);
      },
    },
  };
}

const jobDone = (name: string): Renderer => ({
  html: n =>
    generic(n, '/@/' + n.content.user!.name + '?mod', licon.Agent, [
      h('span', [h('strong', userFullName(n.content.user)), drawTime(n)]),
      h('span', i18n.site.moderatorJobComplete(name)),
    ]),
  text: n => i18n.site.moderatorUserJobComplete(n.content.user!.name, name),
});

function generic(n: Notification, url: string | undefined, licon: DataIcon, content: VNode[]): VNode {
  return h(
    url ? 'a' : 'span',
    {
      class: { site_notification: true, [n.type]: true, new: !n.read },
      attrs: { key: n.date, ...(url ? { href: url } : {}) },
    },
    [icon(licon)(), h('span.content', content)],
  );
}

function drawTime(n: Notification) {
  const date = new Date(n.date);
  return h('time.timeago', { attrs: { title: date.toLocaleString(), datetime: n.date } }, timeago(date));
}

function messageSender(n: Notification) {
  const user = n.content.user;
  return (
    n.content.groupName ||
    (user ? userFullName({ ...user, name: inboxDisplayName(user) }) : i18n.site.anonymous)
  );
}

function userFullName(u?: LightUser) {
  if (!u) return i18n.site.anonymous;
  return u.title ? u.title + ' ' + u.name : u.name;
}
