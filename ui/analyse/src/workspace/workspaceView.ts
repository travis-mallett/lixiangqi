import { defined, isComposing } from 'lib';
import { dispatchChessgroundResize } from 'lib/boardResize';
import { displayColumns } from 'lib/device';
import type { AnalysisVariant } from 'lib/game';
import { formatJanggiPoints, janggiPointsFromFen } from 'lib/game/janggi';
import { capturedPieces } from 'lib/game/view/captures';
import { readNotationFile } from 'lib/game/xiangqiImport';
import { licon } from 'lib/licon';
import { MAX_INLINE_TITLE_LENGTH } from 'lib/notation';
import type { TreePath } from 'lib/tree/types';
import { bind, bindSubmit, dataIcon, hl, onInsert, snabDialog, type LooseVNodes, type VNode } from 'lib/view';
import { bookmarkStar, type Target } from 'lib/view/bookmark';
import { VariantPicker } from 'lib/view/variantPicker';
import { writeTextClipboard } from 'lib/xhr';

import * as commentForm from '../annotations/commentForm';
import * as glyphForm from '../annotations/glyphForm';
import type AnalyseCtrl from '../ctrl';
import { view as localAnalysisView } from '../evalChart/localAnalysis';
import { renderFullTxt } from '../notationExport';
import { renderNotationError } from '../notationImport';
import { analysisShareView, renderSaveToStudyForm } from '../pgn/share';
import { view as tagsView } from '../pgn/tagsForm';
import practiceView from '../practice/practiceView';
import { uniqueStudyPosition } from '../study/positionLink';
import type { ViewContext } from '../view/components';
import { renderControls } from '../view/controls';
import { render as trainingView } from '../view/roundTraining';
import { renderTools } from '../view/tools';
import { nodeFullName } from '../view/util';
import { IMPORT_ICON_SVG, SHARE_ICON_SVG, SIDEBAR_PANEL_ICON_SVG, TAGS_ICON_SVG } from './icons';

export type WorkspaceModal = 'tags' | 'share' | 'glyphs' | 'inlineTitle' | 'import';

export interface InlineTitleTarget {
  chapterId: string;
  path: TreePath;
  commentId?: string;
}

const commentAlignCleanups = new WeakMap<HTMLElement, () => void>();

/**
 * Keeps the top of the comment card aligned with the bottom of the board
 * until the user manually drags the comment-panel resize handle (double-click re-links).
 */
export function syncCommentHeightToBoard(rail: HTMLElement): void {
  if (rail.dataset.commentUnlinked === '1') return;
  if (displayColumns() < 2) {
    rail.style.removeProperty('--study-comment-height');
    return;
  }
  const main = rail.closest<HTMLElement>('main.analyse.is-workspace');
  const board = main?.querySelector<HTMLElement>('.analyse__board cg-container, .analyse__board');
  const tools = rail.querySelector<HTMLElement>('.analyse__tools');
  const bottom = tools?.querySelector<HTMLElement>('.study__tools-bottom');
  if (!board || !tools || !bottom) return;

  const toolsRect = tools.getBoundingClientRect();
  const bottomRect = bottom.getBoundingClientRect();
  const boardRect = board.getBoundingClientRect();
  if (toolsRect.height <= 0 || bottomRect.height <= 0 || boardRect.height <= 0) return;

  // Only board and rail geometry may move the notation controls.
  const nextHeight = Math.round(
    Math.max(120, Math.min(toolsRect.height - 220, toolsRect.bottom - boardRect.bottom)),
  );
  const current = parseFloat(rail.style.getPropertyValue('--study-comment-height'));
  if (!Number.isFinite(current) || Math.abs(nextHeight - current) >= 1) {
    rail.style.setProperty('--study-comment-height', `${nextHeight}px`);
  }
}

/** Floating edge tab shown on desktop when the left sidebar panel is collapsed. */
export function renderLeftPanelRestoreTab(onExpand: () => void): VNode {
  return hl('button.study__side-restore', {
    attrs: {
      type: 'button',
      title: i18n.study.expandSidebar,
      'aria-label': i18n.study.expandSidebar,
    },
    props: { innerHTML: SIDEBAR_PANEL_ICON_SVG },
    hook: bind('click', onExpand),
  });
}

interface ResizeDrag {
  move(event: PointerEvent): void;
  finish?(): void;
}

