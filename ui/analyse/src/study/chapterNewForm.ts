import { boardDefinitionForFen, positionFromFen } from '@lixiangqi/board';
import type { XiangqiEditor } from 'editor';

import { defined, prop, type Prop, toggle } from 'lib';
import { analysisStartFen } from 'lib/game';
import { externalFen, readNotationFile } from 'lib/game/xiangqiImport';
import { licon } from 'lib/licon';
import { pubsub } from 'lib/pubsub';
import { storedProp } from 'lib/storage';
import {
  snabDialog,
  bind,
  bindSubmit,
  onInsert,
  hl,
  dataIcon,
  type Dialog,
  type VNode,
  icon,
} from 'lib/view';
import type { PickerVariant } from 'lib/view/variantChoices';
import { VariantPicker } from 'lib/view/variantPicker';
import { json as xhrJson, text as xhrText } from 'lib/xhr';

import type AnalyseCtrl from '../ctrl';
import { PgnImportInput, pgnImportHelp } from '../pgn/pgnImport';
import type { StudySocketSend } from '../socket';
import { option } from '../view/util';
import type { ChapterData, ChapterMode, ChapterTab, Orientation, StudyTour } from './interfaces';
import type { StudyChapters } from './studyChapters';
import { importPgn } from './studyXhr';

export const modeChoices = () => [
  ['normal', i18n.study.normalAnalysis],
  ['practice', i18n.site.practiceWithComputer],
  ['conceal', i18n.study.hideNextMoves],
  ['gamebook', i18n.study.interactiveLesson],
];

export const fieldValue = (e: Event, id: string) =>
  ((e.target as HTMLElement).querySelector('#chapter-' + id) as HTMLInputElement)?.value;

const studyPickerVariants = new Set<PickerVariant>([
  'xiangqi',
  'jieqi',
  'banqi',
  'minixiangqi',
  'manchu',
  'janggi',
  'jungle',
]);

export function supportsChapterEditor(variant: PickerVariant): boolean {
  return variant !== 'jieqi' && variant !== 'banqi';
}

export class StudyChapterNewForm {
  readonly multiPgnMax = 64;
  dialog?: Dialog;
  variantPicker?: VariantPicker;
  isOpen = toggle(false, val => {
    if (!val) {
      this.pgn.cancelRead();
      this.variantPicker?.destroy();
      this.variantPicker = undefined;
      this.dialog?.close();
    }
  });
  initial = toggle(false);
  tab = storedProp<ChapterTab>('analyse.study.form.tab', 'init', str => str as ChapterTab);
  variant: Prop<PickerVariant> = prop('xiangqi');
  editor: XiangqiEditor | null = null;
  editorFen: Prop<FEN | null> = prop(null);
  isDefaultName = toggle(true);
  orientation: Orientation;
  readonly pgn = new PgnImportInput();
  importError?: string;
  importNotice?: 'success' | 'failure';
  importing = false;
  originalStudyUrl = '';

  constructor(
    private readonly send: StudySocketSend,
    readonly chapters: StudyChapters,
    readonly isBroadcast: boolean,
    readonly setChaptersTab: () => void,
    readonly root: AnalyseCtrl,
  ) {
    pubsub.on('analysis.closeAll', () => this.isOpen(false));
    this.orientation = root.bottomColor();
  }

  open = () => {
    pubsub.emit('analysis.closeAll');
    const currentVariant = this.root.variantKey as PickerVariant;
    const initialVariant = studyPickerVariants.has(currentVariant) ? currentVariant : 'xiangqi';
    this.variant(initialVariant);
    this.editorFen(null);
    if (this.tab() === 'edit' && !supportsChapterEditor(initialVariant)) this.tab('init');
    this.orientation = this.root.bottomColor();
    this.isOpen(true);
    this.initial(false);
    this.isDefaultName(true);
  };

  toggle = () => (this.isOpen() ? this.isOpen(false) : this.open());

  get activeTab(): ChapterTab {
    const tab = this.tab();
    return tab === 'edit' && !supportsChapterEditor(this.variant()) ? 'init' : tab;
  }

  setTab = (key: ChapterTab) => {
    this.tab(key);
    if (key !== 'pgn' && this.orientation === 'automatic') this.orientation = 'red';
    this.root.redraw();
  };

  openInitial = () => {
    this.open();
    this.initial(true);
  };

