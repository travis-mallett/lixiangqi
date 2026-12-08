import { memoize } from 'lib';
import { randomId, randomToken } from 'lib/algo';
import { objectStorage } from 'lib/objectStorage';
import type { TreeWrapper } from 'lib/tree';
import { completeNode } from 'lib/tree/node';
import { mainlineChild } from 'lib/tree/ops';
import * as treeOps from 'lib/tree/ops';
import * as treePath from 'lib/tree/path';
import type { TreeNode, TreeNodeLite, TreePath } from 'lib/tree/types';

import type AnalyseCtrl from './ctrl';
import { draftUrl, replayDraftId, syntheticDraftId } from './persistence/draftLocation';
import { restoreReplayDraft } from './persistence/replayDraft';

export type DiscloseState = undefined | 'expanded' | 'collapsed';

const moveStore = 'xiangqi-analysis-tree-v2';

export interface DraftSnapshot {
  root: TreeNodeLite;
  activePath?: string;
  gamePath?: string;
  revision?: string;
  originalGlyphs?: Record<string, number[]>;
  originalMetadata?: Record<string, string>;
}

export class IdbTree {
  private readonly revisions = new Map<string, string | undefined>();
  private originalGlyphs?: Record<string, number[]>;
  private originalMetadata?: Record<string, string>;
  private saveFailed = false;
  private migratedActivePath?: TreePath;
  private readonly edited = new WeakSet<TreeNode>();
  private readonly collapseDb = memoize(() =>
    objectStorage<TreePath[]>({ store: 'xiangqi-study-collapse-v2' }),
  );
  private readonly moveDb = memoize(() =>
    objectStorage<DraftSnapshot>({
      store: moveStore,
      db: 'lixiangqi',
    }),
  );

  constructor(private readonly ctrl: AnalyseCtrl) {}

  private get isWorkspaceEditor(): boolean {
    return this.ctrl.isWorkspace();
  }

  someCollapsedOf(collapsed: boolean, path = ''): boolean {
    return (
      (this.ctrl.settings.disclosureMode || this.isWorkspaceEditor) &&
      this.ctrl.tree.walkUntilTrue(
        (n, m) => this.isCollapsible(n, m) && collapsed === Boolean(n.collapsed),
        path,
        path !== '',
      )
    );
  }

  stepLine(fromPath: TreePath = this.ctrl.path, which: 'prev' | 'next' = 'next'): TreePath {
    let [path, kids] = this.familyOf(fromPath);
    while (path && kids.length < 2 && !this.ctrl.tree.pathIsMainline(path)) {
      [path, kids] = this.familyOf(path);
    }
    const i = kids.findIndex(k => treePath.head(treePath.drop(fromPath, treePath.size(path))) === k.id);
    const stepTo = which === 'next' ? (kids[i + 1] ?? kids[0]) : (kids[i - 1] ?? kids[kids.length - 1]);
    return !stepTo ? fromPath : treePath.append(path, stepTo.id);
  }

  setCollapsed(path: TreePath, collapsed: boolean): void {
    this.ctrl.tree.updateAt(path, n => (n.collapsed = collapsed));
    this.saveCollapsed();
    this.ctrl.redraw();
  }

  setCollapsedFrom(from: TreePath, collapsed: boolean, thisBranchOnly = false): void {
    this.ctrl.tree.walkUntilTrue(
      (n, m) => {
        if (this.isCollapsible(n, m)) n.collapsed = collapsed;
        return false;
      },
      from,
      thisBranchOnly,
    );
    this.saveCollapsed();
    this.ctrl.redraw();
  }

  revealNode(path?: string): void {
    let save = false;
    const nodes = path === undefined ? this.ctrl.nodeList : this.ctrl.tree.getNodeList(path);
    for (let i = 0; i < nodes.length; i++) {
      const kid = mainlineChild(nodes[i]);
      if (nodes[i].collapsed && kid && nodes[i + 1] && kid !== nodes[i + 1]) {
        nodes[i].collapsed = false;
        save = true;
      }
    }
    if (save) this.saveCollapsed();
  }

  discloseOf(node: TreeNodeLite | undefined, isMainline: boolean): DiscloseState {
    if (!node) return undefined;
    return this.isCollapsible(node, isMainline)
      ? (this.ctrl.settings.disclosureMode || this.isWorkspaceEditor) && node.collapsed
        ? 'collapsed'
        : 'expanded'
      : undefined;
  }

