// Тест-фиксатор («золотой мастер») для переустройства экрана разбора (план 0.6, этап 0).
//
// Фиксирует, что программа делает сейчас, а не что она должна делать. Для каждого
// тестового разбора из tests/fixtures/analyses:
//   1) «Мои разборы» → «Продолжить»: открылся ли он как сохранённый;
//   2) текст каждого шага и сводки справа;
//   3) копия для клиента (кнопка «Скопировать разбор»);
//   4) Ctrl+S → файл, который программа записала поверх.
// Всё сравнивается с эталоном в tests/fixtures/expected. Любое расхождение — ошибка.
// Если изменение задумано, эталон пересобирается (UPDATE=1) и причина пишется в коммит.
//
// Запуск из папки app после vite build:
//   xvfb-run -a node tests/golden.mjs            — сравнить с эталоном
//   UPDATE=1 xvfb-run -a node tests/golden.mjs   — записать эталон заново
// Нужна история git с меткой из tests/fixtures/base.mjs. Библиотека не нужна: тест собирает свою.
import { _electron as electron } from 'playwright-core';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync, existsSync } from 'fs';
import os from 'os';
import path from 'path';
import { here as fixtures, app as root, baseSnapshot } from './fixtures/base.mjs';

const UPDATE = !!process.env.UPDATE;
const expectedDir = path.join(fixtures, 'expected');
const tmp = mkdtempSync(path.join(os.tmpdir(), 'dt-golden-'));
const lib = path.join(tmp, 'lib');
mkdirSync(path.join(lib, 'md'), { recursive: true });
cpSync(path.join(fixtures, 'analyses'), path.join(lib, 'analyses'), { recursive: true });
const base = baseSnapshot(path.join(tmp, 'base'));

