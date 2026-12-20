import createSolver from './mate.js';

let solver, threads, ms;
self.onmessage = async ({ data }) => {
  try {
    if (!solver) {
      ({ threads, ms } = data);
      solver = await createSolver({ poolSize: threads - 1 });
      self.postMessage({ ready: true });
      return;
    }
    const start = performance.now();
    const budget =
      data.deadline === undefined ? ms : Math.floor(data.deadline - performance.timeOrigin - start);
    if (budget < 1) {
      self.postMessage({ status: 'unknown', workers: 0, ms: 0, wallMs: 0, nodes: 0 });
      return;
    }
    const result = solver.ccall(
      'solve',
      'string',
      ['string', 'string', 'number', 'number', 'number'],
      [data.fen, data.moves.join(' '), data.remaining, threads, budget],
    );
    const wallMs = performance.now() - start;
    self.postMessage({ ...JSON.parse(result), wallMs });
  } catch (error) {
    self.postMessage({ error: String(error) });
  }
};
