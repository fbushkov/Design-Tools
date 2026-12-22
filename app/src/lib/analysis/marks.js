// Отметки привязаны к тексту вопроса, а не только к номеру строки карточки (ADR-6).
//
// Отмеченные вопросы и критерии хранятся ключом «проблема#номер строки» — так их читает и 0.5. Если в карточке
// базы вставить, убрать или переставить строку, тот же номер укажет на другой вопрос. Поэтому рядом хранится
// текст отмеченного: marks = { 'q:проблема#3': 'текст вопроса', 'g:проблема#0': 'текст критерия' }.
// При открытии разбора и после «Обновить базу» syncMarks сверяет тексты и переводит отметки на новые номера.
import { diagQuestions, goalGroups } from './derive.js';
import { stems } from '../base.js';

const SIMILAR = 0.5; // доля общих слов, с которой вопрос считается тем же после правки формулировки

const words = (s) => new Set(stems(s));
export function similarity(a, b) {
  const x = words(a);
  const y = words(b);
  if (!x.size || !y.size) return 0;
  let common = 0;
  for (const w of x) if (y.has(w)) common++;
  return (2 * common) / (x.size + y.size);
}

// Строки карточки: тексты вопросов (kind 'q') или критериев ('g') по порядку.
const rowsOf = (p, kind) => (kind === 'q' ? diagQuestions([p]).map((x) => x.q) : (goalGroups([p])[0]?.items || []).map((x) => x.text));
const split = (key) => {
  const i = key.lastIndexOf('#');
  return [key.slice(0, i), Number(key.slice(i + 1))];
};
const srcKey = (src) => (typeof src === 'string' && src.startsWith('q:') ? src.slice(2) : null);
const plansOf = (f) => [f.plan, ...Object.values(f.planStash || {})].filter(Boolean);
const itemsOf = (plan) => plan.steps.flatMap((st) => st.items);

// Все используемые ключи: отмеченные вопросы, пункты регламентов (и отложенных), отмеченные критерии.
function usedKeys(f) {
  const q = new Set(f.questions || []);
  for (const plan of plansOf(f)) for (const s of [...itemsOf(plan).map((i) => i.src), ...(plan.skipped || [])]) if (srcKey(s)) q.add(srcKey(s));
  const g = Object.keys(f.goals || {}).filter((k) => f.goals[k]);
  return [...[...q].map((k) => ['q', k]), ...g.map((k) => ['g', k])];
}

// В старом разборе текста отметки нет, но он мог остаться в пункте регламента: «вопрос — _кому_ (источник)».
// Пункт могли править руками, поэтому он — подсказка только при точном совпадении с другим вопросом карточки.
function hintFromPlan(f, key, rows, current) {
  for (const plan of plansOf(f))
    for (const it of itemsOf(plan)) {
      if (srcKey(it.src) !== key) continue;
      const q = it.text.match(/^(.*?)(?: — _[^_]*_)?(?: \([^()]*(?:\([^()]*\)[^()]*)*\))?$/s)?.[1];
      if (q && q !== current && rows.includes(q)) return q;
    }
  return null;
}

