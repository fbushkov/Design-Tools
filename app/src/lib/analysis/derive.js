// Производные данные разбора: анкета, запрос для подбора, вопросы диагностики, критерии, контекст для ИИ.
import { sections, sectionStarting, tableRows, listItems, stems } from '../base.js';

export const AI_CATEGORIES = ['ai-no-effect', 'ai-data-ungoverned', 'ai-trust-gap'];
// Вопрос нужен только в полном режиме: постоянные с пятого и все вопросы для ИИ.
export const isExtraQuestion = (n) => !/^\d+$/.test(String(n)) || Number(n) > 4;
// «- **И1. Вопрос.** Зачем» из раздела «Если в ситуации есть ИИ».
export function aiIntake(md) {
  const part = (md || '').split(/^## Если в ситуации есть ИИ/m)[1]?.split(/^## /m)[0] || '';
  return [...part.matchAll(/^- \*\*(И\d+)\.\s*(.+?)\*\*\s*(.*)$/gm)].map((m) => ({ n: m[1], q: m[2].trim(), why: m[3].trim() }));
}

// Ситуация про ИИ: тогда показываются вопросы И1–И6 (или на них уже есть ответы).
export const isAiSituation = (f) =>
  stems([f.title, f.situation, ...Object.values(f.intake)].join(' ')).has('нейро') ||
  [...f.categories, ...(f.problems || [])].some((c) => AI_CATEGORIES.includes(c)) ||
  Object.keys(f.intake).some((k) => /^И/.test(k) && (f.intake[k] || '').trim());

// Вопросы анкеты: постоянные из таблицы templates/intake.md и, для ИИ-ситуаций, И1–И6.
export const intakeQuestions = (intakeMd, aiSituation) => [...tableRows(intakeMd).map((r) => ({ n: r[0], q: r[1], why: r[2] })), ...(aiSituation ? aiIntake(intakeMd) : [])];

// Текст, по которому подбираются проблемы и подходы.
export const queryOf = (f) => [f.title, f.situation, ...Object.values(f.intake)].join(' ');

// Вопросы для диагностики из выбранных проблем; key — «проблема#номер строки».
export const diagQuestions = (selected) =>
  selected.flatMap((p) =>
    tableRows(sectionStarting(sections(p.body), 'Вопросы для диагностики')).map((r, i) => ({
      key: `${p.id}#${i}`,
      problem: p,
      q: r[0],
      who: r[1] || '',
      hyp: r[2] || '',
      src: (r[3] || '').replace(/\s*\(вопрос выведен [^)]*\)/g, ''),
    }))
  );

// Проблемы, подобранные ИИ по смыслу, идут первыми в его порядке, остальные — по словам.
export const withAiMatch = (ranked, aiMatch) => {
  const m = aiMatch?.matches || [];
  if (!m.length) return ranked;
  const picked = m.map((x) => ({ ...ranked.find((r) => r.problem.id === x.id), ai: x.reason || 'подобрано по смыслу' })).filter((x) => x.problem);
  const ids = new Set(picked.map((x) => x.problem.id));
  return [...picked, ...ranked.filter((r) => !ids.has(r.problem.id))];
};

export function goalGroups(selected) {
  return selected
    .map((p) => ({ p, items: listItems(sectionStarting(sections(p.body), 'Как понять') || '').map((text, i) => ({ key: `${p.id}#${i}`, text })) }))
    .filter((g) => g.items.length);
}

// Контекст для модели: только то, что есть в базе и в разборе.
export function aiContext(f, { approach, selected, questions, intakeQs, contextRu }) {
  return {
    situation: f.situation,
    scale: f.scale,
    model: [].concat(f.model || []).join(', '),
    offer: f.offer,
    market: f.market,
    maturity: Object.entries(f.maturity)
      .filter(([, v]) => v)
      .map(([k, v]) => `${k} ${v}`)
      .join(', '),
    trajectory: f.trajectory === 'aging' ? 'стареет' : f.trajectory === 'growing' ? 'растёт' : '',
    intake: intakeQs.map((x) => `${x.q}: ${f.intake[x.n] || 'нет ответа'}`).join('\n'),
    approach: `# ${approach.data.title}\n\n${approach.body}`,
    problems: selected.map((p) => `# ${p.data.title}\n\n${p.body}`),
    questions: questions
      .filter((q) => f.questions.includes(q.key))
      .map((q) => `- ${q.q} (${q.who})`)
      .join('\n'),
    contextRu: f.market === 'ru' ? contextRu : '',
  };
}
