// Запись разбора в файл: Markdown для чтения и скрытая копия состояния для «Продолжить».
import { goalGroups } from './derive.js';

export const STATE_RE = /<!-- dt-state:([A-Za-z0-9+/=]+) -->/;
const encodeState = (f) => btoa(unescape(encodeURIComponent(JSON.stringify({ ...f, savedAt: '' }))));
export const decodeState = (s) => JSON.parse(decodeURIComponent(escape(atob(s))));

export function toMarkdown(f, { selected, questions, approach, intakeQs }, { forClient } = {}) {
  const date = new Date().toISOString().slice(0, 10);
  const cats = [...new Set(selected.flatMap((p) => [].concat(p.data.category || [])).concat(f.categories))];
  const out = [];
  if (!forClient) {
    out.push(
      '---',
      `date: ${date}`,
      `mode: ${f.mode}`,
      `scale: ${f.scale || ''}`,
      `model: [${[].concat(f.model || []).join(', ')}]`,
      `offer: ${f.offer || ''}`,
      `market: ${f.market || ''}`,
      `maturity: { ${Object.entries(f.maturity)
        .filter(([, v]) => v)
        .map(([k, v]) => `${k}: ${v}`)
        .join(', ')} }`,
      `trajectory: ${f.trajectory || ''}`,
      `categories: [${cats.join(', ')}]`,
      `problems: [${f.problems.join(', ')}]`,
      `approach: ${f.approach || ''}`,
      `real: ${f.real === false ? 'false' : 'true'}`,
      `outcome: ${f.outcome ? JSON.stringify(f.outcome) : ''}`,
      'case:',
      'tool: design-tools-app',
      '---',
      ''
    );
  }
  out.push(`# ${f.title || 'Разбор'}`, '', '## Ситуация', '', f.situation, '', '## Уточнение', '');
  for (const x of intakeQs) out.push(`${x.n}. **${x.q}** ${f.intake[x.n] ? f.intake[x.n] : '_нет ответа_'}`);
  out.push('', '## Проблемы', '');
  for (const p of selected) out.push(`- ${forClient ? '' : `\`${p.id}\` — `}${p.data.title}`);
  out.push('', '## Вопросы для диагностики', '');
  for (const q of questions.filter((q) => f.questions.includes(q.key))) out.push(`- ${q.q} — ${q.who}. ${q.src ? `(${q.src})` : ''}`);
  if (approach && f.plan) {
    out.push('', '## Выбранный путь', '', `${forClient ? '' : `\`${approach.id}\` — `}${approach.data.title}`);
    if (f.plan.summary) out.push('', f.plan.summary);
    out.push('', `## Регламент${f.plan.source === 'ai' && !forClient ? ` (черновик ИИ: ${f.plan.model || ''})` : ''}`, '');
    f.plan.steps.forEach((st, i) => {
      out.push(`### Шаг ${i + 1}. ${st.title}`, '');
      st.items.forEach((it) => out.push(`- [${it.done ? 'x' : ' '}] ${it.text}`));
      if (st.note) out.push('', `Заметка: ${st.note}`);
      out.push('');
    });
  }
  const goals = goalGroups(selected);
  if (approach && goals.length) {
    out.push('## Как понять, что стало лучше', '');
    for (const g of goals) {
      out.push(`**${g.p.data.title.split(' — ')[0]}**`, '');
      g.items.forEach((x) => out.push(`- [${f.goals?.[x.key] ? 'x' : ' '}] ${x.text}`));
      out.push('');
    }
  }
  // Итог в файле живёт только в шапке (его правят в «Моих разборах»); в текст он идёт лишь в копию для клиента.
  if (f.outcome && forClient) out.push('## Итог', '', f.outcome, '');
  if (!forClient) out.push(`<!-- dt-state:${encodeState(f)} -->`, '');
  return out.join('\n');
}
