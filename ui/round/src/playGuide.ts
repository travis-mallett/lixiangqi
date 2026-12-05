import { appearanceAssets } from '@lixiangqi/board';

import {
  jungleAnimalCallsEnabled,
  saveVariantAppearance,
  variantAppearance,
  type VariantAppearance,
} from 'lib/variantAppearance';

export type PlayGuideVariant = 'jungle' | 'banqi';

export interface PlayGuideConfig {
  readonly variant: PlayGuideVariant;
  readonly title: () => string;
  readonly syncAppearance?: boolean;
}

export const PLAY_GUIDE_CONFIGS: Readonly<Record<PlayGuideVariant, PlayGuideConfig>> = {
  jungle: {
    variant: 'jungle',
    title: () => i18n.site.junglePlayGuide,
    syncAppearance: true,
  },
  banqi: {
    variant: 'banqi',
    title: () => i18n.site.banqiPlayGuide,
  },
};

export const isPlayGuideVariant = (key: string): key is PlayGuideVariant =>
  Object.prototype.hasOwnProperty.call(PLAY_GUIDE_CONFIGS, key);

export type JunglePieceRole = 'elephant' | 'lion' | 'tiger' | 'leopard' | 'wolf' | 'dog' | 'cat' | 'rat';

export interface JungleThemePreset {
  readonly id: 'traditional' | 'hong-kong' | 'bamboo';
  readonly boardTheme: string;
  readonly pieceSet: string;
  readonly shortLabel: () => string;
  readonly styleLabel: () => string;
  readonly fullLabel: () => string;
}

export interface JunglePieceRank {
  readonly rank: number;
  readonly role: JunglePieceRole;
  readonly label: () => string;
}

export interface BanqiPieceRank {
  readonly rank: number;
  readonly letter: 'k' | 'a' | 'b' | 'r' | 'n' | 'c' | 'p';
  readonly role: 'general' | 'advisor' | 'elephant' | 'chariot' | 'horse' | 'cannon' | 'soldier';
  readonly count: number;
  readonly badge?: () => string;
}

export const JUNGLE_THEME_PRESETS: readonly JungleThemePreset[] = [
  {
    id: 'traditional',
    boardTheme: 'jungle-traditional',
    pieceSet: 'jungle-characters',
    shortLabel: () => i18n.site.jungleTraditional,
    styleLabel: () => i18n.site.jungleCharacters,
    fullLabel: () => `${i18n.site.jungleTraditional} · ${i18n.site.jungleCharacters}`,
  },
  {
    id: 'hong-kong',
    boardTheme: 'jungle-hong-kong',
    pieceSet: 'jungle-emblems',
    shortLabel: () => i18n.site.jungleHongKong,
    styleLabel: () => i18n.site.jungleEmblems,
    fullLabel: () => `${i18n.site.jungleHongKong} · ${i18n.site.jungleEmblems}`,
  },
  {
    id: 'bamboo',
    boardTheme: 'jungle-bamboo',
    pieceSet: 'jungle-portraits',
    shortLabel: () => i18n.site.jungleBamboo,
    styleLabel: () => i18n.site.junglePortraits,
    fullLabel: () => `${i18n.site.jungleBamboo} · ${i18n.site.junglePortraits}`,
  },
];

export const JUNGLE_PIECE_RANKS: readonly JunglePieceRank[] = [
  { rank: 8, role: 'elephant', label: () => i18n.site.editorPiece_elephant },
  { rank: 7, role: 'lion', label: () => i18n.site.editorPiece_lion },
  { rank: 6, role: 'tiger', label: () => i18n.site.editorPiece_tiger },
  { rank: 5, role: 'leopard', label: () => i18n.site.editorPiece_leopard },
  { rank: 4, role: 'wolf', label: () => i18n.site.editorPiece_wolf },
  { rank: 3, role: 'dog', label: () => i18n.site.editorPiece_dog },
  { rank: 2, role: 'cat', label: () => i18n.site.editorPiece_cat },
  { rank: 1, role: 'rat', label: () => i18n.site.editorPiece_rat },
];

