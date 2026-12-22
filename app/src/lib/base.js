// Индексация базы: разделы карточек, ссылки на источники, подбор проблем и подходов.

export function sections(body) {
  const out = {};
  const parts = ('\n' + body).split(/\n## /);
  out._intro = parts[0].trim();
  for (const p of parts.slice(1)) {
    const nl = p.indexOf('\n');
    const title = (nl < 0 ? p : p.slice(0, nl)).trim();
    out[title] = nl < 0 ? '' : p.slice(nl + 1).trim();
  }
  return out;
}

export function sectionStarting(secs, prefix) {
  const key = Object.keys(secs).find((k) => k.toLowerCase().startsWith(prefix.toLowerCase()));
  return key ? secs[key] : '';
}

// Строки markdown-таблицы -> массив массивов ячеек (без заголовка и разделителя).
export function tableRows(md) {
  const lines = md.split('\n').filter((l) => l.trim().startsWith('|'));
  if (lines.length < 3) return [];
  return lines.slice(2).map((l) =>
    l
      .trim()
      .replace(/^\||\|$/g, '')
      .split('|')
      .map((c) => c.trim())
  );
}

export function listItems(md) {
  const items = [];
  let cur = null;
  for (const line of md.split('\n')) {
    const m = line.match(/^[-*]\s+(.*)$/) || line.match(/^\d+\.\s+(.*)$/);
    if (m) {
      if (cur) items.push(cur);
      cur = m[1];
    } else if (cur && /^\s{2,}\S/.test(line)) {
      cur += ' ' + line.trim();
    } else if (cur && line.trim() === '') {
      items.push(cur);
      cur = null;
    }
  }
  if (cur) items.push(cur);
  if (!items.length && md.trim()) return md.split(/\n\s*\n/).map((s) => s.trim()).filter(Boolean);
  return items;
}

export function firstParagraph(md, max = 420) {
  const p = (md || '').split(/\n\s*\n/).find((x) => x.trim() && !x.trim().startsWith('|')) || '';
  return p.length > max ? p.slice(0, max).replace(/\s+\S*$/, '') + '…' : p;
}

// ---------- Таксономия ----------

export function parseTaxonomy(md) {
  const categories = [];
  for (const m of md.matchAll(/^\|\s*`([a-z-]+)`\s*—\s*([^|]+)\|\s*([^|]*)\|\s*([^|]*)\|/gm)) {
    if (/^(management|process|product|data|ai|integration)$/.test(m[1])) continue;
    categories.push({ id: m[1], title: m[2].trim(), directions: m[3].trim(), symptoms: m[4].trim() });
  }
  const directions = [];
  for (const m of md.matchAll(/^-\s*`([a-z-]+)`\s*—\s*(.+)$/gm)) {
    if (/^(scale|model|offer|market|strategic|operational|product|growing|aging)$/.test(m[1])) continue;
    directions.push({ id: m[1], title: m[2].trim() });
  }
  const axes = [];
  for (const m of md.matchAll(/^\|\s*`(management|process|product|data|ai|integration)`\s*—\s*([^|]+)\|([^\n]+)$/gm)) {
    const levels = m[3].split('|').map((s) => s.trim()).filter(Boolean);
    axes.push({ id: m[1], title: m[2].trim(), levels });
  }
  const greiner = [];
  const g = md.split('### Ось `management` по Грейнеру')[1];
  if (g) for (const r of tableRows(g)) if (/^\d$/.test(r[0])) greiner.push({ level: Number(r[0]), phase: r[1], crisis: r[2] });
  const typeLine = (k) => {
    const line = md.split('\n').find((l) => l.startsWith('- `' + k + '`')) || '';
    return [...line.replace(/^- `[a-z]+`\s*—\s*/, '').matchAll(/`([a-z0-9-]+)`(?:\s*\(([^)]*)\))?/g)].map((x) => ({ id: x[1], note: x[2] || '' }));
  };
  const contours = [];
  const categoryContours = {};
  const cb = md.split('## Контуры бизнеса')[1]?.split('\n## ')[0] || '';
  for (const m of cb.matchAll(/^-\s*`([a-z-]+)`\s*—\s*(.+)$/gm)) contours.push({ id: m[1], title: m[2].split(':')[0].trim(), note: m[2].trim() });
  for (const m of cb.matchAll(/^\|\s*`([a-z-]+)`\s*\|\s*([^|]+)\|/gm)) categoryContours[m[1]] = m[2].split(',').map((x) => x.trim());
  return {
    contours,
    categoryContours,
    categories,
    directions,
    axes,
    greiner,
    scale: typeLine('scale'),
    model: typeLine('model'),
    offer: typeLine('offer'),
    market: typeLine('market'),
  };
}