function resizeHandle(
  cursor: string,
  start: (handle: HTMLElement, event: PointerEvent) => ResizeDrag | undefined,
  reset: (handle: HTMLElement) => void,
  bodyProperty?: string,
): NonNullable<VNode['data']>['hook'] {
  let cleanup: (() => void) | undefined;
  return {
    insert(vnode) {
      const handle = vnode.elm as HTMLElement;
      let pointer: number | undefined;
      let drag: ResizeDrag | undefined;
      let frame = 0;
      const end = (commit: boolean) => {
        if (pointer === undefined) return;
        const id = pointer;
        pointer = undefined;
        if (handle.hasPointerCapture(id)) handle.releasePointerCapture(id);
        document.body.style.cursor = '';
        handle.classList.remove('dragging', 'is-dragging');
        if (commit) drag?.finish?.();
        handle.classList.remove('snapping-collapse');
        drag = undefined;
        if (frame) cancelAnimationFrame(frame);
        frame = 0;
        dispatchChessgroundResize();
      };
      handle.addEventListener('pointerdown', e => {
        if (pointer !== undefined || e.button !== 0 || (e.target as Element).closest('button')) return;
        drag = start(handle, e);
        if (!drag) return;
        e.preventDefault();
        pointer = e.pointerId;
        handle.setPointerCapture(pointer);
        handle.classList.add('dragging', 'is-dragging');
        document.body.style.cursor = cursor;
      });
      handle.addEventListener('pointermove', e => {
        if (e.pointerId !== pointer) return;
        drag?.move(e);
        if (bodyProperty && !frame)
          frame = requestAnimationFrame(() => {
            frame = 0;
            dispatchChessgroundResize();
          });
      });
      handle.addEventListener('pointerup', e => {
        if (e.pointerId === pointer) end(true);
      });
      handle.addEventListener('lostpointercapture', e => {
        if (e.pointerId === pointer) end(false);
      });
      handle.addEventListener('pointercancel', e => {
        if (e.pointerId === pointer) end(false);
      });
      handle.addEventListener('dblclick', e => {
        if (!(e.target as Element).closest('button')) reset(handle);
      });
      cleanup = () => end(false);
    },
    destroy() {
      cleanup?.();
      if (bodyProperty) document.body.style.removeProperty(bodyProperty);
    },
  };
}

function panelResize(
  selector: string,
  property: string,
  axis: 'left' | 'right' | 'bottom',
  limit: (handle: HTMLElement) => number,
  onCollapse?: () => void,
) {
  const vertical = axis === 'bottom';
  return resizeHandle(
    vertical ? 'row-resize' : 'ew-resize',
    (handle, start) => {
      const panel = handle.closest<HTMLElement>(selector);
      if (!panel) return;
      const size = panel.getBoundingClientRect()[vertical ? 'height' : 'width'];
      return {
        move(e) {
          const delta = vertical
            ? start.clientY - e.clientY
            : (axis === 'left' ? 1 : -1) * (e.clientX - start.clientX);
          const raw = size + delta;
          if (handle.classList.toggle('snapping-collapse', !!onCollapse && raw < (vertical ? 82 : 140)))
            return;
          const min = vertical ? 96 : axis === 'left' ? 200 : 280;
          document.body.style.setProperty(
            property,
            Math.max(min, Math.min(limit(handle), Math.round(raw))) + 'px',
          );
        },
        finish() {
          if (handle.classList.contains('snapping-collapse')) onCollapse?.();
        },
      };
    },
    () => {
      document.body.style.removeProperty(property);
      dispatchChessgroundResize();
    },
    property,
  );
}

export function renderLeftPanelWidthHandle(onCollapse: () => void): VNode {
  return hl('div.study__side-width-resize', {
    attrs: { role: 'separator', 'aria-orientation': 'vertical', title: i18n.study.dragToResizeOrCollapse },
    hook: panelResize(
      '.analyse__side',
      '--study-left-width',
      'left',
      () => Math.max(260, Math.min(480, Math.round(window.innerWidth * 0.34))),
      onCollapse,
    ),
  });
}

export function renderRightRailWidthHandle(): VNode {
  return hl('div.study__rail-width-resize', {
    attrs: { role: 'separator', 'aria-orientation': 'vertical', title: i18n.site.analysisResizePanel },
    hook: panelResize('.study__right-rail', '--study-right-width', 'right', handle => {
      const main = handle.closest<HTMLElement>('main.analyse.is-workspace');
      const side = main?.querySelector<HTMLElement>('.analyse__side');
      const sideStyle = side && window.getComputedStyle(side);
      const sideWidth =
        side && sideStyle && sideStyle.display !== 'none' && sideStyle.position !== 'fixed'
          ? side.getBoundingClientRect().width + 15
          : 0;
      return Math.max(
        300,
        Math.min(
          720,
          Math.round((main?.getBoundingClientRect().width ?? window.innerWidth) - sideWidth - 280),
        ),
      );
    }),
  });
}