export const BANQI_PIECE_RANKS: readonly BanqiPieceRank[] = [
  { rank: 7, letter: 'k', role: 'general', count: 1 },
  { rank: 6, letter: 'a', role: 'advisor', count: 2 },
  { rank: 5, letter: 'b', role: 'elephant', count: 2 },
  { rank: 4, letter: 'r', role: 'chariot', count: 2 },
  { rank: 3, letter: 'n', role: 'horse', count: 2 },
  { rank: 2, letter: 'c', role: 'cannon', count: 2, badge: () => i18n.site.banqiGuideCannonBadge },
  { rank: 1, letter: 'p', role: 'soldier', count: 5, badge: () => i18n.site.banqiGuideSoldierBadge },
];

export function junglePieceImage(pieceSet: string, side: 'red' | 'black', role: JunglePieceRole): string {
  const assets = appearanceAssets('jungle');
  const set = assets.pieceSets.find(p => p.key === pieceSet) ?? assets.pieceSets[0];
  const path = set?.variants.jungle.faces[side][role] ?? '';
  return path ? site.asset.url(path) : '';
}

export function jungleBoardImage(boardTheme: string): string {
  const assets = appearanceAssets('jungle');
  const board = assets.boards.find(b => b.key === boardTheme) ?? assets.boards[0];
  const path = board?.geometries['jungle-7x9'] ?? '';
  return path ? site.asset.url(path) : '';
}

const isOverlayViewport = (): boolean =>
  typeof window !== 'undefined' &&
  typeof window.matchMedia === 'function' &&
  window.matchMedia(
    '(max-width: 799px) and (orientation: portrait), (max-height: 599px) and (orientation: landscape)',
  ).matches;

export class PlayGuideCtrl {
  readonly config: PlayGuideConfig;
  open = false;
  saving = false;
  error?: string;
  private destroyed = false;
  private railObserver?: ResizeObserver;

  private readonly onAppearanceLoaded = () => {
    queueMicrotask(() => {
      if (!this.destroyed) this.redraw();
    });
  };

  private readonly onKeyDown = (e: KeyboardEvent) => {
    if (e.key !== 'Escape' || !this.open) return;
    if (isOverlayViewport() || document.activeElement?.closest('.play-guide')) {
      this.close();
    }
  };

  private readonly onWindowResize = () => {
    if (this.open) this.measureLayout();
  };

  constructor(
    readonly variant: PlayGuideVariant,
    private readonly redraw: Redraw,
  ) {
    this.config = PLAY_GUIDE_CONFIGS[variant];
    if (this.config.syncAppearance)
      document.addEventListener('board-appearance-loaded', this.onAppearanceLoaded);
    document.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('resize', this.onWindowResize);
  }

  title = (): string => this.config.title();

  appearance = (): VariantAppearance => variantAppearance('jungle');

  animalSounds = (): boolean => jungleAnimalCallsEnabled(this.appearance());

  isPresetActive = (preset: JungleThemePreset): boolean => {
    const current = this.appearance();
    return current.boardTheme === preset.boardTheme && current.pieceSet === preset.pieceSet;
  };

  toggle = (next?: boolean): void => {
    const target = next ?? !this.open;
    if (target === this.open) return;
    this.open = target;
    this.redraw();
    this.syncRailLayout();
  };

  close = (): void => {
    if (!this.open) return;
    this.open = false;
    this.redraw();
    this.syncRailLayout();
  };

  setAnimalSounds = async (enabled: boolean): Promise<void> => {
    if (this.variant !== 'jungle' || this.saving) return;
    const current = this.appearance();
    await this.persist({ ...current, animalCalls: enabled });
  };