  clear = async (what?: 'analysis' | 'collapse' | 'moves'): Promise<void> => {
    if (this.noop || !this.hasIndexedDb) return;
    const id = this.id;
    try {
      if (!this.ctrl.study && (!what || what === 'moves')) {
        await this.writeDraft(id, undefined);
      }
      if (!what || what === 'collapse') await (await this.collapseDb()).remove(id);
      site.reload();
    } catch (error) {
      this.reportSaveFailure(error);
    }
  };

  async saveMoves(): Promise<boolean> {
    if (this.ctrl.notebook) return this.ctrl.notebook.save();
    if (this.noop || this.ctrl.opts.study) return false;
    const { root } = this.ctrl.tree;
    this.edited.add(root);
    if (!this.hasIndexedDb) {
      this.reportSaveFailure();
      return false;
    }
    const id = this.id;
    const snapshot = {
      root: treeOps.structuredCloneLite(root, this.ctrl.localAnalysis.storedEvaluation),
      activePath: this.ctrl.path,
      gamePath: this.ctrl.gamePath,
      originalMetadata: this.originalMetadata,
      originalGlyphs: this.originalGlyphs,
    };
    try {
      await this.writeDraft(id, snapshot);
      this.saveFailed = false;
      return true;
    } catch (error) {
      this.reportSaveFailure(error);
      return false;
    }
  }

  async importUrl(tree: TreeWrapper, activePath: TreePath, orientation: string): Promise<string | undefined> {
    if (!this.hasIndexedDb) return;
    const name = 'import-' + randomId(16);
    const { fen, ruleset, state } = tree.root;
    const variant = state.variant ?? 'xiangqi';
    try {
      await this.writeDraft(syntheticDraftId(variant, ruleset, fen, name), {
        root: treeOps.structuredCloneLite(tree.root),
        activePath,
      });
      return draftUrl(variant, fen, name, orientation);
    } catch {
      return undefined;
    }
  }

  // Check and replace in one transaction. A stale tab keeps its editable tree
  // and PGN export, while the newer saved draft remains recoverable on reload.
  private async writeDraft(id: string, snapshot: DraftSnapshot | undefined): Promise<void> {
    const db = await this.moveDb();
    const revision = randomToken();
    await new Promise<void>((resolve, reject) => {
      const transaction = db.txn('readwrite');
      const store = transaction.objectStore(moveStore);
      const read: IDBRequest<DraftSnapshot | undefined> = store.get(id);
      read.onsuccess = () => {
        if ((read.result && !this.revisions.has(id)) || read.result?.revision !== this.revisions.get(id)) {
          transaction.abort();
          return;
        }
        if (snapshot) store.put({ ...snapshot, revision }, id);
        else store.delete(id);
      };
      transaction.oncomplete = () => {
        this.revisions.set(id, revision);
        resolve();
      };
      transaction.onabort = () =>
        reject(transaction.error ?? new Error('Analysis draft changed in another tab'));
    });
  }

  async merge(): Promise<TreeNode | undefined> {
    if (this.noop || !this.hasIndexedDb) return;
    const id = this.id;
    const tree = this.ctrl.tree;
    try {
      const [collapsed, moves] = await Promise.all([
        this.collapseDb().then(db => db.getOpt(id)),
        this.ctrl.study ? undefined : this.moveDb().then(db => db.getOpt(id)),
      ]);
      if (tree !== this.ctrl.tree || id !== this.id) return;
      if (!this.ctrl.study) this.revisions.set(id, moves?.revision);
      this.originalMetadata = this.ctrl.synthetic ? undefined : { ...tree.root.metadata };
      this.originalGlyphs = undefined;
      if (!this.ctrl.synthetic && !this.ctrl.study) {
        const glyphs: Record<string, number[]> = {};
        treeOps.updateAll(tree.root, node => {
          if (node.glyphs?.length) glyphs[node.path] = node.glyphs.map(g => g.id);
        });
        this.originalGlyphs = glyphs;
      }
      let restored: TreeNode | undefined;
      this.migratedActivePath = undefined;
      if (moves?.root && moves.root.fen === tree.root.fen && moves.root.ruleset === tree.root.ruleset) {
        const saved = completeNode(moves.root);
        if (!this.edited.has(tree.root)) {
          restored = this.ctrl.synthetic
            ? saved
            : restoreReplayDraft(
                tree.root,
                saved,
                moves.originalMetadata,
                moves.gamePath === this.ctrl.gamePath ? moves.gamePath : undefined,
                moves.originalGlyphs,
              );
          this.migratedActivePath = moves.activePath;
        } else treeOps.mergeBranches(tree.root, saved);
        this.edited.add(restored ?? tree.root);
      }
      const root = restored ?? tree.root;
      if (collapsed) {
        const paths = new Set(collapsed);
        treeOps.updateAll(root, node => {
          node.collapsed = paths.has(node.path);
        });
      } else this.collapseDefault(root);
      return restored;
    } catch (e) {
      console.log('IDB error.', e);
      return undefined;
    }
  }