export function renderRightRailResizeHandle(): VNode {
  return hl(
    'div.vertical-resize.study__right-resize',
    {
      attrs: { title: i18n.site.analysisResizeCommentBox },
      hook: resizeHandle(
        'row-resize',
        (handle, start) => {
          const rail = handle.closest<HTMLElement>('.study__right-rail');
          const tools = handle.closest<HTMLElement>('.analyse__tools');
          const bottom = tools?.querySelector<HTMLElement>('.study__tools-bottom');
          if (!rail || !tools || !bottom) return;
          const height = bottom.getBoundingClientRect().height;
          return {
            move(e) {
              rail.dataset.commentUnlinked = '1';
              rail.style.setProperty(
                '--study-comment-height',
                Math.round(
                  Math.max(120, Math.min(tools.clientHeight - 220, height + start.clientY - e.clientY)),
                ) + 'px',
              );
            },
          };
        },
        handle => {
          const rail = handle.closest<HTMLElement>('.study__right-rail');
          if (rail) {
            delete rail.dataset.commentUnlinked;
            syncCommentHeightToBoard(rail);
          }
        },
      ),
    },
    [hl('hr', { attrs: { role: 'separator' } })],
  );
}

export function renderWorkspaceRightRail(ctx: ViewContext, onToggleDrawer: () => void): VNode {
  const { ctrl, gamebookPlayView } = ctx;
  if (gamebookPlayView) {
    return hl('div.study__right-rail.study__right-rail--gamebook', [
      hl('div.study__moves-toolbar.study__moves-toolbar--play', [
        hl(
          'button.study__drawer-toggle',
          {
            attrs: {
              type: 'button',
              title: i18n.study.studySidebar,
              ...dataIcon(licon.List),
              'aria-expanded': String(ctrl.sideDrawerOpen()),
              'aria-controls': 'analysis-sidebar',
            },
            hook: bind('click', onToggleDrawer),
          },
          i18n.study.studySidebar,
        ),
      ]),
      gamebookPlayView,
    ]);
  }

  const workspaceBottom = ctrl.study
    ? [
        renderControls(ctrl),
        renderRightRailResizeHandle(),
        hl(
          'div.study__tools-bottom',
          {
            hook: {
              insert(vnode) {
                const bottom = vnode.elm as HTMLElement;
                const rail = bottom.closest<HTMLElement>('.study__right-rail');
                if (!rail) return;
                let rafId = 0;
                const scheduleSync = () => {
                  if (rafId) return;
                  rafId = requestAnimationFrame(() => {
                    rafId = 0;
                    syncCommentHeightToBoard(rail);
                  });
                };
                const main = rail.closest<HTMLElement>('main.analyse.is-workspace');
                const board = main?.querySelector<HTMLElement>(
                  '.analyse__board cg-container, .analyse__board',
                );
                const tools = rail.querySelector<HTMLElement>('.analyse__tools');
                const ro =
                  typeof ResizeObserver !== 'undefined' ? new ResizeObserver(scheduleSync) : undefined;
                if (ro) {
                  if (board) ro.observe(board);
                  if (tools) ro.observe(tools);
                }
                window.addEventListener('resize', scheduleSync);
                commentAlignCleanups.set(bottom, () => {
                  if (rafId) cancelAnimationFrame(rafId);
                  ro?.disconnect();
                  window.removeEventListener('resize', scheduleSync);
                });
                scheduleSync();
              },
              destroy(vnode) {
                const bottom = vnode.elm as HTMLElement | undefined;
                if (bottom) {
                  commentAlignCleanups.get(bottom)?.();
                  commentAlignCleanups.delete(bottom);
                }
              },
            },
          },
          [commentForm.viewRail(ctrl)],
        ),
      ]
    : [renderControls(ctrl)];

  return hl('div#study-right-rail.study__right-rail', [
    renderRightRailWidthHandle(),
    renderTools(ctx, undefined, workspaceBottom),
  ]);
}

export function renderUnderboardRestoreButton(onExpand: () => void): VNode {
  return hl(
    'button.study__underboard-restore',
    {
      attrs: {
        type: 'button',
        title: i18n.study.expandAnalysis,
        ...dataIcon(licon.UpTriangle),
      },
      hook: bind('click', onExpand),
    },
    i18n.study.expandAnalysis,
  );
}

/**
 * Ephemeral top resize bar for the underboard analysis card.
 * Drag up/down to resize (snaps to collapse when dragged below threshold) or click chevron to collapse.
 */
