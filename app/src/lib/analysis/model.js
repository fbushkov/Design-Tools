// Модель разбора: пустой разбор и сборка черновика из сохранённых данных.
// Чистый модуль: без React и Electron, проверяется `node --test` (tests/unit).

export const EMPTY = {
  title: '',
  situation: '',
  mode: 'quick',
  scale: '',
  model: [],
  offer: '',
  market: '',
  maturity: {},
  trajectory: '',
  intake: {},
  categories: [],
  problems: [],
  questions: [],
  approach: '',
  plan: null,
  real: true,
  file: '',
  outcome: '',
  savedAt: '',
  goals: {}, // отмеченные критерии «как понять, что стало лучше»: { 'проблема#номер': true }
  planStash: {}, // регламенты по другим подходам: при смене подхода правки не теряются
  aiMatch: null, // подбор проблем по смыслу через ИИ: { matches: [{ id, reason }], model, query }
  savedSig: '', // отпечаток содержимого на момент последнего сохранения в библиотеку
};

// Черновик всегда собирается одинаково, чтобы отпечатки совпадали.
export const makeDraft = (obj) => {
  // Глубокая копия значений по умолчанию: у каждого разбора свои списки и объекты, не общие с EMPTY.
  const d = { ...structuredClone(EMPTY), ...obj };
  // В старых разборах модель — одна строка; теперь можно выбрать несколько.
  if (!Array.isArray(d.model)) d.model = d.model ? [d.model] : [];
  return d;
};
