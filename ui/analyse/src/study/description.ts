import { isComposing } from 'lib';
import { throttleWithFlush } from 'lib/async';
import { dispatchChessgroundResize } from 'lib/boardResize';
import { licon } from 'lib/licon';
import { richHTML } from 'lib/richText';
import { type VNode, bind, onInsert, hl, confirm } from 'lib/view';

import type StudyCtrl from './studyCtrl';

export type Save = (t: string) => () => void;

export class DescriptionCtrl {
  edit = false;
  collapsed = false;
  private pending?: () => void;
  private readonly write = throttleWithFlush(500, (save: () => void) => {
    save();
    if (this.pending === save) this.pending = undefined;
  });
  flush = () => {
    if (this.pending) this.write.flush(this.pending);
    else this.write.clear();
  };

  constructor(
    public text: string | undefined,
    readonly doSave: Save,
    readonly redraw: () => void,
  ) {}

  save(t: string) {
    this.text = t;
    this.pending = this.doSave(t);
    this.write(this.pending);
    this.redraw();
  }

  set(t: string | undefined) {
    this.flush();
    this.text = t ? t : undefined;
  }
}

export const descTitle = (chapter: boolean) =>
  chapter ? i18n.study.pinnedChapterComment : i18n.study.pinnedStudyComment;

/**
 * Compact, collapsible, inline-editable banner for pinned study/chapter comments above the board.
 * Keeps the card to 1-2 lines with internal text-only scrolling for long notes.
 */
export function viewPinnedBanner(study: StudyCtrl, chapter: boolean): VNode | undefined {
  const desc = chapter ? study.chapterDesc : study.studyDesc;
  const contrib = study.members.canContribute() && !study.gamebookPlay;
  const isEmpty = desc.text === '-';
  if (!desc.text || (isEmpty && !contrib)) return;

  const title = descTitle(chapter);
  const id = chapter ? study.data.chapter.id : study.data.id;
  const redrawAndResize = () => {
    desc.redraw();
    requestAnimationFrame(() => dispatchChessgroundResize());
  };

  if (desc.edit) {
    return hl(
      `div.study-desc.study-desc--banner.study-desc--editing${chapter ? '.chapter-desc' : ''}`,
      { key: `edit-${id}`, hook: { destroy: desc.flush } },
      [
        hl('textarea.study-desc__input', {
          attrs: {
            rows: 2,
            placeholder: title,
            'aria-label': title,
          },
          hook: onInsert<HTMLTextAreaElement>(el => {
            el.value = desc.text === '-' ? '' : desc.text || '';
            el.oninput = () => desc.save(el.value.trim());
            el.onkeydown = e => {
              if (isComposing(e)) return;
              if (e.key === 'Escape' || (e.key === 'Enter' && (e.ctrlKey || e.metaKey))) {
                e.preventDefault();
                desc.flush();
                desc.edit = false;
                redrawAndResize();
              }
            };
            el.onblur = () => desc.flush();
            el.focus();
            el.setSelectionRange(el.value.length, el.value.length);
          }),
        }),
        hl('div.study-desc__actions.study-desc__actions--visible', [
          hl('button.study-desc__btn.study-desc__btn--save', {
            attrs: {
              type: 'button',
              'data-icon': licon.Checkmark,
              title: i18n.study.saveAndClose,
              'aria-label': i18n.study.saveAndClose,
            },
            hook: bind('click', () => {
              desc.flush();
              desc.edit = false;
              redrawAndResize();
            }),
          }),
        ]),
      ],
    );
  }

  if (desc.collapsed) {
    const preview = isEmpty ? '' : desc.text.replace(/\s+/g, ' ').trim();
    return hl(
      `button.study-desc.study-desc--banner.study-desc--collapsed${chapter ? '.chapter-desc' : ''}`,
      {
        attrs: { type: 'button', title },
        hook: bind('click', () => {
          desc.collapsed = false;
          redrawAndResize();
        }),
      },
      [
        hl('span.study-desc__chevron', { attrs: { 'data-icon': licon.DownTriangle } }),
        hl('span.study-desc__collapsed-label', title),
        preview ? hl('span.study-desc__collapsed-preview', preview) : undefined,
      ],
    );
  }

  if (isEmpty) {
    return hl(`div.study-desc.study-desc--banner.study-desc--empty${chapter ? '.chapter-desc' : ''}`, [
      hl(
        'button.study-desc__add',
        {
          attrs: { type: 'button', 'data-icon': licon.Pencil },
          hook: bind('click', () => {
            desc.edit = true;
            redrawAndResize();
          }),
        },
        title,
      ),
      hl('div.study-desc__actions.study-desc__actions--visible', [
        hl('button.study-desc__btn', {
          attrs: {
            type: 'button',
            'data-icon': licon.UpTriangle,
            title: i18n.study.collapseSidebar,
            'aria-label': i18n.study.collapseSidebar,
          },
          hook: bind('click', () => {
            desc.collapsed = true;
            redrawAndResize();
          }),
        }),
      ]),
    ]);
  }

  return hl(`div.study-desc.study-desc--banner${chapter ? '.chapter-desc' : ''}`, [
    hl('div.study-desc__text', {
      attrs: contrib ? { title: i18n.site.edit } : undefined,
      hook: {
        ...richHTML(desc.text),
        ...(contrib
          ? {
              insert(vnode) {
                richHTML(desc.text!).insert!(vnode);
                (vnode.elm as HTMLElement).addEventListener('dblclick', () => {
                  desc.edit = true;
                  redrawAndResize();
                });
              },
            }
          : {}),
      },
    }),
    hl('div.study-desc__actions', [
      contrib &&
        hl('button.study-desc__btn.study-desc__btn--hover', {
          attrs: {
            type: 'button',
            'data-icon': licon.Pencil,
            title: i18n.site.edit,
            'aria-label': i18n.site.edit,
          },
          hook: bind('click', () => {
            desc.edit = true;
            redrawAndResize();
          }),
        }),
      contrib &&
        hl('button.study-desc__btn.study-desc__btn--hover.study-desc__btn--delete', {
          attrs: {
            type: 'button',
            'data-icon': licon.Trash,
            title: i18n.site.delete,
            'aria-label': i18n.site.delete,
          },
          hook: bind('click', async () => {
            if (await confirm(i18n.study.deletePinnedComment)) {
              desc.save('');
              redrawAndResize();
            }
          }),
        }),
      hl('button.study-desc__btn', {
        attrs: {
          type: 'button',
          'data-icon': licon.UpTriangle,
          title: i18n.study.collapseSidebar,
          'aria-label': i18n.study.collapseSidebar,
        },
        hook: bind('click', () => {
          desc.collapsed = true;
          redrawAndResize();
        }),
      }),
    ]),
  ]);
}

