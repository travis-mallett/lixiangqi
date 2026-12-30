/** Private staged lines are anchored to actual play, never to a cursor or array index. */
export interface PremovePlan<T> {
  anchor: string[];
  lines: T[][];
}

export function remainingPlan<T>(
  plan: PremovePlan<T> | undefined,
  recorded: string[],
  key: (step: T) => string,
): T[][] {
  if (!plan || plan.anchor.length > recorded.length || !plan.anchor.every((s, i) => recorded[i] === s))
    return [];
  const played = recorded.slice(plan.anchor.length);
  return plan.lines
    .filter(line => played.every((s, i) => line[i] !== undefined && key(line[i]) === s))
    .map(line => line.slice(played.length))
    .filter(line => line.length > 0);
}

/** The active queue and the private tree have independent revisions. */
export abstract class NotebookPlan<T> {
  forecasts: T[][] = [];
  staged: T[][] = [];
  canForecast = false;
  notesConflict = false;
  private forecastConflict = false;
  get conflicted(): boolean {
    return this.notesConflict || this.forecastConflict;
  }
  protected saveError = '';
  protected forecastVersion = 0;
  private planError: 'activate' | 'pause' | 'limit' | undefined;
  protected pending?: Promise<void>;

  protected abstract redrawPlan(): void;
  protected abstract forecastRequest(lines: T[][], forecastVersion: number): Promise<Response>;
  abstract save(): Promise<boolean>;

  get planChanging(): boolean {
    return !!this.pending;
  }
  get error(): string {
    if (this.conflicted) return i18n.site.notebookConflict;
    if (this.saveError) return this.saveError;
    if (this.planError === 'limit') return i18n.site.notebookPlanLimit;
    return this.planError ? i18n.site.notebookPlanFailed : '';
  }
  get canRetry(): boolean {
    return (
      !this.conflicted && (!!this.saveError || this.planError === 'activate' || this.planError === 'pause')
    );
  }
  retry(): Promise<boolean | void> | undefined {
    if (this.saveError) return this.save();
    if (this.planError === 'pause') return this.changePlan(() => this.pause());
    if (this.planError === 'activate') return this.toggleForecasts();
    return undefined;
  }

  protected restorePlan(version: number, active: T[][], staged: T[][]): void {
    this.restoreActivePlan(version, active);
    this.staged = active.length ? active : staged;
  }

  protected restoreActivePlan(version: number, active: T[][]): void {
    this.forecastConflict = false;
    this.forecastVersion = version;
    this.forecasts = active;
    this.planError = undefined;
  }

  async flushPlan(): Promise<boolean> {
    await this.pending;
    return this.save();
  }

  private changePlan(action: () => Promise<void>): Promise<void> {
    if (this.pending || this.conflicted) return Promise.resolve();
    this.pending = Promise.resolve()
      .then(action)
      .finally(() => {
        this.pending = undefined;
        this.redrawPlan();
      });
    this.redrawPlan();
    return this.pending;
  }

  protected stage(lines: T[][], apply?: () => void): Promise<void> {
    return this.changePlan(async () => {
      if (lines.length > 30 || lines.some(line => line.length > 30)) {
        this.planError = 'limit';
        return;
      }
      if ((this.forecasts.length || (apply && this.canForecast)) && !(await this.publish([]))) return;
      this.planError = undefined;
      this.staged = lines;
      apply?.();
      await this.save();
    });
  }

  private async pause(): Promise<void> {
    if (await this.publish([])) await this.save();
  }

  toggleForecasts(): Promise<void> {
    return this.changePlan(async () => {
      if (this.forecasts.length) await this.pause();
      else if (this.canForecast && this.staged.length && (await this.save())) await this.publish(this.staged);
    });
  }

  private async publish(lines: T[][]): Promise<boolean> {
    try {
      const response = await this.forecastRequest(lines, this.forecastVersion);
      if (response.status === 409) this.forecastConflict = true;
      if (!response.ok) throw new Error();
      const data = await response.json();
      if (!Number.isSafeInteger(data.forecastVersion)) throw new Error();
      this.forecastVersion = data.forecastVersion;
      this.forecasts = lines;
      this.planError = undefined;
      return true;
    } catch {
      this.planError = lines.length ? 'activate' : 'pause';
      return false;
    }
  }
}
