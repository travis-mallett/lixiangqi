import { type BoardView } from '@lixiangqi/board';
import {
  Tree,
  KingdomAnalysisTree,
  kingdomTreePresentation,
  reconcileNotebook,
  position,
  interaction,
  download,
  type Game,
  type Rules,
  type Color,
  type KingdomNode,
  colors,
} from 'threeKingdoms';

import { toggle } from 'lib';
import { type BoardPreferences, createXiangqiBoard, websiteBoardPresentation } from 'lib/board';
import { notebookHeader } from 'lib/game/gameNotebook';
import { NotebookPlan, remainingPlan } from 'lib/game/premovePlan';
import { licon } from 'lib/licon';
import { parseMoveComment, formatMoveComment } from 'lib/notation';
import { renderGlyphPicker, contextMenuGlyphs } from 'lib/notation/glyphPicker';
import { annotationGlyph } from 'lib/tree/native';
import { MoveTreeView } from 'lib/treeView';
import { previousBranch, nextBranch } from 'lib/treeView/branchNavigation';
import { hl, bind, onInsert, boardMenu, renderReplayControls, type VNode } from 'lib/view';
import { renderBranchNav, toggleBranchMenu } from 'lib/view/branchNav';
import { cmnToggleWrap } from 'lib/view/cmn-toggle';

type Step = { action: string; actor: Color };
export class KingdomNotebook extends NotebookPlan<Step> {
  private generation = 0;
  private revision = 0;
  private tree: Tree;
  private model: KingdomAnalysisTree;
  private ground?: BoardView;
  private moves?: MoveTreeView<KingdomNode>;
  private writes: Promise<boolean> = Promise.resolve(true);
  private refreshing?: Promise<void>;
  private lastSaved = '';
  private saveTimer?: ReturnType<typeof setTimeout>;
  private recorded = new Set<number>();
  private menu?: number;
  private recordedCount = 0;
  private anchor: string[] = [];
  private perspective?: Color;
  private coordinates = true;
  private compact = false;
  private readonly settings = toggle(false, () => this.redraw());
  constructor(
    private game: Game,
    private readonly rules: Rules,
    private readonly color: Color,
    private readonly preferences: BoardPreferences,
    readonly redraw: () => void,
    private readonly exit: () => void,
  ) {
    super();
  }
  protected redrawPlan(): void {
    this.moves?.render();
    this.redraw();
  }
  private get url() {
    return `/api/three-kingdoms/game/${this.game.id}/notebook`;
  }

  async load(): Promise<void> {
    const response = await fetch(this.url);
    if (!response.ok) throw new Error(i18n.site.notebookLoadFailed);
    const saved = await response.json();
    this.revision = saved.revision;
    const game: Game = saved.game;
    this.game = game;
    this.recordedCount = game.events.length;
    this.canForecast = saved.canForecast;
    this.generation++;
    this.menu = undefined;
    this.anchor = game.events.map(e => e.actor + ':' + e.action);
    this.restorePlan(
      saved.forecastVersion,
      saved.forecast ?? [],
      remainingPlan(
        saved.data?.premoves,
        this.anchor,
        (e: { actor: Color; action: string }) => e.actor + ':' + e.action,
      ),
    );
    this.tree = reconcileNotebook(
      this.rules,
      game.initial,
      game.events,
      saved.data ? Tree.import(this.rules, JSON.stringify(saved.data.root)) : undefined,
    );
    this.recorded = new Set([0, ...this.tree.line()]);
    this.model = new KingdomAnalysisTree(this.tree);
    this.lastSaved = JSON.stringify(saved.data ?? {});
    if (this.ground) this.go(this.tree.cursor);
  }
  async refresh(): Promise<void> {
    if (this.refreshing) return this.refreshing.then(() => this.refresh());
    this.refreshing = (async () => {
      if (await this.flushPlan()) await this.load();
    })().finally(() => {
      this.refreshing = undefined;
      this.redraw();
    });
    this.redraw();
    return this.refreshing;
  }
  navigate(direction: 'first' | 'previous' | 'next' | 'last'): void {
    this.go(
      direction === 'first'
        ? 0
        : direction === 'last'
          ? this.recordedCount
          : direction === 'previous'
            ? Math.max(0, this.tree.current.parent)
            : (this.tree.children()[0] ?? this.tree.cursor),
    );
  }
  private jumpBranch(forward: boolean) {
    const node = this.model.nodeAtPath(this.model.pathFor(this.tree.cursor));
    const parent = (path: string) => this.model.parentNode(path);
    const target = forward
      ? nextBranch(node, node.children[0], parent, this.model.pathIsMainline(node.path), () => {
          let last = this.model.root;
          while (last.children.length) last = last.children[0];
          return last;
        })
      : previousBranch(node, parent, n => n.children);
    if (target) this.go(target.index);
  }

