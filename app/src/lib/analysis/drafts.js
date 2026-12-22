// Черновики разборов на этом компьютере (localStorage) — по одному на разбор (план 0.6, этап 5; цель Ц7).
//
// Ключи:
//   dt-draft:file:<имя файла>  черновик сохранённого разбора;
//   dt-draft:new               черновик нового, ещё не сохранённого разбора (он один);
//   dt-draft-current           ключ черновика, открытого в редакторе;
//   dt-draft                   копия открытого черновика — её читает 0.5, если откатиться (цель Ц3);
//                              обновляется при открытии черновика, уходе с экрана и закрытии окна;
//   dt-draft-backup-0.5        копия черновика 0.5, сделанная один раз при переходе на 0.6.
//
// Переход между разборами больше не затирает несохранённую работу: каждый черновик лежит под своим ключом.
// Черновик, в котором нет ничего сверх файла, удаляется при уборке — кроме открытого в редакторе.
import { makeDraft } from './model.js';
import { isDirty } from './sig.js';
import { withoutMarks } from './marks.js';

const PREFIX = 'dt-draft:';
const CURRENT = 'dt-draft-current';
const LEGACY = 'dt-draft';
const BACKUP = 'dt-draft-backup-0.5';
const MIGRATED = 'dt-drafts-v';
export const NEW = 'new';

const local = () => (typeof localStorage === 'undefined' ? null : localStorage);
const get = (store, k) => {
  try {
    return store?.getItem(k) ?? null;
  } catch (e) {
    return null;
  }
};
const put = (store, k, v) => {
  try {
    store?.setItem(k, v);
    return true;
  } catch (e) {
    return false; // хранилище переполнено или недоступно — черновик не записан, но программа работает
  }
};
const drop = (store, k) => {
  try {
    store?.removeItem(k);
  } catch (e) {}
};
const parse = (s) => {
  try {
    return s ? makeDraft(JSON.parse(s)) : null;
  } catch (e) {
    return null;
  }
};

// Ключ черновика по самому разбору: сохранённый — по имени файла, новый — один общий.
export const keyOf = (f) => (f?.file ? `file:${f.file}` : NEW);

// Один раз: черновик 0.5 становится черновиком своего разбора, его копия остаётся под отдельным ключом.
export function migrateDrafts(store = local()) {
  if (!store || get(store, MIGRATED)) return;
  const legacy = get(store, LEGACY);
  if (legacy) {
    put(store, BACKUP, legacy);
    const f = parse(legacy);
    if (f) {
      put(store, PREFIX + keyOf(f), legacy);
      put(store, CURRENT, keyOf(f));
    }
  }
  put(store, MIGRATED, '1');
}

export function currentKey(store = local()) {
  migrateDrafts(store);
  return get(store, CURRENT) || NEW;
}

// Черновик по ключу; по умолчанию — открытый в редакторе. Нет черновика — пустой разбор.
export function readDraft(key, store = local()) {
  const k = key || currentKey(store);
  return parse(get(store, PREFIX + k)) || makeDraft({});
}

// Черновик сохранённого разбора, если он есть.
export const draftFor = (file, store = local()) => parse(get(store, PREFIX + `file:${file}`));

// Запись из редактора: черновик под своим ключом, он же становится открытым.
// На каждую правку — одна запись; ключ открытого пишется, только когда меняется.
// Возвращает false, если записать не удалось: экран обязан сказать об этом (аудит 0.6, № 7).
// Копию для 0.5 (mirror: true) редактор пишет при уходе с экрана и закрытии окна, а не на каждую букву.
export function saveCurrentDraft(f, store = local(), { mirror = false } = {}) {
  migrateDrafts(store);
  const json = JSON.stringify(f);
  const key = PREFIX + keyOf(f);
  // Не хватило места — освобождаем его от черновиков, в которых нет ничего сверх файла, и пробуем ещё раз.
  // Копия для 0.5 повторяет черновик, при нехватке места она тоже лишняя.
  let ok = put(store, key, json);
  if (!ok) {
    pruneDrafts(store);
    drop(store, LEGACY);
    ok = put(store, key, json);
  }
  if (!ok) return false;
  if (get(store, CURRENT) !== keyOf(f)) put(store, CURRENT, keyOf(f));
  if (mirror) put(store, LEGACY, JSON.stringify(withoutMarks(f)));
  return true;
}

// Записать черновик, не открывая его (правки из «Моих разборов»: итог, удаление файла).
export function putDraft(f, store = local()) {
  migrateDrafts(store);
  const json = JSON.stringify(f);
  put(store, PREFIX + keyOf(f), json);
  if (get(store, CURRENT) === keyOf(f)) put(store, LEGACY, JSON.stringify(withoutMarks(f)));
}

// Открыть черновик в редакторе (при следующем показе экрана разбора). false — открыть не удалось.
export function openDraft(f, store = local()) {
  const ok = saveCurrentDraft(f, store, { mirror: true });
  if (ok) pruneDrafts(store);
  return ok;
}

export function removeDraft(key, store = local()) {
  drop(store, PREFIX + key);
}

// Все черновики: [{ key, f }].
export function listDrafts(store = local()) {
  if (!store) return [];
  migrateDrafts(store);
  const out = [];
  for (let i = 0; i < store.length; i++) {
    const k = store.key(i);
    if (!k || !k.startsWith(PREFIX)) continue;
    const f = parse(get(store, k));
    if (f) out.push({ key: k.slice(PREFIX.length), f });
  }
  return out.sort((a, b) => a.key.localeCompare(b.key));
}

// Черновики с работой, которой нет в библиотеке.
export const dirtyDrafts = (store = local()) => listDrafts(store).filter((d) => isDirty(d.f));

// Уборка: черновики без несохранённой работы не нужны — кроме открытого в редакторе.
export function pruneDrafts(store = local()) {
  const cur = currentKey(store);
  for (const d of listDrafts(store)) if (d.key !== cur && !isDirty(d.f)) removeDraft(d.key, store);
}
