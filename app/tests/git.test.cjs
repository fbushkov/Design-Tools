// Проверка отправки разборов и обновления на настоящих временных репозиториях: node tests/git.test.cjs
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { pushAnalyses, pullAll } = require('../electron/git.cjs');

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dt-git-'));
// Чистый git без имени и почты — как на новом компьютере.
fs.writeFileSync(path.join(root, 'empty.gitconfig'), '');
process.env.GIT_CONFIG_GLOBAL = path.join(root, 'empty.gitconfig');
process.env.GIT_CONFIG_NOSYSTEM = '1';
const sh = (cwd, ...a) => execFileSync('git', a, { cwd, stdio: 'pipe' }).toString();
const write = (dir, file, text) => {
  fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
  fs.writeFileSync(path.join(dir, file), text);
};
let failed = 0;
const check = (name, cond, extra = '') => {
  console.log(`${cond ? 'ok  ' : 'FAIL'} ${name}${cond ? '' : ' — ' + extra}`);
  if (!cond) failed++;
};

(async () => {
  // «GitHub» и два компьютера: пользователь и Claude.
  const remote = path.join(root, 'remote.git');
  sh(root, 'init', '--bare', '-b', 'main', remote);
  const claude = path.join(root, 'claude');
  sh(root, 'clone', remote, claude);
  sh(claude, 'config', 'user.email', 'c@x');
  sh(claude, 'config', 'user.name', 'c');
  write(claude, 'analyses/README.md', 'readme');
  write(claude, 'maps/a.md', 'карта');
  sh(claude, 'add', '-A');
  sh(claude, 'commit', '-m', 'init');
  sh(claude, 'push', '-u', 'origin', 'main');
  const user = path.join(root, 'user');
  sh(root, 'clone', remote, user);

  let r = await pushAnalyses(user, 'тест');
  check('нечего отправлять — это не ошибка', r.ok && r.status === 'nothing', JSON.stringify(r));

  write(user, 'analyses/2026-01-01-a.md', 'разбор А');
  r = await pushAnalyses(user, 'тест');
  check('новый разбор отправлен (без настроенного имени в git)', r.ok && r.status === 'pushed', r.message + '\n' + r.log);

  // В GitHub появились новые карты, у пользователя — новый разбор.
  write(claude, 'maps/b.md', 'новая карта');
  sh(claude, 'pull');
  sh(claude, 'add', '-A');
  sh(claude, 'commit', '-m', 'карты');
  sh(claude, 'push');
  write(user, 'analyses/2026-01-02-b.md', 'разбор Б');
  r = await pushAnalyses(user, 'тест');
  check('отправка, когда в GitHub есть новые изменения', r.ok && r.status === 'pushed', r.message + '\n' + r.log);
  check('новые карты при этом подтянулись', fs.existsSync(path.join(user, 'maps/b.md')));
  sh(claude, 'pull');
  check('разбор дошёл до GitHub', fs.existsSync(path.join(claude, 'analyses/2026-01-02-b.md')));

  // Удаление разбора тоже уходит.
  fs.unlinkSync(path.join(user, 'analyses/2026-01-01-a.md'));
  r = await pushAnalyses(user, 'тест');
  sh(claude, 'pull');
  check('удаление разбора отправлено', r.ok && !fs.existsSync(path.join(claude, 'analyses/2026-01-01-a.md')), r.message);

  // Обновление, когда есть несохранённый в git разбор и локальный неотправленный коммит.
  write(claude, 'maps/c.md', 'ещё карта');
  sh(claude, 'add', '-A');
  sh(claude, 'commit', '-m', 'карта c');
  sh(claude, 'push');
  write(user, 'analyses/2026-01-03-c.md', 'черновик');
  sh(user, 'add', '-A');
  sh(user, '-c', 'user.name=u', '-c', 'user.email=u@x', 'commit', '-m', 'локальный коммит');
  write(user, 'analyses/2026-01-04-d.md', 'ещё не в git');
  let p = await pullAll([user]);
  check('обновление при локальном коммите и новых файлах', p.ok && p.changed && fs.existsSync(path.join(user, 'maps/c.md')), p.message + '\n' + p.log);
  check('несохранённый в git разбор на месте', fs.existsSync(path.join(user, 'analyses/2026-01-04-d.md')));
  p = await pullAll([user]);
  check('повторное обновление — «новых изменений нет»', p.ok && !p.changed, p.message);

  // Конфликт: один файл изменён с двух сторон — всё возвращается как было, сообщение понятное.
  write(claude, 'analyses/2026-01-02-b.md', 'правка Claude');
  sh(claude, 'pull');
  sh(claude, 'add', '-A');
  sh(claude, 'commit', '-m', 'правка');
  sh(claude, 'push');
  write(user, 'analyses/2026-01-02-b.md', 'правка пользователя');
  r = await pushAnalyses(user, 'тест');
  check('конфликт: понятное сообщение', !r.ok && /изменён и здесь, и в GitHub/.test(r.message), r.message + '\n' + r.log);
  check('конфликт: файл пользователя цел', fs.readFileSync(path.join(user, 'analyses/2026-01-02-b.md'), 'utf8') === 'правка пользователя');
  check('конфликт: репозиторий не застрял в rebase', !fs.existsSync(path.join(user, '.git', 'rebase-merge')) && !fs.existsSync(path.join(user, '.git', 'rebase-apply')));

  // Аудит 0.6, № 1: разбор сохранён, но не отправлен (в коммитах его нет), а в GitHub этот же файл изменился.
  // Раньше обновление сообщало об успехе, в файле оставались метки конфликта, и отправка публиковала их.
  for (const [name, isNew] of [['analyses/разбор-клиента.md', false], ['analyses/новый-с-двух-сторон.md', true]]) {
    const rem = path.join(root, `c${isNew ? 2 : 1}.git`);
    sh(root, 'init', '--bare', '-b', 'main', rem);
    const [a, b] = ['a', 'b'].map((x) => path.join(root, `c${isNew ? 2 : 1}-${x}`));
    const id = ['-c', 'user.name=c', '-c', 'user.email=c@x'];
    sh(root, 'clone', rem, a);
    write(a, isNew ? 'analyses/README.md' : name, 'строка 1\nстрока 2\n');
    sh(a, 'add', '-A');
    sh(a, ...id, 'commit', '-m', 'init');
    sh(a, 'push', '-u', 'origin', 'main');
    sh(root, 'clone', rem, b);
    write(a, name, 'строка 1\nс другого компьютера\n');
    sh(a, 'add', '-A');
    sh(a, ...id, 'commit', '-m', 'другой компьютер');
    sh(a, 'push');
    const mine = 'строка 1\nмоя неотправленная правка\n';
    write(b, name, mine);
    const what = isNew ? 'новый файл с двух сторон' : 'неотправленная правка';
    p = await pullAll([b]);
    check(`${what}: обновление не сообщает об успехе и называет файл`, !p.ok && p.message.includes(path.basename(name)), p.message);
    check(`${what}: файл байт в байт прежний`, fs.readFileSync(path.join(b, name), 'utf8') === mine, fs.readFileSync(path.join(b, name), 'utf8'));
    check(`${what}: в git нет спрятанной копии`, sh(b, 'stash', 'list') === '');
    await pushAnalyses(b, 'тест');
    check(`${what}: метки конфликта не попали в GitHub`, !/<<<<<<</.test(sh(rem, 'show', `main:${name}`)));
  }
  // Файл, испорченный прежней версией программы, отправить нельзя.
  write(claude, 'analyses/2026-01-09-z.md', 'строка');
  sh(claude, 'add', '-A');
  sh(claude, 'commit', '-m', 'z');
  sh(claude, 'push');
  const fresh = path.join(root, 'fresh');
  sh(root, 'clone', remote, fresh);
  write(fresh, 'analyses/2026-01-09-z.md', '<<<<<<< Updated upstream\nстрока\n=======\nправка\n>>>>>>> Stashed changes\n');
  r = await pushAnalyses(fresh, 'тест');
  check('файл с метками конфликта не отправляется', !r.ok && /метки конфликта/.test(r.message) && /Z|z/.test(r.message), r.message);
  check('файл с метками конфликта не попал в коммиты', !/<<<<<<</.test(sh(fresh, 'show', 'HEAD:analyses/2026-01-09-z.md')));
  // Правки в разных файлах по-прежнему не мешают обновлению.
  write(claude, 'maps/new-map.md', 'карта');
  sh(claude, 'add', '-A');
  sh(claude, 'commit', '-m', 'карта');
  sh(claude, 'push');
  write(fresh, 'analyses/2026-01-09-z.md', 'моя правка');
  p = await pullAll([fresh]);
  check('правка другого файла не мешает обновлению и сохраняется', p.ok && p.changed && fs.existsSync(path.join(fresh, 'maps/new-map.md')) && fs.readFileSync(path.join(fresh, 'analyses/2026-01-09-z.md'), 'utf8') === 'моя правка', p.message + '\n' + p.log);
  // Временный файл, оставшийся после сбоя записи, в GitHub не уходит.
  write(fresh, 'analyses/2026-01-09-z.md.123.dt-tmp', 'обрывок');
  r = await pushAnalyses(fresh, 'тест');
  check('временный файл записи не отправлен', r.ok && !/dt-tmp/.test(sh(fresh, 'ls-tree', '-r', '--name-only', 'HEAD')), r.message);

  // База: служебный app/package-lock.json изменён у пользователя (npm install) и в GitHub — обновление проходит.
  const baseRemote = path.join(root, 'base.git');
  sh(root, 'init', '--bare', '-b', 'main', baseRemote);
  const baseC = path.join(root, 'base-claude');
  sh(root, 'clone', baseRemote, baseC);
  write(baseC, 'app/package-lock.json', '{"v":1}');
  write(baseC, 'taxonomy.md', 'словарь');
  sh(baseC, 'add', '-A');
  sh(baseC, '-c', 'user.name=c', '-c', 'user.email=c@x', 'commit', '-m', 'init');
  sh(baseC, 'push', '-u', 'origin', 'main');
  const baseU = path.join(root, 'base-user');
  sh(root, 'clone', baseRemote, baseU);
  write(baseC, 'app/package-lock.json', '{"v":2}');
  write(baseC, 'taxonomy.md', 'словарь 2');
  sh(baseC, '-c', 'user.name=c', '-c', 'user.email=c@x', 'commit', '-am', 'новое');
  sh(baseC, 'push');
  write(baseU, 'app/package-lock.json', '{"v":"local npm"}');
  p = await pullAll([baseU]);
  check('база: изменённый package-lock.json не мешает обновлению', p.ok && fs.readFileSync(path.join(baseU, 'taxonomy.md'), 'utf8') === 'словарь 2', p.message + '\n' + p.log);
  check('база: package-lock.json как в GitHub, без конфликта', sh(baseU, 'status', '--porcelain').trim() === '' && fs.readFileSync(path.join(baseU, 'app/package-lock.json'), 'utf8') === '{"v":2}', sh(baseU, 'status', '--porcelain'));

  // Не репозиторий.
  const plain = path.join(root, 'plain');
  write(plain, 'analyses/x.md', 'x');
  r = await pushAnalyses(plain, 'тест');
  check('папка без git: понятное сообщение', !r.ok && /не связана с GitHub/.test(r.message), r.message);

  fs.rmSync(root, { recursive: true, force: true });
  console.log(failed ? `Провалено: ${failed}` : 'Все проверки git пройдены');
  process.exit(failed ? 1 : 0);
})();
