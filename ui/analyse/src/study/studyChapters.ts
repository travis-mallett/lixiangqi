import type Sortable from 'sortablejs';

import { blurIfPrimaryClick, defined, prop, type Prop, scrollToInnerSelector } from 'lib';
import { analysisStartFen } from 'lib/game';
import { oppositeSide as opposite, fenSide as fenColor } from 'lib/game/xiangqi';
import { licon } from 'lib/licon';
import * as treePath from 'lib/tree/path';
import { type VNode, bind, hl, alert, icon } from 'lib/view';
import { variantLabel, variantSymbol, type PickerVariant } from 'lib/view/variantChoices';

import type AnalyseCtrl from '../ctrl';
import { findTag, looksLikeNativeGame } from '../pgn/tagsForm';
import type { StudySocketSend } from '../socket';
import { StudyChapterEditForm } from './chapterEditForm';
import { StudyChapterNewForm } from './chapterNewForm';
import type {
  LocalPaths,
  StudyChapter,
  StudyChapterConfig,
  ChapterPreview,
  TagArray,
  ServerNodeMsg,
  ChapterPreviewFromServer,
  ChapterId,
  StudyPlayerFromServer,
  StudyPlayer,
  ChapterSelect,
  StatusStr,
} from './interfaces';
import { federations, localizedName } from './playerFederations';
import type StudyCtrl from './studyCtrl';

// The throttled request can coalesce several socket messages. Retain the list refresh and
// the author's most recent addition without selecting a preview that hasn't arrived yet.
export class ChapterReload {
  private pending = false;
  private focus?: ChapterId;

  added(id?: ChapterId) {
    this.pending = true;
    if (id) this.focus = id;
  }

  cancelFocus() {
    this.focus = undefined;
  }

  take(current: ChapterId, sticky: boolean) {
    const chapterId = sticky ? undefined : (this.focus ?? current);
    const withChapters = this.pending;
    this.pending = false;
    this.focus = undefined;
    return { chapterId, withChapters };
  }
}

/* read-only interface for external use */
export class StudyChapters {
  constructor(private readonly list: Prop<ChapterPreview[]>) {}
  all = () => this.list();
  get = (id: ChapterId | number) => {
    const str = id.toString();
    const number = str.length < 4 && parseInt(str);
    return number ? this.list()[number - 1] : this.list().find(c => c.id === id);
  };
  size = () => this.list().length;
  first = () => this.list()[0];
  looksNew = () => {
    const cs = this.all();
    return cs.length === 1 && cs[0].name === 'Chapter 1';
  };
}

export default class StudyChaptersCtrl {
  store: Prop<ChapterPreview[]> = prop([]);
  list: StudyChapters;
  newForm: StudyChapterNewForm;
  editForm: StudyChapterEditForm;
  localPaths: LocalPaths = {};
  scroller = new StudyChapterScroller();

  constructor(
    initChapters: ChapterPreviewFromServer[],
    readonly send: StudySocketSend,
    readonly isBroadcast: boolean,
    setTab: () => void,
    chapterConfig: (id: string) => Promise<StudyChapterConfig>,
    root: AnalyseCtrl,
  ) {
    this.list = new StudyChapters(this.store);
    this.loadFromServer(initChapters);
    this.newForm = new StudyChapterNewForm(send, this.list, isBroadcast, setTab, root);
    this.editForm = new StudyChapterEditForm(send, chapterConfig, isBroadcast, root.redraw);
  }

  sort = (ids: string[]) => this.send('sortChapters', ids);
  toggleNewForm = () => {
    if (this.newForm.isOpen() || this.list.size() < 64) this.newForm.toggle();
    else alert(i18n.site.studyChapterLimitReached);
  };
  loadFromServer = (chapters: ChapterPreviewFromServer[]) =>
    this.store(
      chapters.map(c => ({
        ...c,
        variant: c.variant || 'xiangqi',
        fen: c.fen || analysisStartFen(c.variant),
        players: c.players ? this.convertPlayersFromServer(c.players) : undefined,
        orientation: c.orientation || 'red',
        playing: defined(c.lastMove) && c.status === '*',
        lastMoveAt: defined(c.thinkTime) ? Date.now() - 1000 * c.thinkTime : undefined,
      })),
    );
  private readonly convertPlayersFromServer = (players: PairOf<StudyPlayerFromServer>) => {
    const conv: StudyPlayer[] = players.map(convertPlayerFromServer);
    return { red: conv[0], black: conv[1] };
  };

