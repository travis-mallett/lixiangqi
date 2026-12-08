import { load as loadDasher } from 'dasher';
import debounce from 'debounce-promise';

import { defined, escapeHtml } from 'lib';
import { usernamePattern, userProfilePath } from 'lib/username';
import { domDialog, alert, enter } from 'lib/view';
import { complete, type CompleteOpts } from 'lib/view/complete';
import { checkDebouncedResultAgainstTerm, fetchUsers, renderUserEntry } from 'lib/view/userComplete';

type Entry = LightUserOnline | HTMLAnchorElement;

export function initModule({ input }: { input: HTMLInputElement }) {
  const menuLinks = Array.from(document.querySelectorAll<HTMLAnchorElement>('#topnav a')).filter(
    a => a.href !== '/',
  );

  const fetchLinks = (term: string): HTMLAnchorElement[] => {
    const all = menuLinks
      .filter(a => a.textContent?.toLowerCase().includes(term.toLowerCase()))
      .map(a => a.cloneNode(true) as HTMLAnchorElement)
      .map(a => {
        a.classList.add('complete-result', 'complete-result--menu');
        if (a.querySelector('.home')) a.innerHTML = i18n.site.play;
        return a;
      });
    // distinct by href
    const seen = new Set<string>();
    for (let i = all.length - 1; i >= 0; i--) {
      if (seen.has(all[i].href)) all.splice(i, 1);
      else seen.add(all[i].href);
    }
    return all;
  };

  const debouncedXhr = debounce((t: string) => fetchUsers(t, { friend: true }), 150);

  const completeOpts: CompleteOpts<Entry> = {
    input,
    fetch: async t => {
      const users = await debouncedXhr(t).then(checkDebouncedResultAgainstTerm(t));
      return [...fetchLinks(t), ...users];
    },
    render: o => (isLink(o) ? o : renderUserEntry(o)),
    populate: r => r.name,
    onSelect: r => execute(r),
    regex: usernamePattern,
    minLength: 2,
  };

  complete<Entry>(completeOpts);
  setTimeout(() => input.focus());

  $(input).on(
    'keydown',
    enter(() => {
      execute(input.value);
      input.blur();
    }),
  );
}

export function execute(e: string | Entry) {
  if (typeof e === 'string') e = e.trim();
  if (!e) return;
  if (typeof e !== 'string' && isLink(e)) location.href = e.href;
  else if (isUser(e)) location.href = userProfilePath(e.name);
  else if (e.startsWith('/')) command(e.replace(/\//g, ''));
  // 5kr1/p1p2p2/2b2Q2/3q2r1/2p4p/2P4P/P2P1PP1/1R1K3R b - - 1 23
  else if (e.match(/^([1-8pnbrqk]+\/){7}.*/i)) location.href = '/analysis/standard/' + e.replace(/ /g, '_');
  else if (usernamePattern.test(e)) location.href = userProfilePath(e);
  else location.href = '/player/search/' + e;
}

function isLink(e: Entry): e is HTMLAnchorElement {
  return e instanceof HTMLAnchorElement;
}
function isUser(e: string | LightUserOnline): e is LightUserOnline {
  return defined((e as LightUserOnline).name);
}

function command(q: string) {
  const parts = q.split(' '),
    exec = parts[0];

  const is = function (commands: string) {
    return commands.split(' ').includes(exec);
  };

  if (is('tv follow') && parts[1]) location.href = '/@/' + parts[1] + '/tv';
  else if (is('tv')) location.href = '/tv';
  else if (is('play challenge match') && parts[1]) location.href = '/?user=' + parts[1] + '#friend';
  else if (is('light dark')) loadDasher().then(m => m.appearance.selectUiTheme(exec));
  else if (is('stream') && parts[1]) location.href = '/streamer/' + parts[1];
  else if (is('help')) help();
  else alert(`Unknown command: "${q}". Type /help for the list of commands`);
}

function commandHelp(aliases: string, args: string, desc: string) {
  return (
    '<div class="command"><div>' +
    aliases
      .split(' ')
      .map(a => `<p>${a} ${escapeHtml(args)}</p>`)
      .join('') +
    `</div> <span>${escapeHtml(desc)}<span></div>`
  );
}

function help() {
  domDialog({
    css: [{ hashed: 'cli.help' }],
    class: 'clinput-help',
    modal: true,
    easyClose: 'clickOutside',
    show: true,
    htmlText:
      `<div><h3>${escapeHtml(i18n.site.commandHelpHeading)}</h3>` +
      commandHelp('/tv /follow', ' <user>', i18n.site.commandWatchSomeonePlay) +
      commandHelp('/play /challenge /match', ' <user>', i18n.site.commandChallengeSomeone) +
      commandHelp('/light /dark', '', i18n.site.commandSelectTheme) +
      commandHelp('/stream', '<user>', i18n.site.commandWatchStream) +
      `<h3>${escapeHtml(i18n.site.globalHotkeys)}</h3>` +
      commandHelp('s', '', i18n.site.commandUserSearch) +
      commandHelp('/', '', i18n.site.typeACommand) +
      commandHelp('c', '', i18n.site.commandFocusChat) +
      commandHelp('esc', '', i18n.site.commandCloseModals) +
      '</div>',
  });
}
