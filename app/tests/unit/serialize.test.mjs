import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'fs';
import path from 'path';
import { makeDraft } from '../../src/lib/analysis/model.js';
import { STATE_RE, decodeState, toMarkdown } from '../../src/lib/analysis/serialize.js';
import { diagQuestions, intakeQuestions, isAiSituation } from '../../src/lib/analysis/derive.js';
import { here as fixtures } from '../fixtures/base.mjs';
import { base } from './helpers.mjs';

// То же, что считает экран разбора перед сохранением.
function ctx(f) {
  const b = base();
  const selected = f.problems.map((id) => b.byId.get(id)).filter(Boolean);
  return { selected, questions: diagQuestions(selected), approach: b.byId.get(f.approach), intakeQs: intakeQuestions(b.intake, isAiSituation(f)) };
}
const noDate = (t) => t.replace(/^date: .*$/m, 'date: X');

test('скрытая копия: кириллица переживает запись и чтение, время сохранения не пишется', () => {
  const f = makeDraft({ title: 'Ёлки «в кавычках» — и тире', situation: 'Текст\nв две строки', savedAt: '12:00' });
  const md = toMarkdown(f, ctx(f));
  const s = decodeState(md.match(STATE_RE)[1]);
  assert.equal(s.title, f.title);
  assert.equal(s.situation, f.situation);
  assert.equal(s.savedAt, '');
});

test('копия для клиента: без шапки, без id карточек, без скрытой копии, с итогом', () => {
  const f = makeDraft({ title: 'Т', situation: 'С', problems: ['silo-service'], approach: 'outside-in-value', outcome: 'Итог работы' });
  const client = toMarkdown(f, ctx(f), { forClient: true });
  assert.ok(!client.startsWith('---'));
  assert.ok(!client.includes('`silo-service`'));
  assert.ok(!STATE_RE.test(client));
  const own = toMarkdown(f, ctx(f));
  assert.ok(own.startsWith('---\n'));
  assert.ok(own.includes('outcome: "Итог работы"'));
  assert.ok(!own.includes('## Итог'));
});

// Связка с тестом-фиксатором: разборы формата 0.5, сохранённые программой 0.5.0, собираются из своего состояния заново байт в байт (кроме даты).
for (const name of readdirSync(path.join(fixtures, 'analyses')).filter((n) => n.includes('-v050-'))) {
  test(`пересборка совпадает с файлом: ${name}`, () => {
    const text = readFileSync(path.join(fixtures, 'analyses', name), 'utf8');
    const f = makeDraft(decodeState(text.match(STATE_RE)[1]));
    // Шапку outcome и real программа берёт из файла, а не из состояния.
    const outcome = (text.match(/^outcome: (.*)$/m) || [])[1];
    if (outcome) f.outcome = JSON.parse(outcome);
    f.savedAt = '12:00';
    assert.equal(noDate(toMarkdown(f, ctx(f))), noDate(text));
  });
}

import { readState, stripState, encodeStateJson, STATE_JSON_RE } from '../../src/lib/analysis/serialize.js';

test('открытый JSON (ADR-3): читается тем же видом, что и записан, даже с «-->» и «--» в тексте', () => {
  const f = makeDraft({ title: 'Т --> конец', situation: 'а -- б --- в ---- г\\-- д', intake: { 1: '<!-- x -->' } });
  const block = encodeStateJson(f);
  assert.equal(block.indexOf('-->'), block.length - 3, 'комментарий закрывается только в конце');
  assert.deepEqual(readState('текст\n\n' + block + '\n'), { ...f, savedAt: '' });
});

test('открытый JSON: строки Windows (CRLF) и предпочтение перед base64', () => {
  const a = makeDraft({ title: 'новый вид' });
  const crlf = encodeStateJson(a).replace(/\n/g, '\r\n');
  const old = toMarkdown(makeDraft({ title: 'старый вид', situation: 'с' }), { selected: [], questions: [], approach: null, intakeQs: [] });
  assert.equal(readState(old + crlf).title, 'новый вид');
  assert.equal(readState(old).title, 'старый вид');
});

test('открытый JSON: повреждённый блок не мешает прочитать base64; без состояния — null', () => {
  const old = toMarkdown(makeDraft({ title: 'запас', situation: 'с' }), { selected: [], questions: [], approach: null, intakeQs: [] });
  assert.equal(readState(old + '<!-- dt-state-json\n{ сломано\n-->').title, 'запас');
  assert.equal(readState('# Разбор без состояния'), null);
  assert.equal(readState('<!-- dt-state:@@@ -->'), null);
});

test('stripState убирает оба вида скрытой копии', () => {
  const old = toMarkdown(makeDraft({ title: 'т', situation: 'с' }), { selected: [], questions: [], approach: null, intakeQs: [] });
  const both = old + '\n' + encodeStateJson(makeDraft({}));
  const s = stripState(both);
  assert.ok(!STATE_RE.test(s) && !STATE_JSON_RE.test(s));
  assert.ok(s.includes('# т'));
});