  addNode = (d: ServerNodeMsg) => {
    const pos = d.p,
      node = d.n;
    const cp = this.list.get(pos.chapterId);
    if (cp) {
      const nodeId = d.n.id || d.n.uci!;
      const onRelayPath = d.relayPath === treePath.append(d.p.path, nodeId);
      if (onRelayPath || !d.relayPath) {
        cp.fen = node.fen;
        cp.position = {
          ...cp.position,
          moves: [...treePath.ids(d.p.path).map(id => id.split('~')[0]), node.uci!],
        };
        cp.lastMove = node.uci;
        cp.check = node.state.checkmate ? '#' : node.state.check ? '+' : undefined;
      }
      if (onRelayPath) {
        cp.lastMoveAt = Date.now();
        const playerWhoMoved = cp.players?.[opposite(fenColor(cp.fen))];
        if (playerWhoMoved) playerWhoMoved.clock = node.clock;
      }
    }
  };

  setTags = (id: ChapterId, tags: TagArray[]) => {
    const chap = this.list.get(id),
      result = findTag(tags, 'result');
    if (chap && result) chap.status = result.replace(/1\/2/g, '½') as StatusStr;
  };

  hasPlayingChapter = () => this.list.all().some(c => c.playing);
}

export const convertPlayerFromServer = <A extends StudyPlayerFromServer>(player: A) => {
  const i18nName = player.fed && localizedName(player.fed);
  const fedName = player.fed && federations?.[player.fed]?.[0];
  return {
    ...player,
    fed: player.fed && fedName ? { id: player.fed, name: fedName, i18nName } : undefined,
  };
};

export function isFinished(c: StudyChapter) {
  const result = findTag(c.tags, 'result');
  return !!result && result !== '*';
}

export { findTag, looksLikeNativeGame };

