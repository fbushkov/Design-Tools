// Замер скорости ввода на экране разбора (план 0.6, шаг 0.4 — исходные цифры, и этап 4 — проверка цели).
//
// Для двух тестовых разборов (маленького и большого) печатает по 40 символов в поле
// «Ситуация» и в название разбора и меряет на каждый символ время от нажатия клавиши
// до конца обработки: событие, перерисовка React и пересчёт вёрстки (без отрисовки на экран).
// Отдельно меряет фиксацию правки пункта регламента (выход из поля).
//
// Запуск из папки app после vite build:  xvfb-run -a node tests/perf.mjs
// Цифры зависят от машины: сравнивать имеет смысл только прогоны на одной машине.
// Цель плана: медиана ≤ 8 мс на символ на большом разборе.
import { _electron as electron } from 'playwright-core';
import { cpSync, mkdirSync, mkdtempSync, readFileSync } from 'fs';
import os from 'os';
import path from 'path';
import { here as fixtures, app as root, baseSnapshot } from './fixtures/base.mjs';

const CASES = ['2026-11-20-v050-tolko-situatsia.md', '2026-11-20-v040-logistika-silos.md', '2026-11-20-v050-bolshoy-bank.md'];
const N = 40;
const tmp = mkdtempSync(path.join(os.tmpdir(), 'dt-perf-'));
const lib = path.join(tmp, 'lib');
mkdirSync(path.join(lib, 'md'), { recursive: true });
cpSync(path.join(fixtures, 'analyses'), path.join(lib, 'analyses'), { recursive: true });
const base = baseSnapshot(path.join(tmp, 'base'));

const app = await electron.launch({
  args: [root, '--no-sandbox'],
  env: { ...process.env, DT_BASE_DIR: base, DT_LIB_DIR: lib, DT_USER_DATA: path.join(tmp, 'user'), DT_ALLOW_SECOND: '1', DT_NO_TRASH: '1' },
});
const win = await app.firstWindow();
await win.setViewportSize({ width: 1440, height: 900 });
await win.waitForSelector('text=Новый разбор', { timeout: 30000 });
const wait = (ms) => win.waitForTimeout(ms);

// Время на символ: от keydown (перехват) до задачи, поставленной из этого keydown через MessageChannel.
// Она выполняется после обработки события и микрозадач, где React фиксирует изменения;
// чтение offsetHeight добавляет пересчёт вёрстки.
await win.evaluate(() => {
  window.__perf = [];
  const ch = new MessageChannel();
  let t0 = 0;
  ch.port1.onmessage = () => {
    void document.body.offsetHeight;
    window.__perf.push(performance.now() - t0);
  };
  window.addEventListener('keydown', () => {
    t0 = performance.now();
    ch.port2.postMessage(0);
  }, true);
});
const stats = (a) => {
  const s = [...a].sort((x, y) => x - y);
  const q = (p) => s[Math.min(s.length - 1, Math.floor(p * s.length))];
  return { n: s.length, med: q(0.5), p90: q(0.9), max: s[s.length - 1] };
};
const fmt = ({ n, med, p90, max }) => `медиана ${med.toFixed(1)} мс · 90% ${p90.toFixed(1)} · макс ${max.toFixed(1)} (n=${n})`;

async function typeInto(selector) {
  const el = win.locator(selector).first();
  await el.click();
  await win.keyboard.press('End');
  await wait(150);
  await win.evaluate(() => (window.__perf = []));
  for (let i = 0; i < N; i++) {
    // Латинская буква: для неё Playwright посылает настоящее нажатие клавиши (keydown), для кириллицы — только вставку текста.
    await win.keyboard.press('a');
    await wait(25);
  }
  await wait(200);
  return stats(await win.evaluate(() => window.__perf));
}

// Нижняя граница метода: нажатие клавиши, на которое программа ничего не делает.
async function floor() {
  await win.evaluate(() => document.activeElement && document.activeElement.blur());
  await win.evaluate(() => (window.__perf = []));
  for (let i = 0; i < N; i++) {
    await win.keyboard.press('Shift');
    await wait(25);
  }
  await wait(200);
  return stats(await win.evaluate(() => window.__perf));
}

const titleOf = (t) => (t.match(/^# (.+)$/m) || [])[1];
const lines = ['Нижняя граница замера (клавиша без действия):  ' + fmt(await floor())];
for (const name of CASES) {
  const text = readFileSync(path.join(lib, 'analyses', name), 'utf8');
  await win.locator('nav').getByRole('button', { name: /Мои разборы/ }).click();
  await wait(500);
  await win.locator('ul button', { hasText: titleOf(text) }).first().click();
  await wait(300);
  await win.getByRole('button', { name: 'Продолжить' }).click();
  await wait(400);
  for (const label of ['Открыть без сохранения', 'Открыть файл']) {
    const b = win.getByRole('button', { name: label, exact: true });
    if (await b.count()) { await b.first().click(); break; }
  }
  await win.waitForSelector('input[aria-label="Название разбора"]');
  await wait(800);
  lines.push(`\n${name}  (${Math.round(Buffer.byteLength(text) / 1024)} КБ)`);
  await win.locator('button[title="Ситуация"]').click();
  await wait(500);
  lines.push('  Ситуация:  ' + fmt(await typeInto('textarea[aria-label="Ситуация"]')));
  lines.push('  Название:  ' + fmt(await typeInto('input[aria-label="Название разбора"]')));
  const plan = win.locator('button[title="Регламент"]');
  if (!(await plan.isDisabled())) {
    await plan.click();
    await wait(800);
    lines.push('  Название при открытом регламенте:  ' + fmt(await typeInto('input[aria-label="Название разбора"]')));
    // Фиксация правки пункта: двойной щелчок, символ, выход из поля.
    const firstItem = win.locator('li.group').first().locator('div.flex-1 > div').first();
    if (await firstItem.count()) {
      const t = [];
      for (let i = 0; i < 5; i++) {
        await firstItem.dblclick();
        await win.waitForSelector('textarea[aria-label="Текст пункта"]');
        await win.keyboard.press('End');
        await win.keyboard.press('a');
        const ms = await win.evaluate(async () => {
          const el = document.querySelector('textarea[aria-label="Текст пункта"]');
          const t0 = performance.now();
          el.blur();
          await new Promise((r) => { const c = new MessageChannel(); c.port1.onmessage = r; c.port2.postMessage(0); });
          void document.body.offsetHeight;
          return performance.now() - t0;
        });
        t.push(ms);
        await wait(200);
      }
      lines.push('  Фиксация правки пункта регламента:  ' + fmt(stats(t)));
    }
  }
}
await app.close();
console.log(lines.join('\n'));
