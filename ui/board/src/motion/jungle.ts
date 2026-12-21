import type {
  BoardPosition,
  BoardPresentation,
  BoardServices,
  BoardTransition,
  Participant,
  VisiblePiece,
} from '../types';

const water = (at: string) => /^[bcef][456]$/.test(at);
export const usesJungleScenes = (root: HTMLElement): boolean =>
  root.dataset.board === 'jungle-bamboo' && root.dataset.pieceSet === 'jungle-portraits';
export const bambooTravelDuration = (preference: number, leap: boolean): number =>
  preference === 0 ? 0 : (leap ? 340 : 220) * (preference <= 120 ? 0.5 : preference >= 500 ? 1.5 : 1);
type Scene = 'land' | 'leap' | 'swim' | 'capture' | 'trap' | 'den';
type MoveAddon = 'water-enter' | 'water-swim' | 'water-exit' | 'jump';

export class JungleMotion {
  private previous?: BoardPosition;
  private move?: {
    to: string;
    from: string;
    scene: Scene;
    addon?: MoveAddon;
    mover: Participant;
    victim?: VisiblePiece;
  };
  private played = false;
  private readonly sprites = new Set<HTMLElement>();
  private readonly timers = new Set<ReturnType<typeof setTimeout>>();

  constructor(
    private readonly root: HTMLElement,
    private readonly services: BoardServices,
  ) {}

  selected(piece: VisiblePiece | undefined, presentation: BoardPresentation): void {
    if (piece?.face === 'up' && presentation.feedback.audio && this.root.dataset.animalCalls === 'true')
      this.services.jungleSound?.(piece.role);
  }

  display(position: BoardPosition, transition: BoardTransition): void {
    if (transition.kind === 'optimistic') return;
    const old = this.previous;
    if (
      old?.active === position.active &&
      old.lastMove?.join() === position.lastMove?.join() &&
      old.pieces.size === position.pieces.size &&
      transition.kind !== 'correction'
    )
      return;
    this.clear();
    this.previous = position;
    this.move = undefined;
    this.played = false;
    if (!old || !position.lastMove || transition.kind === 'backward' || transition.kind === 'correction')
      return;
    const [from, to] = position.lastMove;
    const mover = old.pieces.get(from);
    const arrived = position.pieces.get(to);
    if (mover?.face !== 'up' || arrived?.face !== 'up' || arrived.role !== mover.role) return;
    const red = mover.participant === 'red';
    const victim = old.pieces.get(to);
    const fromWater = water(from);
    const toWater = water(to);
    const leap =
      Math.abs(from.charCodeAt(0) - to.charCodeAt(0)) + Math.abs(Number(from[1]) - Number(to[1])) > 1;
    const addon: MoveAddon | undefined = leap
      ? 'jump'
      : !fromWater && toWater
        ? 'water-enter'
        : fromWater && toWater
          ? 'water-swim'
          : fromWater && !toWater
            ? 'water-exit'
            : undefined;
    const scene: Scene =
      to === (red ? 'd9' : 'd1')
        ? 'den'
        : victim
          ? 'capture'
          : (red ? ['c9', 'e9', 'd8'] : ['c1', 'e1', 'd2']).includes(to)
            ? 'trap'
            : toWater
              ? 'swim'
              : leap
                ? 'leap'
                : 'land';
    this.move = { from, to, scene, addon, mover: mover.participant, victim };
  }

