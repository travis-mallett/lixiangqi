import { throttlePromise } from 'lib/async';
import { NotebookPlan, remainingPlan, type PremovePlan } from 'lib/game/premovePlan';
import { makeTree, treeOps, treePath } from 'lib/tree';
import { completeNode } from 'lib/tree/node';
import type { TreeNodeLite } from 'lib/tree/types';

import type AnalyseCtrl from './ctrl';
import type { AnalyseData } from './interfaces';
import { restoreReplayDraft } from './persistence/replayDraft';

export interface NotebookData {
  root: TreeNodeLite;
  premoves?: PremovePlan<GameNotebook['forecasts'][number][number]>;
}
interface NotebookResponse {
  guestKey?: string;
  revision: number;
  forecastVersion: number;
  canForecast: boolean;
  onMyTurn: boolean;
  forecast?: { steps: GameNotebook['forecasts'] };
  analysis: AnalyseData;
  data?: NotebookData;
}

export async function loadNotebook(gameId: string, guest: boolean): Promise<NotebookResponse> {
  const response = await fetch('/api/game/' + gameId + '/notebook' + (guest ? '/guest' : ''));
  if (!response.ok) throw new Error(i18n.site.notebookLoadFailed);
  const snapshot = await response.json();
  if (!guest) return snapshot;
  const guestKey = 'guest-notebook:' + gameId + ':' + snapshot.analysis.player.color;
  const local = JSON.parse(localStorage.getItem(guestKey) ?? 'null');
  return { ...snapshot, guestKey, revision: local?.revision ?? 0, data: local?.data, forecastVersion: 0 };
}

/** Serialize writes; a stale tab must never overwrite a newer private record. */
type Step = { ply: number; uci: string; san: string; fen: string };
export class GameNotebook extends NotebookPlan<Step> {
  onMyTurn = false;
  private anchor: string[] = [];
  private guestKey?: string;
  private revision = 0;
  private writes: Promise<boolean> = Promise.resolve(true);
  private lastSaved = '';
  private refreshing?: Promise<void>;
  private positionStale = false;
  private forecastStale = false;
  private requiredVersion = 0;
  get stale(): boolean {
    return this.positionStale || this.forecastStale;
  }
  get loading(): boolean {
    return !!this.refreshing;
  }
  override get error(): string {
    return this.stale && !this.notesConflict && !this.saveError ? i18n.site.notebookLoadFailed : super.error;
  }
  override get canRetry(): boolean {
    return this.stale ? !this.notesConflict : super.canRetry;
  }
  override retry(): Promise<boolean | void> | undefined {
    if (this.positionStale) return this.load();
    return this.forecastStale ? this.syncForecasts() : super.retry();
  }
  override toggleForecasts(): Promise<void> {
    return this.stale ? Promise.resolve() : super.toggleForecasts();
  }
  recordedPath = '';
  constructor(readonly ctrl: AnalyseCtrl) {
    super();
  }
  protected redrawPlan(): void {
    this.ctrl.redraw();
  }

  async load(): Promise<void> {
    if (this.refreshing) return this.refreshing.then(() => this.load());
    this.refreshing = this.reload().finally(() => {
      this.refreshing = undefined;
      this.ctrl.redraw();
    });
    this.ctrl.redraw();
    return this.refreshing;
  }

  // Refresh only the active queue. Restoring the whole notebook would move the
  // analysis cursor and could discard private edits in progress in this tab.
  readonly syncForecasts = (version?: number): Promise<void> => {
    // The throttler keeps only the last request. Retain the newest invalidation
    // even if a focus event or an older notification replaces that request.
    this.requiredVersion = Math.max(this.requiredVersion, version ?? 0);
    return this.refreshForecasts(version === undefined);
  };