const app = await electron.launch({
  args: [root, '--no-sandbox'],
  env: { ...process.env, DT_BASE_DIR: base, DT_LIB_DIR: lib, DT_USER_DATA: path.join(tmp, 'user'), DT_ALLOW_SECOND: '1', DT_NO_TRASH: '1' },
});
const win = await app.firstWindow();
const errors = [];
win.on('pageerror', (e) => errors.push(String(e)));
win.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
win.on('dialog', (d) => {
  errors.push('системное окно: ' + d.message());
  d.accept();
});
await win.setViewportSize({ width: 1440, height: 900 });
await win.waitForSelector('text=Новый разбор', { timeout: 30000 });
const wait = (ms) => win.waitForTimeout(ms);
// Неразрывные пробелы и пробелы в концах строк не меняют смысла, а зависят от вёрстки.
const norm = (s) => s.replace(/\u00a0/g, ' ').replace(/[ \t]+\n/g, '\n').trim() + '\n';
// Время сохранения (savedAt) зависит от часов, поэтому в скрытой копии состояния оно заменяется меткой.
const maskTime = (text) => text.replace(/<!-- dt-state:([A-Za-z0-9+/=]+) -->/, (m, b64) => {
  const s = JSON.parse(Buffer.from(b64, 'base64').toString('utf8'));
  if ('savedAt' in s) s.savedAt = 'ЧЧ:ММ';
  return '<!-- dt-state (расшифровано, время скрыто):\n' + JSON.stringify(s, null, 2) + '\n-->';
});
const titleOf = (text) => (text.match(/^# (.+)$/m) || [])[1];

const results = [];
const files = readdirSync(path.join(lib, 'analyses')).filter((n) => n.endsWith('.md')).sort();
for (const name of files) {
  const original = readFileSync(path.join(lib, 'analyses', name), 'utf8');
  const r = { name, out: {} };
  await win.locator('nav').getByRole('button', { name: /Мои разборы/ }).click();
  await wait(500);
  await win.locator('ul button', { hasText: titleOf(original) }).first().click();
  await wait(300);
  const cont = win.getByRole('button', { name: 'Продолжить' });
  if (await cont.isDisabled()) {
    // Разбор без скрытой копии состояния (записан не программой): продолжить нельзя.
    r.out['open.txt'] = 'Продолжить: недоступно\n';
    results.push(r);
    continue;
  }
  await cont.click();
  await wait(400);
  for (const label of ['Открыть без сохранения', 'Открыть файл']) {
    const b = win.getByRole('button', { name: label, exact: true });
    if (await b.count()) {
      await b.first().click();
      break;
    }
  }
  await win.waitForSelector('input[aria-label="Название разбора"]');
  await wait(700);
  const head = norm(await win.locator('div.px-8.pt-6').innerText());
  r.out['open.txt'] = `Продолжить: доступно\nСтатус: ${/Есть несохранённые изменения|ещё не сохранён/.test(head) ? 'изменён' : 'сохранён'}\nНазвание: ${await win.inputValue('input[aria-label="Название разбора"]')}\n`;
  // Текст каждого доступного шага и сводки справа.
  for (const [key, label] of [['1-situation', 'Ситуация'], ['2-problems', 'Проблемы и вопросы'], ['3-recs', 'Рекомендации'], ['4-plan', 'Регламент']]) {
    const b = win.locator(`button[title="${label}"]`);
    if (await b.isDisabled()) {
      r.out[`step-${key}.txt`] = 'шаг недоступен\n';
      continue;
    }
    await b.click();
    await wait(600);
    r.out[`step-${key}.txt`] = norm(await win.locator('div.overflow-auto.min-h-0 > div.space-y-4').first().innerText());
  }
  if (await win.locator('aside').count()) r.out['summary.txt'] = norm(await win.locator('aside').first().innerText());
  // Копия для клиента.
  await win.getByRole('button', { name: 'Скопировать разбор' }).click();
  await wait(300);
  r.out['client.md'] = await app.evaluate(({ clipboard }) => clipboard.readText());
  // Сохранение поверх: кнопка в шапке (Ctrl+S в тесте не всегда доходит до окна).
  await win.locator('header button, button', { hasText: /^(Сохранить|Сохранено)$/ }).first().click();
  await win.waitForSelector('text=Разбор сохранён', { timeout: 10000 }).catch(async (e) => {
    await win.screenshot({ path: path.join(root, 'tests', 'screens', 'golden-fail.png') });
    throw e;
  });
  await wait(400);
  const saved = readFileSync(path.join(lib, 'analyses', name), 'utf8');
  r.out['saved.md'] = maskTime(saved);
  r.out['saved-same-as-original.txt'] = (maskTime(saved) === maskTime(original) ? 'да' : 'нет') + '\n';
  results.push(r);
}
await app.close();

// Сравнение с эталоном.
let bad = 0;
for (const r of results) {
  const dir = path.join(expectedDir, r.name.replace(/\.md$/, ''));
  if (UPDATE) {
    rmSync(dir, { recursive: true, force: true });
    mkdirSync(dir, { recursive: true });
    for (const [k, v] of Object.entries(r.out)) writeFileSync(path.join(dir, k), v);
    console.log('эталон записан ', r.name, `(${Object.keys(r.out).length} файлов)`);
    continue;
  }
  const want = existsSync(dir) ? readdirSync(dir) : [];
  const keys = [...new Set([...want, ...Object.keys(r.out)])].sort();
  for (const k of keys) {
    const exp = want.includes(k) ? readFileSync(path.join(dir, k), 'utf8') : null;
    const got = r.out[k] ?? null;
    if (exp === got) continue;
    bad++;
    if (exp === null || got === null) {
      console.log(`FAIL ${r.name} / ${k}: ${exp === null ? 'нет в эталоне' : 'не получено'}`);
      continue;
    }
    const a = exp.split('\n');
    const b = got.split('\n');
    let i = 0;
    while (i < a.length && a[i] === b[i]) i++;
    console.log(`FAIL ${r.name} / ${k}: первое расхождение в строке ${i + 1}\n  было:  ${(a[i] ?? '(конец)').slice(0, 160)}\n  стало: ${(b[i] ?? '(конец)').slice(0, 160)}`);
  }
  if (!keys.some((k) => (want.includes(k) ? readFileSync(path.join(dir, k), 'utf8') : null) !== (r.out[k] ?? null))) console.log('ok  ', r.name);
}
rmSync(tmp, { recursive: true, force: true });
console.log(errors.length ? 'ОШИБКИ В КОНСОЛИ:\n' + errors.join('\n') : 'Ошибок в консоли нет');
if (!UPDATE) console.log(bad ? `Расхождений с эталоном: ${bad}` : `Все ${results.length} разборов совпали с эталоном`);
process.exit(bad || errors.length ? 1 : 0);
