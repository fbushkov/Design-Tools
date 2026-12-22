// Отпечаток «сохранено»: по нему программа понимает, есть ли несохранённая работа.

// Отпечаток содержимого разбора без служебных полей.
// Пустой список отмеченных критериев в отпечаток не входит: так разборы прежних версий не выглядят изменёнными.
export const sigOf = (f) => {
  const { goals, aiMatch, marks, ...rest } = f; // marks — тексты отмеченного (ADR-6), сами отметки уже в questions и goals
  return JSON.stringify({ ...rest, savedAt: '', savedSig: '', file: '', ...(goals && Object.keys(goals).length ? { goals } : {}), ...(aiMatch ? { aiMatch } : {}) });
};
export const hasContent = (f) => !!(f.situation || '').trim();
// Есть ли в черновике работа, которой нет в файле библиотеки.
export const isDirty = (f) => hasContent(f) && sigOf(f) !== f.savedSig;
