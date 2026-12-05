import { prop } from 'lib';
import type { XiangqiSide as Color } from 'lib/game/xiangqi';
import { licon } from 'lib/licon';
import { renderTreeNotation } from 'lib/tree/notation';
import type { TreeNode } from 'lib/tree/types';
import { exportAppearance } from 'lib/variantAppearance';
import { type VNode, bind, dataIcon, hl, copyMeInput, type MaybeVNode } from 'lib/view';
import { cmnToggleProp } from 'lib/view/cmn-toggle';
import { writeTextClipboard, url as xhrUrl } from 'lib/xhr';

import type AnalyseCtrl from '../ctrl';
import { renderFullTxt } from '../notationExport';
import type { ChapterPreview, StudyData } from '../study/interfaces';
import type RelayCtrl from '../study/relay/relayCtrl';
import { renderIndexAndMove } from '../view/components';
import { baseUrl } from '../view/util';

export const relayIframe = (path: string): string =>
  `<iframe src="${baseUrl()}/embed${path}" style="width: 100%; aspect-ratio: 4/3;" frameborder="0"></iframe>`;

function fromPly(ctrl: StudyShare): MaybeVNode {
  if (!ctrl.onMainline()) return;
  const renderedMove = renderIndexAndMove(ctrl.currentNode(), false, false);
  return hl('label.url-start-at-ply', [
    cmnToggleProp({ id: 'study-share-start-position', prop: ctrl.withPly, redraw: ctrl.redraw }),
    ...(renderedMove.length
      ? i18n.study.startAtX.asArray(hl('strong', renderedMove))
      : [i18n.study.startAtInitialPosition]),
  ]);
}

export class StudyShare {
  withPly = prop(false);

  constructor(
    readonly data: StudyData,
    readonly currentChapter: () => ChapterPreview,
    readonly currentNode: () => TreeNode,
    readonly onMainline: () => boolean,
    readonly bottomColor: () => Color,
    readonly relay: RelayCtrl | undefined,
    readonly redraw: () => void,
  ) {}

  studyId = this.data.id;

  chapter = this.currentChapter;
  isPrivate = () => this.data.visibility === 'private';
  cloneable = () => this.data.features.cloneable;
  shareable = () => this.data.features.shareable;
  gamebook = this.data.chapter.gamebook;
}

export class AnalysisShare {
  constructor(readonly root: AnalyseCtrl) {}

  currentNode = (): TreeNode => this.root.node;
  bottomColor = (): Color => this.root.bottomColor();

  annotatedPgn = (): string => renderFullTxt(this.root);

  rawPgn = (): string => renderTreeNotation(this.root.tree.root, 'raw');
}

function copyTextButton(getText: () => string, label: string): VNode {
  return hl(
    'button.button.text',
    {
      attrs: {
        type: 'button',
        ...dataIcon(licon.Clipboard),
      },
      hook: bind('click', event => {
        const target = event.currentTarget as HTMLElement;
        const iconFeedback = (success: boolean) => {
          target.setAttribute('data-icon', success ? licon.Checkmark : licon.X);
          setTimeout(() => target.setAttribute('data-icon', licon.Clipboard), 1000);
        };
        if (!navigator.clipboard) return iconFeedback(false);
        navigator.clipboard.writeText(getText()).then(
          () => iconFeedback(true),
          () => iconFeedback(false),
        );
      }),
    },
    label,
  );
}

