// Работа с git: обновление баз и отправка разборов. Не зависит от Electron — проверяется тестом tests/git.test.cjs.
const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');
const { TMP } = require('./files.cjs');

function git(args, cwd) {
  return new Promise((resolve) => {
    execFile('git', args, { cwd, maxBuffer: 1 << 24, env: { ...process.env, GIT_TERMINAL_PROMPT: '0', LC_ALL: 'C' } }, (err, stdout, stderr) => {
      resolve({
        ok: !err,
        out: ((stdout || '') + (stderr || '')).trim(),
        raw: stdout || '', // без обрезки: нужен для вывода с ключом -z
        missing: !!err && err.code === 'ENOENT',
      });
    });
  });
}

const NO_GIT = 'На компьютере не найден git. Установите его с git-scm.com/download/win и перезапустите программу.';

// Перевод типичных ошибок git на понятный язык. Полный вывод остаётся в журнале.
function explain(out) {
  if (/could not read Username|Authentication failed|terminal prompts disabled|Permission denied|403/i.test(out))
    return 'GitHub не пустил: нужен вход. Откройте PowerShell в папке библиотеки, выполните git push и войдите в открывшемся окне.';
  if (/Could not resolve host|unable to access|Failed to connect|timed out/i.test(out)) return 'Нет связи с GitHub. Проверьте интернет и повторите.';
  if (/CONFLICT|could not apply|Resolve all conflicts/i.test(out))
    return 'Один и тот же файл изменён и здесь, и в GitHub. Программа вернула всё как было. Напишите Claude — он разберёт расхождение.';
  if (/not a git repository/i.test(out)) return 'Папка не связана с GitHub (это не клон репозитория). Скачайте базу заново через «Скачать базу в папку…».';
  return '';
}

// Если в git не указаны имя и почта, коммит и перенос своих коммитов не сработают — подставляем запасные.
async function identity(dir) {
  const who = await git(['config', 'user.email'], dir);
  return who.ok && who.out ? [] : ['-c', 'user.name=Design Tools', '-c', 'user.email=design-tools@localhost'];
}

async function hasGit() {
  const r = await git(['--version']);
  return !r.missing;
}

// Список из вывода git с ключом -z: имена как есть, без кавычек вокруг кириллицы.
const zlist = (raw) => raw.split('\0').filter(Boolean);
const shortList = (files) => files.slice(0, 3).map((f) => `«${path.basename(f)}»`).join(', ') + (files.length > 3 ? ` и ещё ${files.length - 3}` : '');

// Изменённые и новые файлы рабочей папки, которых ещё нет в коммитах.
async function dirtyFiles(run) {
  const st = await run(['status', '--porcelain', '-z', '--no-renames', '--untracked-files=all']);
  return st.ok ? zlist(st.raw).map((l) => l.slice(3)) : [];
}

// Подтянуть изменения из GitHub поверх своих. Возвращает { ok, changed, message, r }.
//
// Незакоммиченная правка файла, который изменился и в GitHub, — особый случай. git pull --autostash завершается
// в нём без ошибки, а в файле остаются метки конфликта. Поэтому такие файлы ищутся заранее, до любых изменений:
// если они есть, обновление не начинается и в папке ничего не меняется.
async function safePull(run, ident) {
  let r = await run(['fetch']);
  if (!r.ok) return { ok: false, r };
  const incoming = await run(['diff', '--name-only', '-z', '--no-renames', 'HEAD...@{u}']);
  if (!incoming.ok) return { ok: false, r: incoming };
  const theirs = new Set(zlist(incoming.raw));
  if (!theirs.size) return { ok: true, changed: false, r: incoming };
  const both = (await dirtyFiles(run)).filter((f) => theirs.has(f));
  if (both.length)
    return {
      ok: false,
      r: incoming,
      message: `${both.length === 1 ? 'Файл' : 'Файлы'} ${shortList(both)} ${both.length === 1 ? 'изменён' : 'изменены'} и здесь, и в GitHub. Программа ничего не тронула: ваша версия на месте, обновление не скачано. Напишите Claude — он разберёт расхождение.`,
    };
  r = await run([...ident, 'rebase', '--autostash', '@{u}']);
  if (!r.ok) {
    await run(['rebase', '--abort']);
    return { ok: false, r };
  }
  // Страховка: если конфликт всё же остался, об успехе не сообщаем.
  const left = await unmerged(run);
  if (left.length) return { ok: false, r, message: conflictText(left) };
  return { ok: true, changed: true, r };
}

async function unmerged(run) {
  const r = await run(['diff', '--name-only', '-z', '--diff-filter=U']);
  return r.ok ? [...new Set(zlist(r.raw))] : [];
}
const conflictText = (files) =>
  `В ${files.length === 1 ? 'файле' : 'файлах'} ${shortList(files)} остались метки конфликта git (строки <<<<<<< и >>>>>>>). В GitHub ничего не отправлено. Не правьте файл и напишите Claude: обе версии можно восстановить.`;