export function renderUnderboardResizeHandle(onCollapse: () => void): VNode {
  return hl(
    'div.vertical-resize.study__underboard-resize',
    {
      attrs: {
        title: i18n.study.dragToResizeOrCollapse,
      },
      hook: panelResize(
        '.analyse__underboard',
        '--study-underboard-height',
        'bottom',
        () => Math.max(180, Math.min(340, Math.round(window.innerHeight * 0.4))),
        onCollapse,
      ),
    },
    [
      hl('hr', { attrs: { role: 'separator' } }),
      hl('button.study__underboard-collapse', {
        attrs: {
          type: 'button',
          title: i18n.study.collapseAnalysis,
          'aria-label': i18n.study.collapseAnalysis,
          ...dataIcon(licon.DownTriangle),
        },
        hook: bind('click', onCollapse),
      }),
    ],
  );
}

export function renderGlyphsModal(ctrl: AnalyseCtrl, onClose: () => void): VNode {
  const persistence = ctrl.persistence;
  const moveLabel = ctrl.node.notation ? nodeFullName(ctrl.node) : i18n.study.initialPosition;
  const body = ctrl.path
    ? persistence.canWrite()
      ? glyphForm.view(ctrl.glyphForm)
      : glyphForm.viewDisabled(i18n.site.studyRecordToAnnotate)
    : glyphForm.viewDisabled(i18n.site.studySelectMoveToAnnotate);
  return snabDialog({
    class: 'study-modal study-modal--glyphs',
    modal: true,
    onClose,
    vnodes: [
      hl('h2', `${i18n.study.annotateWithGlyphs} — ${moveLabel}`),
      body,
      hl('div.study-modal__footer', [
        hl('button.button', { attrs: { type: 'button' }, hook: bind('click', onClose) }, i18n.site.ok),
      ]),
    ],
  });
}

export function renderInlineTitleDialog(
  ctrl: AnalyseCtrl,
  target: InlineTitleTarget,
  onClose: () => void,
): VNode | undefined {
  if (target.chapterId !== ctrl.persistence.scopeId() || !ctrl.tree.pathExists(target.path)) return;
  const node = ctrl.tree.nodeAtPath(target.path);
  const existing = ctrl.commentForm.titleFor(target.chapterId, target.path, node, target.commentId);
  const moveLabel = node.notation ? nodeFullName(node) : i18n.study.initialPosition;

  const save = (value: string) => {
    if (
      target.chapterId === ctrl.persistence.scopeId() &&
      ctrl.tree.pathExists(target.path) &&
      ctrl.tree.nodeAtPath(target.path) === node &&
      ctrl.persistence.canWrite()
    )
      ctrl.commentForm.submitTitle(target.chapterId, target.path, node, value, target.commentId);
    onClose();
  };

  return snabDialog({
    class: 'study-modal study-modal--inline-title',
    modal: true,
    onClose,
    vnodes: [
      hl('h2', `${existing ? i18n.study.editInlineTitle : i18n.study.addInlineTitle} — ${moveLabel}`),
      hl(
        'form.form3',
        {
          hook: bindSubmit(e => {
            const input = (e.target as HTMLFormElement).querySelector<HTMLInputElement>(
              '#inline-title-input',
            );
            save(input?.value ?? '');
          }, ctrl.redraw),
        },
        [
          hl('div.form-group', [
            hl('input#inline-title-input.form-control', {
              key: `${target.chapterId}:${target.path}`,
              attrs: {
                type: 'text',
                maxlength: MAX_INLINE_TITLE_LENGTH,
                placeholder: i18n.study.inlineTitlePlaceholder,
              },
              hook: onInsert<HTMLInputElement>(el => {
                el.value = existing;
                requestAnimationFrame(() => {
                  el.focus();
                  el.select();
                });
              }),
            }),
          ]),
          hl('div.study-modal__footer', [
            existing
              ? hl(
                  'button.button.button-red.button-empty',
                  {
                    attrs: { type: 'button' },
                    hook: bind('click', () => save('')),
                  },
                  i18n.study.removeInlineTitle,
                )
              : hl('span'),
            hl('div.study-modal__footer-actions', [
              hl(
                'button.button.button-empty',
                { attrs: { type: 'button' }, hook: bind('click', onClose) },
                i18n.site.cancel,
              ),
              hl('button.button', { attrs: { type: 'submit' } }, i18n.site.save),
            ]),
          ]),
        ],
      ),
    ],
  });
}

