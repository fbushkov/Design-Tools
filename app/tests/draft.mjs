// Черновик разбора не теряется (план 0.6, этап 4). С этапа 4 черновик пишется в localStorage
// из отложенной перерисовки, а при уходе с экрана и закрытии окна дописывается из текущего состояния.
// Проверка: набрать текст и без пауз уйти на другой экран; набрать ещё и сразу закрыть программу.
//
// Запуск из папки app после vite build:  xvfb-run -a node tests/draft.mjs
import { _electron as electron } from 'playwright-core';
import { mkdirSync, mkdtempSync } from 'fs';
import os from 'os';
import path from 'path';
import { app as root, baseSnapshot } from './fixtures/base.mjs';

const tmp = mkdtempSync(path.join(os.tmpdir(), 'dt-draft-'));
const lib = path.join(tmp, 'lib');
mkdirSync(path.join(lib, 'md'), { recursive: true });
mkdirSync(path.join(lib, 'analyses'), { recursive: true });
const base = baseSnapshot(path.join(tmp, 'base'));
const launch = () =>
  electron.launch({
    args: [root, '--no-sandbox'],
    env: { ...process.env, DT_BASE_DIR: base, DT_LIB_DIR: lib, DT_USER_DATA: path.join(tmp, 'user'), DT_ALLOW_SECOND: '1', DT_NO_TRASH: '1' },
  });
const field = (win) => win.locator('textarea[aria-label="Ситуация"]');
const nav = (win, name) => win.locator('nav').getByRole('button', { name }).click();
let failed = 0;
const check = (ok, text) => {
  console.log((ok ? 'ok   ' : 'FAIL ') + text);
  if (!ok) failed++;
};

let app = await launch();
let win = await app.firstWindow();
await win.waitForSelector('text=Новый разбор', { timeout: 30000 });
await nav(win, /Новый разбор/);
await field(win).click();
await win.keyboard.type('проверка черновика');
await nav(win, /Мои разборы/);
await nav(win, /Новый разбор/);
check((await field(win).inputValue()) === 'проверка черновика', 'текст на месте после немедленного ухода с экрана');
// Самый жёсткий случай: последние символы вводятся и закрытие начинается в одной задаче страницы.
// На этой машине Electron успевает пройти отложенную перерисовку и без записи при закрытии,
// так что тест проверяет итог для пользователя, а запись при закрытии — дополнительная страховка.
await win.evaluate(() => {
  const el = document.querySelector('textarea[aria-label="Ситуация"]');
  const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set;
  setter.call(el, el.value + ' и закрытия');
  el.dispatchEvent(new Event('input', { bubbles: true }));
  window.dispatchEvent(new Event('beforeunload'));
});
await app.close();

app = await launch();
win = await app.firstWindow();
await win.waitForSelector('text=Новый разбор', { timeout: 30000 });
await nav(win, /Новый разбор/);
check((await field(win).inputValue()) === 'проверка черновика и закрытия', 'текст на месте после немедленного закрытия программы');
await app.close();
console.log(failed ? `Не пройдено: ${failed}` : 'Черновик не теряется');
process.exit(failed ? 1 : 0);