  consumeMigratedPath(): TreePath | undefined {
    const path = this.migratedActivePath;
    this.migratedActivePath = undefined;
    return path;
  }

  get movesDirty(): boolean {
    return this.edited.has(this.ctrl.tree.root);
  }

  get storageId(): string {
    return this.id;
  }

  get canAutoSave(): boolean {
    return !this.noop && !this.saveFailed && this.hasIndexedDb;
  }

  private reportSaveFailure(error?: unknown): void {
    if (this.saveFailed) return;
    this.saveFailed = true;
    site.announce({ msg: i18n.study.localAnalysisFailed });
    if (error) console.warn('Could not store the local analysis draft', error);
    this.ctrl.redraw();
  }

  private get hasIndexedDb(): boolean {
    try {
      return typeof window !== 'undefined' && Boolean(window.indexedDB);
    } catch {
      return false;
    }
  }

  private get id(): string {
    if (this.ctrl.study) return this.ctrl.study.data.chapter.id;
    if (!this.ctrl.synthetic)
      return this.ctrl.data.notebook || this.ctrl.opts.inGame
        ? replayDraftId(this.ctrl.data.game.id, 'private-' + this.ctrl.opts.userId)
        : replayDraftId(
            this.ctrl.data.game.id,
            this.ctrl.draftName?.startsWith('private-') ? undefined : this.ctrl.draftName,
          );
    const { ruleset, fen } = this.ctrl.tree.root;
    return syntheticDraftId(this.ctrl.variantKey, ruleset, fen, this.ctrl.draftName);
  }

  private get noop(): boolean {
    return this.ctrl.isEmbed || (this.ctrl.synthetic && !this.ctrl.study);
  }

  private async saveCollapsed() {
    if (this.noop || !this.hasIndexedDb) return;
    const id = this.id;
    const paths = this.getCollapsed();
    try {
      await (await this.collapseDb()).put(id, paths);
    } catch (error) {
      console.warn('Could not store collapsed analysis branches', error);
    }
  }

  private isCollapsible(node: TreeNodeLite, isMainline: boolean): boolean {
    const [first, second, third] = node.children.filter(
      n => this.ctrl.settings.showStaticAnalysis || !n.comp,
    );
    if (this.isWorkspaceEditor) return Boolean(first?.forceVariation || second);
    return Boolean(
      first?.forceVariation ||
      third ||
      (second && treeOps.hasBranching(second, 6)) ||
      (isMainline &&
        this.ctrl.treeView.mode === 'column' &&
        (second || first?.comments?.filter(Boolean).length)),
    );
  }

  private getCollapsed(): TreePath[] {
    const collapsedPaths: TreePath[] = [];
    function traverse(node: TreeNodeLite, path: TreePath): void {
      if (node.collapsed) collapsedPaths.push(path);
      for (const c of node.children) traverse(c, treePath.append(path, c.id));
    }
    traverse(this.ctrl.tree.root, '');
    return collapsedPaths;
  }

  private collapseDefault(root: TreeNodeLite) {
    if (!this.ctrl.settings.disclosureMode) return;
    const depthThreshold = 1;

    const traverse = (node: TreeNodeLite, depth: number) => {
      if (depth === depthThreshold && this.isCollapsible(node, false)) {
        node.collapsed = true;
      }
      node.children.forEach((n, i) => traverse(n, depth + (i === 0 ? 0 : 1)));
    };
    traverse(root, 0);
  }

  private familyOf(path: TreePath): [TreePath, TreeNodeLite[]] {
    const parentPath = treePath.init(path);
    return [
      parentPath,
      this.ctrl.tree
        .nodeAtPath(parentPath)
        .children.filter(x => !x.comp || this.ctrl.settings.showStaticAnalysis),
    ];
  }
}
