// Adds a designed board to src/levels.js, and its audit steps to tools/audit.mjs, right after an existing board.
// Usage: node tools/addboard.mjs <level.js> <steps.js> <after id>
// The files hold a level object literal and a STEPS entry, as the board-design agents return them.
import { readFileSync, writeFileSync } from 'node:fs';

const [levelFile, stepsFile, after] = process.argv.slice(2);
if (!after) {
  console.error('usage: node tools/addboard.mjs <level.js> <steps.js> <after id>');
  process.exit(1);
}
const root = new URL('..', import.meta.url);
const entry = (text) => `${text.trimEnd().replace(/,$/, '')},\n`;
const level = entry(readFileSync(levelFile, 'utf8'));
const steps = entry(readFileSync(stepsFile, 'utf8'));
const id = level.match(/id: '([\w-]+)'/)?.[1];
if (!id) throw new Error(`no id in ${levelFile}`);

const levelsPath = new URL('src/levels.js', root);
let levels = readFileSync(levelsPath, 'utf8');
if (levels.includes(`id: '${id}'`)) throw new Error(`${id} is already in src/levels.js; edit it there instead`);
const at = levels.indexOf(`    id: '${after}',`);
if (at < 0) throw new Error(`no board ${after} in src/levels.js`);
const end = levels.indexOf('\n  },\n', at) + '\n  },\n'.length;
levels = levels.slice(0, end) + level + levels.slice(end);
writeFileSync(levelsPath, levels);

const auditPath = new URL('tools/audit.mjs', root);
let audit = readFileSync(auditPath, 'utf8');
const key = (name) => new RegExp(`^  (?:'${name}'|${name}): \\[$`, 'm');
const found = audit.match(key(after));
const from = found ? found.index : audit.indexOf('\n};', audit.indexOf('const STEPS = {'));
const close = found ? audit.indexOf('\n  ],\n', from) + '\n  ],\n'.length : from + 1;
audit = audit.slice(0, close) + steps + audit.slice(close);
writeFileSync(auditPath, audit);
console.log(`added ${id} after ${after}; now run node tools/audit.mjs ${id} and set its difficulty`);
