import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeDraft } from '../../src/lib/analysis/model.js';
import { reducer, switchPlan, planSwitchKind, needsPlanSwitch } from '../../src/lib/analysis/reducer.js';

const plan = (approach, extra = {}) => ({ approach, source: 'base', summary: '', steps: [{ id: 's', title: 'Ш', items: [{ id: 'i', text: 'п', done: false }], note: '' }], ...extra });
const touched = (approach) => plan(approach, { edited: true });

test('field и toggle не меняют исходный разбор', () => {
  const s = makeDraft({ problems: ['a'] });
  const frozen = JSON.stringify(s);
  assert.equal(reducer(s, { type: 'field', k: 'title', v: 'Т' }).title, 'Т');
  assert.deepEqual(reducer(s, { type: 'toggle', k: 'problems', v: 'b' }).problems, ['a', 'b']);
  assert.deepEqual(reducer(s, { type: 'toggle', k: 'problems', v: 'a' }).problems, []);
  assert.equal(JSON.stringify(s), frozen);
});

test('plan: правка применяется к текущему регламенту и помечает его изменённым', () => {
  const s = makeDraft({ approach: 'x', plan: plan('x') });
  const n = reducer(s, { type: 'plan', fn: (p) => ({ ...p, summary: 'итог' }) });
  assert.equal(n.plan.summary, 'итог');
  assert.equal(n.plan.edited, true);
  // Две правки подряд не теряют друг друга: каждая видит результат предыдущей.
  const two = [(p) => ({ ...p, a: 1 }), (p) => ({ ...p, b: 2 })].reduce((st, fn) => reducer(st, { type: 'plan', fn }), s);
  assert.equal(two.plan.a, 1);
  assert.equal(two.plan.b, 2);
});

test('saved: имя файла и отпечаток, остальное не трогается', () => {
  const s = makeDraft({ title: 'Т' });
  const n = reducer(s, { type: 'saved', file: 'f.md', savedSig: 'sig', savedAt: '12:00' });
  assert.deepEqual([n.file, n.savedSig, n.savedAt, n.title], ['f.md', 'sig', '12:00', 'Т']);
});

test('reset и неизвестное действие', () => {
  const fresh = makeDraft({});
  assert.equal(reducer(makeDraft({ title: 'Т' }), { type: 'reset', state: fresh }), fresh);
  assert.throws(() => reducer(fresh, { type: 'нет-такого' }), /Неизвестное действие/);
});

test('needsPlanSwitch: только если выбран подход и регламент не по нему', () => {
  assert.equal(needsPlanSwitch(makeDraft({}), ''), false);
  assert.equal(needsPlanSwitch(makeDraft({}), 'x'), true);
  assert.equal(needsPlanSwitch(makeDraft({ plan: plan('x') }), 'x'), false);
  assert.equal(needsPlanSwitch(makeDraft({ plan: plan('x') }), 'y'), true);
});

test('смена подхода: нетронутый регламент заменяется свежим и не откладывается', () => {
  const s = makeDraft({ plan: plan('x') });
  assert.equal(planSwitchKind(s, 'y'), null);
  const n = switchPlan(s, 'y', plan('y'));
  assert.equal(n.plan.approach, 'y');
  assert.deepEqual(n.planStash, {});
});

test('смена подхода: регламент с правками откладывается, при возврате восстанавливается', () => {
  const s = makeDraft({ plan: touched('x') });
  assert.equal(planSwitchKind(s, 'y'), 'stashed');
  const a = switchPlan(s, 'y', plan('y'));
  assert.deepEqual(Object.keys(a.planStash), ['x']);
  assert.equal(a.plan.approach, 'y');
  // Вернулись к x: свежий не нужен, правки на месте; нетронутый y не откладывается.
  assert.equal(planSwitchKind(a, 'x'), 'restored');
  const b = switchPlan(a, 'x', null);
  assert.equal(b.plan, s.plan);
  assert.deepEqual(b.planStash, {});
});

test('смена подхода: тронутый регламент откладывается, даже если по новому подходу есть отложенный', () => {
  const s = makeDraft({ plan: touched('y'), planStash: { x: touched('x') } });
  assert.equal(planSwitchKind(s, 'x'), 'stashed');
  const n = switchPlan(s, 'x', null);
  assert.equal(n.plan, s.planStash.x);
  assert.deepEqual(Object.keys(n.planStash), ['y']);
});

test('смена подхода не меняет исходный разбор', () => {
  const s = makeDraft({ plan: touched('x'), planStash: { y: touched('y') } });
  const frozen = JSON.stringify(s);
  switchPlan(s, 'y', null);
  assert.equal(JSON.stringify(s), frozen);
});
