// Отпечаток текста и обнаружение правки файла вне программы (план 0.6, этап 5; ADR-2).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'module';
import { mkdtempSync, readFileSync, writeFileSync, readdirSync, existsSync } from 'fs';
import os from 'os';
import path from 'path';
import { makeDraft } from '../../src/lib/analysis/model.js';
import * as ser from '../../src/lib/analysis/serialize.js';
import { editSummary } from '../../src/lib/analysis/textcheck.js';

const require = createRequire(import.meta.url);
const fp = require('../../electron/fingerprint.cjs');
const { saveAnalysis, updateAnalysisMeta, loadBase } = require('../../electron/data.cjs');

const fixtures = new URL('../fixtures/analyses/', import.meta.url);
const fixture = (n) => readFileSync(new URL(n, fixtures), 'utf8');
const big = fixture('2026-11-20-v050-bolshoy-bank.md');

test('регулярные выражения в программе и в слое Electron совпадают', () => {
  assert.equal(fp.STATE_RE.source, ser.STATE_RE.source);
  assert.equal(fp.STATE_JSON_RE.source, ser.STATE_JSON_RE.source);
  assert.equal(fp.TEXT_RE.source, ser.TEXT_RE.source);
});

test('файл с отпечатком: текст не правили — ok; 0.5 по-прежнему находит состояние', () => {
  const out = fp.withFingerprint(big);
  assert.deepEqual(fp.checkText(out), { state: 'ok' });
  // Регулярное выражение 0.5 (оно не менялось) находит ту же скрытую копию.
  assert.equal(out.match(ser.STATE_RE)[1], big.match(ser.STATE_RE)[1]);
  // Повторная запись не плодит строки отпечатка.
  const twice = fp.withFingerprint(out);
  assert.equal(twice.match(new RegExp(fp.TEXT_RE.source, 'gm')).length, 1);
  assert.deepEqual(fp.checkText(twice), { state: 'ok' });
});

test('строка отпечатка не видна в тексте для чтения и убирается вместе с состоянием', () => {
  const out = fp.withFingerprint(big);
  const s = ser.stripState(out);
  assert.ok(!s.includes('dt-text') && !s.includes('dt-state'));
});

test('без отпечатка (файлы до 0.6, повреждённая строка) — проверять не по чему', () => {
  assert.deepEqual(fp.checkText(big), { state: 'none' });
  assert.deepEqual(fp.checkText('# Т\n\n[dt-text]: # (' + '0'.repeat(64) + ' @@)\n'), { state: 'none' });
});