export function renderSaveToStudyForm(
  ctrl: AnalyseCtrl,
  placement: 'sidebar' | 'menu' | 'dialog' = 'dialog',
): VNode | undefined {
  if (ctrl.study || ctrl.ongoing) return undefined;
  const hiddenInput = (name: string, value: string) =>
    hl('input', { attrs: { type: 'hidden', name, value } });
  return hl(
    'form.save-to-study-form',
    {
      attrs: { method: 'post', action: '/study/as' },
      hook: bind('submit', e => {
        const pgnInput = (e.target as HTMLElement).querySelector<HTMLInputElement>('input[name=pgn]');
        if (pgnInput && (ctrl.synthetic || ctrl.idbTree.movesDirty)) {
          pgnInput.value = renderFullTxt(ctrl);
        }
      }),
    },
    [
      !ctrl.synthetic && hiddenInput('gameId', ctrl.data.game.id),
      hiddenInput('pgn', ''),
      hiddenInput('orientation', ctrl.bottomColor()),
      hiddenInput('variant', ctrl.data.game.variant.key),
      hiddenInput('fen', ctrl.tree.root.fen),
      hl(
        placement === 'sidebar' ? 'button.mode' : placement === 'menu' ? 'button' : 'button.button.text',
        { attrs: { type: 'submit', ...dataIcon(licon.StudyBoard) } },
        i18n.site.toStudy,
      ),
    ],
  );
}

export function analysisShareView(ctrl: AnalysisShare): VNode {
  const root = ctrl.root;
  const pgnText = ctrl.annotatedPgn();
  const variant = ctrl.currentNode().state.variant ?? root.variantKey;
  const canEmbed = variant !== 'janggi' && variant !== 'manchu' && variant !== 'jungle';
  const shareUrl = root.synthetic
    ? xhrUrl(baseUrl() + '/analysis', {
        ...(ctrl.currentNode().fen !== root.tree.root.fen || root.tree.root.ply > 0
          ? { fen: ctrl.currentNode().fen }
          : root.variantKey !== 'xiangqi'
            ? { fen: root.tree.root.fen }
            : {}),
        ...(ctrl.bottomColor() === 'black' ? { color: 'black' } : {}),
      })
    : `${baseUrl()}/${root.data.game.id}/${ctrl.bottomColor() === 'red' ? 'white' : 'black'}${
        ctrl.currentNode().ply > 0 ? `#${ctrl.currentNode().ply}` : ''
      }`;
  const embedIframe = root.synthetic
    ? `<iframe src="${xhrUrl(baseUrl() + '/embed/analysis', {
        fen: ctrl.currentNode().fen,
        color: ctrl.bottomColor(),
      })}" style="width: 100%; aspect-ratio: 4/3; border: 0;" frameborder="0"></iframe>`
    : `<iframe src="${baseUrl()}/embed/game/${root.data.game.id}/${
        ctrl.bottomColor() === 'red' ? 'white' : 'black'
      }${
        ctrl.currentNode().ply > 0 ? `#${ctrl.currentNode().ply}` : ''
      }" style="width: 100%; aspect-ratio: 4/3; border: 0;" frameborder="0"></iframe>`;

  return hl('div.study__share', [
    hl('div.downloads', [
      renderSaveToStudyForm(root),
      hl(
        'a.button.text',
        {
          key: pgnText,
          attrs: {
            ...dataIcon(licon.Download),
            download: `lixiangqi-${root.variantKey}.pgn`,
          },
          hook: {
            insert(vnode) {
              const blob = new Blob([pgnText], { type: 'application/x-chess-pgn;charset=utf-8' });
              (vnode.elm as HTMLAnchorElement).href = URL.createObjectURL(blob);
            },
            destroy(vnode) {
              const anchor = vnode.elm as HTMLAnchorElement;
              if (anchor.href) URL.revokeObjectURL(anchor.href);
            },
          },
        },
        'PGN',
      ),
      copyTextButton(ctrl.annotatedPgn, i18n.study.copyChapterPgn),
      copyTextButton(ctrl.rawPgn, i18n.study.copyRawChapterPgn),
      hl(
        'a.button.text',
        {
          attrs: {
            ...dataIcon(licon.Download),
            href: xhrUrl(site.asset.baseUrl() + '/export/fen.gif', {
              fen: ctrl.currentNode().fen,
              orientation: ctrl.bottomColor(),
              lastMove: ctrl.currentNode().uci,
              ...exportAppearance(variant),
            }),
            download: true,
          },
        },
        i18n.site.board,
      ),
      !root.synthetic &&
        hl(
          'a.button.text',
          {
            attrs: { ...dataIcon(licon.Download) },
            hook: bind('click', e => {
              e.preventDefault();
              site.asset.loadEsm('analyse.gifDialog', { init: root });
            }),
          },
          'GIF',
        ),
    ]),
    hl('div.form-group', [
      hl('label.form-label', 'URL'),
      copyMeInput(shareUrl, { inputAttrs: { readonly: true } }),
    ]),
    canEmbed &&
      hl('div.form-group', [
        hl('label.form-label', i18n.study.embedInYourWebsite),
        copyMeInput(embedIframe, { inputAttrs: { readonly: true } }),
      ]),
    hl('div.form-group', [
      hl('label.form-label', 'FEN'),
      copyMeInput(ctrl.currentNode().fen, { inputAttrs: { readonly: true } }),
    ]),
    hl('div.form-group', [
      hl('label.form-label', 'PGN'),
      hl('textarea.form-control', {
        attrs: { readonly: true, rows: 5 },
        props: { value: pgnText },
      }),
    ]),
  ]);
}