  private readonly refreshForecasts = throttlePromise(async (force: boolean) => {
    await this.pending;
    await this.refreshing;
    if (this.positionStale) {
      if (!this.notesConflict) await this.load();
      return;
    }
    if (this.guestKey || !this.canForecast) return;
    if (!force && !this.forecastStale && this.requiredVersion <= this.forecastVersion) return;
    const anchor = this.anchor;
    const saved = await loadNotebook(this.ctrl.data.game.id, false).catch(() => undefined);
    await this.pending;
    await this.writes;
    if (anchor !== this.anchor) return;
    if (
      !saved ||
      saved.forecastVersion < this.requiredVersion ||
      this.ctrl.data.game.turns !== saved.analysis.game.turns
    ) {
      this.forecastStale = true;
      this.ctrl.redraw();
      return;
    }
    this.forecastStale = false;
    // An activation changes the live queue, not the locally staged draft.
    if (saved.forecastVersion > this.forecastVersion) {
      this.restoreActivePlan(saved.forecastVersion, saved.forecast?.steps ?? []);
      if (saved.revision > this.revision) this.notesConflict = true;
    }
    this.ctrl.redraw();
  });

  private async reload(): Promise<void> {
    this.ctrl.commentForm.flush();
    // A move can force a return to play while this tab has conflicting edits.
    // Keep that tree accessible for download or explicit discard on reopening.
    if (!(await this.flushPlan())) {
      this.positionStale = true;
      return;
    }
    let saved: NotebookResponse;
    try {
      saved = await loadNotebook(this.ctrl.data.game.id, !!this.guestKey);
    } catch {
      // Retry the complete position on focus or manual retry, even at the same queue version.
      this.positionStale = true;
      return;
    }
    this.restore(saved);
  }

  restore(saved: NotebookResponse): void {
    this.positionStale = false;
    this.forecastStale = saved.forecastVersion < this.requiredVersion;
    this.guestKey = saved.guestKey;
    this.revision = saved.revision;
    this.canForecast = saved.canForecast;
    this.onMyTurn = saved.onMyTurn;
    const recorded = completeNode(saved.analysis.tree);
    const jieqi = saved.analysis.game.variant?.key === 'jieqi';
    const key = (n: { uci?: string; fen: string }) => (jieqi ? n.uci + ':' + n.fen : n.uci!);
    const armed =
      this.guestKey && this.forecasts.length ? { anchor: this.anchor, lines: this.forecasts } : undefined;
    this.anchor = treeOps
      .mainlineNodeList(recorded)
      .filter(n => n.uci)
      .map(key);
    this.restorePlan(
      saved.forecastVersion,
      saved.forecast?.steps ?? remainingPlan<Step>(armed, this.anchor, key),
      remainingPlan<Step>(saved.data?.premoves, this.anchor, key),
    );
    this.ctrl.data = saved.analysis;
    this.recordedPath = treePath.fromNodeList(treeOps.mainlineNodeList(recorded));
    this.ctrl.tree = makeTree(
      saved.data?.root ? restoreReplayDraft(recorded, completeNode(saved.data.root)) : recorded,
    );
    // Compare local snapshots in the same normalized representation. Replaying
    // saved data can reorder keys and add defaults without changing any notes.
    this.lastSaved = JSON.stringify(this.snapshot());
    this.ctrl.treeView.hidden = false;
    this.ctrl.jump(this.recordedPath);
    this.ctrl.treeView.requestAutoScroll('instant');
    this.ctrl.redraw();
  }

  private snapshot(): NotebookData {
    return {
      root: treeOps.structuredCloneLite(this.ctrl.tree.root),
      premoves: { anchor: this.anchor, lines: this.staged },
    };
  }

