import { requestXiangqi } from '../game/xiangqiApi';
import type { RulesPosition } from '../game/xiangqiNotation';

/** One lookup per input. Returning to a previous position does not restore its pending request. */
export class MoveLookup {
  private request?: AbortController;

  get pending(): boolean {
    return !!this.request;
  }

  cancel = (): void => {
    this.request?.abort();
    this.request = undefined;
  };

  async resolve(position: RulesPosition, notation: string): Promise<string | undefined> {
    this.cancel();
    const request = (this.request = new AbortController());
    try {
      const { move } = await requestXiangqi<{ move: string }>(
        '/api/analysis/notation-move',
        {
          ...position,
          notation,
        },
        request.signal,
      );
      return request.signal.aborted ? undefined : move;
    } catch (error) {
      if (request.signal.aborted) return;
      throw error;
    } finally {
      if (this.request === request) this.request = undefined;
    }
  }
}
