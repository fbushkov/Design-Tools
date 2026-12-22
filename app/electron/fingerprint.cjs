// Отпечаток текста разбора: обнаружение правки файла вне программы (план 0.6, этап 5; ADR-2, цель Ц6).
//
// При сохранении программа пишет в файл строку [dt-text]: # (<хеш> <разделы>) с хешем текста и короткими
// хешами разделов. Это определение ссылки Markdown: его не показывают ни программа (в том числе 0.5
// после отката), ни Obsidian, ни GitHub. Разделы — JSON в base64url, без скобок и пробелов. При открытии и перед перезаписью текст файла сверяется с ней. Если текст правили
// (в Obsidian, редакторе, агентом), программа это видит и называет изменённые разделы.
//
// В отпечаток не входят: шапка файла (её меняют «Мои разборы» и куратор — итог, кейс, дата),
// скрытые копии состояния и сама строка отпечатка. Перед хешем текст выравнивается: строки Windows,
// пробелы в конце строк и пустые строки в конце файла не считаются правкой (git на Windows их меняет).
//
// Строка отпечатка стоит отдельной строкой перед скрытой копией состояния, поэтому 0.5 находит
// состояние по-прежнему (её регулярное выражение — только для строки dt-state, цель Ц3).
const crypto = require('crypto');
const { localDay } = require('./files.cjs');

const TEXT_RE = /^\[dt-text\]: # \(([0-9a-f]{64}) ([A-Za-z0-9_-]*)\)[ \t]*(?:\r?\n)?/m;
// Те же выражения, что в src/lib/analysis/serialize.js (совпадение проверяет модульный тест).
const STATE_RE = /<!-- dt-state:([A-Za-z0-9+/=]+) -->/;
const STATE_JSON_RE = /<!-- dt-state-json\r?\n([\s\S]*?)\r?\n-->/;
const HEADER_RE = /^---\n[\s\S]*?\n---[ \t]*(?:\n|$)/;

const sha = (s) => crypto.createHash('sha256').update(s, 'utf8').digest('hex');

// Текст разбора, по которому считается отпечаток.
function bodyOf(raw) {
  let t = String(raw || '')
    .replace(/^\uFEFF/, '')
    .replace(/\r\n?/g, '\n');
  t = t.replace(HEADER_RE, '');
  t = t.replace(new RegExp(TEXT_RE.source, 'gm'), '').replace(STATE_JSON_RE, '').replace(STATE_RE, '');
  return t
    .split('\n')
    .map((l) => l.replace(/[ \t]+$/, ''))
    .join('\n')
    .trim();
}

// Разделы по заголовкам второго уровня. Текст до первого раздела — «Заголовок».
// Повторяющиеся названия различаются номером: «Шаг (2)».
function sectionsOf(body) {
  const out = [];
  const seen = new Map();
  let name = 'Заголовок';
  let lines = [];
  const push = () => {
    const n = (seen.get(name) || 0) + 1;
    seen.set(name, n);
    out.push([n > 1 ? `${name} (${n})` : name, lines.join('\n').trim()]);
  };
  for (const l of body.split('\n')) {
    const m = l.match(/^## (.+)$/);
    if (m) {
      push();
      name = m[1].trim();
      lines = [];
    } else lines.push(l);
  }
  push();
  return out.filter(([, t], i) => i > 0 || t); // пустое начало не считается разделом
}

function fingerprint(raw) {
  const body = bodyOf(raw);
  return { h: sha(body), s: Object.fromEntries(sectionsOf(body).map(([n, t]) => [n, sha(t).slice(0, 12)])) };
}

const encode = (fp) => `${fp.h} ${Buffer.from(JSON.stringify(fp.s), 'utf8').toString('base64url')}`;
function decode(m) {
  return { h: m[1], s: JSON.parse(Buffer.from(m[2], 'base64url').toString('utf8') || '{}') };
}

// Текст для записи: старая строка отпечатка убирается, новая ставится перед скрытой копией состояния
// (или в конец, если копии нет).
function withFingerprint(raw) {
  const clean = String(raw).replace(new RegExp(TEXT_RE.source, 'gm'), '');
  const line = `[dt-text]: # (${encode(fingerprint(clean))})`;
  const eol = /\r\n/.test(clean) ? '\r\n' : '\n';
  const m = clean.match(STATE_JSON_RE) || clean.match(STATE_RE);
  if (!m) return clean.replace(/\s*$/, '') + eol + eol + line + eol;
  // Определению ссылки нужна пустая строка перед ним, иначе Markdown прочтёт его как продолжение абзаца.
  const before = clean.slice(0, m.index).replace(/\s*$/, '');
  return before + eol + eol + line + eol + clean.slice(m.index);
}

// Сверка текста файла с его отпечатком.
// { state: 'none' } — отпечатка нет (файл записан до 0.6 или вручную): проверять не по чему;
// { state: 'ok' } — текст тот, что записала программа;
// { state: 'changed', changed, added, removed } — текст правили; названия разделов.
function checkText(raw) {
  const m = String(raw || '').match(TEXT_RE);
  if (!m) return { state: 'none' };
  let saved;
  try {
    saved = decode(m);
  } catch (e) {
    return { state: 'none' };
  }
  const now = fingerprint(raw);
  if (now.h === saved.h) return { state: 'ok' };
  const was = saved.s || {};
  const changed = Object.keys(now.s).filter((n) => n in was && was[n] !== now.s[n]);
  const added = Object.keys(now.s).filter((n) => !(n in was));
  const removed = Object.keys(was).filter((n) => !(n in now.s));
  return { state: 'changed', changed, added, removed };
}

// Имя копии файла с ручными правками: «<имя>.правка-ГГГГ-ММ-ДД.md», при повторе — «…-2.md».
const COPY_RE = /\.правка-\d{4}-\d{2}-\d{2}(?:-\d+)?\.md$/;
function copyName(name, exists, date = new Date()) {
  const base = name.replace(/\.md$/, '');
  const day = localDay(date);
  let n = `${base}.правка-${day}.md`;
  for (let i = 2; exists(n); i++) n = `${base}.правка-${day}-${i}.md`;
  return n;
}

module.exports = { TEXT_RE, STATE_RE, STATE_JSON_RE, COPY_RE, bodyOf, sectionsOf, fingerprint, withFingerprint, checkText, copyName };