export function view(ctrl: StudyShare): VNode {
  const studyId = ctrl.studyId,
    chapter = ctrl.chapter();
  const isPrivate = ctrl.isPrivate();
  const addPly = (path: string) =>
    ctrl.onMainline() ? (ctrl.withPly() ? `${path}#${ctrl.currentNode().ply}` : path) : `${path}#last`;
  const youCanPasteThis = () =>
    hl(
      'p.form-help.text',
      { attrs: dataIcon(licon.InfoCircle) },
      i18n.study.youCanPasteThisInTheForumToEmbed,
    );
  const copyChapterPgn = (url: string, text: string) =>
    hl(
      'a.button.text',
      {
        attrs: {
          ...dataIcon(licon.Clipboard),
          tabindex: '0',
          'data-url': url,
        },
        hook: bind('click', async event => {
          const target = event.target as HTMLElement;
          const url = target.dataset['url']!;
          const iconFeedback = (success: boolean) => {
            target.setAttribute('data-icon', success ? licon.Checkmark : licon.X);
            setTimeout(() => target.setAttribute('data-icon', licon.Clipboard), 1000);
          };
          writeTextClipboard(url).then(
            () => iconFeedback(true),
            err => {
              console.log(err);
              iconFeedback(false);
            },
          );
        }),
      },
      text,
    );
  return hl(
    'div.study__share',
    ctrl.shareable()
      ? [
          hl('div.downloads', [
            ctrl.cloneable() &&
              hl(
                'a.button.text',
                { attrs: { ...dataIcon(licon.StudyBoard), href: `/study/${studyId}/clone` } },
                i18n.study.cloneStudy,
              ),
            ctrl.relay &&
              hl(
                'a.button.text',
                {
                  attrs: {
                    ...dataIcon(licon.Download),
                    href: `/api/broadcast/${ctrl.relay.data.tour.id}.pgn`,
                    download: true,
                  },
                },
                i18n.broadcast.downloadAllRounds,
              ),
            hl(
              'a.button.text',
              {
                attrs: {
                  ...dataIcon(licon.Download),
                  href: ctrl.relay ? `${ctrl.relay.roundPath()}.pgn` : `/study/${studyId}.pgn`,
                  download: true,
                },
              },
              ctrl.relay ? i18n.site.downloadAllGames : i18n.study.studyPgn,
            ),
            hl(
              'a.button.text',
              {
                attrs: {
                  ...dataIcon(licon.Download),
                  href: `/study/${studyId}/${chapter.id}.pgn`,
                  download: true,
                },
              },
              ctrl.relay ? i18n.study.downloadGame : i18n.study.chapterPgn,
            ),
            copyChapterPgn(`/study/${studyId}/${ctrl.chapter().id}.pgn`, i18n.study.copyChapterPgn),
            copyChapterPgn(
              `/study/${studyId}/${ctrl.chapter().id}.pgn?clocks=false&comments=false&variations=false`,
              i18n.study.copyRawChapterPgn,
            ),
            hl(
              'a.button.text',
              {
                attrs: {
                  ...dataIcon(licon.Download),
                  href: xhrUrl(site.asset.baseUrl() + '/export/fen.gif', {
                    fen: ctrl.currentNode().fen,
                    orientation: ctrl.bottomColor(),
                    lastMove: ctrl.currentNode().uci,
                    ...exportAppearance(ctrl.currentNode().state.variant ?? 'xiangqi'),
                  }),
                  download: true,
                },
              },
              i18n.site.board,
            ),
            hl(
              'a.button.text',
              {
                attrs: {
                  ...dataIcon(licon.Download),
                  href: xhrUrl(`/study/${studyId}/${chapter.id}.gif`, {
                    ...exportAppearance(ctrl.currentNode().state.variant ?? 'xiangqi'),
                    showGlyphs: true,
                  }),
                  download: true,
                },
              },
              'GIF',
            ),
          ]),
          hl('form.form3', [
            (ctrl.relay
              ? [
                  [ctrl.relay.data.tour.name, ctrl.relay.tourPath()],
                  [ctrl.data.name, ctrl.relay.roundPath()],
                  [i18n.broadcast.currentGameUrl, addPly(`${ctrl.relay.roundPath()}/${chapter.id}`), true],
                ]
              : [
                  [i18n.study.studyUrl, `/study/${studyId}`],
                  [i18n.study.currentChapterUrl, addPly(`/study/${studyId}/${chapter.id}`), true],
                ]
            ).map(([text, path, pastable]: [string, string, boolean]) =>
              hl('div.form-group', [
                hl('label.form-label', text),
                copyMeInput(`${baseUrl()}${path}`, { inputAttrs: { readonly: true } }),
                pastable && fromPly(ctrl),
                pastable && isPrivate && youCanPasteThis(),
              ]),
            ),
            ctrl.relay
              ? hl('div.form-group', [
                  hl('label.form-label', 'Embed this particular game'),
                  copyMeInput(relayIframe(`${ctrl.relay.roundPath()}/${chapter.id}`), {
                    inputAttrs: { readonly: true },
                  }),
                  hl(
                    'a.form-help.text',
                    { attrs: { ...dataIcon(licon.InfoCircle), href: `${ctrl.relay.roundPath()}#overview` } },
                    'More options for embedding a broadcast',
                  ),
                ])
              : isPrivate || // study embed
                hl('div.form-group', [
                  hl('label.form-label', i18n.study.embedInYourWebsite),
                  copyMeInput(
                    !isPrivate
                      ? `<iframe ${
                          ctrl.gamebook ? 'width="360" height="400"' : 'width="720" height="520"'
                        } src="${baseUrl()}${addPly(
                          `/study/embed/${studyId}/${chapter.id}`,
                        )}" style="border:0;max-width:100%" title="${i18n.site.studyMenu}"></iframe>`
                      : i18n.study.onlyPublicStudiesCanBeEmbedded,
                    { inputAttrs: { readonly: true, disabled: isPrivate } },
                  ),
                  fromPly(ctrl),
                  hl(
                    'a.form-help.text',
                    {
                      attrs: {
                        href: '/developers#embed-study',
                        target: '_blank',
                        ...dataIcon(licon.InfoCircle),
                      },
                    },
                    i18n.study.readMoreAboutEmbedding,
                  ),
                ]),
          ]),
          hl('div.form-group', [
            hl('label.form-label', 'FEN'),
            copyMeInput(ctrl.currentNode().fen, { inputAttrs: { readonly: true } }),
          ]),
        ]
      : hl('div', 'Sharing and exporting were disabled by the study owner.'),
  );
}
