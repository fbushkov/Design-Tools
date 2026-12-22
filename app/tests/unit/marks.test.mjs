// Отметки по тексту вопроса, а не по номеру строки (ADR-6; аудит 0.6, № 2).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { makeDraft } from '../../src/lib/analysis/model.js';
import { sigOf } from '../../src/lib/analysis/sig.js';
import { readState } from '../../src/lib/analysis/serialize.js';
import { reducer } from '../../src/lib/analysis/reducer.js';
import { syncMarks, marksFromFile, similarity } from '../../src/lib/analysis/marks.js';
import { base } from './helpers.mjs';
import { here as fixtures } from '../fixtures/base.mjs';

const Q = [
  'Сколько процентов обращений клиентов вызваны прошлыми ошибками компании?',
  'Кто решает, когда отдел продаж и производство спорят о сроках?',
  'Какие показатели обсуждают на еженедельном совещании директоров?',
];
const G = ['Доля повторных обращений падает', 'Срок согласования договора сократился вдвое'];
const card = (q, g = G) => ({
  id: 'p',
  data: { title: 'Проблема — тест' },
  body: `## Вопросы для диагностики\n\n| Вопрос | Кому | Гипотеза |\n|---|---|---|\n${q.map((x) => `| ${x} | Директору | г |`).join('\n')}\n\n## Как понять, что стало лучше\n\n${g.map((x) => `- ${x}`).join('\n')}\n`,
});
const db = (q, g) => new Map([['p', card(q, g)]]);
const draft = () => {
  const item = (id, src, text) => ({ id, src, text, done: true });
  const f = makeDraft({
    problems: ['p'],
    questions: ['p#0', 'p#2'],
    goals: { 'p#1': true },
    plan: { approach: 'a', steps: [{ id: 's', items: [item('1', 'q:p#0', Q[0]), item('2', 'q:p#2', 'мой текст'), item('3', 'intake:1', 'x')] }], skipped: ['q:p#1', 'intake:2'] },
    planStash: { b: { approach: 'b', steps: [{ id: 't', items: [item('4', 'q:p#2', Q[2])] }] } },
  });
  return syncMarks(f, db(Q)).f;
};
const srcs = (pl) => pl.steps.flatMap((s) => s.items.map((i) => i.src));

test('первая сверка записывает тексты и не меняет сам разбор', () => {
  const f = draft();
  assert.equal(f.marks['q:p#2'], Q[2]);
  assert.equal(f.marks['g:p#1'], G[1]);
  const { marks, ...rest } = f;
  assert.equal(sigOf(f), sigOf(rest), 'тексты отметок не делают разбор несохранённым');
  assert.equal(syncMarks(f, db(Q)).f, f, 'менять нечего — тот же объект');
});

test('строку вставили в начало: отметки, регламент, отложенный регламент и критерии идут за текстом', () => {
  const byId = db(['Новый вопрос о бюджете?', ...Q], ['Новый критерий', ...G]);
  const r = syncMarks(draft(), byId);
  assert.deepEqual(r.f.questions, ['p#1', 'p#3']);
  assert.deepEqual(srcs(r.f.plan), ['q:p#1', 'q:p#3', 'intake:1']);
  assert.deepEqual(r.f.plan.skipped, ['q:p#2', 'intake:2']);
  assert.deepEqual(srcs(r.f.planStash.b), ['q:p#3']);
  assert.deepEqual(r.f.goals, { 'p#2': true });
  assert.deepEqual(r.lost, []);
  assert.ok(r.moved > 0);
  assert.equal(syncMarks(r.f, byId).f, r.f, 'повторная сверка ничего не меняет');
  assert.deepEqual(reducer(draft(), { type: 'syncMarks', byId }), r.f);
});

test('строки поменяли местами: отметки меняются вместе с ними', () => {
  const r = syncMarks(draft(), db([Q[2], Q[1], Q[0]]));
  assert.deepEqual(r.f.questions, ['p#2', 'p#0']);
  assert.deepEqual(srcs(r.f.plan), ['q:p#2', 'q:p#0', 'intake:1']);
});

test('вопрос переписан и сдвинут: находится по похожему тексту', () => {
  const edited = 'Какие показатели директора обсуждают на еженедельном совещании и зачем?';
  assert.ok(similarity(Q[2], edited) >= 0.5);
  const r = syncMarks(draft(), db([Q[0], edited, Q[1]]));
  assert.deepEqual(r.f.questions, ['p#0', 'p#1']);
  assert.equal(r.f.marks['q:p#1'], edited);
});

test('вопроса больше нет: отметка снята, на другой вопрос не перешла, пункт регламента остался своим', () => {
  const r = syncMarks(draft(), db([Q[0], Q[1], 'Есть ли резервный поставщик упаковки?']));
  assert.deepEqual(r.f.questions, ['p#0']);
  assert.deepEqual(r.lost, [Q[2]]);
  assert.deepEqual(r.f.plan.steps[0].items[1], { id: '2', text: 'мой текст', done: true });
  assert.equal(r.f.marks['q:p#2'], undefined);
});

test('карточки нет в базе: отметки ждут её возвращения', () => {
  const f = draft();
  const r = syncMarks(f, new Map());
  assert.deepEqual(r.f.questions, f.questions);
  assert.equal(r.f.marks['q:p#2'], Q[2]);
});

test('снятая отметка забывается: новая на том же месте берёт текст карточки', () => {
  let f = reducer(draft(), { type: 'field', k: 'goals', v: {} });
  f = syncMarks(f, db(Q)).f;
  assert.equal(f.marks['g:p#1'], undefined);
});

test('разбор 0.5 без текстов: вопросы восстанавливаются из файла после сдвига строк в базе', () => {
  const dir = path.join(fixtures, 'analyses');
  const b = base();
  let checked = 0;
  for (const n of readdirSync(dir).filter((x) => x.endsWith('.md'))) {
    const text = readFileSync(path.join(dir, n), 'utf8');
    const st = readState(text);
    if (!st?.questions?.length) continue;
    const f = makeDraft(st);
    const before = syncMarks({ ...f, marks: marksFromFile(text, f, b.byId) }, b.byId);
    if (before.moved || before.lost.length) continue; // разбор собран по более старой базе
    const byId = new Map(b.byId);
    for (const id of f.problems) {
      const p = byId.get(id);
      byId.set(id, { ...p, body: p.body.replace(/(## Вопросы для диагностики[\s\S]*?\n\|[-| ]+\|\n)/, '$1| Вставленная строка о погоде? | Никому | |\n') });
    }
    const after = syncMarks({ ...f, marks: marksFromFile(text, f, byId) }, byId);
    const shift = (k) => k.replace(/\d+$/, (x) => Number(x) + 1);
    assert.deepEqual(after.f.questions, f.questions.map(shift), n);
    assert.deepEqual(after.lost, [], n);
    checked += f.questions.length;
  }
  assert.ok(checked > 5, `проверено отметок: ${checked}`);
});
