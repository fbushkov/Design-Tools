import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeDraft } from '../../src/lib/analysis/model.js';
import { isExtraQuestion, aiIntake, isAiSituation, intakeQuestions, queryOf, diagQuestions, withAiMatch, goalGroups, aiContext } from '../../src/lib/analysis/derive.js';
import { base } from './helpers.mjs';

test('isExtraQuestion: в быстром режиме нужны только вопросы 1–4', () => {
  assert.deepEqual(['1', '4', '5', '8', 'И1'].map(isExtraQuestion), [false, false, true, true, true]);
});

test('анкета: 8 постоянных вопросов, для ИИ-ситуации ещё И1–И6', () => {
  const b = base();
  assert.equal(intakeQuestions(b.intake, false).length, 8);
  const ai = aiIntake(b.intake);
  assert.deepEqual(ai.map((x) => x.n), ['И1', 'И2', 'И3', 'И4', 'И5', 'И6']);
  assert.ok(ai.every((x) => x.q && x.why));
  assert.equal(intakeQuestions(b.intake, true).length, 14);
});

test('isAiSituation: по словам, по проблемам и по ответам И', () => {
  assert.equal(isAiSituation(makeDraft({ situation: 'Сотрудники вставляют договоры в ChatGPT' })), true);
  assert.equal(isAiSituation(makeDraft({ situation: 'Клиент звонит по пять раз' })), false);
  assert.equal(isAiSituation(makeDraft({ problems: ['ai-trust-gap'] })), true);
  assert.equal(isAiSituation(makeDraft({ intake: { И2: 'договоры' } })), true);
  assert.equal(isAiSituation(makeDraft({ intake: { И2: '  ' } })), false);
});

test('queryOf: название, описание и ответы анкеты', () => {
  assert.equal(queryOf(makeDraft({ title: 'А', situation: 'Б', intake: { 1: 'В' } })), 'А Б В');
});

test('diagQuestions: вопросы из таблицы карточки, ключ «проблема#номер»', () => {
  const p = base().byId.get('silo-service');
  const qs = diagQuestions([p]);
  assert.ok(qs.length >= 3);
  assert.deepEqual(qs.map((q) => q.key).slice(0, 3), ['silo-service#0', 'silo-service#1', 'silo-service#2']);
  assert.ok(qs.every((q) => q.problem === p && q.q && !/вопрос выведен/.test(q.src)));
});

test('withAiMatch: подобранные ИИ первыми, выдуманные id отброшены, остальные без повторов', () => {
  const ranked = ['a', 'b', 'c'].map((id, i) => ({ problem: { id }, score: 3 - i }));
  assert.equal(withAiMatch(ranked, null), ranked);
  const v = withAiMatch(ranked, { matches: [{ id: 'c', reason: 'потому что' }, { id: 'нет-такой' }, { id: 'a' }] });
  assert.deepEqual(v.map((r) => r.problem.id), ['c', 'a', 'b']);
  assert.equal(v[0].ai, 'потому что');
  assert.equal(v[1].ai, 'подобрано по смыслу');
  assert.equal(v[2].ai, undefined);
});

test('goalGroups: критерии «Как понять…» по каждой проблеме', () => {
  const g = goalGroups([base().byId.get('silo-service')]);
  assert.equal(g.length, 1);
  assert.equal(g[0].items[0].key, 'silo-service#0');
});

test('aiContext: российская справка только для рынка «Россия»', () => {
  const b = base();
  const approach = b.byId.get('outside-in-value');
  const selected = [b.byId.get('silo-service')];
  const args = { approach, selected, questions: diagQuestions(selected), intakeQs: intakeQuestions(b.intake, false), contextRu: 'СПРАВКА' };
  const f = makeDraft({ situation: 'С', market: 'ru', trajectory: 'aging', maturity: { data: '2', process: '' }, questions: ['silo-service#0'] });
  const c = aiContext(f, args);
  assert.equal(c.contextRu, 'СПРАВКА');
  assert.equal(c.trajectory, 'стареет');
  assert.equal(c.maturity, 'data 2');
  assert.equal(c.questions.split('\n').length, 1);
  assert.equal(aiContext({ ...f, market: 'global' }, args).contextRu, '');
});
