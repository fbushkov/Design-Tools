// Откат на 0.5 (план 0.6, цель Ц3): файлы и черновики, записанные новой версией,
// открываются кодом выпуска v0.5.0 без потерь и без ложного «есть несохранённые правки».
//
// Код 0.5 берётся из метки выпуска (экран Analysis.jsx и electron/data.cjs) и собирается esbuild,
// как в tests/fixtures/make.mjs. Файлы новой версии — тестовые разборы tests/fixtures/analyses,
// записанные нынешним saveAnalysis. Текст разбора (toMarkdown) новая версия пишет тот же, что 0.5:
// это проверяет test:golden. От 0.5 файл отличается только строкой отпечатка, её и проверяем.
//
// Запуск из папки app:  node tests/rollback.mjs
import { build } from 'esbuild';
import { execFileSync } from 'child_process';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync, rmSync } from 'fs';
import { createRequire } from 'module';
import assert from 'assert/strict';
import os from 'os';
import path from 'path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { here as fixtures, app, repo, baseSnapshot } from './fixtures/base.mjs';
import { readState, TEXT_RE } from '../src/lib/analysis/serialize.js';
import { makeDraft } from '../src/lib/analysis/model.js';
import { sigOf } from '../src/lib/analysis/sig.js';
import { saveCurrentDraft } from '../src/lib/analysis/drafts.js';

const TAG = 'v0.5.0';
const require = createRequire(import.meta.url);
const fp = require('../electron/fingerprint.cjs');
const data06 = require('../electron/data.cjs');
const tmp = mkdtempSync(path.join(os.tmpdir(), 'dt-rollback-'));

// Код 0.5: файлы метки выкладываются во временную папку, индекс репозитория не трогается.
const old = path.join(tmp, 'v05');
mkdirSync(old, { recursive: true });
execFileSync('git', [`--work-tree=${old}`, 'restore', `--source=${TAG}`, '--worktree', '--', 'app/src', 'app/electron/data.cjs'], {
  cwd: repo,
  env: { ...process.env, GIT_INDEX_FILE: path.join(tmp, '.index') },
});
writeFileSync(
  path.join(old, 'entry.mjs'),
  [
    "export { STATE_RE, decodeState, makeDraft, sigOf, isDirty, readDraft } from './app/src/components/Analysis.jsx';",
    "export { loadBase, saveAnalysis, updateAnalysisMeta } from './app/electron/data.cjs';",
    '',
  ].join('\n')
);
await build({
  entryPoints: [path.join(old, 'entry.mjs')],
  bundle: true,
  platform: 'node',
  format: 'esm',
  outfile: path.join(old, 'out.mjs'),
  jsx: 'automatic',
  loader: { '.jsx': 'jsx', '.css': 'empty' },
  nodePaths: [path.join(app, 'node_modules')],
  define: { 'process.env.NODE_ENV': '"production"' },
  logLevel: 'error',
  banner: { js: "import { createRequire as __cr } from 'module'; const require = __cr(import.meta.url);" },
});
const v05 = await import(path.join(old, 'out.mjs'));

// localStorage для readDraft из 0.5 и черновиков новой версии.
const store = () => {
  const m = new Map();
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k),
    key: (i) => [...m.keys()][i] ?? null,
    get length() {
      return m.size;
    },
  };
};