function renderPgnImportDialog(ctrl: AnalyseCtrl, onClose: () => void): VNode {
  const input = ctrl.pgnImportInput;
  return snabDialog({
    class: 'study-modal study-modal--import',
    modal: true,
    onClose,
    vnodes: [
      hl('h2', i18n.site.importPgn),
      hl(
        'form.form3',
        {
          hook: bindSubmit(async () => {
            const raw = input.text.trim();
            if (!raw || input.loading) return;
            const revision = input.version;
            const imported = await ctrl.changePgn(raw, true, () => input.version === revision);
            if (imported) {
              input.clearContent();
              onClose();
            }
          }, ctrl.redraw),
        },
        [
          hl('div.form-group', [
            hl('label.form-label', { attrs: { for: 'workspace-pgn-file' } }, i18n.site.orUploadPgnFile),
            hl('input#workspace-pgn-file.form-control', {
              attrs: { type: 'file', accept: '.pgn,.txt' },
              hook: onInsert<HTMLInputElement>(el => {
                el.addEventListener('change', async () => {
                  const file = el.files?.[0];
                  if (!file) return;
                  const read = input.load(readNotationFile(file), file);
                  ctrl.pgnError = '';
                  ctrl.redraw();
                  try {
                    if (await read) {
                      const ta = document.querySelector<HTMLTextAreaElement>('#workspace-pgn-text');
                      if (ta) ta.value = input.text;
                    }
                  } catch (err) {
                    ctrl.pgnError = (err as Error).message;
                  } finally {
                    ctrl.redraw();
                  }
                });
              }),
            }),
          ]),
          hl('div.form-group', [
            hl('label.form-label', { attrs: { for: 'workspace-pgn-text' } }, 'PGN'),
            hl('textarea#workspace-pgn-text.form-control', {
              attrs: { rows: 8, spellcheck: 'false' },
              class: { 'is-error': !!ctrl.pgnError },
              hook: onInsert<HTMLTextAreaElement>(el => {
                el.value = input.text;
                el.addEventListener('input', () => input.edit(el.value));
              }),
            }),
            ctrl.pgnError &&
              hl(
                'p.form-help.error',
                { attrs: dataIcon(licon.CautionTriangle) },
                renderNotationError(ctrl.pgnError),
              ),
          ]),
          hl('div.study-modal__footer', [
            hl('span'),
            hl('div.study-modal__footer-actions', [
              hl(
                'button.button.button-empty',
                { attrs: { type: 'button' }, hook: bind('click', onClose) },
                i18n.site.cancel,
              ),
              hl(
                'button.button',
                { attrs: { type: 'submit', disabled: input.loading } },
                i18n.site.importPgn,
              ),
            ]),
          ]),
        ],
      ),
    ],
  });
}

export function renderLocalWorkspaceModal(ctrl: AnalyseCtrl): VNode | undefined {
  const modal = ctrl.activeWorkspaceModal();
  if (!modal) return undefined;
  const onClose = ctrl.closeWorkspaceModal;
  switch (modal) {
    case 'tags':
      return snabDialog({
        class: 'study-modal study-modal--tags',
        modal: true,
        onClose,
        vnodes: [
          hl('div.study__metadata', [hl('h2', [hl('span.name', i18n.study.pgnTags)]), tagsView(ctrl)]),
        ],
      });
    case 'share':
      return snabDialog({
        class: 'study-modal study-modal--share',
        modal: true,
        onClose,
        vnodes: [hl('h2', i18n.study.shareAndExport), analysisShareView(ctrl.share)],
      });
    case 'glyphs':
      return renderGlyphsModal(ctrl, onClose);
    case 'inlineTitle':
      return ctrl.inlineTitleTarget
        ? renderInlineTitleDialog(ctrl, ctrl.inlineTitleTarget, onClose)
        : undefined;
    case 'import':
      return renderPgnImportDialog(ctrl, onClose);
  }
}

const variantPickers = new WeakMap<HTMLElement, VariantPicker>();

function renderWorkspaceVariantControl(ctrl: AnalyseCtrl): VNode {
  return hl('div.workspace-variant-row', [
    hl('span.workspace-field-label', i18n.site.variant),
    hl('div.workspace-variant-mount', {
      hook: {
        insert(vnode) {
          const host = vnode.elm as HTMLElement;
          const picker = new VariantPicker(ctrl.variantKey as AnalysisVariant, value =>
            ctrl.switchVariant(value as AnalysisVariant),
          );
          picker.update(ctrl.variantKey as AnalysisVariant, ctrl.positionPending);
          host.replaceChildren(picker.element);
          variantPickers.set(host, picker);
        },
        postpatch(_, vnode) {
          const host = vnode.elm as HTMLElement;
          const picker = variantPickers.get(host);
          picker?.update(ctrl.variantKey as AnalysisVariant, ctrl.positionPending);
        },
        destroy(vnode) {
          const host = vnode.elm as HTMLElement;
          variantPickers.get(host)?.destroy();
          variantPickers.delete(host);
        },
      },
    }),
  ]);
}

