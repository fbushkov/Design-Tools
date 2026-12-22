// Все изменения разбора — именованные действия одной чистой функции (ADR-5).
// Экран только отправляет действия (dispatch) и показывает результат; правила изменения данных — здесь.
import { planTouched } from './plan.js';
import { syncMarks } from './marks.js';

// Смена подхода: регламент с ручной работой откладывается по своему подходу,
// по новому подходу возвращается отложенный регламент или ставится свежий из базы.
export function switchPlan(s, approachId, fresh) {
  const prev = s.plan;
  const stash = { ...(s.planStash || {}) };
  if (prev && planTouched(prev)) stash[prev.approach] = prev;
  const restored = stash[approachId];
  delete stash[approachId];
  return { ...s, planStash: stash, plan: restored || fresh };
}

// Что сказать человеку о смене подхода: 'stashed' — прежний регламент отложен, 'restored' — возвращён прежний, null — ничего.
export function planSwitchKind(s, approachId) {
  if (s.plan && planTouched(s.plan)) return 'stashed';
  return s.planStash?.[approachId] ? 'restored' : null;
}

// Нужно ли собирать регламент: выбран подход, а регламент разбора — по другому подходу или его нет.
export const needsPlanSwitch = (s, approachId) => !!approachId && s.plan?.approach !== approachId;

export function reducer(s, a) {
  switch (a.type) {
    // Поле разбора целиком.
    case 'field':
      return { ...s, [a.k]: a.v };
    // Значение в списке (проблемы, вопросы, категории, модель): есть — убрать, нет — добавить в конец.
    case 'toggle':
      return { ...s, [a.k]: s[a.k].includes(a.v) ? s[a.k].filter((x) => x !== a.v) : [...s[a.k], a.v] };
    // Правка регламента: fn получает текущий регламент; правка помечается, чтобы при смене подхода он не пропал.
    case 'plan':
      return { ...s, plan: { ...a.fn(s.plan), edited: true } };
    case 'switchPlan':
      return switchPlan(s, a.approachId, a.fresh);
    // Сверить отметки с карточками базы по тексту вопросов (ADR-6).
    case 'syncMarks':
      return syncMarks(s, a.byId).f;
    // Записан в библиотеку: имя файла и отпечаток на момент записи.
    case 'saved':
      return { ...s, file: a.file, savedSig: a.savedSig, savedAt: a.savedAt };
    // Новый разбор.
    case 'reset':
      return a.state;
    default:
      throw new Error(`Неизвестное действие разбора: ${a.type}`);
  }
}
