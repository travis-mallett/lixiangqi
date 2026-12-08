import { licon } from 'lib/licon';
import { HANDSCROLL_SVG } from 'lib/notation';
import type { TreeNode, TreePath } from 'lib/tree/types';
import { bind, dataIcon, hl, onInsert, type VNode } from 'lib/view';

import type AnalyseCtrl from '../ctrl';
import { renderContextMenuGlyphs } from './glyphForm';

export const TITLE_ICON_SVG =
  '<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
  '<line x1="2.5" y1="3.5" x2="13.5" y2="3.5"/>' +
  '<line x1="8" y1="3.5" x2="8" y2="12.5"/>' +
  '<line x1="5.5" y1="12.5" x2="10.5" y2="12.5"/>' +
  '</svg>';

export function renderAnnotationContextMenu(ctrl: AnalyseCtrl, path: TreePath, node: TreeNode): VNode[] {
  const persistence = ctrl.persistence;
  if (!persistence.canWrite() || (!ctrl.study && !ctrl.opts.inGame)) return [];

  if (ctrl.study?.relay || ctrl.isEmbed) {
    if (!ctrl.study) return [];
    const study = ctrl.study;
    return [
      hl(
        'a',
        {
          attrs: dataIcon(licon.BubbleSpeech),
          hook: bind('click', () => {
            study.vm.toolTab('comments');
            ctrl.commentForm.start(persistence.scopeId(), path, node);
          }),
        },
        i18n.study.commentThisMove,
      ),
      hl(
        'a.glyph-icon',
        {
          hook: bind('click', () => {
            study.vm.toolTab('glyphs');
            ctrl.userJump(path);
          }),
        },
        i18n.study.annotateWithGlyphs,
      ),
    ];
  }

  const hasTitle = !!ctrl.commentForm.titleFor(persistence.scopeId(), path, node);
  return [
    hl(
      'a.study-cm-svg',
      {
        hook: bind('click', () => ctrl.focusComment(path)),
      },
      [
        hl('span.study-cm-icon', {
          hook: onInsert<HTMLElement>(el => {
            el.innerHTML = HANDSCROLL_SVG;
          }),
        }),
        i18n.study.commentThisMove,
      ],
    ),
    hl(
      'a.study-cm-svg',
      {
        hook: bind('click', () => ctrl.openInlineTitle(path)),
      },
      [
        hl('span.study-cm-icon', {
          hook: onInsert<HTMLElement>(el => {
            el.innerHTML = TITLE_ICON_SVG;
          }),
        }),
        hasTitle ? i18n.study.editInlineTitle : i18n.study.addInlineTitle,
      ],
    ),
  ];
}

export function renderAnnotationContextMenuGlyphs(
  ctrl: AnalyseCtrl,
  path: TreePath,
  node: TreeNode,
): VNode | false {
  const persistence = ctrl.persistence;
  return persistence.canWrite() && ctrl.isWorkspace() && renderContextMenuGlyphs(ctrl.glyphForm, path, node);
}