// ---------- Ссылки на источники ----------

const norm = (s) =>
  s
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/[^a-zа-я]/g, '');
const key5 = (s) => norm(s).slice(0, 5);
const exactKey = (s) => (norm(s).length < 3 || /\d/.test(s) ? '=' + s.toLowerCase().replace(/ё/g, 'е') : null);

// Имена, по которым узнаётся источник: фамилии из cite («Эпштейн, Манцони 2006») и поле cite_also карточки
// источника — соавторы и авторы глав, которых в cite нет («Капур», «Колмейер»).
export function citeNames(source) {
  const cite = String(source.data.cite || '');
  const first = cite.split(/[\s,]/)[0];
  const rest = [...cite.slice(first.length).matchAll(/[А-ЯЁ][а-яё][\p{L}'’-]*/gu)].map((m) => m[0]);
  return [first, ...rest, ...[].concat(source.data.cite_also || []).map(String)].filter(Boolean);
}

export function buildCiteIndex(sources) {
  const byKey = new Map();
  const add = (k, s) => {
    if (!byKey.has(k)) byKey.set(k, []);
    if (!byKey.get(k).includes(s)) byKey.get(k).push(s);
  };
  for (const s of sources) {
    add('#' + s.id, s);
    for (const name of citeNames(s)) {
      // Короткие имена («Ли»), сокращения («HDL») и имена с цифрами («152-ФЗ») ищутся целым словом.
      const exact = exactKey(name) || (/^[A-ZА-ЯЁ]{3,}$/.test(name) && norm(name).length < 5 ? '=' + name.toLowerCase() : null);
      add(exact || key5(name), s);
      // Фамилии из трёх-четырёх букв склоняются: «у Блока», «Хиллом».
      if (!exact && norm(name).length < 5) for (const e of SHORT_ENDINGS) add(norm(name) + e, s);
    }
  }
  return byKey;
}
const SHORT_ENDINGS = ['а', 'у', 'е', 'о', 'ы', 'ом', 'ем', 'ым', 'ов'];

// Источники, которым подходит слово. prev — текст перед словом: «Майк Ли» и «Майка Ли» — не Ли 2004.
function sourcesByWord(index, w, prev = '') {
  const low = w.toLowerCase().replace(/ё/g, 'е');
  const exact = index.get('=' + low);
  if (exact) return /^[а-я]{1,2}$/.test(low) && /(?:^|[^\p{L}])[А-ЯЁ][а-яё]+\s$/u.test(prev) ? null : exact;
  if (!/^[A-ZА-ЯЁ][\p{L}'’-]{2,}$/u.test(w)) return null;
  const k = norm(w);
  return index.get(k.slice(0, 5)) || null;
}

function pickSource(list, text, preferIds) {
  if (list.length === 1) return list[0].id;
  // Несколько источников одного автора: сначала по году, затем по соавтору, затем по списку карточки.
  const year = text.match(/(19|20)\d\d/);
  if (year) {
    const hit = list.find((s) => String(s.data.year) === year[0]);
    if (hit) return hit.id;
  }
  const withCo = list.find((s) => /\sи\s/.test(s.data.cite) && new RegExp(String(s.data.cite).split(/\sи\s/)[1].split(' ')[0]).test(text));
  if (withCo) return withCo.id;
  const pref = list.find((s) => preferIds.includes(s.id));
  if (pref) return pref.id;
  const solo = list.find((s) => !/\sи\s/.test(s.data.cite));
  return (solo || list[0]).id;
}

const WORD = /([A-ZА-ЯЁ0-9][\p{L}\d'’-]*)/gu;
function resolveAuthor(index, text, preferIds) {
  // Источник назван своим id: «(`rumelt-2011-good-bad-strategy`, с. 146)».
  const byId = [...text.matchAll(/`([a-z0-9-]+)`/g)].map((m) => index.get('#' + m[1])).filter(Boolean).pop();
  if (byId) return byId[0].id;
  // «Каган у Уодтке, с. 124»: страница — из книги Уодтке.
  const via = text.match(/(?:^|\s)у\s+([А-ЯЁ][\p{L}'’-]+)(?:\s+\d{4})?,\s*$/u);
  const viaList = via && sourcesByWord(index, via[1]);
  if (viaList) return pickSource(viaList, text.slice(via.index), preferIds);
  for (const m of text.matchAll(WORD)) {
    const list = sourcesByWord(index, m[1], text.slice(0, m.index));
    if (list) return pickSource(list, text, preferIds);
  }
  return null;
}

// Фамилия вплотную к странице, которой нет ни у одного источника: «(Иванов, с. 12)».
// Книга неизвестна, и ссылка на соседнюю по тексту открыла бы чужую страницу (аудит 0.6, № 8).
// Названия компаний (латиница, «США») сюда не входят: это примеры из той же книги.
const unknownAuthor = (text) => (text.match(/(?:^|[^\p{L}])([А-ЯЁ][а-яё'’-]{2,})(?:\s+(?:19|20)\d\d)?,\s*$/u) || [])[1] || null;

// Предложение, в котором стоит ссылка, до неё.
const sentenceOf = (before) => before.split(/\n|[.!?]\**\s+(?=[*«(]*[A-ZА-ЯЁ])/).pop();

// Автор, названный в том же предложении ближе всего к ссылке: «Моллик сам оговаривает, что картина не ясна (с. 148)».
function lastAuthor(index, before, preferIds) {
  const s = sentenceOf(before).replace(/\[[^\]]*\]\([^)]*\)/g, '').replace(/`[^`]*`/g, '');
  const hit = [...s.matchAll(WORD)].map((w) => sourcesByWord(index, w[1], s.slice(0, w.index))).filter(Boolean).pop();
  return hit ? pickSource(hit, s, preferIds) : null;
}

// Другой автор, о котором предложение: «Седдон считает… (с. 5)», «У Седдона… (с. 5)». Метка «**Седдон.**» перед предложением не в счёт.
function sentenceAuthor(index, before, preferIds, selfId) {
  const start = sentenceOf(before);
  const m = start.match(/^[\s*-]*(?:У\s+)?([А-ЯЁ][\p{L}'’-]+)/u);
  const list = m && sourcesByWord(index, m[1]);
  if (!list) return null;
  // «Леденёва объясняет это приватизацией, Кордонский — аномией (с. 37)» в карточке Кордонского: страница его.
  const self = [...start.matchAll(WORD)].some((w) => sourcesByWord(index, w[1], start.slice(0, w.index))?.some((s) => s.id === selfId));
  return self ? null : pickSource(list, start, preferIds);
}

// Превращает «(Румельт, с. 9, 15–17)», «с. 12» и «гл. 6» в ссылки cite:<id>:<page> и cite:<id>:ch<N>.
// Страница после главы («гл. 9, с. 263») несёт номер главы: cite:<id>:263:ch9 — для книг без номеров страниц.
export function linkifyCitations(body, card, index) {
  const preferIds = [...(card.data.sources || []), card.kind === 'source' ? card.id : null].filter(Boolean);
  const fallback = card.kind === 'source' ? card.id : (card.data.sources || [])[0] || null;
  const nums = '\\d+(?:\\s*[–-]\\s*\\d+)?(?:\\s*,\\s*\\d+(?:\\s*[–-]\\s*\\d+)?)*';
  const re = new RegExp(`(?<![a-zа-яё])(с\\.\\s*|[Гг]л\\.\\s*)(${nums})`, 'g');
  let out = '';
  let last = 0;
  let paraAuthor = null;
  let chapter = null; // { id, n, end } — последняя глава в этой же скобке
  let m;
  while ((m = re.exec(body))) {
    const before = body.slice(last, m.index);
    if (/\n\s*\n/.test(before)) paraAuthor = null;
    const window = body.slice(Math.max(0, m.index - 90), m.index);
    const cut = Math.max(window.lastIndexOf('('), window.lastIndexOf(';'), window.lastIndexOf('|'), window.lastIndexOf('\n'));
    const seg = window.slice(cut + 1);
    // Внутри кода — если от начала строки обратных кавычек нечётное число: «`card-id`, с. 5» — уже снаружи.
    const line = body.slice(body.lastIndexOf('\n', m.index - 1) + 1, m.index);
    const insideLink = /\]\([^)]*$/.test(window) || (line.split('`').length - 1) % 2 === 1;
    let id = insideLink ? null : resolveAuthor(index, seg.replace(/\[[^\]]*\]\([^)]*\)/g, ''), preferIds);
    if (id) paraAuthor = id;
    else if (!insideLink) {
      // В карточке источника страница без имени — её собственная, даже если выше назван другой автор.
      // Исключение — предложение о нём: «У Бриньолфссона навык рос (с. 29)».
      if (card.kind === 'source') id = sentenceAuthor(index, body.slice(Math.max(0, m.index - 600), m.index), preferIds, card.id) || card.id;
      else id = unknownAuthor(seg) ? null : lastAuthor(index, body.slice(Math.max(0, m.index - 600), m.index), preferIds) || paraAuthor || fallback;
    }
    // «Кауфман, изд. 2020, с. 371»: у другого издания свои страницы и свой текст в библиотеке (поле editions источника).
    const edition = id && seg.match(/изд\.\s*(\d{4})/);
    if (edition) id = index.get('#' + id)?.[0]?.data.editions?.[edition[1]] || id;
    out += before + m[1];
    const isChapter = /^[Гг]л/.test(m[1]);
    if (!id) out += m[2];
    else if (isChapter) {
      out += m[2].replace(/(\d+)(\s*[–-]\s*\d+)?/g, (all, a) => `[${all}](cite:${id}:ch${a})`);
      chapter = { id, n: m[2].match(/\d+/)[0], end: m.index + m[0].length };
    } else {
      // Глава относится к странице, если стоит прямо перед ней: «гл. 9, с. 263».
      const near = chapter && chapter.id === id && /^[\s,]*$/.test(body.slice(chapter.end, m.index)) ? `:ch${chapter.n}` : '';
      out += m[2].replace(/(\d+)(\s*[–-]\s*\d+)?/g, (all, a) => `[${all}](cite:${id}:${a}${near})`);
    }
    last = m.index + m[0].length;
  }
  return out + body.slice(last);
}

// ---------- Подбор ----------

const STOP = new Set(['челов', 'говор', 'хочет', 'самом', 'други', 'часть', 'назад', 'думае', 'проси', 'готов', 'котор', 'чтобы', 'этого', 'когда', 'потом', 'очень', 'всего', 'только', 'между', 'после', 'сейча', 'компа', 'котор', 'нужно', 'может', 'будет', 'также', 'через', 'своих', 'свою', 'своей', 'этому', 'именн', 'более', 'теперь']);

// Синонимы: слова заказчика -> слова карточек базы. Пополнять по итогам разборов.
const SYNONYMS = [
  // ИИ: аббревиатура короче четырёх букв и названия сервисов сводятся к одному слову.
  [/(?<![\p{L}])(ИИ|AI)(?![\p{L}])|нейросет\S*|ChatGPT|DeepSeek|Copilot|GigaChat|YandexGPT|чат-бот\S*|чатбот\S*|LLM|генеративн\S*/giu, 'нейросеть'], // одно слово, чтобы ИИ не весил вдвое,
  [/без проверки|не проверя\S*|вслепую|слепо|перестал\S* (им |ей |ими )?пользова\S*|не доверя\S*|недовер\S*/gi, 'доверие проверки ошибки'],
  [/поставщик\S*|вендор\S*|подрядчик\S*|интегратор\S*|обещает (точност|эффект|рост|сокращ)\S*/gi, 'купили внедрили эффекта'],
  [/напуган\S*|боят\S*|страх\S*|сократ\S* штат\S*|сокращени\S* штат\S*|сократ\S* люд\S*|увольн\S*/gi, 'сопротивление страх'],
  [/отказыва\S* (работать|пользоваться|переходить)|по-старому|бумажн\S* журнал\S*|в своих таблицах|продолжают вести/gi, 'сопротивление саботируют'],
  [/отказыва\S* от (сервиса|подписки|услуг\S*)|отписыва\S*|не продлева\S*|подписчик\S*/gi, 'клиенты уходят'],
  [/скриншот\S*|экран\S* сотрудник\S*|трекер\S*|камер\S* (в офисе|наблюдени\S*)|запис\S* экран\S*|мониторинг\S* сотрудник\S*/gi, 'слежка контроль'],
  [/однотипн\S*|по шаблону|руками|копипаст\S*|перебива\S*|вручную/gi, 'рутина ручная работа'],
  [/сам решает|решает вс\S*|все вопросы через|без него ничего|всё через (него|неё|собственника|основателя)/gi, 'решения одной точке собственник'],
  [/основател\S*|гендиректор\S*|директор\S*|владел\S*|первое лицо|первого лица|руководств\S* наверху/gi, 'собственник решения наверху'],
  [/подписыва\S* вс\S*|согласу\S*|согласован\S*|утвержда\S*/gi, 'решения наверху согласование'],
  [/не стыку\S*|стыков\S*|пересыла\S*|передают друг другу|между отдел\S*|между подразделени\S*/gi, 'подразделение отдел это не к нам'],
  [/по (два|три|несколько|нескольку) раз\S*|повторно|снова звон\S*/gi, 'повторяет повторные обращения'],
  [/тайком|втихую|тайно|свои инструменты/gi, 'скрыто используют'],
  [/уход\S* клиент\S*|отток\S*|удержани\S*|не возвраща\S*/gi, 'клиенты уходят повторной покупки'],
  [/долго выход\S*|выходят за \d+ месяц\S*|time.to.market|медленн\S* запуск\S*/gi, 'медленный поток очередь передачи'],
];

function stemsUncached(text) {
  text = (text || '').replace(/процент\S*/gi, ' ');
  for (const [re, canon] of SYNONYMS) text = text.replace(re, (m) => m + ' ' + canon);
  return new Set(
    norm(' ' + (text || '').replace(/[^\p{L}\s]/gu, ' ') + ' ')
      ? (text || '')
          .toLowerCase()
          .replace(/ё/g, 'е')
          .split(/[^a-zа-я]+/)
          .filter((w) => w.length >= 4)
          .map((w) => w.slice(0, 5))
          .filter((w) => !STOP.has(w))
      : []
  );
}

// Подбор проблем и подходов берёт основы одного и того же текста ситуации; последний результат хранится.
// Множество не изменяется вызывающими, поэтому его можно отдавать повторно.
let lastStems = { text: null, set: null };
export function stems(text) {
  if (text !== lastStems.text) lastStems = { text, set: stemsUncached(text) };
  return lastStems.set;
}

// Основы слов карточек зависят только от самих карточек, а запрос меняется на каждое нажатие клавиши.
// Поэтому они считаются один раз на загруженную базу: ключ — сам список карточек (после «Обновить базу» он новый).
const problemDocs = new WeakMap();
function problemIndex(problems) {
  let ix = problemDocs.get(problems);
  if (!ix) {
    const docs = problems.map((p) => {
      const s = sections(p.body);
      const text = [p.data.title, s['Как выглядит'], (p.data.tags || []).join(' '), s['Почему так происходит']?.slice(0, 1500)].join(' ');
      return { p, st: stems(text), title: stems([p.data.title, (p.data.tags || []).join(' ')].join(' ')) };
    });
    const df = new Map();
    for (const d of docs) for (const w of d.st) df.set(w, (df.get(w) || 0) + 1);
    ix = { docs, df };
    problemDocs.set(problems, ix);
  }
  return ix;
}

export function scoreProblems(problems, query, chosenCategories = []) {
  const { docs, df } = problemIndex(problems);
  const q = stems(query);
  return docs
    .map(({ p, st, title }) => {
      let score = 0;
      const hits = [];
      for (const w of q)
        // Слово из половины карточек и больше не различает проблемы, если это не слово из названия.
        if (st.has(w) && (title.has(w) || (df.get(w) || 0) < docs.length / 2)) {
          // Совпадение с названием или тегами проблемы весит вдвое: это её главные слова.
          score += Math.log(1 + docs.length / (df.get(w) || 1)) * (title.has(w) ? 2 : 1);
          hits.push(w);
        }
      const cats = [].concat(p.data.category || []);
      if (cats.some((c) => chosenCategories.includes(c))) score += 8;
      return { problem: p, score, hits };
    })
    .sort((a, b) => b.score - a.score);
}

export function maturityFit(approach, maturity) {
  const min = approach.data.maturity_min || {};
  const gaps = Object.entries(min)
    .filter(([axis, lvl]) => maturity[axis] && Number(maturity[axis]) < Number(lvl))
    .map(([axis, lvl]) => `${axis} ≥ ${lvl}`);
  return { ok: gaps.length === 0, gaps };
}

// Органично или вредно на уровне management по полям stages_fit / stages_harm.
export function stageFit(approach, level) {
  if (!level) return null;
  const fit = [].concat(approach.data.stages_fit || []).map(Number);
  const harm = [].concat(approach.data.stages_harm || []).map(Number);
  if (harm.includes(Number(level))) return 'harm';
  if (fit.includes(Number(level))) return 'fit';
  return null;
}

// Основы слов подхода (название, теги, «Когда работает») — один раз на карточку.
const approachDocs = new WeakMap();
function approachStems(a) {
  let st = approachDocs.get(a);
  if (!st) {
    st = stems([a.data.title, (a.data.tags || []).join(' '), sections(a.body)['Когда работает']].join(' '));
    approachDocs.set(a, st);
  }
  return st;
}

export function rankApproaches(base, selectedProblems, query, maturity, ctx = {}) {
  const byId = new Map(base.approaches.map((a) => [a.id, a]));
  const counts = new Map();
  for (const p of selectedProblems) for (const id of p.data.approaches || []) counts.set(id, (counts.get(id) || 0) + 1);
  const cats = selectedProblems.flatMap((p) => [].concat(p.data.category || []));
  for (const a of base.approaches) {
    const solves = a.data.solves || [];
    const n = solves.filter((c) => cats.includes(c) || selectedProblems.some((p) => p.id === c)).length;
    if (n) counts.set(a.id, (counts.get(a.id) || 0) + n * 0.5);
  }
  const q = stems(query);
  return [...counts.entries()]
    .map(([id, c]) => {
      const a = byId.get(id);
      if (!a) return null;
      const st = approachStems(a);
      let text = 0;
      for (const w of q) if (st.has(w)) text += 1;
      const fit = maturityFit(a, maturity);
      const stage = stageFit(a, maturity.management);
      // Инструменты только для ИТ-разработки опускаем, если бизнес не ИТ-продукт.
      const itOnly = (a.data.tags || []).includes('devops');
      const itPenalty = itOnly && ctx.offer !== 'it-product' ? (ctx.offer ? 4 : 2) : 0;
      const bonus = stage === 'harm' ? -6 : stage === 'fit' ? 2 : 0;
      const refs = selectedProblems.filter((p) => (p.data.approaches || []).includes(id)).length;
      return { approach: a, score: c * 3 + text - (fit.ok ? 0 : 2) + bonus - itPenalty, refs, fit, stage, itOnly };
    })
    .filter(Boolean)
    .sort((x, y) => y.score - x.score);
}

export function citesIn(text, index) {
  const ids = new Set();
  for (const m of (text || '').matchAll(/([A-ZА-ЯЁ][\p{L}'’-]{2,})/gu)) {
    const list = index.get(key5(m[1]));
    if (list) list.forEach((s) => ids.add(s.id));
  }
  return [...ids];
}

export function slug(s) {
  const map = { а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'e', ж: 'zh', з: 'z', и: 'i', й: 'y', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'h', ц: 'c', ч: 'ch', ш: 'sh', щ: 'sch', ы: 'y', э: 'e', ю: 'yu', я: 'ya' };
  return (s || 'razbor')
    .toLowerCase()
    .split('')
    .map((c) => (map[c] !== undefined ? map[c] : c))
    .join('')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 40) || 'razbor';
}
