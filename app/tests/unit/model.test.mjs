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

test('makeDraft: не меняет переданный объект и не делит EMPTY', () => {
  const src = { model: 'b2b' };
  makeDraft(src);
  assert.equal(src.model, 'b2b');
  const d = makeDraft({});
  d.problems.push('x');
  // Известное поведение 0.5.0: makeDraft делает неглубокую копию, вложенные списки общие с EMPTY.
  // Тест фиксирует это, чтобы исправление в этапе 2 было осознанным.
  assert.deepEqual(EMPTY.problems, ['x']);
  EMPTY.problems.length = 0;
});