// → { f, moved, lost }. f — тот же объект, если менять нечего; moved — сколько отметок переехало на другой номер;
// lost — тексты отметок, которых в карточке больше нет: они сняты, пункты регламента остались как свои.
export function syncMarks(f, byId) {
  const old = f.marks || {};
  const marks = {};
  const map = new Map(); // 'q:ключ' → новый ключ, null — вопроса больше нет
  const lost = [];
  let moved = 0;
  const groups = new Map();
  for (const [kind, key] of usedKeys(f)) {
    const [pid, i] = split(key);
    const id = `${kind}:${pid}`;
    if (!groups.has(id)) groups.set(id, { kind, pid, list: [] });
    groups.get(id).list.push({ key, i });
  }
  for (const { kind, pid, list } of groups.values()) {
    const p = byId.get(pid);
    const rows = p ? rowsOf(p, kind) : [];
    const todo = [];
    const taken = new Set();
    for (const { key, i } of list) {
      const full = `${kind}:${key}`;
      // Проблемы или её раздела сейчас нет в базе — отметка ждёт, пока карточка вернётся.
      if (!rows.length) {
        if (old[full]) marks[full] = old[full];
        continue;
      }
      const mark = old[full] || (kind === 'q' && hintFromPlan(f, key, rows, rows[i])) || rows[i];
      if (!mark) continue;
      const at = rows[i] === mark ? i : rows.indexOf(mark);
      if (at < 0) todo.push({ full, i, mark });
      else {
        taken.add(at);
        if (at !== i) {
          map.set(full, `${pid}#${at}`);
          moved++;
        }
        marks[`${kind}:${pid}#${at}`] = mark;
      }
    }
    // Формулировку изменили: самая похожая из свободных строк, при равенстве — на прежнем месте.
    for (const { full, i, mark } of todo) {
      let best = null;
      rows.forEach((r, j) => {
        if (taken.has(j)) return;
        const s = similarity(mark, r);
        if (s >= SIMILAR && (!best || s > best.s || (s === best.s && j === i))) best = { s, j };
      });
      if (!best) {
        map.set(full, null);
        lost.push(mark);
        continue;
      }
      taken.add(best.j);
      if (best.j !== i) {
        map.set(full, `${pid}#${best.j}`);
        moved++;
      }
      marks[`${kind}:${pid}#${best.j}`] = rows[best.j];
    }
  }

  const same = Object.keys(marks).length === Object.keys(old).length && Object.entries(marks).every(([k, v]) => old[k] === v);
  if (!map.size) return { f: same ? f : { ...f, marks }, moved, lost };

  const to = (kind, key) => (map.has(`${kind}:${key}`) ? map.get(`${kind}:${key}`) : key);
  const toSrc = (src) => {
    const key = srcKey(src);
    if (!key) return src;
    const n = to('q', key);
    return n ? `q:${n}` : undefined;
  };
  const plan = (pl) => {
    if (!pl) return pl;
    const next = {
      ...pl,
      steps: pl.steps.map((st) => ({
        ...st,
        items: st.items.map((it) => {
          const src = toSrc(it.src);
          if (src === it.src) return it;
          const { src: _, ...rest } = it;
          return src ? { ...rest, src } : rest;
        }),
      })),
    };
    if (pl.skipped) next.skipped = [...new Set(pl.skipped.map(toSrc).filter(Boolean))];
    return next;
  };
  const goals = {};
  for (const [k, v] of Object.entries(f.goals || {})) if (!v) goals[k] = v;
  for (const [k, v] of Object.entries(f.goals || {})) if (v && to('g', k)) goals[to('g', k)] = v;
  return {
    f: {
      ...f,
      questions: [...new Set(f.questions.map((k) => to('q', k)).filter(Boolean))],
      goals,
      plan: plan(f.plan),
      planStash: Object.fromEntries(Object.entries(f.planStash || {}).map(([k, pl]) => [k, plan(pl)])),
      marks,
    },
    moved,
    lost,
  };
}

// Разбор, записанный до ADR-6: тексты отмеченного восстанавливаются из самого файла — он собран по базе того дня.
// Годится, только если раздел совпадает с отметками по числу; иначе отметка остаётся без текста, как раньше.
export function marksFromFile(text, f, byId) {
  if (f.marks) return f.marks;
  const marks = {};
  const part = (title) => (text || '').split(`\n## ${title}\n`)[1]?.split(/\n## |\n<!-- dt-state|\n\[dt-text\]/)[0] || '';
  const order = f.problems.filter((id) => byId.has(id));
  const checked = f.questions
    .map((k) => [k, ...split(k)])
    .filter(([, pid]) => order.includes(pid))
    .sort((a, b) => order.indexOf(a[1]) - order.indexOf(b[1]) || a[2] - b[2]);
  const lines = part('Вопросы для диагностики').split('\n').filter((l) => l.startsWith('- '));
  // Строка «- вопрос — кому. (источник)»: тире внутри вопроса не мешает, если вопрос не менялся.
  if (lines.length === checked.length)
    checked.forEach(([key, pid], n) => {
      const line = lines[n].slice(2);
      const row = rowsOf(byId.get(pid), 'q').find((r) => line.startsWith(`${r} — `));
      marks[`q:${key}`] = row || line.replace(/ — (?:(?! — ).)*$/, '');
    });
  const groups = part('Как понять, что стало лучше').split(/^\*\*(.+)\*\*$/m);
  for (let i = 1; i < groups.length; i += 2) {
    const p = order.map((id) => byId.get(id)).find((x) => x.data.title.split(' — ')[0] === groups[i]);
    if (!p) continue;
    groups[i + 1]
      .split('\n')
      .filter((l) => /^- \[[ x]\] /.test(l))
      .forEach((l, n) => {
        if (l[3] === 'x' && f.goals?.[`${p.id}#${n}`]) marks[`g:${p.id}#${n}`] = l.slice(6);
      });
  }
  return marks;
}

// Для 0.5: она не знает поля marks и посчитала бы черновик изменённым.
export const withoutMarks = ({ marks, ...f }) => f;
