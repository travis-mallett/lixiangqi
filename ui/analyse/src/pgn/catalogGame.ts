import type { ExplorerGame } from '@lixiangqi/explorer';

import { randomId } from 'lib/algo';
import type { AnalysisVariant } from 'lib/game';
import { XIANGQI_START_FEN } from 'lib/game/xiangqi';
import { requestXiangqi } from 'lib/game/xiangqiApi';
import { importXiangqiNotation } from 'lib/game/xiangqiNotation';
import { makeTree } from 'lib/tree';
import {
  applyServerAnalysis,
  importedTree,
  recordedPositions,
  type ServerAnalysisInfo,
} from 'lib/tree/native';
import * as treeOps from 'lib/tree/ops';
import type { TreeNode } from 'lib/tree/types';
import { variantLabel } from 'lib/view/variantChoices';
import * as xhr from 'lib/xhr';

import type { AnalyseData, Game, Player } from '../interfaces';

export function annotationSourceLabel(collection: string, collectionName: string): string | undefined {
  return collection === 'ancient_manuals' ? undefined : collectionName;
}

function nodeAtUciPath(root: TreeNode, uciPath: string): TreeNode | undefined {
  let node: TreeNode = root;
  for (const move of uciPath.split(/\s+/).filter(Boolean)) {
    const child = node.children.find(candidate => candidate.uci === move);
    if (!child) return undefined;
    node = child;
  }
  return node;
}

function buildCatalogMetadata(game: ExplorerGame): Record<string, string> {
  const result = game.winner === 'red' ? '1-0' : game.winner === 'black' ? '0-1' : '1/2-1/2';
  const date = game.month || (game.year ? String(game.year) : undefined);
  const metadata: Record<string, string> = {};
  const event = game.event || game.metadata?.event || game.metadata?.title;
  if (event) metadata.Event = event;
  if (game.metadata?.place) metadata.Site = game.metadata.place;
  if (date) metadata.Date = date;
  if (game.metadata?.round) metadata.Round = game.metadata.round;
  if (game.red?.name) metadata.Red = game.red.name;
  if (game.black?.name) metadata.Black = game.black.name;
  if (game.red?.rating) metadata.RedElo = String(game.red.rating);
  if (game.black?.rating) metadata.BlackElo = String(game.black.rating);
  if (game.metadata?.opening) metadata.Opening = game.metadata.opening;
  metadata.Result = result;
  return metadata;
}

export async function fetchCatalogAnalyseData(opts: {
  gameId: string;
  database?: string;
  explorerEndpoint: string;
  language?: string;
}): Promise<Partial<AnalyseData> & { catalogId: string }> {
  const { gameId, database, explorerEndpoint, language } = opts;
  if (!gameId || gameId.length > 160) throw new Error('Invalid games database entry');

  const game = await requestXiangqi<ExplorerGame>(`${explorerEndpoint.replace(/\/$/, '')}/games/game`, {
    id: gameId,
    language: language || document.documentElement.lang || 'en',
    ...(database ? { database } : {}),
  });

  const initialFen = game.initialFen || XIANGQI_START_FEN;
  const notation = game.notation?.trim() || game.moves.join(' ');
  const imported = await importXiangqiNotation(notation, initialFen);
  const root = importedTree(imported);
  const tree = makeTree(root);
  const mainline = treeOps.mainlineNodeList(root);

  root.metadata = {
    ...buildCatalogMetadata(game),
    ...root.metadata,
  };

  game.witnesses?.forEach(witness =>
    witness.annotations.forEach(layer =>
      layer.annotations.forEach(annotation => {
        if (!annotation.body) return;
        const target = annotation.path?.trim()
          ? nodeAtUciPath(root, annotation.path)
          : annotation.anchor === 'root' || annotation.anchor === 'record'
            ? root
            : annotation.ply !== undefined
              ? mainline[annotation.ply]
              : undefined;
        if (!target) return;
        (target.comments ??= []).push({
          id: randomId(),
          by: layer.annotator ? { kind: 'external', name: layer.annotator } : { kind: 'unknown' },
          text: annotation.body,
          source: annotationSourceLabel(witness.collection, witness.collectionName),
          author: layer.annotator,
          language: layer.language,
        });
      }),
    ),
  );

  try {
    const { analysis } = await xhr.json<{ analysis?: { infos: ServerAnalysisInfo[]; depth?: number } }>(
      `/api/analysis/catalog?id=${encodeURIComponent(gameId)}`,
    );
    if (analysis?.infos?.length) {
      const recorded = recordedPositions(tree, initialFen, game.moves);
      applyServerAnalysis(tree, analysis.infos, analysis.depth, recorded);
    }
  } catch {
    // Keep the imported catalog game playable even when catalog evaluations are unavailable.
  }

  const rawKey = (imported.state.variant ?? 'xiangqi') as AnalysisVariant;
  const name = variantLabel(rawKey);
  const key = rawKey as VariantKey;
  return {
    catalogId: game.id,
    game: {
      fen: root.fen,
      initialFen: root.fen,
      id: 'synthetic',
      player: imported.state.turn === 'red' ? 'red' : 'black',
      status: { id: 20, name: 'started' },
      turns: root.ply,
      variant: { key, name, short: name },
    } as Game,
    player: { color: 'red' } as Player,
    opponent: { color: 'black' } as Player,
    tree: root,
    userAnalysis: true,
  };
}
