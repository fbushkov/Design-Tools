// Регламент: сборка из карточек базы, разница с разбором, дополнение, черновик ИИ.
import { sections, listItems } from '../base.js';

export const uid = () => Math.random().toString(36).slice(2, 9);

// Адресаты вопросов сводятся в несколько групп, чтобы регламент оставался читаемым.
export const WHO_GROUPS = [
  { title: 'Данные и документы', re: /данн|запис|журнал|график|документ|подшивк|истори|аналитик|отчёт|отчет|выгрузк|метрик/i },
  { title: 'Клиенты', re: /клиент|покупател|пользовател/i },
  { title: 'Сотрудники и команды', re: /сотрудник|команд|исполнит|участник|групп|мастер|оператор|инженер|работник|анонимно|старожил|функци|маркетинг|сервис|служб|проектиру/i },
  { title: 'Руководители среднего звена', re: /руководител[а-я]* (участк|отдел|команд|процесс|пилот|внедрен|разработ)|зам|мидл|среднего звена|продакт/i },
  { title: 'Собственник и первые лица', re: /собственник|основател|директор|первое лицо|руководств|руководител/i },
];
// Порядок в регламенте: от тех, кто заказал изменения, к данным.
export const WHO_ORDER = ['Собственник и первые лица', 'Руководители среднего звена', 'Сотрудники и команды', 'Клиенты', 'Данные и документы', 'Прочее'];
export const whoGroup = (who) => (WHO_GROUPS.find((g) => g.re.test(who || '')) || { title: 'Прочее' }).title;

export const INTAKE_TITLE = 'Уточнить у заказчика';
export const diagTitle = (g) => `Диагностика: ${g.toLowerCase()}`;
export const qText = (q) => `${q.q}${q.who ? ` — _${q.who}_` : ''}${q.src ? ` (${q.src})` : ''}`;
// Пункт регламента. src — откуда он взят («q:<вопрос>» или «intake:<номер>»), чтобы регламент можно было дополнять без потери правок.
export const mkItem = (x) => (typeof x === 'string' ? { id: uid(), text: x, done: false } : { id: uid(), text: x.text, done: false, src: x.src });
export const mkStep = (title, hint, card, items, extra = {}) => ({ id: uid(), title, hint, card, note: '', items: items.map(mkItem), ...extra });

// Черновик регламента из карточек базы: подход + выбранные проблемы + отмеченные вопросы.
export function planFromBase(approach, selected, questions, checked, unanswered) {
  const s = sections(approach.body);
  const steps = [];
  if (unanswered.length) steps.push(mkStep(INTAKE_TITLE, 'Вопросы уточнения без ответа', approach.id, unanswered.map((x) => ({ text: x.q, src: `intake:${x.n}` })), { group: 'intake' }));
  const qs = questions.filter((q) => checked.includes(q.key));
  const useQs = qs.length ? qs : questions.slice(0, 6);
  const byGroup = {};
  for (const q of useQs) (byGroup[whoGroup(q.who)] ||= []).push(q);
  for (const g of WHO_ORDER)
    if (byGroup[g])
      steps.push(mkStep(diagTitle(g), 'Вопросы и проверяемые гипотезы', byGroup[g][0].problem.id, byGroup[g].map((q) => ({ text: qText(q), src: `q:${q.key}` })), { group: g }));
  const tools = listItems(s['Инструменты'] || '').filter((t) => !/шаблона пока нет/i.test(t));
  const useEssence = tools.length < 2;
  const apply = useEssence ? [...tools, ...(s['Суть'] || '').split(/\n\s*\n/).map((x) => x.trim()).filter((x) => x && !x.startsWith('|'))] : tools;
  steps.push(
    mkStep(
      `Применить: ${approach.data.title.split(' — ')[0]}`,
      useEssence ? 'Инструменты в карточке ещё не описаны — шаги собраны из раздела «Суть», уточните их' : 'Инструменты подхода',
      approach.id,
      apply
    )
  );
  const risks = listItems(s['Где ломается']);
  if (risks.length) steps.push(mkStep('Проверить риски', 'Где подход ломается', approach.id, risks));
  return { approach: approach.id, source: 'base', summary: '', steps };
}

