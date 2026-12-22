// Отметки по тексту вопроса (ADR-6; аудит 0.6, № 2): сквозная проверка в программе.
//
// Разборы 0.5 открываются на базе, где в каждую карточку проблемы вставлена строка вопроса в начало.
// После сохранения в файле должны остаться те же отмеченные вопросы, а не соседние.
//
// Запуск из папки app после vite build:  xvfb-run -a node tests/marks.mjs
import { _electron as electron } from 'playwright-core';
import { createRequire } from 'module';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'fs';
import os from 'os';
import path from 'path';
import { here as fixtures, app as root, baseSnapshot } from './fixtures/base.mjs';
import { readState } from '../src/lib/analysis/serialize.js';

const { saveAnalysis } = createRequire(import.meta.url)('../electron/data.cjs');
const tmp = mkdtempSync(path.join(os.tmpdir(), 'dt-marks-'));
const lib = path.join(tmp, 'lib');
mkdirSync(path.join(lib, 'md'), { recursive: true });
const base = baseSnapshot(path.join(tmp, 'base'));
const NAME = '2026-12-21-a.md';
const src = readFileSync(path.join(fixtures, 'analyses', '2026-11-20-v050-ii-dogovory.md'), 'utf8');
saveAnalysis(lib, NAME, src, false);
for (const n of readdirSync(path.join(base, 'problems'))) {
  const p = path.join(base, 'problems', n);
  writeFileSync(p, readFileSync(p, 'utf8').replace(/(## Вопросы для диагностики[\s\S]*?\n\|[-:| ]+\|\r?\n)/, '$1| Вставленная строка о погоде? | Никому | | |\n'));
}
const asked = (t) => t.split('\n## Вопросы для диагностики\n')[1].split('\n## ')[0].trim();
const title = src.match(/^# (.+)$/m)[1];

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
const titleInput = () => win.locator('input[aria-label="Название разбора"]');
await win.locator('nav').getByRole('button', { name: /Мои разборы/ }).click();
await win.locator('ul button', { hasText: title }).first().click();
await win.getByRole('button', { name: 'Продолжить' }).click();
await titleInput().waitFor();
await win.waitForTimeout(700);
check((await win.getByText('Карточки базы изменились').count()) > 0, 'программа сообщает, что отметки перенесены');
await win.keyboard.press('Control+s');
await win.waitForTimeout(1000);
const now = readFileSync(path.join(lib, 'analyses', NAME), 'utf8');
const n = readState(src).questions.length;
check(n > 0 && asked(now) === asked(src), `отмечены те же вопросы (${n})`);
check(!asked(now).includes('Вставленная строка'), 'чужой вопрос не отмечен');
const st = readState(now);
check(st.questions.every((k) => st.marks[`q:${k}`]), 'тексты отмеченного записаны в файл');
check(!errors.length, errors.length ? 'ошибки в консоли: ' + errors.join(' | ') : 'ошибок в консоли нет');
await app.close();
console.log(failed ? `Не пройдено: ${failed}` : 'Отметки идут за текстом вопроса');
process.exit(failed ? 1 : 0);
