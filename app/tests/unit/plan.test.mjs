import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeDraft } from '../../src/lib/analysis/model.js';
import { whoGroup, WHO_ORDER, INTAKE_TITLE, planFromBase, planDiff, applyPlanDiff, planTouched, planFromAI } from '../../src/lib/analysis/plan.js';
import { diagQuestions, intakeQuestions } from '../../src/lib/analysis/derive.js';
import { base } from './helpers.mjs';

function setup(checked = ['silo-service#0', 'silo-service#1'], answered = {}) {
  const b = base();
  const approach = b.byId.get('outside-in-value');
  const selected = [b.byId.get('silo-service')];
  const questions = diagQuestions(selected);
  const unanswered = intakeQuestions(b.intake, false).filter((x) => !/^[5-8]$/.test(x.n) && !answered[x.n]);
  return { approach, selected, questions, unanswered, checked };
}
const build = (s) => planFromBase(s.approach, s.selected, s.questions, s.checked, s.unanswered);
const srcs = (plan) => plan.steps.flatMap((st) => st.items.map((i) => i.src)).filter(Boolean);

test('whoGroup: адресаты сводятся в группы', () => {
  assert.equal(whoGroup('Собственнику'), 'Собственник и первые лица');
  assert.equal(whoGroup('Руководителям отделов'), 'Руководители среднего звена');
  assert.equal(whoGroup('Клиентам, в интервью'), 'Клиенты');
  assert.equal(whoGroup(''), 'Прочее');
});

test('planFromBase: уточнения первыми, диагностика по адресатам, затем применение и риски', () => {
  const s = setup();
  const plan = build(s);
  assert.equal(plan.source, 'base');
  assert.equal(plan.approach, 'outside-in-value');
  assert.equal(plan.steps[0].title, INTAKE_TITLE);
  assert.equal(plan.steps[0].items.length, 4);
  const diag = plan.steps.filter((st) => st.title.startsWith('Диагностика:'));
  assert.deepEqual(diag.map((st) => WHO_ORDER.indexOf(st.group)), [...diag.map((st) => WHO_ORDER.indexOf(st.group))].sort((a, b) => a - b));
  assert.deepEqual(srcs(plan).filter((x) => x.startsWith('q:')).sort(), ['q:silo-service#0', 'q:silo-service#1']);
  assert.ok(plan.steps.at(-2).title.startsWith('Применить:'));
  assert.equal(plan.steps.at(-1).title, 'Проверить риски');
  assert.ok(plan.steps.every((st) => st.id && st.items.every((i) => i.id && i.done === false)));
});

test('planFromBase: без отмеченных вопросов берутся первые шесть, без пробелов анкеты нет шага уточнений', () => {
  const s = setup([], { 1: 'a', 2: 'b', 3: 'c', 4: 'd' });
  const plan = build(s);
  assert.notEqual(plan.steps[0].title, INTAKE_TITLE);
  assert.equal(srcs(plan).length, Math.min(6, s.questions.length));
});

test('planDiff: сразу после сборки разницы нет; у черновика ИИ разницы не бывает', () => {
  const s = setup();
  const plan = build(s);
  assert.deepEqual(planDiff(plan, s.questions, s.checked, s.unanswered), { add: [], drop: [] });
  assert.deepEqual(planDiff({ ...plan, source: 'ai' }, s.questions, ['silo-service#4'], []), { add: [], drop: [] });
  assert.deepEqual(planDiff(null, s.questions, s.checked, s.unanswered), { add: [], drop: [] });
});

test('planDiff + applyPlanDiff: новый вопрос встаёт в свой шаг, снятый невыполненный уходит, правки остаются', () => {
  const s = setup();
  let plan = build(s);
  // Отметить выполненным первый пункт диагностики — он не должен пропасть.
  const keep = plan.steps.find((st) => st.title.startsWith('Диагностика:')).items[0];
  keep.done = true;
  const checked = ['silo-service#0', 'silo-service#3'];
  const unanswered = s.unanswered.slice(1); // на вопрос 1 ответили
  const d = planDiff(plan, s.questions, checked, unanswered);
  assert.deepEqual(d.add.map((x) => x.src), ['q:silo-service#3']);
  const dropped = d.drop.map((x) => x.src).sort();
  assert.ok(dropped.includes('intake:1'));
  assert.ok(!dropped.includes(keep.src));
  plan = applyPlanDiff(plan, d, s.approach.id);
  const all = srcs(plan);
  assert.ok(all.includes('q:silo-service#3') && all.includes(keep.src) && !all.includes('intake:1'));
  assert.deepEqual(planDiff(plan, s.questions, checked, unanswered).add, []);
});

test('planDiff: в старом регламенте без src вопрос узнаётся, хотя в карточке поправили адресата или страницу', () => {
  const s = setup();
  const plan = build(s);
  // Как в разборах до 0.4: у пунктов нет src, а в тексте прежняя ссылка из карточки.
  for (const st of plan.steps)
    st.items = st.items.map((i) => {
      const q = s.questions.find((x) => i.src === `q:${x.key}`);
      return { id: i.id, done: i.done, text: q ? `${q.q} — _Прежнему адресату_ (Прежний автор, с. 1 (вопрос выведен конспектором))` : i.text };
    });
  assert.deepEqual(planDiff(plan, s.questions, s.checked, s.unanswered).add, []);
  // Действительно новый вопрос по-прежнему предлагается.
  assert.deepEqual(planDiff(plan, s.questions, [...s.checked, 'silo-service#3'], s.unanswered).add.map((x) => x.src), ['q:silo-service#3']);
});

test('applyPlanDiff: уточнения без шага создают его первым', () => {
  const s = setup([], { 1: 'a', 2: 'b', 3: 'c', 4: 'd' });
  const plan = build(s);
  const d = planDiff(plan, s.questions, [], s.unanswered.concat([{ n: '2', q: 'Новый вопрос' }]));
  const next = applyPlanDiff(plan, d, s.approach.id);
  assert.equal(next.steps[0].title, INTAKE_TITLE);
  assert.equal(next.steps[0].items[0].src, 'intake:2');
});

test('planTouched: отметки, заметки, правки и черновик ИИ', () => {
  const plan = build(setup());
  assert.equal(planTouched(plan), false);
  assert.equal(planTouched({ ...plan, edited: true }), true);
  assert.equal(planTouched({ ...plan, source: 'ai' }), true);
  assert.equal(planTouched({ ...plan, steps: [{ ...plan.steps[0], note: 'x' }] }), true);
});

test('planFromAI: вопросы заказчику, шаги и риски из ответа модели', () => {
  const b = base();
  const plan = planFromAI(b.byId.get('outside-in-value'), { summary: 'Итог', questions_to_client: ['В?'], steps: [{ title: 'Ш', why: 'Зачем', items: ['п1', 'п2'] }], risks: ['Р'] }, 'модель');
  assert.equal(plan.source, 'ai');
  assert.equal(plan.model, 'модель');
  assert.deepEqual(plan.steps.map((st) => [st.title, st.items.length]), [['Уточнить у заказчика', 1], ['Ш', 2], ['Риски', 1]]);
});

test('сборка регламента не меняет разбор', () => {
  const f = makeDraft({ questions: ['silo-service#0'] });
  const before = JSON.stringify(f);
  build({ ...setup(), checked: f.questions });
  assert.equal(JSON.stringify(f), before);
});
