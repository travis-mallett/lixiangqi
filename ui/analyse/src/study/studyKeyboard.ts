import type StudyCtrl from './studyCtrl';

export default function studyKeyboard(ctrl: StudyCtrl) {
  const kbd = window.site.mousetrap;

  kbd.bind('d', () => {
    if (ctrl.relay) {
      document.querySelector<HTMLElement>('.study__buttons .comments')?.click();
      return;
    }
    if (ctrl.members.canContribute()) ctrl.focusComment();
  });
  kbd.bind('g', () => {
    if (ctrl.relay) {
      document.querySelector<HTMLElement>('.study__buttons .glyphs')?.click();
      return;
    }
    if (ctrl.members.canContribute()) ctrl.openModal('glyphs');
  });

  kbd.bind('p', ctrl.goToPrevChapter);
  kbd.bind('n', ctrl.goToNextChapter);

  // = ∞ ⩲ ⩱ ± ∓ +- -+
  for (let i = 1; i < 9; i++) kbd.bind(`shift+${i}`, () => ctrl.glyphForm.toggleGlyph(i === 1 ? 10 : 11 + i));
  // N ↑↑ ↑ → ⇆ ⊕ =∞ ∆
  const observationIds = [146, 32, 36, 40, 132, 138, 44, 140];
  for (let i = 1; i < 9; i++)
    kbd.bind(`ctrl+shift+${i}`, () => ctrl.glyphForm.toggleGlyph(observationIds[i - 1]));

  kbd.bind('mod+z', ctrl.undoShapeChange);

  kbd.bind('shift+s', () => {
    ctrl.search.open(true);
    ctrl.redraw();
  });

  kbd.bind('shift+h', () => ctrl.toggleStudyFormIfAllowed());

  kbd.bind('shift+e', () => {
    if (!ctrl.members.canContribute()) return;
    ctrl.chapters.editForm.toggle(ctrl.currentChapter());
    ctrl.redraw();
  });

  kbd.bind('shift+n', () => {
    if (!ctrl.members.canContribute()) return;
    ctrl.chapters.toggleNewForm();
    ctrl.redraw();
  });
}
