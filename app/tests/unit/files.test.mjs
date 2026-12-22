// Надёжная запись файлов и местная дата (аудит 0.6, № 5 и № 6).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'module';
import { mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'fs';
import fs from 'fs';
import os from 'os';
import path from 'path';

const require = createRequire(import.meta.url);
const { writeFileSafe, localDay } = require('../../electron/files.cjs');
const { saveAnalysis } = require('../../electron/data.cjs');
const tmp = () => mkdtempSync(path.join(os.tmpdir(), 'dt-files-'));

test('запись создаёт и заменяет файл, временных файлов не остаётся', () => {
  const d = tmp();
  const f = path.join(d, 'a.md');
  writeFileSafe(f, 'один');
  writeFileSafe(f, 'два');
  assert.equal(readFileSync(f, 'utf8'), 'два');
  assert.deepEqual(readdirSync(d), ['a.md']);
});

test('сбой посреди записи: прежний разбор остаётся целым', () => {
  const d = tmp();
  saveAnalysis(d, 'a.md', '# Прежний\n', false);
  const file = path.join(d, 'analyses', 'a.md');
  const before = readFileSync(file, 'utf8');
  const real = fs.writeFileSync;
  // Диск заполнился: часть текста записана, дальше ошибка.
  fs.writeFileSync = (to, text, ...rest) => {
    real(to, String(text).slice(0, 5), ...rest);
    throw Object.assign(new Error('нет места'), { code: 'ENOSPC' });
  };
  let r;
  try {
    r = saveAnalysis(d, 'a.md', '# Новый текст разбора\n', true);
  } finally {
    fs.writeFileSync = real;
  }
  assert.equal(r.ok, false);
  assert.equal(readFileSync(file, 'utf8'), before);
  assert.deepEqual(readdirSync(path.join(d, 'analyses')), ['a.md']);
});

test('файл занят для замены — запись идёт прямо в него', () => {
  const f = path.join(tmp(), 'a.md');
  writeFileSync(f, 'старое');
  const real = fs.renameSync;
  fs.renameSync = () => {
    throw Object.assign(new Error('занят'), { code: 'EPERM' });
  };
  try {
    writeFileSafe(f, 'новое');
  } finally {
    fs.renameSync = real;
  }
  assert.equal(readFileSync(f, 'utf8'), 'новое');
  assert.deepEqual(readdirSync(path.dirname(f)), ['a.md']);
});

test('дата — по часам компьютера, а не по Гринвичу', () => {
  const tz = process.env.TZ;
  process.env.TZ = 'Europe/Moscow';
  try {
    assert.equal(localDay(new Date('2026-12-22T01:30:00+03:00')), '2026-12-22');
  } finally {
    if (tz === undefined) delete process.env.TZ;
    else process.env.TZ = tz;
  }
});