  rotate(color: Color): void {
    this.perspective = color;
    this.ground?.setPresentation({
      ...websiteBoardPresentation(this.preferences, 'interactive', color),
      coordinates: this.coordinates,
    });
  }
  private go(index: number, redraw = true) {
    this.tree.cursor = index;
    this.model = new KingdomAnalysisTree(this.tree);
    const state = this.tree.current.state;
    this.ground?.display(position(state), { kind: 'jump' });
    this.ground?.setMarks(this.tree.current.marks);
    this.ground?.setInteraction(
      interaction(
        state,
        action => {
          this.tree.play(action);
          this.go(this.tree.cursor);
          void this.save();
        },
        state.turn,
        this.preferences,
      ),
    );
    this.moves?.render();
    if (redraw) this.redraw();
  }
  follows(next: Game): boolean {
    const added = next.events.slice(this.recordedCount);
    return (
      !added.length ||
      this.forecasts.some(line =>
        added.every((e, i) => line[i]?.actor === e.actor && line[i].action === e.action),
      )
    );
  }
  private candidate(index: number) {
    const path = this.tree.line(index);
    if (
      !this.canForecast ||
      this.recorded.has(index) ||
      (this.recordedCount > 0 && !path.includes(this.recordedCount))
    )
      return [];
    const indexes = path.slice(this.recordedCount);
    return indexes.length > 30
      ? []
      : indexes.map(i => ({ action: this.tree.nodes[i].action, actor: this.tree.nodes[i].actor }));
  }
  private conditional(index: number): boolean {
    if (
      this.recorded.has(index) ||
      (this.recordedCount > 0 && !this.tree.line(index).includes(this.recordedCount))
    )
      return false;
    const path = this.tree
      .line(index)
      .slice(this.recordedCount)
      .map(i => this.tree.nodes[i]);
    return (
      path.length > 0 &&
      this.staged.some(
        line =>
          line.length >= path.length &&
          path.every((n, i) => line[i].action === n.action && line[i].actor === n.actor),
      )
    );
  }
  private snapshot() {
    return { root: this.tree.export(), premoves: { anchor: this.anchor, lines: this.staged } };
  }
  protected forecastRequest(lines: Step[][], forecastVersion: number): Promise<Response> {
    return fetch(`/api/three-kingdoms/game/${this.game.id}/forecasts`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ revision: this.game.revision, lines, forecastVersion }),
    });
  }
  private removeLine(index: number, apply?: () => void) {
    const prefix = this.tree
      .line(index)
      .slice(this.recordedCount)
      .map(i => this.tree.nodes[i]);
    return this.stage(
      this.staged.filter(
        line => !prefix.every((n, i) => line[i]?.action === n.action && line[i]?.actor === n.actor),
      ),
      apply,
    );
  }
  private deleteVariation(index: number) {
    if (this.planChanging || this.recorded.has(index)) return;
    this.menu = undefined;
    const remove = () => {
      this.model.deleteNodeAt(this.model.pathFor(index));
      this.generation++;
      this.recorded = new Set([0, ...this.tree.line(this.recordedCount)]);
      this.go(this.tree.cursor);
    };
    if (this.conditional(index)) void this.removeLine(index, remove);
    else {
      remove();
      void this.save();
    }
  }
  private commitLine(index: number) {
    const line = this.candidate(index);
    if (!line.length) return;
    const remaining = this.staged.filter(fc => {
      for (let i = 0; i < Math.min(fc.length, line.length); i++)
        if (fc[i].action !== line[i].action || fc[i].actor !== line[i].actor)
          return i === 0 || line[i].actor !== this.color;
      return false;
    });
    void this.stage([...remaining, line]);
  }
  save(): Promise<boolean> {
    clearTimeout(this.saveTimer);
    const data = this.snapshot();
    const encoded = JSON.stringify(data);
    this.writes = this.writes.then(async () => {
      if (this.notesConflict) return false;
      if (encoded === this.lastSaved) return true;
      try {
        const response = await fetch(this.url, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ revision: this.revision, data }),
        });
        if (response.status === 409) this.notesConflict = true;
        if (!response.ok) throw new Error();
        this.revision = (await response.json()).revision;
        this.lastSaved = encoded;
        this.saveError = '';
        return true;
      } catch {
        this.saveError = i18n.site.notebookSaveFailed;
        return false;
      } finally {
        this.redraw();
      }
    });
    return this.writes;
  }
  board(): VNode {
    return hl('div.game-notebook__board.kingdom-notebook__board', {
      attrs: { inert: !!this.refreshing },
      hook: {
        ...onInsert(element => {
          this.ground = createXiangqiBoard(element, position(this.tree.current.state), {
            ...websiteBoardPresentation(this.preferences, 'interactive', this.perspective ?? this.color),
            coordinates: this.coordinates,
          });
          this.ground.onMarksChange(marks => {
            this.tree.current.marks = marks;
            void this.save();
          });
          this.go(this.tree.cursor, false);
        }),
        destroy: () => {
          this.ground?.destroy();
          this.ground = undefined;
        },
      },
    });
  }
  panel(): VNode {
    const selected = this.tree.current;
    const { title, body } = parseMoveComment(selected.comment);
    const change = (heading: string, text: string) => {
      selected.comment = formatMoveComment(heading, text);
      this.model = new KingdomAnalysisTree(this.tree);
      this.moves?.render({ scrollToActive: false });
      clearTimeout(this.saveTimer);
      this.saveTimer = setTimeout(() => {
        void this.save();
      }, 600);
    };
    const input = (selector: string, value: string, label: string, update: (v: string) => void) =>
      hl(selector, {
        key: `${selector}:${this.generation}:${this.tree.cursor}`,
        attrs: { 'aria-label': label, placeholder: label },
        hook: onInsert<HTMLInputElement>(element => {
          element.value = value;
          element.addEventListener('input', () => update(element.value));
        }),
      });
    return hl(
      'section.game-notebook',
      {
        class: { 'premoves-active': this.forecasts.length > 0 },
        attrs: { inert: !!this.refreshing, 'aria-busy': !!this.refreshing },
      },
      [
        notebookHeader({
          committed: this.forecasts.length > 0,
          disabled:
            this.conflicted ||
            this.planChanging ||
            (!this.forecasts.length && (!this.canForecast || !this.staged.length)),
          toggle: () => {
            void this.toggleForecasts();
          },
          exit: this.exit,
        }),
        this.error &&
          hl('div.error', [
            hl('p', { attrs: { role: 'alert' } }, this.error),
            this.canRetry &&
              hl(
                'button.button.button-empty',
                {
                  hook: bind('click', () => {
                    void this.retry();
                  }),
                },
                i18n.site.retry,
              ),
            hl(
              'button.button.button-empty',
              {
                hook: bind('click', () =>
                  download(JSON.stringify(this.snapshot()), `${this.game.id}-private-notes.json`),
                ),
              },
              i18n.site.download,
            ),
          ]),
        hl('div.analyse__moves.areplay.xiangqi-analysis__moves', {
          hook: onInsert(element => {
            this.moves = new MoveTreeView({
              element,
              tree: () => this.model,
              activePath: () => this.model.pathFor(this.tree.cursor),
              navigate: path => this.go(this.model.nodeAtPath(path).index),
              ...kingdomTreePresentation(),
              notationLayout: () => (this.compact ? 'compact' : 'two-column'),
              glyphs: node =>
                (this.tree.nodes[node.index].glyphs ?? []).map(
                  id => contextMenuGlyphs().find(g => g.id === id) ?? annotationGlyph(id),
                ),
              latestMove: node => node.index === this.recordedCount,
              moveClasses: node => ({ conditional: this.conditional(node.index) }),
              inlineTitles: node => {
                const title = parseMoveComment(this.tree.nodes[node.index].comment).title;
                return title ? [{ text: title, onEdit: () => this.go(node.index) }] : [];
              },
              contextMenu: path => {
                this.menu = this.model.nodeAtPath(path).index;
                this.redraw();
              },
            });
            this.moves.render();
          }),
        }),
        this.menu !== undefined &&
          hl('div.game-notebook__menu', [
            this.conditional(this.menu) &&
              hl(
                'button.button.button-empty',
                {
                  hook: bind('click', () => {
                    void this.removeLine(this.menu!);
                    this.menu = undefined;
                  }),
                },
                i18n.site.removeConditionalLine,
              ),
            renderGlyphPicker(new Set(this.tree.nodes[this.menu].glyphs), id => {
              const node = this.tree.nodes[this.menu!];
              node.glyphs = node.glyphs?.includes(id)
                ? node.glyphs.filter(g => g !== id)
                : [...(node.glyphs ?? []), id];
              this.menu = undefined;
              this.go(this.tree.cursor);
              void this.save();
            }),
            !this.recorded.has(this.menu) &&
              hl(
                'button.button.button-empty',
                {
                  hook: bind('click', () => {
                    this.deleteVariation(this.menu!);
                  }),
                },
                i18n.site.deleteFromHere,
              ),
            hl(
              'button.fbt',
              {
                hook: bind('click', () => {
                  this.go(this.menu!);
                  this.menu = undefined;
                  this.redraw();
                }),
              },
              i18n.study.commentThisMove,
            ),
            this.candidate(this.menu).length > 0 &&
              hl(
                'button.button.button-empty',
                {
                  hook: bind('click', () => {
                    this.commitLine(this.menu!);
                    this.menu = undefined;
                    this.redraw();
                  }),
                },
                i18n.site.makeConditionalLine,
              ),
          ]),
        renderReplayControls({
          selector: 'div.analyse__controls',
          enabled: {
            first: this.tree.cursor !== 0,
            prev: this.tree.cursor !== 0,
            next: this.tree.children().length > 0,
            last: this.tree.cursor !== this.recordedCount,
          },
          betweenMoves: renderBranchNav(
            this,
            this.tree.cursor !== 0,
            this.tree.children().length > 0 ||
              !this.model.pathIsMainline(this.model.pathFor(this.tree.cursor)),
          ),
          onClick: action => {
            if (action === 'branch-menu') {
              toggleBranchMenu(this);
              this.redraw();
              return;
            }
            if (action === 'branch-prev' || action === 'branch-next') {
              this.jumpBranch(action === 'branch-next');
              return;
            }
            if (action === 'first' || action === 'next' || action === 'last') this.navigate(action);
            else if (action === 'prev') this.navigate('previous');
            else if (action === 'menu') this.settings.toggle();
          },
          controls: [
            hl('button.fbt', {
              class: { active: this.settings() },
              attrs: {
                title: i18n.site.menu,
                'aria-label': i18n.site.menu,
                'data-act': 'menu',
                'data-icon': licon.Hamburger,
              },
            }),
          ],
        }),
        boardMenu(this.redraw, this.settings, menu => [
          menu.flip(i18n.site.flipBoard, false, () => {
            this.rotate(colors[(colors.indexOf(this.perspective ?? this.color) + 1) % 3]);
            this.settings(false);
          }),
          cmnToggleWrap({
            id: 'notebook-coordinates',
            name: i18n.preferences.boardCoordinates,
            checked: this.coordinates,
            change: value => {
              this.coordinates = value;
              this.rotate(this.perspective ?? this.color);
            },
            redraw: this.redraw,
          }),
          cmnToggleWrap({
            id: 'notebook-compact',
            name: i18n.preferences.inlineNotation,
            checked: this.compact,
            change: value => {
              this.compact = value;
              this.moves?.render();
            },
            redraw: this.redraw,
          }),
        ]),
        hl('div.study__comments-rail', [
          input('input.game-notebook__title', title, i18n.study.addInlineTitle, text =>
            change(text, parseMoveComment(selected.comment).body),
          ),
          input('textarea.game-notebook__comment', body, i18n.study.commentThisMove, text =>
            change(parseMoveComment(selected.comment).title, text),
          ),
        ]),
      ],
    );
  }
}