function renderStandalonePositionCard(ctrl: AnalyseCtrl): VNode {
  const state = ctrl.node.state;
  const isJanggi = ctrl.variantKey === 'janggi';
  const isJieqi = ctrl.variantKey === 'jieqi';
  const janggiPoints = isJanggi ? janggiPointsFromFen(ctrl.node.fen) : undefined;
  const bottom = ctrl.bottomColor();
  const editorHref =
    '/editor?' +
    new URLSearchParams({
      fen: ctrl.node.fen,
      variant: ctrl.variantKey,
      color: bottom,
    }).toString();

  return hl('div.workspace-side-card', [
    renderWorkspaceVariantControl(ctrl),
    janggiPoints &&
      hl('div.workspace-janggi-points', [
        hl('span.workspace-janggi-point', [
          hl('span.label', i18n.site.janggiCho),
          hl('strong', formatJanggiPoints(janggiPoints.cho)),
        ]),
        hl('span.workspace-janggi-point', [
          hl('span.label', i18n.site.janggiHan),
          hl('strong', formatJanggiPoints(janggiPoints.han)),
        ]),
      ]),
    isJieqi &&
      hl('div.workspace-jieqi-captures', [
        capturedPieces(state.captures ?? [], bottom, state.ply, 'top'),
        capturedPieces(state.captures ?? [], bottom === 'red' ? 'black' : 'red', state.ply, 'bottom'),
      ]),
    hl('div.workspace-side-actions', [
      hl(
        'a.button.button-empty.text',
        {
          attrs: {
            href: editorHref,
            ...dataIcon(licon.Pencil),
          },
        },
        i18n.site.boardEditor,
      ),
    ]),
  ]);
}

