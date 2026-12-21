import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EMPTY, makeDraft } from '../../src/lib/analysis/model.js';

test('makeDraft: пустой разбор — все поля по умолчанию', () => {
  assert.deepEqual(makeDraft({}), EMPTY);
});

test('makeDraft: сохранённые поля важнее значений по умолчанию', () => {
  const d = makeDraft({ title: 'Т', situation: 'С', real: false });
  assert.equal(d.title, 'Т');
  assert.equal(d.real, false);
  assert.deepEqual(d.problems, []);
});

test('makeDraft: модель одной строкой (форматы до 0.3.4) становится списком', () => {
  assert.deepEqual(makeDraft({ model: 'b2c' }).model, ['b2c']);
  assert.deepEqual(makeDraft({ model: '' }).model, []);
  assert.deepEqual(makeDraft({ model: ['b2b', 'b2c'] }).model, ['b2b', 'b2c']);
});

test('makeDraft: не меняет переданный объект и не делит списки с EMPTY и другими разборами', () => {
  const src = { model: 'b2b' };
  makeDraft(src);
  assert.equal(src.model, 'b2b');
  const a = makeDraft({});
  const b = makeDraft({});
  a.problems.push('x');
  a.intake[1] = 'ответ';
  assert.deepEqual(EMPTY.problems, []);
  assert.deepEqual(EMPTY.intake, {});
  assert.deepEqual(b.problems, []);
});

import { migrate, FORMAT_VERSION } from '../../src/lib/analysis/model.js';
import { readdirSync, readFileSync } from 'fs';
import { STATE_RE, decodeState } from '../../src/lib/analysis/serialize.js';
import { sigOf } from '../../src/lib/analysis/sig.js';

const fixtures = new URL('../fixtures/analyses/', import.meta.url);
const states = readdirSync(fixtures)
  .map((n) => [n, readFileSync(new URL(n, fixtures), 'utf8').match(STATE_RE)])
  .filter(([, m]) => m)
  .map(([n, m]) => [n, decodeState(m[1])]);

test('migrate: 0.6 пишет ту же версию формата, что 0.5 (откат безопасен)', () => {
  assert.equal(FORMAT_VERSION, 1);
  assert.equal('v' in migrate({ title: 'Т' }), false);
});

test('migrate: все тестовые разборы 0.3–0.5 проходят и остаются сохранёнными', () => {
  assert.ok(states.length >= 8);
  for (const [n, s] of states) {
    const d = makeDraft({ ...s, savedAt: '' });
    // Разборы 0.5 не должны выглядеть изменёнными после открытия (цель Ц2).
    if (s.savedSig && Array.isArray(s.model)) assert.equal(sigOf(d), s.savedSig, n);
  }
});

test('migrate: поля и версия из более новой программы не теряются', () => {
  const s = migrate({ v: 2, title: 'Т', newField: { a: 1 } });
  assert.equal(s.v, 2);
  assert.deepEqual(s.newField, { a: 1 });
  assert.deepEqual(makeDraft({ v: 2, newField: [1] }).newField, [1]);
});

test('migrate: не меняет переданный объект', () => {
  const src = { model: 'b2b' };
  assert.deepEqual(migrate(src).model, ['b2b']);
  assert.equal(src.model, 'b2b');
});