  present(transition: BoardTransition, presentation: BoardPresentation, viewer?: Participant): boolean {
    if (transition.kind === 'backward') {
      if (!usesJungleScenes(this.root)) return false;
      if (transition.effects !== undefined && presentation.feedback.audio)
        this.services.jungleSound?.('move');
      return true;
    }
    const playable =
      !!this.move &&
      transition.effects !== undefined &&
      !this.played &&
      ['forward', 'confirmation'].includes(transition.kind);
    if (!usesJungleScenes(this.root)) {
      if (
        playable &&
        this.move!.scene === 'capture' &&
        this.move!.victim?.face === 'up' &&
        presentation.feedback.audio &&
        this.root.dataset.animalCalls === 'true'
      ) {
        this.played = true;
        this.services.jungleSound?.(`${this.move!.victim.role}-capture`);
      }
      return false;
    }
    if (!playable) return true;
    const { from, to, scene, addon, mover, victim } = this.move!;
    this.played = true;
    const delay = this.services.reducedMotion?.()
      ? 0
      : bambooTravelDuration(
          presentation.motion.duration,
          Math.abs(from.charCodeAt(0) - to.charCodeAt(0)) + Math.abs(Number(from[1]) - Number(to[1])) > 1,
        );
    const draw = delay > 0;
    const at = (cell: string, art: string, frames: Keyframe[], duration: number, face = false) => {
      if (!draw) return;
      const viewport = this.root.querySelector('cg-board');
      if (!viewport) return;
      const sprite = this.root.ownerDocument.createElement('span');
      sprite.className = 'jungle-motion';
      sprite.setAttribute('aria-hidden', 'true');
      const red = presentation.perspective === 'red';
      const file = cell.charCodeAt(0) - 97,
        rank = Number(cell[1]) - 1;
      sprite.style.left = (((red ? file : 6 - file) + 0.5) / 7) * 100 + '%';
      sprite.style.top = (((red ? 8 - rank : rank) + 0.5) / 9) * 100 + '%';
      sprite.style.backgroundImage = face
        ? art
        : 'url("' + this.services.assetUrl('images/jungle/effects/' + art + '.svg') + '")';
      viewport.append(sprite);
      this.sprites.add(sprite);
      const animation = sprite.animate(frames, { duration, easing: 'ease-out', fill: 'both' });
      animation.onfinish = () => {
        this.sprites.delete(sprite);
        sprite.remove();
      };
    };
    const burst = (art: string, end: string, duration: number, start = 'scale(.48)') =>
      at(
        to,
        art,
        [
          { opacity: 0, transform: start },
          { opacity: 1, offset: 0.24 },
          { opacity: 0, transform: end },
        ],
        duration,
      );
    if (draw && scene === 'capture' && victim?.face === 'up')
      at(
        to,
        'var(---jungle-' + victim.participant + '-' + victim.role + ')',
        [
          { transform: 'translateX(0)' },
          { transform: 'translateX(-4%)' },
          { transform: 'translateX(4%)' },
          { transform: 'translateX(-3%)' },
          { opacity: 0 },
        ],
        delay,
        true,
      );
    if (draw && scene === 'leap')
      at(
        from,
        'leaf',
        [
          { opacity: 0, transform: 'scale(.45)' },
          { opacity: 0.95, offset: 0.3 },
          { opacity: 0, transform: 'translateY(-38%) rotate(48deg) scale(.75)' },
        ],
        delay + 140,
      );
    const land = () => {
      if (presentation.feedback.audio) {
        if (scene === 'den') {
          const won = mover === (viewer ?? presentation.perspective);
          this.services.jungleSound?.(won ? 'den-win' : 'den-lose');
        } else if (scene === 'capture') {
          const cues: string[] = ['capture'];
          if (addon) cues.push(addon);
          if (victim?.face === 'up' && this.root.dataset.animalCalls === 'true')
            cues.push(`${victim.role}-capture`);
          this.services.jungleSound?.(...cues);
        } else if (scene === 'trap') {
          this.services.jungleSound?.('net');
        } else {
          if (addon) this.services.jungleSound?.('move', addon);
          else this.services.jungleSound?.('move');
        }
      }
      if (scene === 'capture' || scene === 'land' || scene === 'leap') {
        burst('dust', 'translate(-23%, 12%) scale(.95)', 360, 'translate(-4%,18%) scale(.45)');
        burst('dust', 'translate(23%, 12%) scale(-.95,.95)', 360, 'translate(4%,18%) scale(-.45,.45)');
      }
      if (scene === 'capture')
        burst('spirit', 'translate(35%,-84%) rotate(7deg) scale(.9)', 520, 'translate(14%,-6%) scale(.55)');
      if (scene === 'swim') burst('water', 'translateY(17%) scale(1.2)', 360);
      if (scene === 'trap') burst('knot', 'scale(1.17)', 440, 'scale(.94)');
      if (scene === 'den') {
        burst('seal', 'translate(24%,-35%) scale(.85)', 680);
        burst('leaf', 'translate(-48%,-53%) rotate(-54deg) scale(.6)', 620);
        burst('leaf', 'translate(48%,-53%) rotate(54deg) scale(.6)', 620);
      }
    };
    if (delay) {
      const timer = setTimeout(() => {
        this.timers.delete(timer);
        land();
      }, delay);
      this.timers.add(timer);
    } else land();
    return true;
  }

  clear(): void {
    for (const timer of this.timers) clearTimeout(timer);
    this.timers.clear();
    for (const el of this.sprites) {
      el.getAnimations().forEach(a => a.cancel());
      el.remove();
    }
    this.sprites.clear();
  }
}
