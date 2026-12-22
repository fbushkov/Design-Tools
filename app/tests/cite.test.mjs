// Ссылки на страницы: каждый источник находится по своему `cite`, и в настоящих карточках
// имя перед страницей совпадает с книгой, которую открывает ссылка.
// Запуск: node tests/cite.test.mjs (база — соседняя папка ../ или DT_BASE_DIR).
import { readFileSync, readdirSync } from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { createRequire } from 'module';
import { buildCiteIndex, linkifyCitations, citeNames } from '../src/lib/base.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const baseDir = process.env.DT_BASE_DIR || path.resolve(root, '..');
const dir = path.join(baseDir, 'sources');
const sources = readdirSync(dir)
  .filter((f) => f.endsWith('.md'))
  .map((f) => {
    const t = readFileSync(path.join(dir, f), 'utf8');
    const get = (k) => (t.match(new RegExp(`^${k}:\\s*(.+)$`, 'm')) || [])[1]?.trim().replace(/^["']|["']$/g, '');
    return { id: f.slice(0, -3), kind: 'source', data: { cite: get('cite') || '', year: get('year') || '' } };
  });
const index = buildCiteIndex(sources);
// Карточка-приманка: её первый источник не должен перехватывать чужие ссылки.
const decoy = sources.find((s) => s.data.cite);
let bad = 0;
for (const s of sources.filter((x) => x.data.cite)) {
  for (const text of [`(${s.data.cite}, с. 5)`, `(${s.data.cite.replace(/\s*\d{4}$/, '')} ${s.data.year}, с. 5)`]) {
    const other = sources.find((x) => x.id !== s.id && x.data.cite) || decoy;
    const card = { id: 'test', kind: 'approach', data: { sources: [other.id] } };
    const got = (linkifyCitations(text, card, index).match(/cite:([^:)]+):/) || [])[1];
    if (got !== s.id) {
      bad++;
      console.log(`НЕ ТА КНИГА: «${text}» → ${got}, ожидалось ${s.id}`);
    }
  }
}

// ---------- Настоящие карточки базы ----------
// Имена выше берутся из самого cite, поэтому описка в тексте карточки («Магретта» при cite «Маргретта») там не видна:
// так 0.4–0.6-beta.1 открывали чужие книги (аудит 0.6, № 8). Здесь проверяются ссылки в текстах карточек.
const { loadBase } = createRequire(import.meta.url)('../electron/data.cjs');
const base = loadBase(path.resolve(dir, '..'), null);
const real = buildCiteIndex(base.sources);
const low = (s) => s.toLowerCase().replace(/ё/g, 'е');
// Своя таблица имён, без правил программы: имя без окончания → источники.
const names = base.sources.flatMap((s) => citeNames(s).filter((n) => /^[А-ЯЁ][а-яё]/.test(n)).map((n) => ({ n: low(n), stem: low(n).replace(/[аяйьоеиыу]$/, ''), id: s.id })));
const byName = (w) => names.filter((x) => x.n === low(w) || (x.stem.length > 2 && low(w).startsWith(x.stem) && low(w).length - x.stem.length <= 3)).map((x) => x.id);
const distance = (a, b) => {
  let row = [...Array(b.length + 1).keys()];
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return row[b.length];
};
let links = 0;
for (const card of [...base.approaches, ...base.problems, ...base.sources]) {
  const text = linkifyCitations(card.body, card, real);
  links += (text.match(/\]\(cite:/g) || []).length;
  // «Имя [год], [гл. N,] с. N»: имя стоит вплотную к странице.
  for (const m of text.matchAll(/([А-ЯЁ][а-яё'’-]+)(?:\s+((?:19|20)\d\d))?,\s+(?:с\.|[Гг]л\.)\s*(?:\[[^\]]*\]\(cite:([^:)]+)|\d)/gu)) {
    const [, name, year, id] = m;
    const want = byName(name);
    const seg = text.slice(Math.max(0, m.index - 90), m.index).split(/[(;|\n]/).pop();
    if (/Майк\S* $/.test(seg)) continue; // Майк Ли — автор врезки у Доэрра, а не Ли 2004
    if (!want.length) {
      const like = names.find((x) => low(name).length > 4 && distance(low(name), x.n) <= (x.n.length > 6 ? 2 : 1));
      if (like) {
        bad++;
        console.log(`ОПИСКА? ${card.kind} ${card.id}: «${name}» похоже на источник ${like.id} — исправьте текст или добавьте имя в cite_also`);
      }
      continue;
    }
    const other = [...seg.matchAll(/[А-ЯЁ][а-яё'’-]+/gu)].flatMap((x) => byName(x[0]));
    const editions = base.sources.filter((s) => want.includes(s.id)).flatMap((s) => Object.values(s.data.editions || {}));
    const ok = id && (want.includes(id) || editions.includes(id) || other.includes(id)) && (!year || !want.some((w) => w.includes(`-${year}-`)) || id.includes(`-${year}-`));
    if (!ok) {
      bad++;
      console.log(`НЕ ТА КНИГА: ${card.kind} ${card.id}: «${m[0].replace(/\]\(cite.*/, ']').slice(0, 60)}» → ${id || 'без ссылки'}`);
    }
  }
}

// ---------- Правила на примерах ----------
const one = (text, kind, id, srcs = []) => (linkifyCitations(text, { id, kind, data: { sources: srcs } }, real).match(/cite:([^:)]+):(?!.*cite:)/s) || [])[1] || null;
const S = Object.fromEntries(base.sources.map((s) => [s.data.cite, s.id]));
for (const [what, got, want] of [
  ['соавтор', one('(Манцони, с. 46)', 'approach', 'x', [S['Коттер 1996']]), S['Эпштейн, Манцони 2006']],
  ['автор главы', one('Коттер пишет иначе (Коттер, с. 5). Премии (Джосман, с. 230)', 'approach', 'x'), S['Эпштейн, Манцони 2006']],
  ['незнакомая фамилия — без ссылки', one('(Иванов, с. 12)', 'approach', 'x', [S['Коттер 1996']]), null],
  ['компания — пример из книги карточки', one('(Toyota, с. 12)', 'approach', 'x', [S['Коттер 1996']]), S['Коттер 1996']],
  ['короткая фамилия в падеже', one('(по книге Блока, с. 12)', 'approach', 'x', [S['Коттер 1996']]), S['Блок 1981']],
  ['врезка Майка Ли — не Ли 2004', one('(Доэрр, врезка Майка Ли, с. 80)', 'approach', 'x'), S['Доэрр 2018']],
  ['автор в пересказе другого', one('(Каган у Уодтке, с. 124)', 'approach', 'x'), S['Уодтке 2016']],
  ['карточка источника: своя страница после чужого имени', one('Близко к Седдону (Седдон, с. 9). Рычаг ищут через архетип (с. 353)', 'source', S['Сенге 1990']), S['Сенге 1990']],
  ['карточка источника: предложение о другом авторе', one('У Бриньолфссона навык рос (с. 29)', 'source', S['Сенге 1990']), S['Бриньолфссон 2025']],
  ['другое издание — свой текст', one('(Кауфман, изд. 2020, с. 371)', 'approach', 'x'), 'kaufman-2020-personal-mba'],
  ['основное издание рядом с другим', one('(Кауфман, изд. 2020, с. 371). Ещё (Кауфман, с. 30)', 'approach', 'x'), S['Кауфман 2010']],
  ['после кода в кавычках', one('(`card-id`, Деминг, с. 9)', 'approach', 'x'), S['Деминг 1982']],
]) {
  if (got !== want) {
    bad++;
    console.log(`ПРАВИЛО: ${what} → ${got}, ожидалось ${want}`);
  }
}
console.log(`ссылок в карточках: ${links}`);

// ---------- Страницы за пределами книги (нужна библиотека: DT_LIB_DIR) ----------
// Ошибка в карточке: рядом со страницей не назван автор, и ссылка ушла к соседнему, или страница неверна.
if (process.env.DT_LIB_DIR) {
  const { bookPage } = createRequire(import.meta.url)('../electron/data.cjs');
  const first = new Map(base.sources.map((s) => [s.id, s.data.first_page]));
  let out = 0;
  for (const card of [...base.approaches, ...base.problems, ...base.sources]) {
    const text = linkifyCitations(card.body, card, real);
    for (const m of text.matchAll(/\]\(cite:([^:)]+):(\d+)\)/g)) {
      const p = bookPage(process.env.DT_LIB_DIR, m[1], Number(m[2]), 0, first.get(m[1]));
      if (!p.ok || p.mode !== 'pages' || p.page === p.requested) continue;
      out++;
      bad++;
      console.log(`  нет страницы: ${card.kind} ${card.id} → ${m[1]}, с. ${m[2]}`);
    }
  }
  console.log(`страниц за пределами книги: ${out}`);
}
console.log(`источников: ${sources.length}, ошибок: ${bad}`);
process.exit(bad ? 1 : 0);
