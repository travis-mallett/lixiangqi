import { type Attrs, h, thunk, type VNode } from 'snabbdom';

import { enter, onInsert } from 'lib/view';

import type AnalyseCtrl from '../ctrl';
import type { TagArray, TagMap } from '../persistence';
import { option } from '../view/util';

export const DEFAULT_PGN_TAG_TYPES = [
  'Red',
  'RedElo',
  'RedTitle',
  'RedTeam',
  'RedPlayerId',
  'Black',
  'BlackElo',
  'BlackTitle',
  'BlackTeam',
  'BlackPlayerId',
  'TimeControl',
  'Date',
  'Result',
  'Termination',
  'Site',
  'Event',
  'Round',
  'Board',
  'Annotator',
  'GameId',
] as const;

export const findTag = (tags: TagArray[], name: string): string | undefined =>
  tags.find(t => t[0].toLowerCase() === name)?.[1];

export const looksLikeNativeGame = (tags: TagArray[]): boolean =>
  !!findTag(tags, 'site')?.match(new RegExp(location.hostname + '/\\w{8}$'));

export const tagsToMap = (tags: TagArray[]): TagMap => {
  const map = new Map<string, string>();
  tags.forEach(([k, v]) => map.set(k.toLowerCase(), v));
  return map;
};

export class TagsForm {
  readonly types: string[];

  constructor(
    private readonly root: AnalyseCtrl,
    types?: string[],
  ) {
    this.types = types?.filter(Boolean) ?? [...DEFAULT_PGN_TAG_TYPES];
  }

  getTags = (): TagArray[] => this.root.persistence.getTags();
  variantName = (): string => this.root.data.game.variant.name;
  editable = (): boolean => this.root.persistence.canWrite();
  submit = (name: string, value: string) => {
    const { persistence } = this.root;
    if (this.editable()) persistence.setTag(persistence.scopeId(), name, value);
  };
}

export function view(root: AnalyseCtrl): VNode {
  const { tags, persistence } = root;
  const key = JSON.stringify([persistence.scopeId(), tags.variantName(), tags.getTags(), tags.editable()]);
  return thunk('div', persistence.scopeId(), doRenderTagsForm, [tags, persistence.showRatings(), key]);
}

const doRenderTagsForm = (tags: TagsForm, showRatings: boolean): VNode =>
  h('div', renderPgnTags(tags, showRatings));

const editable = (
  name: string,
  value: string,
  submit: (n: string, v: string, el: HTMLInputElement) => void,
): VNode =>
  h('input', {
    key: value, // force to redraw on change, to visibly update the input value
    attrs: {
      'aria-label': name || i18n.study.newTag,
      spellcheck: 'false',
      title: value,
      ...inputAttrs[name],
      maxlength: 140,
      value,
    },
    hook: onInsert<HTMLInputElement>(el => {
      el.onblur = () => el.checkValidity() && submit(name, el.value, el);
      el.onkeydown = enter(() => el.blur());
    }),
  });

// Native titles accepted by core.playerDirectory.PlayerTitle.
const titles = 'IGM|IM|IFM|GM|NM';
const acceptableTitlePattern = `${titles}|${titles.toLowerCase()}`;

const inputAttrs: Record<string, Attrs> = (() => {
  const elo = { pattern: '\\d{3,4}' };
  const playerId = { pattern: String.raw`[a-z][a-z0-9\-]{1,15}:[A-Za-z0-9._\-]{1,80}` };
  const title = { pattern: acceptableTitlePattern };
  return {
    Date: {
      pattern:
        // Match 1700-2099. or ????.
        '(?:(?:(?:17|18|19|20)[0-9]{2}\\.)|\\?\\?\\?\\?\\.)' +
        '(?:' +
        // Match mm.dd 01-12.01-29
        '(?:(?:0[1-9]|1[0-2])\\.(?:0[1-9]|1[0-9]|2[0-9])|' +
        // Match all months except February with 30 days
        '(?:(?!02)(?:0[1-9]|1[0-2])\\.(?:30))|' +
        // Match months with 31 days
        '(?:(?:0[13578]|1[02])\\.31))|' +
        // Unknown month ??.01-31
        '(?:\\?\\?\\.(?:0[1-9]|1[0-9]|2[0-9]|30|31))|' +
        // Unknown day 01-12.??
        '(?:(?:0[1-9]|1[0-2])\\.\\?\\?)|' +
        // Unknown month and day ??.??
        '(?:\\?\\?\\.\\?\\?)' +
        ')',
      // PGN specification allows for substition of any numeric value with '?'
      title: 'yyyy.mm.dd or ????.??.??',
    },
    RedElo: elo,
    BlackElo: elo,
    RedPlayerId: playerId,
    BlackPlayerId: playerId,
    RedTitle: title,
    BlackTitle: title,
  };
})();

const fixed = ([key, value]: [string, string]) =>
  key.endsWith('PlayerId')
    ? h('a', { attrs: { href: `/players/${value}/redirect` } }, value)
    : fixedValue(value);

const fixedValue = (value: string) => h('span', value);

function syncTagInput(select: HTMLSelectElement): HTMLInputElement {
  const input = select.closest('tr')!.querySelector('input')!;
  input.setAttribute('aria-label', select.value || i18n.study.newTag);
  const attrs = inputAttrs[select.value];
  if (attrs?.pattern) input.pattern = String(attrs.pattern);
  else input.removeAttribute('pattern');
  if (attrs?.title) input.title = String(attrs.title);
  else input.removeAttribute('title');
  return input;
}

export function renderPgnTags(tags: TagsForm, showRatings: boolean): VNode {
  let rows: [string | VNode, VNode][] = [];
  const tagList = tags.getTags();
  rows.push(['Variant', fixedValue(tags.variantName())]);
  rows = rows.concat(
    tagList
      .filter(
        tag =>
          tag[0] !== 'Variant' &&
          (showRatings || !['RedElo', 'BlackElo'].includes(tag[0]) || !looksLikeNativeGame(tagList)),
      )
      .map((tag): [string, VNode] => [
        tag[0],
        tags.editable() ? editable(tag[0], tag[1], tags.submit) : fixed(tag),
      ]),
  );
  if (tags.editable()) {
    const existingTypes = new Set(tagList.map(t => t[0].toLowerCase()));
    rows.push([
      h(
        'select.button.button-metal',
        {
          attrs: { 'aria-label': i18n.study.newTag },
          hook: {
            ...onInsert<HTMLSelectElement>(select => {
              syncTagInput(select);
              select.onchange = () => syncTagInput(select).focus();
            }),
            postpatch: (_, vnode) => syncTagInput(vnode.elm as HTMLSelectElement),
          },
        },
        [
          h('option', { attrs: { value: '' } }, i18n.study.newTag),
          ...tags.types.map(t => (!existingTypes.has(t.toLowerCase()) ? option(t, '', t) : undefined)),
        ],
      ),
      editable('', '', (_, value, el) => {
        const tpe = el.closest('tr')?.querySelector('select')?.value;
        if (tpe) {
          tags.submit(tpe, value);
          el.value = '';
        }
      }),
    ]);
  }

  return h(
    'table.study__tags.slist',
    h(
      'tbody',
      rows.map(r => h('tr', { key: r[0].toString() }, [h('th', r[0]), h('td', r[1])])),
    ),
  );
}
