import { sweep } from './sweep.js';

onmessage = ({ data: { job, level, prior, type, region } }) => postMessage({ job, n: sweep(level, prior, type, (r) => r.success, { step: 20, region }).length });
