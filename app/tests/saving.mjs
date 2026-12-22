// Сохранение разбора: ничего не теряется и не раздваивается (аудит 0.6, № 3, 4 и 7).
//
// Запуск из папки app после vite build:  xvfb-run -a node tests/saving.mjs
import { _electron as electron } from 'playwright-core';
import { createRequire } from 'module';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync } from 'fs';
import os from 'os';
import path from 'path';
import { here as fixtures, app as root, baseSnapshot } from './fixtures/base.mjs';
import { readState } from '../src/lib/analysis/serialize.js';

const { saveAnalysis } = createRequire(import.meta.url)('../electron/data.cjs');
const tmp = mkdtempSync(path.join(os.tmpdir(), 'dt-saving-'));
const lib = path.join(tmp, 'lib');
mkdirSync(path.join(lib, 'md'), { recursive: true });
const base = baseSnapshot(path.join(tmp, 'base'));
const A = readFileSync(path.join(fixtures, 'analyses', '2026-11-20-v050-tolko-situatsia.md'), 'utf8');
const title = A.match(/^# (.+)$/m)[1];
const NAME = '2026-12-21-a.md';
saveAnalysis(lib, NAME, A, false);
const files = () => readdirSync(path.join(lib, 'analyses')).filter((f) => f.endsWith('.md')).sort();
const read = (n) => readFileSync(path.join(lib, 'analyses', n), 'utf8');

// Та же версия, но записанная «на другом компьютере»: состояние другое, отпечаток текста верный.
const other = (mark) => {
  const text = read(NAME);
  const state = readState(text);
  state.situation += mark;
  const packed = Buffer.from(JSON.stringify(state), 'utf8').toString('base64');
  return text.replace(/(<!-- dt-state:)[\s\S]*?( ?-->)/, (_, a, b) => a + packed + b);
};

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
const dialog = () => win.locator('[role="dialog"]');

// № 4: три быстрых Ctrl+S в новом разборе.
await titleInput().waitFor();
await titleInput().click();
await win.keyboard.type('Тройное сохранение');
await win.locator('textarea[aria-label="Ситуация"]').click();
await win.keyboard.type('Ситуация для проверки');
await wait(300);
// Три нажатия без паузы: между ними запись не успевает закончиться.
await win.evaluate(() => {
  for (let i = 0; i < 3; i++) window.dispatchEvent(new KeyboardEvent('keydown', { key: 's', ctrlKey: true, bubbles: true }));
});
await wait(1200);
const created = files().filter((f) => f !== NAME);
check(created.length === 1, `три Ctrl+S подряд — один файл: ${created.join(', ')}`);

// № 3: пока черновик открыт, в файле появилась более новая версия.
await win.locator('nav').getByRole('button', { name: /Мои разборы/ }).click();
await wait(500);
await win.locator('ul button', { hasText: title }).first().click();
await wait(300);
await win.getByRole('button', { name: 'Продолжить' }).click();
await titleInput().waitFor();
await wait(500);
await titleInput().click();
await win.keyboard.press('End');
await win.keyboard.type(' +моё');
await wait(300);
const newer = other(' Правка с другого компьютера.');
saveAnalysis(lib, NAME, newer, true, { force: true });
await win.keyboard.press('Control+s');
await wait(800);
check(/другая версия/i.test((await dialog().innerText().catch(() => '')) || ''), 'программа спрашивает о другой версии в библиотеке');
check(/другого компьютера/.test(readState(read(NAME)).situation), 'до ответа файл не тронут');
await win.getByRole('button', { name: 'Отмена' }).click();
await wait(600);
check(/другого компьютера/.test(readState(read(NAME)).situation), 'после отмены файл не тронут');
await win.keyboard.press('Control+s');
await wait(800);
await win.getByRole('button', { name: 'Сохранить мою, копию оставить' }).click();
await wait(1000);
const copies = files().filter((f) => f.startsWith('2026-12-21-a.') && f !== NAME);
check(copies.length === 1 && /другого компьютера/.test(readState(read(copies[0])).situation), `чужая версия осталась копией: ${copies.join(', ')}`);
check(readState(read(NAME)).title === title + ' +моё', 'в файле — моя версия');
await titleInput().click();
await win.keyboard.press('End');
await win.keyboard.type('!');
await win.keyboard.press('Control+s');
await wait(800);
check(!(await dialog().count()) && readState(read(NAME)).title === title + ' +моё!', 'следующее сохранение идёт без вопросов');

// № 7: место для черновиков кончилось.
await win.evaluate(() => {
  window.__setItem = Storage.prototype.setItem;
  Storage.prototype.setItem = () => {
    throw new DOMException('full', 'QuotaExceededError');
  };
});
const warn = win.getByText('Черновик не записывается — сохраните разбор');
await titleInput().click();
await win.keyboard.type('?');
await wait(1000);
check((await warn.count()) === 1, 'о незаписанном черновике сказано в шапке');
await win.evaluate(() => {
  Storage.prototype.setItem = window.__setItem;
});
await win.keyboard.type('?');
await wait(1000);
check((await warn.count()) === 0, 'черновик снова пишется — предупреждение исчезло');

// «Показать файл» выделяет в Проводнике файл этого разбора.
await app.evaluate(({ shell }) => {
  shell.showItemInFolder = (f) => (globalThis.__shown = f);
});
await win.locator('nav').getByRole('button', { name: /Мои разборы/ }).click();
await win.locator('ul button', { hasText: title }).first().click();
await win.getByRole('button', { name: 'Показать файл' }).click();
await wait(400);
check((await app.evaluate(() => globalThis.__shown)) === path.join(lib, 'analyses', NAME), '«Показать файл» открывает файл разбора');

check(!errors.length, errors.length ? 'ошибки в консоли: ' + errors.join(' | ') : 'ошибок в консоли нет');
await app.close();
console.log(failed ? `Не пройдено: ${failed}` : 'Сохранение ничего не теряет');
process.exit(failed ? 1 : 0);