// Пункт без src (разборы до 0.4) — тот же вопрос, даже если в карточке с тех пор поправили адресата, автора или страницу:
// сравнивается сам вопрос, без хвоста « — _кому_ (источник)», который дописывает qText.
const asks = (text, q) => text.startsWith(q) && /^( — _| \(|$)/.test(text.slice(q.length));

// Чем регламент отстал от разбора: add — отмеченные вопросы и уточнения, которых в нём нет;
// drop — невыполненные пункты, чьи вопросы сняты или на которые уже есть ответ.
export function planDiff(plan, questions, checked, unanswered) {
  if (!plan || plan.source === 'ai') return { add: [], drop: [] };
  const items = plan.steps.flatMap((st) => st.items);
  const have = new Set(items.map((i) => i.src).filter(Boolean));
  const texts = items.map((i) => i.text);
  const skipped = new Set(plan.skipped || []);
  const expected = [
    ...unanswered.map((x) => ({ src: `intake:${x.n}`, text: x.q, group: 'intake' })),
    ...(checked.length ? questions.filter((q) => checked.includes(q.key)).map((q) => ({ src: `q:${q.key}`, text: qText(q), q: q.q, group: whoGroup(q.who), card: q.problem.id })) : []),
  ];
  const want = new Set(expected.map((e) => e.src));
  return {
    add: expected.filter((e) => !have.has(e.src) && !skipped.has(e.src) && !texts.some((x) => asks(x, e.q || e.text))),
    drop: items.filter((i) => i.src && !i.done && !want.has(i.src) && !skipped.has(i.src) && (i.src.startsWith('intake:') || checked.length > 0)),
  };
}

// Дополнить регламент по разнице: новые пункты встают в свои шаги, лишние невыполненные уходят. Остальное не трогается.
export function applyPlanDiff(plan, { add, drop }, approachId) {
  const gone = new Set(drop.map((i) => i.id));
  let steps = plan.steps.map((st) => ({ ...st, items: st.items.filter((i) => !gone.has(i.id)) }));
  // Шаг, собранный из базы и оставшийся пустым без заметки, не нужен.
  steps = steps.filter((st, i) => st.items.length || st.note || !plan.steps[i].items.length || !(st.group || st.title === INTAKE_TITLE || st.title.startsWith('Диагностика:')));
  for (const e of add) {
    const title = e.group === 'intake' ? INTAKE_TITLE : diagTitle(e.group);
    let st = steps.find((x) => x.group === e.group || x.title === title);
    if (!st) {
      st = mkStep(title, e.group === 'intake' ? 'Вопросы уточнения без ответа' : 'Вопросы и проверяемые гипотезы', e.card || approachId, [], { group: e.group });
      if (e.group === 'intake') steps.unshift(st);
      else {
        // После шагов уточнения и диагностики, в принятом порядке адресатов.
        const rank = (x) => (x.group === 'intake' || x.title === INTAKE_TITLE ? -1 : x.group || x.title.startsWith('Диагностика:') ? WHO_ORDER.indexOf(x.group || 'Прочее') : 99);
        let at = 0;
        steps.forEach((x, i) => {
          if (rank(x) <= WHO_ORDER.indexOf(e.group)) at = i + 1;
        });
        steps.splice(at, 0, st);
      }
    }
    st.items = [...st.items, mkItem(e)];
  }
  return { ...plan, steps };
}

// Есть ли в регламенте ручная работа: отметки, заметки, свои или изменённые пункты, черновик ИИ.
export function planTouched(plan) {
  return plan.source === 'ai' || plan.edited || plan.steps.some((st) => st.note || st.items.some((i) => i.done));
}

export function planFromAI(approach, data, model) {
  const mk = (title, hint, texts) => ({ id: uid(), title, hint, card: approach.id, note: '', items: texts.map((text) => ({ id: uid(), text, done: false })) });
  const steps = [];
  if (data.questions_to_client?.length) steps.push(mk('Уточнить у заказчика', 'Предложено ИИ', data.questions_to_client));
  for (const st of data.steps || []) steps.push(mk(st.title, st.why, st.items || []));
  if (data.risks?.length) steps.push(mk('Риски', 'Предложено ИИ', data.risks));
  return { approach: approach.id, source: 'ai', model, summary: data.summary || '', steps };
}
