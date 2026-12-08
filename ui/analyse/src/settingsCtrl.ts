import { myUserId } from 'lib';
import { throttle } from 'lib/async';

export class Settings {
  constructor(
    public readonly showGauge = true,
    public readonly inline = false,
    public readonly showStaticAnalysis = true,
    public readonly disclosureMode = false,
    public readonly showLiveAnnotations = false,
    public readonly showBestMoveArrows = true,
    public readonly showVariationArrows = true,
    public readonly showMoveAnnotationsOnBoard = true,
    public readonly showUndefendedPieces = false,
    public readonly showPinnedPieces = false,
    public readonly showCheckableGeneral = false,
  ) {}
}

const defaultSettings = Object.freeze(new Settings());

export type SettingKey = keyof Settings;

export class SettingsCtrl extends Settings {
  private get key() {
    return ['analyse', myUserId(), this.inGame ? 'notebook' : 'settings'].filter(Boolean).join('.');
  }
  private readonly throttledSave = throttle(1000, () => this.save());

  constructor(
    public readonly redraw?: () => void,
    readonly inGame = false,
  ) {
    super();
    const local = localStorage.getItem(this.key);
    try {
      if (local) Object.assign(this, JSON.parse(local));
    } catch {
      localStorage.removeItem(this.key);
    }
    if (inGame)
      Object.assign(
        this,
        Object.fromEntries(
          this.keys()
            .filter(key => !this.allowed(key))
            .map(key => [key, false]),
        ),
      );
  }

  allowed(key: SettingKey): boolean {
    return (
      !this.inGame ||
      ['inline', 'disclosureMode', 'showVariationArrows', 'showMoveAnnotationsOnBoard'].includes(key)
    );
  }

  keys(): SettingKey[] {
    return Object.keys(defaultSettings) as SettingKey[];
  }

  set<K extends SettingKey>(key: K, value: Settings[K]) {
    if (!this.allowed(key)) return;
    const oldValue = this[key];
    if (oldValue === value) return;
    this[key] = value;
    this.redraw?.();
    this.throttledSave();
  }

  async save() {
    // POST to server once db.pref is decided
    const local = Object.fromEntries(this.keys().map(k => [k, this[k]])) as unknown as Settings;
    localStorage.setItem(this.key, JSON.stringify(local));
  }
}