// Обновить одну папку, не теряя локального: свои коммиты переносятся поверх, незакоммиченное остаётся.
async function pullOne(dir) {
  const log = [];
  const run = async (args) => {
    const r = await git(args, dir);
    log.push(`git ${args.join(' ')}\n${r.out.replace(/\0/g, '\n')}`);
    return r;
  };
  const ident = await identity(dir);
  // Служебный файл npm меняется сам при запуске из исходников и мешает обновлению. В базе он не нужен:
  // возвращаем версию из репозитория, если список библиотек (package.json) не меняли.
  const LOCK = 'app/package-lock.json';
  const changed = await dirtyFiles(run);
  if (changed.includes(LOCK) && !changed.includes('app/package.json')) await run(['checkout', 'HEAD', '--', LOCK]);
  const p = await safePull(run, ident);
  if (p.ok) return { ok: true, changed: p.changed, log: log.join('\n') };
  const message = p.r.missing ? NO_GIT : p.message || explain(p.r.out) || 'Не удалось обновить. Подробности — в журнале ниже.';
  return { ok: false, message, log: log.join('\n') };
}

async function pullAll(dirs) {
  const results = [];
  for (const dir of dirs.filter(Boolean)) results.push({ name: path.basename(dir), ...(await pullOne(dir)) });
  const bad = results.filter((r) => !r.ok);
  return {
    ok: bad.length === 0,
    changed: results.some((r) => r.changed),
    message: bad.length ? bad.map((r) => `${r.name}: ${r.message}`).join(' ') : results.some((r) => r.changed) ? 'Скачаны новые изменения.' : 'Новых изменений нет.',
    log: results.map((r) => `── ${r.name} ──\n${r.log}`).join('\n\n'),
  };
}

// Разборы, которые нельзя отправлять: git считает их неразобранными или в тексте стоят метки конфликта.
async function withMarkers(run, libDir) {
  const bad = new Set((await unmerged(run)).filter((f) => f.startsWith('analyses/')));
  for (const f of (await dirtyFiles(run)).filter((x) => /^analyses\/.*\.md$/.test(x))) {
    let text = '';
    try {
      text = fs.readFileSync(path.join(libDir, f), 'utf8');
    } catch (e) {} // файл удалён
    if (/^<{7} /m.test(text) && /^>{7} /m.test(text)) bad.add(f);
  }
  return [...bad];
}

// Отправить разборы: закоммитить изменения в analyses/, подтянуть чужие изменения, отправить.
// status: 'pushed' — отправлено, 'nothing' — отправлять нечего, 'error' — не получилось.
async function pushAnalyses(libDir, message) {
  if (!libDir) return { ok: false, status: 'error', message: 'Не указана папка библиотеки.', log: '' };
  const log = [];
  const run = async (args) => {
    const r = await git(args, libDir);
    log.push(`git ${args.join(' ')}\n${r.out.replace(/\0/g, '\n')}`);
    return r;
  };
  const fail = (r, fallback) => ({ ok: false, status: 'error', message: r.missing ? NO_GIT : explain(r.out) || fallback, log: log.join('\n') });

  const ident = await identity(libDir);
  // Файл с метками конфликта в GitHub не уходит: команда add сняла бы с него пометку «не разобран».
  const broken = await withMarkers(run, libDir);
  if (broken.length) return { ok: false, status: 'error', message: conflictText(broken), log: log.join('\n') };
  // Временные файлы записи (files.cjs) остаются только после сбоя, в GitHub они не нужны.
  const what = ['--', 'analyses', `:(exclude,glob)analyses/*${TMP}`];
  let r = await run(['add', '--sparse', '-A', ...what]);
  if (!r.ok && !r.missing && /unknown option|usage:/i.test(r.out)) r = await run(['add', '-A', ...what]); // старый git без --sparse
  if (!r.ok) return fail(r, 'Не удалось подготовить разборы к отправке.');

  const staged = await run(['diff', '--cached', '--quiet', '--', 'analyses']);
  let committed = false;
  if (!staged.ok) {
    r = await run([...ident, 'commit', '-m', message || 'Разборы из приложения', '--', 'analyses']);
    if (!r.ok) return fail(r, 'Не удалось записать разборы в историю.');
    committed = true;
  }

  const upstream = await run(['rev-parse', '--abbrev-ref', '@{u}']);
  if (upstream.ok) {
    const p = await safePull(run, ident);
    if (!p.ok) {
      if (p.message) return { ok: false, status: 'error', message: p.message, log: log.join('\n') };
      return fail(p.r, 'Не удалось подтянуть изменения из GitHub перед отправкой.');
    }
    const ahead = await run(['rev-list', '--count', '@{u}..HEAD']);
    if (ahead.ok && ahead.out.trim() === '0') return { ok: true, status: 'nothing', message: 'Все разборы уже в GitHub.', log: log.join('\n') };
    r = await run(['push']);
  } else {
    r = await run(['push', '-u', 'origin', 'HEAD']);
  }
  if (!r.ok) return fail(r, 'Не удалось отправить. Подробности — в журнале.');
  return { ok: true, status: 'pushed', message: committed ? 'Разборы отправлены в GitHub.' : 'Отправлены ранее сохранённые разборы.', log: log.join('\n') };
}

module.exports = { git, hasGit, pullAll, pushAnalyses, explain, NO_GIT };
