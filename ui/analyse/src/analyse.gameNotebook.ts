import { notebookHeader, type InGameAnalysis, type InGameAnalysisOptions } from 'lib/game/gameNotebook';
import { hl, bind } from 'lib/view';

import { viewRail } from './annotations/commentForm';
import { render } from './board';
import AnalyseCtrl from './ctrl';
import { loadNotebook } from './gameNotebook';
import type { AnalyseOpts } from './interfaces';
import { bindNotebookKeys } from './keyboard';
import { closeContextMenu } from './treeView/contextMenu';
import { renderControls } from './view/controls';
import { showSettingsDialog } from './view/settingsView';
import { renderLocalWorkspaceModal } from './workspace';

export async function initModule(options: InGameAnalysisOptions): Promise<InGameAnalysis> {
  const saved = await loadNotebook(options.gameId, !options.userId);
  const { analysis } = saved;
  const ctrl = new AnalyseCtrl(
    {
      data: analysis,
      element: document.querySelector('.round__app')!,
      userId: options.userId,
      inGame: true,
      hunter: false,
      explorer: { endpoint: '', showRatings: false },
      socketSend: () => {},
      externalEngineEndpoint: '',
    } as AnalyseOpts,
    options.redraw,
  );
  ctrl.notebook!.restore(saved);
  let unbind: (() => void) | undefined;
  return {
    board: () => hl('div.game-notebook__board', { attrs: { inert: ctrl.notebook!.loading } }, [render(ctrl)]),
    panel: () =>
      hl(
        'section.game-notebook',
        {
          hook: {
            insert: () => {
              unbind = bindNotebookKeys(ctrl, () => void showSettingsDialog(ctrl));
            },
            destroy: () => unbind?.(),
          },
          class: { 'premoves-active': ctrl.notebook!.forecasts.length > 0 },
          attrs: { inert: ctrl.notebook!.loading, 'aria-busy': ctrl.notebook!.loading },
        },
        [
          notebookHeader({
            committed: ctrl.notebook!.forecasts.length > 0,
            disabled:
              ctrl.notebook!.stale ||
              ctrl.notebook!.conflicted ||
              ctrl.notebook!.planChanging ||
              (!ctrl.notebook!.forecasts.length &&
                (!ctrl.notebook!.canForecast || !ctrl.notebook!.staged.length)),
            toggle: () => {
              void ctrl.notebook!.toggleForecasts();
            },
            exit: options.exit,
          }),
          ctrl.notebook!.error &&
            hl('div.error', [
              hl('p', { attrs: { role: 'alert' } }, ctrl.notebook!.error),
              ctrl.notebook!.canRetry &&
                hl(
                  'button.button.button-empty',
                  {
                    hook: bind('click', () => {
                      void ctrl.notebook!.retry();
                    }),
                  },
                  i18n.site.retry,
                ),
              hl(
                'button.button.button-empty',
                { hook: bind('click', () => ctrl.notebook!.download()) },
                i18n.site.download,
              ),
            ]),
          hl('div.analyse__moves.areplay', { hook: ctrl.treeView.hook() }, [ctrl.treeView.render()]),
          renderControls(ctrl),
          ctrl.actionMenu() &&
            hl('div.game-notebook__menu', [
              hl(
                'button.button.button-empty',
                {
                  hook: bind('click', () => {
                    void showSettingsDialog(ctrl);
                  }),
                },
                i18n.site.settings,
              ),
            ]),
          viewRail(ctrl),
          renderLocalWorkspaceModal(ctrl),
        ],
      ),
    localReply: ply => ctrl.notebook!.localReply(ply),
    disarmGuestPlan: () => ctrl.notebook!.disarmGuestPlan(),
    follows: (ply, uci, fen) => ctrl.notebook!.follows(ply, uci, fen),
    syncForecasts: ctrl.notebook!.syncForecasts,
    refresh: () => {
      closeContextMenu();
      return ctrl.notebook!.load();
    },
    navigate: direction => {
      const node = ctrl.node;
      ctrl.userJump(
        direction === 'first'
          ? ''
          : direction === 'last'
            ? ctrl.notebook!.recordedPath
            : direction === 'previous'
              ? node.path.split('/').slice(0, -1).join('/')
              : (node.children[0]?.path ?? node.path),
      );
      options.redraw();
    },
    get notesConflict() {
      return ctrl.notebook!.notesConflict;
    },
    close: async () => {
      closeContextMenu();
      ctrl.commentForm.flush();
      return ctrl.notebook!.flushPlan();
    },
  };
}
