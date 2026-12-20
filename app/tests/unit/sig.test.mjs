import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeDraft } from '../../src/lib/analysis/model.js';
import { sigOf, hasContent, isDirty } from '../../src/lib/analysis/sig.js';

const f = makeDraft({ title: 'Т', situation: 'Ситуация' });

test('sigOf: служебные поля (время, файл, прежний отпечаток) не влияют', () => {
  assert.equal(sigOf({ ...f, savedAt: '12:00', file: 'a.md', savedSig: 'x' }), sigOf(f));
});

test('sigOf: пустые критерии и пустой подбор ИИ не влияют (разборы до 0.4 и 0.5 не выглядят изменёнными)', () => {
  const { goals, aiMatch, ...old } = f;
  assert.equal(sigOf({ ...f, goals: {}, aiMatch: null }), sigOf(old));
});

test('sigOf: содержимое влияет', () => {
  assert.notEqual(sigOf({ ...f, situation: 'Другая' }), sigOf(f));
  assert.notEqual(sigOf({ ...f, goals: { 'p#0': true } }), sigOf(f));
  assert.notEqual(sigOf({ ...f, aiMatch: { matches: [] } }), sigOf(f));
});

test('hasContent и isDirty', () => {
  assert.equal(hasContent(makeDraft({ situation: '   ' })), false);
  assert.equal(isDirty(makeDraft({ title: 'без описания' })), false);
  assert.equal(isDirty(f), true);
  assert.equal(isDirty({ ...f, savedSig: sigOf(f) }), false);
});
