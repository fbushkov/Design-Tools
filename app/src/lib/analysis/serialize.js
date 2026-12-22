// Запись разбора в файл: Markdown для чтения и скрытая копия состояния для «Продолжить».
import { goalGroups } from './derive.js';
import { localDay } from '../date.js';

// Скрытая копия состояния в конце файла. Два вида (ADR-3):
// - base64 одной строкой: <!-- dt-state:… --> — пишут 0.3–0.6;
// - открытый JSON: <!-- dt-state-json … --> на отдельных строках — читается с 0.6, писаться будет с 0.7.
// Регулярное выражение для base64 не меняется: по нему файл находит 0.5, это нужно для отката (Ц3).
export const STATE_RE = /<!-- dt-state:([A-Za-z0-9+/=]+) -->/;
export const STATE_JSON_RE = /<!-- dt-state-json\r?\n([\s\S]*?)\r?\n-->/;
const encodeState = (f) => btoa(unescape(encodeURIComponent(JSON.stringify({ ...f, savedAt: '' }))));
export const decodeState = (s) => JSON.parse(decodeURIComponent(escape(atob(s))));
// В JSON «--» может стоять только внутри строки, поэтому замена на «-\u002d» не меняет данных,
// но не даёт тексту разбора закрыть комментарий раньше времени.
export const encodeStateJson = (f) => `<!-- dt-state-json\n${JSON.stringify({ ...f, savedAt: '' }, null, 2).replace(/--/g, '-\\u002d')}\n-->`;
// Состояние из текста файла: сначала открытый JSON, затем base64. Нет состояния или оно повреждено — null.
export function readState(text) {
  const j = (text || '').match(STATE_JSON_RE);
  if (j) {
    try {
      return JSON.parse(j[1]);
    } catch (e) {
      // Повреждённый открытый JSON не мешает прочитать base64, если он тоже есть.
    }
  }
  const m = (text || '').match(STATE_RE);
  if (!m) return null;
  try {
    return decodeState(m[1]);
  } catch (e) {
    return null;
  }
}
// Текст файла без скрытых блоков (для показа в «Моих разборах»).
// Строка отпечатка текста [dt-text]: # (…) (её пишет electron/fingerprint.cjs при сохранении, ADR-2).
export const TEXT_RE = /^\[dt-text\]: # \(([0-9a-f]{64}) ([A-Za-z0-9_-]*)\)[ \t]*(?:\r?\n)?/m;
export const stripState = (text) => (text || '').replace(new RegExp(TEXT_RE.source, 'gm'), '').replace(STATE_JSON_RE, '').replace(STATE_RE, '');

export function toMarkdown(f, { selected, questions, approach, intakeQs }, { forClient } = {}) {
  const date = localDay();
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