test('не считается правкой: строки Windows, пробелы в конце строк, шапка файла', () => {
  const out = fp.withFingerprint(big);
  assert.equal(fp.checkText(out.replace(/\n/g, '\r\n')).state, 'ok');
  assert.equal(fp.checkText(out.replace(/\n## /g, '   \n## ') + '\n\n\n').state, 'ok');
  const header = out.replace(/^outcome:.*$/m, 'outcome: "Выбрали путь Б"');
  assert.notEqual(header, out);
  assert.equal(fp.checkText(header).state, 'ok');
});

test('правка текста: называются изменённые, добавленные и удалённые разделы', () => {
  const out = fp.withFingerprint(big);
  const names = fp.sectionsOf(fp.bodyOf(out)).map(([n]) => n);
  assert.ok(names.length > 3);
  const edited = out.replace(/^# (.+)$/m, '# $1 (правка)').replace(/- \[ \] /, '- [x] ') + '';
  const r = fp.checkText(edited);
  assert.equal(r.state, 'changed');
  assert.ok(r.changed.includes('Заголовок'));
  assert.ok(r.changed.length >= 2, r.changed.join(', '));
  const added = out.replace(/\n(\[dt-text\])/, '\n## Итоги встречи\n\nДописал агент.\n\n$1');
  assert.deepEqual(fp.checkText(added).added, ['Итоги встречи']);
  const second = names[1];
  const removed = out.replace(new RegExp(`\\n## ${second.replace(/[()]/g, '\\$&')}\\n[\\s\\S]*?(?=\\n## )`), '');
  assert.deepEqual(fp.checkText(removed).removed, [second]);
  assert.match(editSummary(fp.checkText(added)), /добавлен раздел «Итоги встречи»/);
});

test('сохранение: поверх правленого файла — только с подтверждением, файл с правками остаётся копией', () => {
  const lib = mkdtempSync(path.join(os.tmpdir(), 'dt-fp-'));
  const name = '2026-12-21-test.md';
  const first = saveAnalysis(lib, name, big, false);
  assert.ok(first.ok);
  const file = path.join(lib, 'analyses', name);
  // Итог в шапке меняют «Мои разборы» — это не правка текста.
  assert.ok(updateAnalysisMeta(lib, name, { outcome: 'итог' }).ok);
  assert.ok(saveAnalysis(lib, name, big, true).ok, 'смена итога не мешает сохранению');
  // Правка текста вне программы.
  const edited = readFileSync(file, 'utf8').replace(/^# (.+)$/m, '# $1 — правка в Obsidian');
  writeFileSync(file, edited);
  const conflict = saveAnalysis(lib, name, big, true);
  assert.equal(conflict.ok, false);
  assert.equal(conflict.conflict, true);
  assert.deepEqual(conflict.changed, ['Заголовок']);
  assert.equal(readFileSync(file, 'utf8'), edited, 'файл не тронут');
  const forced = saveAnalysis(lib, name, big, true, { force: true });
  assert.ok(forced.ok);
  assert.match(forced.copy, /^2026-12-21-test\.правка-\d{4}-\d{2}-\d{2}\.md$/);
  assert.equal(readFileSync(path.join(lib, 'analyses', forced.copy), 'utf8'), edited, 'копия — байт в байт файл с правками');
  assert.equal(fp.checkText(readFileSync(file, 'utf8')).state, 'ok');
  assert.match(readFileSync(file, 'utf8'), /^outcome: "итог"$/m, 'итог из шапки сохранился');
  // Вторая копия в тот же день получает номер.
  writeFileSync(file, readFileSync(file, 'utf8').replace(/^# (.+)$/m, '# ещё правка'));
  const again = saveAnalysis(lib, name, big, true, { force: true });
  assert.match(again.copy, /\.правка-\d{4}-\d{2}-\d{2}-2\.md$/);
  // Список разборов: копии не показываются отдельно, а перечислены у своего разбора.
  writeFileSync(file, readFileSync(file, 'utf8').replace(/^# (.+)$/m, '# и снова'));
  const base = loadBase(path.resolve('..'), lib);
  const own = base.analyses.filter((a) => a.file.startsWith('2026-12-21-test'));
  assert.equal(own.length, 1);
  assert.deepEqual(own[0].copies, [forced.copy, again.copy]);
  assert.equal(own[0].textCheck.state, 'changed');
  assert.equal(readdirSync(path.join(lib, 'analyses')).length, 3);
  assert.ok(existsSync(file));
});

test('копия с правками: имя по правилам, без затирания существующих', () => {
  const day = new Date('2026-12-21T10:00:00Z');
  const taken = new Set(['a.правка-2026-12-21.md', 'a.правка-2026-12-21-2.md']);
  assert.equal(fp.copyName('a.md', (n) => taken.has(n), day), 'a.правка-2026-12-21-3.md');
  assert.ok(fp.COPY_RE.test('a.правка-2026-12-21-3.md'));
  assert.ok(!fp.COPY_RE.test('2026-12-21-правка-сайта.md'));
});

test('новый разбор из программы сразу получает отпечаток', () => {
  const md = ser.toMarkdown(makeDraft({ title: 'Т', situation: 'с' }), { selected: [], questions: [], approach: null, intakeQs: [] });
  const lib = mkdtempSync(path.join(os.tmpdir(), 'dt-fp2-'));
  const r = saveAnalysis(lib, 'n.md', md, false);
  assert.equal(fp.checkText(readFileSync(r.file, 'utf8')).state, 'ok');
});