  submit = async (d: Omit<ChapterData, 'initial'>) => {
    if (this.pgn.loading || this.importing) return;
    this.importError = undefined;
    this.importNotice = undefined;
    const version = this.pgn.version;
    const source = this.originalStudyUrl;
    const file = this.pgn.originalFile;
    const study = this.root.study!;
    const showRatings = study.data.showRatings ? undefined : false; // define only if false
    const dd = { ...d, sticky: study.vm.mode.sticky, showRatings, initial: this.initial() };
    if (dd.pgn === undefined) this.send('addChapter', dd);
    else {
      this.importing = true;
      this.redraw();
      try {
        await importPgn(study.data.id, dd);
        this.importNotice = 'success';
      } catch (e) {
        this.importError = e instanceof Error ? e.message : String(e);
        this.importNotice = 'failure';
        return;
      } finally {
        this.importing = false;
        this.redraw();
      }
    }

    if (dd.pgn && (dd.pgn !== this.pgn.text || file !== this.pgn.originalFile)) return;
    const unchanged = version === this.pgn.version && source === this.originalStudyUrl;
    this.pgn.clearContent();
    this.syncPgnText();
    if (source === this.originalStudyUrl) this.originalStudyUrl = '';
    this.redraw();
    if (!unchanged) return;
    this.isOpen(false);
    this.setChaptersTab();
  };

  loadPgn = async (read: Promise<string>, file?: File) => {
    const loading = this.pgn.load(read, file);
    this.importError = undefined;
    this.redraw();
    try {
      if (await loading) this.syncPgnText();
    } catch (e) {
      this.importError = e instanceof Error ? e.message : String(e);
    }
    this.redraw();
  };

  private readonly syncPgnText = () => {
    const textarea = document.getElementById('chapter-pgn') as HTMLTextAreaElement | null;
    if (textarea) textarea.value = this.pgn.text;
  };
  startTour = async () => {
    const [tour] = await Promise.all([
      site.asset.loadEsm<StudyTour>('analyse.study.tour'),
      site.asset.loadCssPath('bits.shepherd'),
    ]);

    tour.chapter(tab => {
      this.tab(tab);
      this.redraw();
    });
  };
  redraw = () => this.root.redraw();
}

async function mountEditor(ctrl: StudyChapterNewForm, el: HTMLElement, variant: PickerVariant) {
  // The tab or variant can change during either request.
  try {
    const data = await xhrJson('/editor.json?' + new URLSearchParams({ variant }));
    if (!el.isConnected) return;
    data.el = el;
    data.fen =
      ctrl.editorFen() || (variant === ctrl.root.variantKey ? ctrl.root.node.fen : analysisStartFen(variant));
    data.embed = true;
    data.options = {
      orientation: ctrl.orientation,
      onChange: (fen: FEN) => {
        if (el.isConnected) ctrl.editorFen(fen);
      },
      coordinates: true,
      bindHotkeys: false,
    };
    const editor = await site.asset.loadEsm<XiangqiEditor>('editor', { init: data });
    if (!el.isConnected) return editor.destroy();
    ctrl.editor = editor;
    if (ctrl.orientation !== 'automatic') editor.setOrientation(ctrl.orientation);
    ctrl.editorFen(editor.getFen());
    ctrl.redraw();
  } catch {
    if (!el.isConnected) return;
    const retry = document.createElement('button');
    retry.type = 'button';
    retry.className = 'button';
    retry.textContent = i18n.site.retry;
    retry.onclick = () => {
      el.textContent = i18n.site.loading;
      void mountEditor(ctrl, el, variant);
    };
    el.replaceChildren(retry);
  }
}