export function view(study: StudyCtrl, chapter: boolean): VNode | undefined {
  const desc = chapter ? study.chapterDesc : study.studyDesc,
    contrib = study.members.canContribute() && !study.gamebookPlay;
  if (desc.edit) return edit(desc, chapter ? study.data.chapter.id : study.data.id, chapter);
  const isEmpty = desc.text === '-';
  if (!desc.text || (isEmpty && !contrib)) return;
  return hl(`div.study-desc${chapter ? '.chapter-desc' : ''}${isEmpty ? '.empty' : ''}`, [
    contrib &&
      !isEmpty &&
      hl('div.contrib', [
        hl('span', descTitle(chapter)),
        !isEmpty &&
          hl('a', {
            attrs: { 'data-icon': licon.Pencil, title: i18n.site.edit },
            hook: bind('click', () => (desc.edit = true), desc.redraw),
          }),
        hl('a', {
          attrs: { 'data-icon': licon.Trash, title: i18n.site.delete },
          hook: bind('click', async () => {
            if (await confirm(i18n.study.deletePinnedComment)) desc.save('');
          }),
        }),
      ]),
    isEmpty
      ? hl(
          'a.text.button',
          { hook: bind('click', () => (desc.edit = true), desc.redraw) },
          descTitle(chapter),
        )
      : hl('div.text', { hook: richHTML(desc.text) }),
  ]);
}

const edit = (ctrl: DescriptionCtrl, id: string, chapter: boolean): VNode =>
  hl('div.study-desc-form', { key: id, hook: { destroy: ctrl.flush } }, [
    hl('div.title', [
      descTitle(chapter),
      hl('button.button.button-empty.button-green', {
        attrs: { 'data-icon': licon.Checkmark, title: i18n.study.saveAndClose },
        hook: bind('click', () => (ctrl.edit = false), ctrl.redraw),
      }),
    ]),
    hl('form.form3', [
      hl('div.form-group', [
        hl('textarea#form-control.desc-text.' + id, {
          hook: onInsert<HTMLTextAreaElement>(el => {
            el.value = ctrl.text === '-' ? '' : ctrl.text || '';
            el.oninput = () => ctrl.save(el.value.trim());
            el.onblur = ctrl.flush;
            el.focus();
          }),
        }),
      ]),
    ]),
  ]);