function renderStandaloneFenPgnCard(ctrl: AnalyseCtrl): VNode {
  const pgnText = renderFullTxt(ctrl);
  const recordLabel = ctrl.variantKey === 'banqi' ? i18n.site.banqiRecordLabel : 'PGN';

  const submitFen = (raw: string) => {
    const next = raw.trim();
    if (next && next !== ctrl.node.fen) void ctrl.loadPosition(next);
  };

  return hl('div.workspace-side-card.workspace-pgn-card', [
    hl('div.workspace-pgn-field', [
      hl('div.workspace-pgn-field__header', [
        hl('label.workspace-field-label', { attrs: { for: 'workspace-fen-input' } }, 'FEN'),
        hl('div.workspace-inline-btns', [
          hl('button.workspace-mini-btn', {
            attrs: {
              type: 'button',
              title: i18n.site.copyToClipboard,
              'aria-label': i18n.site.copyToClipboard,
              ...dataIcon(licon.Clipboard),
            },
            hook: bind('click', e => {
              const btn = e.currentTarget as HTMLElement;
              void writeTextClipboard(ctrl.node.fen).then(
                () => {
                  btn.setAttribute('data-icon', licon.Checkmark);
                  window.setTimeout(() => btn.setAttribute('data-icon', licon.Clipboard), 1000);
                },
                () => {},
              );
            }),
          }),
        ]),
      ]),
      hl('div.workspace-fen-input-row', [
        hl('input#workspace-fen-input.form-control', {
          attrs: { type: 'text', spellcheck: 'false', enterkeyhint: 'done' },
          class: { 'is-error': !!ctrl.fenError },
          hook: {
            insert(vnode) {
              const el = vnode.elm as HTMLInputElement;
              el.value = defined(ctrl.fenInput) ? ctrl.fenInput : ctrl.node.fen;
              el.addEventListener('input', () => {
                ctrl.fenInput = el.value;
                if (ctrl.fenError) {
                  ctrl.fenError = undefined;
                  ctrl.redraw();
                }
              });
              el.addEventListener('keydown', (e: KeyboardEvent) => {
                if (e.key === 'Enter' && !isComposing(e)) {
                  e.preventDefault();
                  submitFen(el.value);
                }
              });
              el.addEventListener('change', () => submitFen(el.value));
            },
            postpatch(_, vnode) {
              const el = vnode.elm as HTMLInputElement;
              if (!defined(ctrl.fenInput) && document.activeElement !== el) {
                el.value = ctrl.node.fen;
              } else if (defined(ctrl.fenInput) && el.value !== ctrl.fenInput) {
                el.value = ctrl.fenInput;
              }
            },
          },
        }),
      ]),
      ctrl.fenError &&
        hl(
          'p.workspace-field-error',
          { attrs: { role: 'alert', ...dataIcon(licon.CautionTriangle) } },
          ctrl.fenError,
        ),
    ]),
    hl('div.workspace-pgn-field', [
      hl('div.workspace-pgn-field__header', [
        hl('label.workspace-field-label', { attrs: { for: 'workspace-pgn-inline' } }, recordLabel),
        hl('div.workspace-inline-btns', [
          hl('button.workspace-mini-btn', {
            attrs: {
              type: 'button',
              title: i18n.study.copyChapterPgn,
              'aria-label': i18n.study.copyChapterPgn,
              ...dataIcon(licon.Clipboard),
            },
            hook: bind('click', e => {
              const btn = e.currentTarget as HTMLElement;
              void writeTextClipboard(renderFullTxt(ctrl)).then(
                () => {
                  btn.setAttribute('data-icon', licon.Checkmark);
                  window.setTimeout(() => btn.setAttribute('data-icon', licon.Clipboard), 1000);
                },
                () => {},
              );
            }),
          }),
          hl('a.workspace-mini-btn', {
            key: pgnText,
            attrs: {
              title: 'PGN',
              'aria-label': 'PGN',
              download: `lixiangqi-${ctrl.variantKey}.pgn`,
              ...dataIcon(licon.Download),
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
          }),
        ]),
      ]),
      hl('textarea#workspace-pgn-inline.form-control', {
        attrs: { rows: 4, spellcheck: 'false' },
        class: { 'is-error': !!ctrl.pgnError },
        hook: {
          insert(vnode) {
            const el = vnode.elm as HTMLTextAreaElement;
            el.value = defined(ctrl.pgnInput) ? ctrl.pgnInput : renderFullTxt(ctrl);
            el.addEventListener('input', () => {
              ctrl.pgnInput = el.value;
              if (ctrl.pgnError) {
                ctrl.pgnError = undefined;
                ctrl.redraw();
              }
            });
          },
          postpatch(_, vnode) {
            const el = vnode.elm as HTMLTextAreaElement;
            if (!defined(ctrl.pgnInput) && document.activeElement !== el) {
              el.value = renderFullTxt(ctrl);
            } else if (defined(ctrl.pgnInput) && el.value !== ctrl.pgnInput) {
              el.value = ctrl.pgnInput;
            }
          },
        },
      }),
      ctrl.pgnError &&
        hl(
          'p.workspace-field-error',
          { attrs: { role: 'alert', ...dataIcon(licon.CautionTriangle) } },
          renderNotationError(ctrl.pgnError),
        ),
      hl('div.workspace-side-actions', [
        hl(
          'button.button.button-empty.text',
          {
            attrs: { type: 'button', ...dataIcon(licon.PlayTriangle) },
            hook: bind('click', () => {
              const edited = ctrl.pgnInput?.trim();
              if (edited && edited !== renderFullTxt(ctrl).trim()) {
                void ctrl.changePgn(edited, true);
              } else {
                ctrl.openWorkspaceModal('import');
              }
            }),
          },
          i18n.site.importPgn,
        ),
        hl(
          'button.button.button-empty.text',
          {
            attrs: { type: 'button', ...dataIcon(licon.ShareAndroid) },
            hook: bind('click', () => ctrl.openWorkspaceModal('share')),
          },
          i18n.study.shareAndExport,
        ),
      ]),
    ]),
  ]);
}

export function renderLocalWorkspaceUnderboard(ctrl: AnalyseCtrl): LooseVNodes {
  if (ctrl.practice) {
    return [hl('div.study__underboard-practice', [practiceView(ctrl)])];
  }

  const canContribute = ctrl.persistence.canContribute();
  const showAnalysis = ctrl.isCevalAllowed() && (canContribute || ctrl.localAnalysis.available());
  if (!showAnalysis) return [];

  if (ctrl.underboardCollapsed()) {
    return [renderUnderboardRestoreButton(() => ctrl.toggleUnderboard(false))];
  }

  return [
    renderUnderboardResizeHandle(() => ctrl.toggleUnderboard(true)),
    hl('div.study__underboard-analysis', [
      hl('div.study__underboard-body', [localAnalysisView(ctrl.localAnalysis), trainingView(ctrl)]),
    ]),
  ];
}

export function analysisBookmarks(ctrl: AnalyseCtrl): VNode | undefined {
  if (!document.body.dataset.user || document.body.classList.contains('kid') || ctrl.isEmbed) return;
  const study = ctrl.study?.data;
  const game: Target | undefined = study
    ? { kind: 'chapter', ref: study.id + '/' + study.chapter.id }
    : ctrl.catalogSource
      ? { kind: 'pro', ...ctrl.catalogSource }
      : !ctrl.synthetic
        ? { kind: 'game', ref: ctrl.data.game.id }
        : undefined;
  const current: Target = {
    kind: 'position',
    ref: game?.ref ?? '',
    source: game?.kind ?? (ctrl.explorer.enabled() ? 'explorer' : 'analysis'),
    database: game?.database,
    path: study ? ctrl.path : undefined,
    fen: ctrl.node.fen,
    variant: ctrl.variantKey,
    ply: ctrl.node.ply,
  };
  const title = study
    ? i18n.site.bookmarkChapter
    : ctrl.catalogSource
      ? i18n.site.bookmarkProGame
      : i18n.site.bookmarkThisGame;
  return hl('div.bookmark-actions', [
    study && bookmarkStar({ kind: 'study', ref: study.id }, i18n.site.bookmarkStudy, i18n.site.bookmarkStudy),
    game &&
      (study || ctrl.synthetic || !ctrl.opts.$side?.find('button.bookmark').length) &&
      bookmarkStar(game, title, title),
    bookmarkStar(
      current,
      i18n.site.bookmarkPosition,
      i18n.site.bookmarkPosition,
      study ? () => uniqueStudyPosition(ctrl.tree, ctrl.node.fen, ctrl.node.ply) === ctrl.node : undefined,
    ),
  ]);
}

export function renderLocalWorkspaceSide(
  ctrl: AnalyseCtrl,
  extraNodes?: LooseVNodes,
  chatNodes?: LooseVNodes,
): VNode {
  const topBar = hl('div.study__side-bar', [
    hl('div.study__side-modes', [renderSaveToStudyForm(ctrl, 'sidebar')]),
    hl('div.study__side-actions', [
      ctrl.persistence.canWrite() &&
        hl('button.import', {
          attrs: { type: 'button', title: i18n.site.importPgn, 'aria-label': i18n.site.importPgn },
          props: { innerHTML: IMPORT_ICON_SVG },
          hook: bind('click', () => ctrl.openWorkspaceModal('import')),
        }),
      hl('button.tags', {
        attrs: { type: 'button', title: i18n.study.pgnTags, 'aria-label': i18n.study.pgnTags },
        props: { innerHTML: TAGS_ICON_SVG },
        hook: bind('click', () => ctrl.openWorkspaceModal('tags')),
      }),
      hl('button.share', {
        attrs: {
          type: 'button',
          title: i18n.study.shareAndExport,
          'aria-label': i18n.study.shareAndExport,
        },
        props: { innerHTML: SHARE_ICON_SVG },
        hook: bind('click', () => ctrl.openWorkspaceModal('share')),
      }),
      hl('span.study__side-divider', { attrs: { 'aria-hidden': 'true' } }),
      hl('button.study__side-collapse', {
        attrs: {
          type: 'button',
          title: i18n.study.collapseSidebar,
          'aria-label': i18n.study.collapseSidebar,
        },
        props: { innerHTML: SIDEBAR_PANEL_ICON_SVG },
        hook: bind('click', () => ctrl.toggleLeftPanel(true)),
      }),
      hl('button.study__drawer-close', {
        attrs: { type: 'button', title: i18n.site.close, ...dataIcon(licon.X) },
        hook: bind('click', () => ctrl.toggleSideDrawer(false)),
      }),
    ]),
  ]);

  const hasServerSideContent = Boolean(ctrl.opts.$side?.children().length);
  const metadataCard = hl('div.study__metadata', [
    hl('h2', [hl('span.name', i18n.study.pgnTags)]),
    tagsView(ctrl),
  ]);

  const scrollBody = ctrl.synthetic
    ? hl('div.study__side-scroll', [
        renderStandalonePositionCard(ctrl),
        metadataCard,
        renderStandaloneFenPgnCard(ctrl),
        extraNodes,
      ])
    : hl('div.study__side-scroll', [
        hasServerSideContent &&
          hl('div.workspace-game-side', {
            hook: onInsert<HTMLElement>(elm => {
              const sideEl = ctrl.opts.$side?.[0];
              if (sideEl?.childNodes.length) {
                elm.replaceChildren(...Array.from(sideEl.childNodes).map(n => n.cloneNode(true)));
              }
            }),
          }),
        extraNodes,
        metadataCard,
      ]);

  return hl('div.study__side', [topBar, analysisBookmarks(ctrl), scrollBody, chatNodes]);
}