export function view(ctrl: StudyChapterNewForm): VNode {
  const study = ctrl.root.study!;
  const selectedVariant = ctrl.variant();
  const canEditBoard = supportsChapterEditor(selectedVariant);
  const activeTab = ctrl.activeTab;
  const makeTab = (key: ChapterTab, name: string, title: string) =>
    hl(
      'button.' + key,
      {
        class: { active: activeTab === key },
        attrs: { type: 'button', role: 'tab', title, tabindex: '0' },
        hook: onInsert(el => {
          el.addEventListener('click', (e: Event) => {
            ctrl.setTab(key);
            e.preventDefault();
          });
        }),
      },
      name,
    );
  const currentChapter = study.data.chapter;
  const mode = currentChapter.practice
    ? 'practice'
    : defined(currentChapter.conceal)
      ? 'conceal'
      : currentChapter.gamebook
        ? 'gamebook'
        : 'normal';

  return snabDialog({
    class: 'chapter-new',
    onClose() {
      ctrl.dialog = undefined;
      ctrl.isOpen(false);
      ctrl.redraw();
    },
    modal: true,
    onInsert: dlg => {
      ctrl.dialog = dlg;
      dlg.show();
    },
    vnodes: [
      activeTab !== 'edit' &&
        hl('h2', [
          i18n.study.newChapter,
          hl('icon.help', { attrs: dataIcon(licon.InfoCircle), hook: bind('click', ctrl.startTour) }),
        ]),
      hl(
        'form.form3',
        {
          hook: bindSubmit(e => {
            // The form stays mounted when its source tabs change.
            const tab = ctrl.activeTab;
            if (tab === 'edit' && !ctrl.editor) return;
            ctrl.submit({
              name: fieldValue(e, 'name'),
              game: tab === 'game' ? fieldValue(e, 'game') : undefined,
              variant: tab === 'init' || tab === 'edit' ? (ctrl.variant() as VariantKey) : undefined,
              pgn: tab === 'pgn' ? ctrl.pgn.text : undefined,
              orientation: ctrl.orientation,
              mode: fieldValue(e, 'mode') as ChapterMode,
              fen:
                tab === 'fen' ? externalFen(fieldValue(e, 'fen')) : tab === 'edit' ? ctrl.editorFen() : null,
              isDefaultName: ctrl.isDefaultName(),
            });
          }, ctrl.redraw),
        },
        [
          hl('div.form-group', [
            hl('label.form-label', { attrs: { for: 'chapter-name' } }, i18n.site.name),
            hl('input#chapter-name.form-control', {
              attrs: { minlength: 2, maxlength: 80 },
              hook: onInsert<HTMLInputElement>(el => {
                if (!el.value) {
                  el.value = i18n.study.chapterX(ctrl.initial() ? 1 : ctrl.chapters.size() + 1);
                  el.onchange = () => ctrl.isDefaultName(false);
                  el.select();
                }
                el.addEventListener('focus', () => el.select());
                // set initial modal focus
                setTimeout(() => el.focus());
              }),
            }),
          ]),
          hl('div.tabs-horiz', { attrs: { role: 'tablist' } }, [
            makeTab('init', i18n.study.empty, i18n.study.startFromInitialPosition),
            canEditBoard && makeTab('edit', i18n.study.editor, i18n.study.startFromCustomPosition),
            makeTab('game', 'URL', i18n.study.loadAGameByUrl),
            makeTab('fen', 'FEN', i18n.study.loadAPositionFromFen),
            makeTab('pgn', 'PGN', i18n.study.loadAGameFromPgn),
          ]),
          (activeTab === 'init' || activeTab === 'edit') &&
            hl('div.form-group.chapter-variant-group', [
              hl('label.form-label', { attrs: { for: 'chapter-variant' } }, i18n.site.variant),
              hl('div.chapter-variant-picker', {
                hook: {
                  insert(vnode) {
                    const picker = new VariantPicker(
                      ctrl.variant(),
                      next => {
                        if (next === ctrl.variant()) return;
                        ctrl.variant(next);
                        ctrl.editorFen(null);
                        if (!supportsChapterEditor(next) && ctrl.tab() === 'edit') ctrl.setTab('init');
                        else ctrl.redraw();
                      },
                      { id: 'chapter-variant', excludeVariants: ['threeKingdoms'] },
                    );
                    ctrl.variantPicker = picker;
                    vnode.data!.picker = picker;
                    (vnode.elm as HTMLElement).replaceChildren(picker.element);
                  },
                  postpatch(old, vnode) {
                    const picker = (vnode.data!.picker = old.data!.picker as VariantPicker | undefined);
                    picker?.update(ctrl.variant());
                  },
                  destroy(vnode) {
                    const picker = vnode.data!.picker as VariantPicker | undefined;
                    picker?.destroy();
                    if (ctrl.variantPicker === picker) ctrl.variantPicker = undefined;
                  },
                },
              }),
            ]),
          activeTab === 'edit' &&
            hl(
              'div.board-editor-wrap',
              {
                key: 'editor-' + selectedVariant,
                hook: {
                  insert: vnode => void mountEditor(ctrl, vnode.elm as HTMLElement, selectedVariant),
                  destroy: () => {
                    ctrl.editor?.destroy();
                    ctrl.editor = null;
                  },
                },
              },
              [hl('span', { attrs: { role: 'status' } }, i18n.site.loading)],
            ),
          activeTab === 'game' &&
            hl('div.form-group', [
              hl('label.form-label', { attrs: { for: 'chapter-game' } }, i18n.study.loadAGameByUrl),
              hl('textarea#chapter-game.form-control', {
                attrs: { placeholder: i18n.study.urlOfTheGame, required: true },
                hook: onInsert((el: HTMLTextAreaElement) => {
                  el.addEventListener('change', () => el.reportValidity());
                  el.addEventListener('input', () => {
                    const ok = el.value
                      .trim()
                      .split('\n')
                      .every(line =>
                        line.trim().match(new RegExp(`^((.*${location.host}/\\w{8,12}.*)|\\w{8}|\\w{12}|)$`)),
                      );
                    el.setCustomValidity(ok ? '' : i18n.site.studyInvalidGameIdsOrUrls);
                  });
                }),
              }),
            ]),
          activeTab === 'fen' &&
            hl('div.form-group', [
              hl('input#chapter-fen.form-control', {
                attrs: {
                  value: ctrl.root.node.fen,
                  required: true,
                  placeholder: i18n.study.loadAPositionFromFen,
                  spellcheck: 'false',
                },
                hook: onInsert((el: HTMLInputElement) => {
                  el.addEventListener('change', () => el.reportValidity());
                  el.addEventListener('input', _ => {
                    try {
                      const fen = externalFen(el.value);
                      positionFromFen(fen, boardDefinitionForFen(fen));
                      el.setCustomValidity('');
                      ctrl.editorFen(fen);
                    } catch {
                      el.setCustomValidity(i18n.site.invalidFen);
                    }
                  });
                }),
              }),
              canEditBoard &&
                hl(
                  'a.preview-in-editor',
                  {
                    hook: bind('click', () => ctrl.tab('edit'), ctrl.root.redraw),
                  },
                  [icon(licon.Eye)('.text'), i18n.study.editor],
                ),
            ]),
          activeTab === 'pgn' &&
            hl('div.form-group', [
              hl('textarea#chapter-pgn.form-control', {
                attrs: {
                  placeholder: i18n.study.pasteYourPgnTextHereUpToNbGames(ctrl.multiPgnMax),
                  required: true,
                },
                hook: onInsert<HTMLTextAreaElement>(el => {
                  el.value = ctrl.pgn.text;
                  el.addEventListener('input', () => {
                    const wasLoading = ctrl.pgn.loading;
                    ctrl.pgn.edit(el.value);
                    if (wasLoading) ctrl.redraw();
                  });
                }),
              }),
              ctrl.importError && hl('p.error', { attrs: { role: 'alert' } }, ctrl.importError),
              hl(
                'button.button.button-empty.import-from__chapter',
                {
                  attrs: { type: 'button' },
                  hook: bind(
                    'click',
                    () => {
                      void ctrl.loadPgn(xhrText(`/study/${study.data.id}/${study.vm.chapterId}.pgn`));
                      return false;
                    },
                    undefined,
                    false,
                  ),
                },
                i18n.study.importFromChapterX(study.currentChapter().name),
              ),
              window.FileReader &&
                hl('input#chapter-pgn-file.form-control', {
                  attrs: { type: 'file', accept: '.pgn' },
                  hook: bind('change', e => {
                    const file = (e.target as HTMLInputElement).files![0];
                    if (!file) return;
                    void ctrl.loadPgn(readNotationFile(file), file);
                  }),
                }),
              pgnImportHelp(
                ctrl.originalStudyUrl,
                value => {
                  ctrl.originalStudyUrl = value;
                  ctrl.redraw();
                },
                !!ctrl.importError,
                ctrl.pgn,
              ),
            ]),
          hl('div.form-split', [
            hl('div.form-group.form-half', [
              hl('label.form-label', { attrs: { for: 'chapter-orientation' } }, i18n.study.orientation),
              hl(
                'select#chapter-orientation.form-control',
                {
                  hook: bind('change', e => {
                    ctrl.orientation = (e.target as HTMLSelectElement).value as Orientation;
                    if (ctrl.orientation !== 'automatic') ctrl.editor?.setOrientation(ctrl.orientation);
                  }),
                },
                [
                  ...(activeTab === 'pgn' ? [['automatic', i18n.study.automatic]] : []),
                  ['red', i18n.site.red],
                  ['black', i18n.site.black],
                ].map(([value, name]) => value && option(value, ctrl.orientation, name, { key: value })),
              ),
            ]),
          ]),
          hl('div.form-group' + (ctrl.isBroadcast ? '.none' : ''), [
            hl('label.form-label', { attrs: { for: 'chapter-mode' } }, i18n.study.analysisMode),
            hl(
              'select#chapter-mode.form-control',
              modeChoices().map(c => option(c[0], mode, c[1])),
            ),
          ]),
          ctrl.importNotice &&
            hl(
              'p.form-help',
              { attrs: { role: 'status' } },
              ctrl.importNotice === 'success'
                ? i18n.study.previousPgnImportCompleted
                : i18n.study.previousPgnImportUnconfirmed,
            ),
          hl(
            'div.form-actions.single',
            hl(
              'button.button',
              {
                attrs: {
                  type: 'submit',
                  disabled: ctrl.pgn.loading || ctrl.importing || (activeTab === 'edit' && !ctrl.editor),
                },
              },
              i18n.study.createChapter,
            ),
          ),
        ],
      ),
    ],
  });
}
