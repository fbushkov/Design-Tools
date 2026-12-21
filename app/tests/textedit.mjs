// Правка файла разбора вне программы (план 0.6, этап 5; ADR-2, цель Ц6).
//
// Разбор сохраняется так же, как его сохраняет программа (с отпечатком текста), затем правится
// «в Obsidian». Проверяется весь путь в программе:
//   «Мои разборы» помечают файл → «Продолжить» спрашивает → «Сохранить» спрашивает ещё раз;
//   отказ ничего не трогает, согласие оставляет файл с правками копией рядом.
//
// Запуск из папки app после vite build:  xvfb-run -a node tests/textedit.mjs
import { _electron as electron } from 'playwright-core';
import { createRequire } from 'module';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync, readdirSync } from 'fs';
import os from 'os';
import path from 'path';
import { here as fixtures, app as root, baseSnapshot } from './fixtures/base.mjs';

const require = createRequire(import.meta.url);
const { saveAnalysis } = require('../electron/data.cjs');
const { checkText } = require('../electron/fingerprint.cjs');

const tmp = mkdtempSync(path.join(os.tmpdir(), 'dt-textedit-'));
const lib = path.join(tmp, 'lib');
mkdirSync(path.join(lib, 'md'), { recursive: true });
const base = baseSnapshot(path.join(tmp, 'base'));
const NAME = '2026-12-21-pravka-vne.md';
const dir = path.join(lib, 'analyses');
const file = path.join(dir, NAME);
saveAnalysis(lib, NAME, readFileSync(path.join(fixtures, 'analyses', '2026-11-20-v050-tolko-situatsia.md'), 'utf8'), false);
const edited = readFileSync(file, 'utf8').replace(/^## (.+)$/m, '## $1\n\nДописано в Obsidian.');
writeFileSync(file, edited);
const title = (edited.match(/^# (.+)$/m) || [])[1];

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
const dialog = () => win.locator('[role="dialog"]');
// Ждать, пока на экране появится текст (окна и списки показываются с анимацией).
// В выражениях \s вместо пробела: типограф программы ставит неразрывные пробелы.
const shows = async (loc, re) => {
  for (let i = 0; i < 30; i++) {
    if ((await loc.count()) && re.test(await loc.first().innerText().catch(() => ''))) return true;
    await wait(100);
  }
  return false;
};

await win.locator('nav').getByRole('button', { name: /Мои разборы/ }).click();
await wait(500);
const item = win.locator('ul button', { hasText: title }).first();
check(await shows(item, /правили\sвне\sпрограммы/), 'в списке разбор помечен «правили вне программы»');
await item.click();
await wait(300);
check(await shows(win.locator('main'), /Файл\sправили\sвне\sпрограммы:\sизменён\sраздел\s«Ситуация»/), 'у разбора показано, какие разделы правили');

// «Продолжить» → окно; «Отмена» — остаёмся в списке.
await win.getByRole('button', { name: 'Продолжить' }).click();
await wait(300);
check(await shows(dialog(), /Файл\sправили\sвне\sпрограммы/), '«Продолжить» спрашивает про правку');
await dialog().getByRole('button', { name: 'Отмена' }).click();
await wait(300);
check(!(await win.locator('input[aria-label="Название разбора"]').count()), 'после «Отмена» разбор не открыт');

// «Продолжить» → «Открыть копию программы».
await win.getByRole('button', { name: 'Продолжить' }).click();
await wait(300);
await dialog().getByRole('button', { name: 'Открыть копию программы' }).click();
await wait(400);
for (const label of ['Открыть без сохранения', 'Открыть файл']) {
  const b = win.getByRole('button', { name: label, exact: true });
  if (await b.count()) {
    await b.first().click();
    break;
  }
}
await win.waitForSelector('input[aria-label="Название разбора"]');
await wait(500);

// Меняем разбор в программе и сохраняем: сначала отказ, потом согласие.
await win.locator('input[aria-label="Название разбора"]').click();
await win.keyboard.press('End');
await win.keyboard.type(' (правка в программе)');
await wait(200);
await win.getByRole('button', { name: 'Сохранить', exact: true }).click();
await wait(400);
check(await shows(dialog(), /Файл\sправили\sвне\sпрограммы/), '«Сохранить» спрашивает, прежде чем перезаписать правленый файл');
await dialog().getByRole('button', { name: 'Отмена' }).click();
await wait(400);
check(readFileSync(file, 'utf8') === edited, 'после отказа файл с правками не тронут');
await win.getByRole('button', { name: 'Сохранить', exact: true }).click();
await wait(400);
await dialog().getByRole('button', { name: 'Сохранить, копию оставить' }).click();
await wait(800);
const copies = readdirSync(dir).filter((n) => n.includes('.правка-'));
check(copies.length === 1, `рядом появилась копия с правками: ${copies.join(', ')}`);
check(copies.length === 1 && readFileSync(path.join(dir, copies[0]), 'utf8') === edited, 'копия — файл с правками байт в байт');
const saved = readFileSync(file, 'utf8');
check(saved.includes('(правка в программе)') && checkText(saved).state === 'ok', 'разбор записан из программы, отпечаток сходится');

// В списке копия не показывается отдельным разбором, а названа у своего.
await win.locator('nav').getByRole('button', { name: /Мои разборы/ }).click();
await wait(600);
check((await win.locator('ul button', { hasText: title }).count()) === 1, 'копия не стала отдельным разбором в списке');
await win.locator('ul button', { hasText: title }).first().click();
await wait(300);
check(await shows(win.locator('main'), /Копии\sс\sручными\sправками/), 'у разбора указана копия с правками');

check(!errors.length, errors.length ? 'ошибки в консоли: ' + errors.join(' | ') : 'ошибок в консоли нет');
await app.close();
console.log(failed ? `Не пройдено: ${failed}` : 'Правка вне программы не теряется');
process.exit(failed ? 1 : 0);
