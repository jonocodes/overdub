// The editor's difficulty estimate: sweeps the last take's part on a 20px grid across a pool of workers.
import { difficultyFor } from './sweep.js';

const STEP = 20;
const COARSE = 4;

/** Sweeps the key take and the same part one take early; resolves to estimated counts at the audit's 10px grid. */
export function estimateBoard(level, solution, { onProgress, signal } = {}) {
  const type = solution.at(-1)[0].type;
  const lines = [{ prior: solution.slice(0, -1) }];
  if (solution.length > 1) lines.push({ prior: solution.slice(0, -2) });
  const columns = [];
  for (let x = 0; x <= 800; x += STEP) columns.push({ x0: x, x1: x, y0: 0, y1: 600 });
  const jobs = lines.flatMap((line, l) => columns.map((region) => ({ l, prior: line.prior, region })));
  const counts = lines.map(() => 0);
  const size = Math.max(1, Math.min(8, (navigator.hardwareConcurrency || 4) - 1));
  const workers = Array.from({ length: size }, () => new Worker(new URL('./estimate-worker.js', import.meta.url), { type: 'module' }));
  const stop = () => workers.forEach((w) => w.terminate());
  return new Promise((resolve, reject) => {
    let next = 0;
    let done = 0;
    signal?.addEventListener('abort', () => {
      stop();
      reject(new DOMException('cancelled', 'AbortError'));
    });
    const feed = (w) => {
      if (next >= jobs.length) return;
      const job = next++;
      w.postMessage({ job, level, prior: jobs[job].prior, type, region: jobs[job].region });
    };
    for (const w of workers) {
      w.onmessage = ({ data: { job, n } }) => {
        counts[jobs[job].l] += n;
        onProgress?.(++done / jobs.length);
        if (done === jobs.length) {
          stop();
          const key = counts[0] * COARSE;
          resolve({ type, key, cheese: lines.length > 1 ? counts[1] * COARSE : null, difficulty: difficultyFor(key, solution.length) });
        } else feed(w);
      };
      w.onerror = (e) => {
        stop();
        reject(e);
      };
      feed(w);
    }
  });
}
