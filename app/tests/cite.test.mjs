// Каждый источник базы находится по своему `cite`: «(<cite>, с. 5)» ведёт в эту книгу.
// Запуск: node tests/cite.test.mjs (база — соседняя папка ../ или DT_BASE_DIR).
import { readFileSync, readdirSync } from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { buildCiteIndex, linkifyCitations } from '../src/lib/base.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const baseDir = process.env.DT_BASE_DIR || path.resolve(root, '..');
const dir = path.join(baseDir, 'sources');
const sources = readdirSync(dir)
  .filter((f) => f.endsWith('.md'))
  .map((f) => {
    const t = readFileSync(path.join(dir, f), 'utf8');
    const get = (k) => (t.match(new RegExp(`^${k}:\\s*(.+)$`, 'm')) || [])[1]?.trim().replace(/^["']|["']$/g, '');
    return { id: f.slice(0, -3), kind: 'source', data: { cite: get('cite') || '', year: get('year') || '' } };
  });
const index = buildCiteIndex(sources);
// Карточка-приманка: её первый источник не должен перехватывать чужие ссылки.
const decoy = sources.find((s) => s.data.cite);
let bad = 0;
for (const s of sources.filter((x) => x.data.cite)) {
  for (const text of [`(${s.data.cite}, с. 5)`, `(${s.data.cite.replace(/\s*\d{4}$/, '')} ${s.data.year}, с. 5)`]) {
    const other = sources.find((x) => x.id !== s.id && x.data.cite) || decoy;
    const card = { id: 'test', kind: 'approach', data: { sources: [other.id] } };
    const got = (linkifyCitations(text, card, index).match(/cite:([^:)]+):/) || [])[1];
    if (got !== s.id) {
      bad++;
      console.log(`НЕ ТА КНИГА: «${text}» → ${got}, ожидалось ${s.id}`);
    }
  }
}
console.log(`источников: ${sources.length}, ошибок: ${bad}`);
process.exit(bad ? 1 : 0);