  selectPreset = async (preset: JungleThemePreset): Promise<void> => {
    if (this.variant !== 'jungle' || this.saving || this.isPresetActive(preset)) return;
    const current = this.appearance();
    await this.persist({
      ...current,
      boardTheme: preset.boardTheme,
      pieceSet: preset.pieceSet,
    });
  };

  private readonly measureLayout = (): void => {
    if (this.destroyed || !this.open) return;
    const round = document.querySelector<HTMLElement>('main.round');
    const app = document.querySelector<HTMLElement>('.round__app');
    if (!round || !app) return;

    const board = app.querySelector<HTMLElement>('.round__app__board');
    if (board) {
      const boardHeight = Math.ceil(board.getBoundingClientRect().height);
      if (boardHeight > 0) round.style.setProperty('--play-guide-board-height', `${boardHeight}px`);
    }

    const meta = round.querySelector<HTMLElement>('.round__side .game__meta');
    if (meta) {
      const metaHeight = Math.ceil(meta.getBoundingClientRect().height);
      if (metaHeight > 0) round.style.setProperty('--play-guide-meta-height', `${metaHeight}px`);
    }

    const railItems = app.querySelectorAll<HTMLElement>(
      '.round__app__table, .material-top, .rclock-top, .expiration-top, .ruser-top, .ruser-bottom, .expiration-bottom, .rclock-bottom, .material-bottom',
    );
    let minTop = Number.POSITIVE_INFINITY;
    let maxBottom = Number.NEGATIVE_INFINITY;
    for (const item of railItems) {
      const rect = item.getBoundingClientRect();
      if (rect.height > 0) {
        if (rect.top < minTop) minTop = rect.top;
        if (rect.bottom > maxBottom) maxBottom = rect.bottom;
      }
    }
    if (maxBottom > minTop) {
      round.style.setProperty('--play-guide-table-height', `${Math.ceil(maxBottom - minTop)}px`);
    }
  };

  private readonly syncRailLayout = (): void => {
    this.railObserver?.disconnect();
    this.railObserver = undefined;
    const round = document.querySelector<HTMLElement>('main.round');
    if (!this.open) {
      round?.style.removeProperty('--play-guide-board-height');
      round?.style.removeProperty('--play-guide-meta-height');
      round?.style.removeProperty('--play-guide-table-height');
      return;
    }
    const app = document.querySelector<HTMLElement>('.round__app');
    if (app && typeof ResizeObserver !== 'undefined') {
      this.railObserver = new ResizeObserver(() => this.measureLayout());
      this.railObserver.observe(app);
      const board = app.querySelector<HTMLElement>('.round__app__board');
      if (board) this.railObserver.observe(board);
      const table = app.querySelector<HTMLElement>('.round__app__table');
      if (table) this.railObserver.observe(table);
      const meta = round?.querySelector<HTMLElement>('.round__side .game__meta');
      if (meta) this.railObserver.observe(meta);
    }
    requestAnimationFrame(() => {
      if (!this.destroyed && this.open) this.measureLayout();
    });
  };

  private readonly persist = async (next: VariantAppearance): Promise<void> => {
    this.saving = true;
    this.error = undefined;
    this.redraw();
    try {
      await saveVariantAppearance('jungle', next);
    } catch {
      this.error = i18n.site.appearanceSaveFailed;
    } finally {
      this.saving = false;
      this.redraw();
    }
  };

  destroy = (): void => {
    this.destroyed = true;
    this.railObserver?.disconnect();
    this.railObserver = undefined;
    const round = document.querySelector<HTMLElement>('main.round');
    round?.style.removeProperty('--play-guide-board-height');
    round?.style.removeProperty('--play-guide-meta-height');
    round?.style.removeProperty('--play-guide-table-height');
    if (this.config.syncAppearance)
      document.removeEventListener('board-appearance-loaded', this.onAppearanceLoaded);
    document.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('resize', this.onWindowResize);
  };
}