  save(): Promise<boolean> {
    const data = this.snapshot();
    const encoded = JSON.stringify(data);
    this.writes = this.writes.then(async () => {
      if (this.notesConflict) return false;
      if (this.lastSaved === encoded) return true;
      try {
        if (this.guestKey) {
          const key = this.guestKey;
          const write = () => {
            const current = JSON.parse(localStorage.getItem(key) ?? 'null');
            if ((current?.revision ?? 0) !== this.revision) {
              this.notesConflict = true;
              return false;
            }
            const revision = this.revision + 1;
            localStorage.setItem(key, JSON.stringify({ revision, data }));
            this.revision = revision;
            this.lastSaved = encoded;
            this.saveError = '';
            return true;
          };
          return navigator.locks ? await navigator.locks.request(key, write) : write();
        }
        const response = await fetch(`/api/game/${this.ctrl.data.game.id}/notebook`, {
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
        this.ctrl.redraw();
      }
    });
    return this.writes;
  }

  protected(path: string): boolean {
    return !path || this.recordedPath === path || this.recordedPath.startsWith(path + '/');
  }

  // A guest activation belongs to this live line. Preserve the private draft on a rewind,
  // including when the player is still saving it as part of an activation.
  disarmGuestPlan(): void {
    if (!this.guestKey) return;
    if (this.pending) {
      // The change may still publish its draft after the position was replaced.
      const clear = () => {
        this.forecasts = [];
        this.ctrl.redraw();
      };
      void this.pending.then(clear, clear);
    } else this.forecasts = [];
  }

  follows(ply: number, uci: string, fen?: string): boolean {
    if (ply <= this.ctrl.data.game.turns) return true;
    if (this.pending) this.disarmGuestPlan();
    this.forecasts = this.forecasts.filter(line =>
      line.some(
        step =>
          step.ply === ply &&
          step.uci === uci &&
          (this.ctrl.data.game.variant?.key !== 'jieqi' || step.fen === fen),
      ),
    );
    return this.forecasts.length > 0;
  }

  private matches(step: Step | undefined, node: { uci?: string; fen: string }) {
    return step?.uci === node.uci && (this.ctrl.data.game.variant?.key !== 'jieqi' || step?.fen === node.fen);
  }

  conditional(path: string): boolean {
    const node = this.ctrl.tree.nodeAtPath(path);
    if (!path.startsWith(this.recordedPath ? this.recordedPath + '/' : '')) return false;
    const line = this.ctrl.tree.getNodeList(path).filter(n => n.ply > this.ctrl.data.game.turns);
    return this.staged.some(
      fc =>
        line.length > 0 && line.every((n, i) => this.matches(fc[i], n)) && fc.some(n => n.ply === node.ply),
    );
  }

  candidate(path: string) {
    if (
      this.stale ||
      !this.canForecast ||
      this.protected(path) ||
      !treePath.contains(path, this.recordedPath)
    )
      return [];
    const nodes = this.ctrl.tree.getNodeList(path).filter(n => n.ply > this.ctrl.data.game.turns);
    if (nodes.length > 30) return [];
    return nodes.map(n => ({ ply: n.ply, uci: n.uci!, san: n.notation ?? n.uci!, fen: n.fen }));
  }

  async commitLine(path: string): Promise<void> {
    const line = this.candidate(path);
    if (!line.length) return;
    const lines = this.staged.filter(fc => {
      for (let i = 0; i < Math.min(fc.length, line.length); i++)
        if (!this.matches(fc[i], line[i])) return i === 0 || i % 2 === (this.onMyTurn ? 1 : 0);
      return false;
    });
    await this.stage([...lines, line]);
  }

  removeLine(path: string, apply?: () => void): Promise<void> {
    if (this.stale) return Promise.resolve();
    const prefix = this.ctrl.tree.getNodeList(path).filter(n => n.ply > this.ctrl.data.game.turns);
    return this.stage(
      this.staged.filter(line => !prefix.every((n, i) => this.matches(line[i], n))),
      apply,
    );
  }

  download(): void {
    this.ctrl.commentForm.flush();
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(this.snapshot())], {
        type: 'application/json',
      }),
    );
    const a = document.createElement('a');
    a.href = url;
    a.download = `${this.ctrl.data.game.id}-private-notes.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  localReply(ply: number): string | undefined {
    if (!this.guestKey || this.positionStale || this.conflicted || this.planChanging) return;
    return this.forecasts[0]?.find(step => step.ply === ply + 1)?.uci;
  }

  protected forecastRequest(steps: Step[][], forecastVersion: number): Promise<Response> {
    // Activation is scoped to this live tab. Reloads restore only unarmed drafts.
    if (this.guestKey) return Promise.resolve(Response.json({ forecastVersion: forecastVersion + 1 }));
    return fetch(`/${this.ctrl.data.game.id}${this.ctrl.data.player.id}/forecasts`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ steps, forecastVersion }),
    });
  }
}
