// Журнальная статья цитируется по страницам журнала, а текст размечен по PDF (аудит 0.6, № 8).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
const { bookPage } = createRequire(import.meta.url)('../../electron/data.cjs');

const lib = fs.mkdtempSync(path.join(os.tmpdir(), 'dt-book-'));
fs.mkdirSync(path.join(lib, 'md'));
fs.writeFileSync(path.join(lib, 'md', 'x-1983.md'), [1, 2, 3, 4].map((n) => `<!-- p. ${n} -->\nтекст ${n}\n`).join('\n'));

test('печатная страница журнала открывает свою страницу PDF', () => {
  const r = bookPage(lib, 'x-1983', 776, 0, 775);
  assert.equal(r.text, 'текст 2');
  assert.deepEqual([r.page, r.requested, r.prev, r.next, r.printed], [776, 776, 775, 777, true]);
  assert.deepEqual(r.range, [775, 778]);
});
test('без first_page номера остаются по PDF', () => {
  const r = bookPage(lib, 'x-1983', 3, 0);
  assert.deepEqual([r.text, r.page, r.prev, r.next, r.printed], ['текст 3', 3, 2, 4, false]);
});
test('страница за пределами статьи — ближайшая, и это видно', () => {
  const r = bookPage(lib, 'x-1983', 900, 0, 775);
  assert.deepEqual([r.page, r.requested], [778, 900]);
});
