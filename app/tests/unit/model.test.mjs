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
