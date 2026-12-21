// Черновик на каждый разбор (план 0.6, этап 5; цель Ц7): сквозная проверка в программе.
//
// Два сохранённых разбора и новый. В каждом — правка без сохранения, переходы между ними через
// «Мои разборы». Ни одна правка не должна пропасть, и программа не должна спрашивать
// «открыть без сохранения»: каждый черновик лежит под своим ключом.
//
// Запуск из папки app после vite build:  xvfb-run -a node tests/drafts.mjs
import { _electron as electron } from 'playwright-core';
import { createRequire } from 'module';
import { mkdirSync, mkdtempSync, readFileSync } from 'fs';
import os from 'os';
import path from 'path';
import { here as fixtures, app as root, baseSnapshot } from './fixtures/base.mjs';

const require = createRequire(import.meta.url);
const { saveAnalysis } = require('../electron/data.cjs');

const tmp = mkdtempSync(path.join(os.tmpdir(), 'dt-drafts-'));
const lib = path.join(tmp, 'lib');
mkdirSync(path.join(lib, 'md'), { recursive: true });
const base = baseSnapshot(path.join(tmp, 'base'));
const src = (n) => readFileSync(path.join(fixtures, 'analyses', n), 'utf8');
const A = src('2026-11-20-v050-tolko-situatsia.md');
const B = src('2026-11-20-v050-ii-dogovory.md');
saveAnalysis(lib, '2026-12-21-a.md', A, false);
saveAnalysis(lib, '2026-12-21-b.md', B, false);
const titleA = A.match(/^# (.+)$/m)[1];
const titleB = B.match(/^# (.+)$/m)[1];

let failed = 0;
const check = (ok, text) => {
  console.log((ok ? 'ok   ' : 'FAIL ') + text);
  if (!ok) failed++;
};
const app = await electron.launch({
  args: [root, '--no-sandbox'],
  env: { ...process.env, DT_BASE_DIR: base, DT_LIB_DIR: lib, DT_USER_DATA: path.join(tmp, 'user'), DT_ALLOW_SECOND: '1', DT_NO_TRASH: '1' },
});
const win = await app.firstWindow();
await win.setViewportSize({ width: 1440, height: 900 });
const errors = [];
win.on('pageerror', (e) => errors.push(String(e)));
win.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
await win.waitForSelector('text=Новый разбор', { timeout: 30000 });
const wait = (ms) => win.waitForTimeout(ms);
const titleInput = () => win.locator('input[aria-label="Название разбора"]');
const toList = async () => {
  await win.locator('nav').getByRole('button', { name: /Мои разборы/ }).click();
  await wait(500);
};
// Открыть разбор из списка; вернуть true, если программа задала вопрос об удалении чужих правок.
const open = async (title) => {
  await toList();
  await win.locator('ul button', { hasText: title }).first().click();
  await wait(300);
  await win.getByRole('button', { name: 'Продолжить' }).click();
  await wait(500);
  const asked = (await win.getByRole('button', { name: 'Открыть без сохранения', exact: true }).count()) > 0;
  await titleInput().waitFor();
  await wait(300);
  return asked;
};
const appendTitle = async (s) => {
  await titleInput().click();
  await win.keyboard.press('End');
  await win.keyboard.type(s);
  await wait(200);
};

check(!(await open(titleA)), 'разбор А открылся без вопросов');
await appendTitle(' +А');
check(!(await open(titleB)), 'разбор Б открылся без вопроса «открыть без сохранения»');
await appendTitle(' +Б');

await toList();
const itemA = await win.locator('ul button', { hasText: titleA }).first().innerText();
check(/несохранённые\sправки/.test(itemA), 'у разбора А в списке отмечены несохранённые правки');

await open(titleA);
check((await titleInput().inputValue()) === titleA + ' +А', 'правка в А на месте после работы с Б');
await open(titleB);
check((await titleInput().inputValue()) === titleB + ' +Б', 'правка в Б на месте');

// Новый разбор: черновик А и Б не пропадают, сам новый виден в «Черновиках».
await win.getByRole('button', { name: 'Новый', exact: true }).click();
await wait(400);
check(!(await win.locator('[role="dialog"]').count()), '«Новый» не спрашивает: правки Б остались в его черновике');
await win.locator('textarea[aria-label="Ситуация"]').click();
await win.keyboard.type('Новая ситуация без сохранения');
await titleInput().click();
await win.keyboard.type('Новый черновик');
await wait(200);
await open(titleA);
check((await titleInput().inputValue()) === titleA + ' +А', 'после нового разбора правка в А на месте');
await toList();
const loose = win.locator('ul button', { hasText: 'Новый черновик' });
check((await loose.count()) === 1, 'новый разбор виден в «Черновиках»');
await loose.first().click();
await titleInput().waitFor();
await wait(300);
check((await win.locator('textarea[aria-label="Ситуация"]').inputValue()) === 'Новая ситуация без сохранения', 'новый черновик открывается со своей ситуацией');

// Перезапуск программы: все три черновика живы.
await app.close();
const app2 = await electron.launch({
  args: [root, '--no-sandbox'],
  env: { ...process.env, DT_BASE_DIR: base, DT_LIB_DIR: lib, DT_USER_DATA: path.join(tmp, 'user'), DT_ALLOW_SECOND: '1', DT_NO_TRASH: '1' },
});
const w2 = await app2.firstWindow();
await w2.waitForSelector('text=Новый разбор', { timeout: 30000 });
const keys = await w2.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('dt-draft:')).sort());
check(JSON.stringify(keys) === JSON.stringify(['dt-draft:file:2026-12-21-a.md', 'dt-draft:file:2026-12-21-b.md', 'dt-draft:new']), 'после перезапуска три черновика: ' + keys.join(', '));
const mirror = await w2.evaluate(() => JSON.parse(localStorage.getItem('dt-draft') || '{}').title);
check(mirror === 'Новый черновик', 'копия для отката на 0.5 — открытый черновик');

check(!errors.length, errors.length ? 'ошибки в консоли: ' + errors.join(' | ') : 'ошибок в консоли нет');
await app2.close();
console.log(failed ? `Не пройдено: ${failed}` : 'Черновики разборов не мешают друг другу');
process.exit(failed ? 1 : 0);
