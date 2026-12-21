// База, выкачанная в Windows с переводами строк CRLF (core.autocrlf), читается так же, как с LF.
// Раньше из регламента пропадали критерии успеха: разбор карточек ищет разделы и пункты по \n.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'module';
import { mkdtempSync, readFileSync, readdirSync, statSync, writeFileSync } from 'fs';
import os from 'os';
import path from 'path';
import { baseSnapshot } from '../fixtures/base.mjs';
import { diagQuestions, intakeQuestions } from '../../src/lib/analysis/derive.js';
import { base } from './helpers.mjs';

const require = createRequire(import.meta.url);
const { loadBase } = require('../../electron/data.cjs');
const walk = (d) => readdirSync(d).flatMap((n) => (statSync(path.join(d, n)).isDirectory() ? walk(path.join(d, n)) : [path.join(d, n)]));

test('база с CRLF читается так же, как с LF', () => {
  const dir = baseSnapshot(path.join(mkdtempSync(path.join(os.tmpdir(), 'dt-crlf-')), 'base'));
  for (const f of walk(dir)) writeFileSync(f, readFileSync(f, 'utf8').replace(/\r?\n/g, '\r\n'));
  const crlf = loadBase(dir, null);
  const lf = base();
  for (const k of ['problems', 'approaches', 'sources']) {
    assert.equal(crlf[k].length, lf[k].length, k);
    const byId = new Map(lf[k].map((c) => [c.id, c]));
    for (const c of crlf[k]) {
      assert.deepEqual(c.data, byId.get(c.id).data, `${k}/${c.id}: поля`);
      assert.equal(c.body, byId.get(c.id).body, `${k}/${c.id}: текст`);
    }
  }
  for (const k of ['taxonomy', 'intake', 'contextRu']) assert.equal(crlf[k], lf[k], k);
  assert.deepEqual(diagQuestions(crlf.problems), diagQuestions(lf.problems));
  assert.deepEqual(intakeQuestions(crlf.intake, true), intakeQuestions(lf.intake, true));
});