// Что 0.5 показывает в «Моих разборах» (Analyses.jsx:114 в v0.5.0): тело без скрытой копии,
// без заголовка и без итога, через react-markdown с remark-gfm.
const shown05 = (body) =>
  renderToStaticMarkup(
    createElement(ReactMarkdown, { remarkPlugins: [remarkGfm] }, body.replace(v05.STATE_RE, '').replace(/^# .+\n/m, '').replace(/\n## Итог\n[\s\S]*?(?=\n## |$)/, '\n'))
  );

const base = baseSnapshot(path.join(tmp, 'base'));
const lib06 = path.join(tmp, 'lib06');
const libPlain = path.join(tmp, 'libPlain');
for (const d of [lib06, libPlain]) mkdirSync(path.join(d, 'analyses'), { recursive: true });

const names = readdirSync(path.join(fixtures, 'analyses')).filter((n) => n.endsWith('.md')).map((n) => n.replace(/\.md$/, '')).sort();
const saved = {};
for (const n of names) {
  const raw = readFileSync(path.join(fixtures, 'analyses', n + '.md'), 'utf8');
  writeFileSync(path.join(libPlain, 'analyses', n + '.md'), raw);
  const r = data06.saveAnalysis(lib06, n + '.md', raw, true);
  assert.ok(r.ok, `${n}: новая версия не записала файл: ${r.error}`);
  saved[n] = readFileSync(path.join(lib06, 'analyses', n + '.md'), 'utf8');
  assert.match(saved[n], TEXT_RE, `${n}: в файле новой версии нет отпечатка текста`);
  // Кроме строки отпечатка (и пустой строки перед ней) файл тот же.
  const lines = (s) => s.split('\n').filter((l) => l.trim());
  assert.deepEqual(lines(saved[n].replace(TEXT_RE, '')), lines(raw), `${n}: новая версия изменила текст`);
}

const fails = [];
const check = (name, fn) => {
  try {
    fn();
  } catch (e) {
    fails.push(`${name}: ${e.message.split('\n')[0]}`);
  }
};

const list06 = v05.loadBase(base, lib06);
const listPlain = v05.loadBase(base, libPlain);
assert.ok(list06.ok, 'код 0.5 не открыл базу');
check('список разборов', () => assert.deepEqual(list06.analyses.map((a) => a.file).sort(), names.map((n) => n + '.md')));

for (const n of names) {
  const file = n + '.md';
  const a = list06.analyses.find((x) => x.file === file);
  const p = listPlain.analyses.find((x) => x.file === file);
  if (!a) continue;
  // Шапка файла читается так же, как без отпечатка.
  check(`${n}: шапка`, () => assert.deepEqual(a.data, p.data));
  // Скрытая копия состояния — та же, что читает новая версия.
  const m = a.body.match(v05.STATE_RE);
  const st = m ? v05.decodeState(m[1]) : null;
  check(`${n}: состояние`, () => assert.deepEqual(st, readState(saved[n])));
  // Отпечаток не виден: страница разбора в 0.5 та же, что у файла без него.
  check(`${n}: вид в 0.5`, () => {
    const html = shown05(a.body);
    assert.equal(html, shown05(p.body));
    assert.ok(!html.includes('dt-text'), 'строка отпечатка видна');
  });
  if (!st) continue;
  // «Продолжить» в 0.5 и в новой версии дают черновик с той же подписью.
  const x = { ...st, file, outcome: a.data.outcome || '', real: a.data.real !== false, savedAt: '' };
  const d05 = v05.makeDraft(x);
  const d06 = makeDraft(x);
  check(`${n}: подпись`, () => assert.equal(v05.sigOf(d05), sigOf(d06)));
  // Черновик новой версии в ключе 0.5 (зеркало): после отката 0.5 видит его чистым, а правку — правкой.
  d06.savedSig = sigOf(d06);
  // Поле marks (ADR-6) 0.5 не знает: в зеркале его нет, иначе черновик выглядел бы изменённым.
  d06.marks = { 'q:x#0': 'текст вопроса' };
  const s = store();
  saveCurrentDraft(d06, s, { mirror: true });
  globalThis.localStorage = s;
  check(`${n}: чистый черновик`, () => {
    const r = v05.readDraft();
    assert.equal(r.file, file);
    assert.equal(v05.isDirty(r), false);
    for (const k of Object.keys(r)) assert.deepEqual(r[k], d06[k], `поле ${k}`);
  });
  saveCurrentDraft({ ...d06, situation: (d06.situation || '') + ' Правка после сохранения.' }, s, { mirror: true });
  check(`${n}: черновик с правкой`, () => assert.equal(v05.isDirty(v05.readDraft()), true));
}

// Пометка «внедрено» в 0.5 меняет только шапку: новая версия не примет её за ручную правку.
const n0 = names.find((n) => n.includes('v050-ii')) || names[0];
check('файл перед пометкой', () => assert.equal(fp.checkText(saved[n0]).state, 'ok'));
const r1 = v05.updateAnalysisMeta(lib06, n0 + '.md', { outcome: 'Внедрили пилот, замер через месяц.' });
check('пометка из 0.5', () => {
  assert.ok(r1.ok, r1.error);
  assert.equal(fp.checkText(readFileSync(path.join(lib06, 'analyses', n0 + '.md'), 'utf8')).state, 'ok');
});
// Сохранение из 0.5 пишет файл без отпечатка: новая версия открывает его без предупреждения.
const r2 = v05.saveAnalysis(lib06, n0 + '.md', saved[n0].replace(TEXT_RE, '').replace('## Ситуация\n', '## Ситуация\n\nДописано в 0.5.\n'), true);
check('сохранение из 0.5', () => {
  assert.ok(r2.ok, r2.error);
  assert.equal(fp.checkText(readFileSync(path.join(lib06, 'analyses', n0 + '.md'), 'utf8')).state, 'none');
});

rmSync(tmp, { recursive: true, force: true });
if (fails.length) {
  console.log('Откат на 0.5 — расхождения:\n  ' + fails.join('\n  '));
  process.exit(1);
}
console.log(`Откат на 0.5: ${names.length} разборов открываются кодом ${TAG} без потерь`);