export const gameLinkAttrs = (roundPath: string, game: { id: ChapterId }) => ({
  href: `${roundPath}/${game.id}`,
});
export const gameLinksListener = (select: ChapterSelect) => (elm: HTMLElement) =>
  elm.addEventListener(
    'click',
    async e => {
      let target = e.target as HTMLLinkElement;
      while (target && target.tagName !== 'A') target = target.parentNode as HTMLLinkElement;
      const href = target?.href;
      const id = target?.dataset['board'] || href?.match(/^[^?#]*/)?.[0].slice(-8);
      if (id && select.is(id)) {
        if (!href?.match(/[?&]embed=/)) e.preventDefault();
        await select.set(id);
      }
    },
    { passive: false },
  );

interface ListState {
  pending?: Promise<typeof Sortable>;
  sortable?: Sortable;
}

function destroySortable({ data }: VNode) {
  const state: ListState = data!.li;
  state.pending = undefined;
  state.sortable?.destroy();
  state.sortable = undefined;
}

async function onListUpdate({ chapters, members }: StudyCtrl, vnode: VNode) {
  const state: ListState = vnode.data!.li;
  const el = vnode.elm as HTMLElement;
  chapters.scroller.scrollIfNeeded(el);

  const canSort = () => members.canContribute() && chapters.list.size() > 1;
  if (!canSort()) return destroySortable(vnode);
  if (state.sortable || state.pending) return;

  const pending = site.asset.loadEsm<typeof Sortable>('sortable.esm', { npm: true });
  state.pending = pending;
  try {
    const module = await pending;
    if (state.pending !== pending || !canSort()) return;
    const sortable = module.create(el, {
      draggable: '.draggable',
      handle: 'ontouchstart' in window ? 'span' : undefined,
      onSort: () => chapters.sort(sortable.toArray()),
    });
    state.sortable = sortable;
  } catch (error) {
    console.error(error);
  } finally {
    if (state.pending === pending) state.pending = undefined;
  }
}

export function view(ctrl: StudyCtrl): VNode {
  const canContribute = ctrl.members.canContribute();
  const current = ctrl.currentChapter();
  const allChapters = ctrl.chapters.list.all();
  const variants = new Set(allChapters.map(c => c.variant || 'xiangqi'));
  const showVariantBadges = variants.size > 1 || [...variants].some(v => v !== 'xiangqi');

  return hl('div.study__chapters', [
    hl(
      'div.study-list',
      {
        hook: {
          insert(vnode) {
            (vnode.elm as HTMLElement).addEventListener('click', async e => {
              const target = e.target as HTMLElement;
              const id = target.closest<HTMLElement>('.chapter[data-id]')?.dataset['id'];
              if (!id) return;
              if (target.closest('button.act')) {
                const chapter = ctrl.chapters.list.get(id);
                if (chapter) ctrl.chapters.editForm.toggle(chapter);
              } else {
                await ctrl.setChapter(id);
              }
              blurIfPrimaryClick(e);
            });
            vnode.data!.li = {};
            ctrl.chapters.scroller.request('instant');
            onListUpdate(ctrl, vnode);
          },
          postpatch(old, vnode) {
            vnode.data!.li = old.data!.li;
            onListUpdate(ctrl, vnode);
          },
          destroy: destroySortable,
        },
      },
      allChapters.map((chapter, i) => {
        const editing = ctrl.chapters.editForm.isEditing(chapter.id);
        const active = !ctrl.vm.loading && current?.id === chapter.id;
        const chapterVariant = (chapter.variant || 'xiangqi') as PickerVariant;
        const badgeSymbol = showVariantBadges ? variantSymbol(chapterVariant) : undefined;
        const badgeTitle = variantLabel(chapterVariant);
        return hl(
          'div.chapter',
          {
            key: chapter.id,
            attrs: { 'data-id': chapter.id },
            class: { active, editing, draggable: canContribute },
          },
          [
            hl('button.chapter-select', { attrs: { type: 'button', 'aria-current': String(active) } }, [
              hl('span', i + 1),
              badgeSymbol &&
                hl('i.study__chapter-variant', {
                  attrs: { 'data-icon': badgeSymbol, title: badgeTitle, 'aria-label': badgeTitle },
                }),
              hl('h3', chapter.name),
              chapter.status && hl('res', chapter.status),
            ]),
            canContribute &&
              hl('button.act', {
                attrs: {
                  type: 'button',
                  'data-icon': licon.Gear,
                  title: i18n.study.editChapter,
                  'aria-label': i18n.study.editChapter + ' ' + chapter.name,
                },
              }),
          ],
        );
      }),
    ),
    ctrl.members.canContribute() &&
      hl(
        'button.add',
        {
          hook: bind(
            'click',
            e => {
              blurIfPrimaryClick(e);
              ctrl.chapters.toggleNewForm();
            },
            ctrl.redraw,
          ),
        },
        [icon(licon.PlusButton)(), hl('h3', i18n.study.addNewChapter)],
      ),
  ]);
}

export class StudyChapterScroller {
  request: Prop<ScrollBehavior | null> = prop('instant');
  private rafId?: number;

  scrollIfNeeded(list: HTMLElement) {
    const request = this.request();
    if (!request) return;
    const active = list.querySelector('.active');
    if (!active) return;
    this.request(null);
    const [c, l] = [list.getBoundingClientRect(), active.getBoundingClientRect()];
    if (c.top < l.top || c.bottom > l.bottom) {
      cancelAnimationFrame(this.rafId ?? 0);
      this.rafId = requestAnimationFrame(() => {
        scrollToInnerSelector(list, '.active', false, request);
        this.rafId = undefined;
      });
    }
  }
}
