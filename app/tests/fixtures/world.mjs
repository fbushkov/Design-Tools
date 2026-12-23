// Свой мир для тестов интерфейса: снимок базы на метке выпуска, маленькая библиотека с придуманными книгами
// и три тестовых разбора. Приватная библиотека не нужна, поэтому тесты идут и на GitHub.
//
// Чтобы прогнать тест на копиях настоящих папок, задайте DT_BASE_DIR и DT_LIB_DIR: они важнее. Только копии:
// тесты сохраняют, правят и удаляют разборы.
import { execFileSync } from 'child_process';
import { cpSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'fs';
import os from 'os';
import path from 'path';
import { here, app as root, baseSnapshot } from './base.mjs';

const BY_CHAPTERS = 'auzan-2022-cultural-codes'; // книга без номеров страниц, как из fb2
const PAGES = 900;
const filler = (what) => `${what}. Придуманный текст для проверки программы, к настоящей книге отношения не имеет.\n\n`.repeat(12);

function writeBooks(base, lib) {
  mkdirSync(path.join(lib, 'md'), { recursive: true });
  mkdirSync(path.join(lib, 'maps'), { recursive: true });
  for (const f of readdirSync(path.join(base, 'sources')).filter((n) => n.endsWith('.md'))) {
    let text = '';
    let map = `---\nid: ${f.replace(/\.md$/, '')}\n---\n`;
    if (f === BY_CHAPTERS + '.md')
      for (let n = 1; n <= 8; n++) {
        text += `## Глава ${n} Придуманная глава номер ${n}\n\n${filler(`Глава ${n}`)}`;
        map += `\n## Гл. ${n}. Придуманная глава номер ${n}\n\nПересказ главы ${n}.\n`;
      }
    else {
      // Глава начинается каждые 30 страниц.
      for (let p = 1; p <= PAGES; p++) text += `<!-- p. ${p} -->\n\n${p % 30 === 1 ? `# Chapter ${(p - 1) / 30 + 1}\n\n` : ''}Придуманная страница ${p}.\n\n`;
      for (let n = 1; n <= PAGES / 30; n++) map += `\n## Гл. ${n}. Придуманная глава (с. ${(n - 1) * 30 + 1}–${n * 30})\n\nПересказ главы ${n}.\n`;
    }
    writeFileSync(path.join(lib, 'md', f), text);
    writeFileSync(path.join(lib, 'maps', f), map);
  }
}

// Папка становится клоном своего «GitHub» — голого репозитория рядом. Нужна кнопке «Обновить базу».
function asClone(dir, remote) {
  const git = (...args) => execFileSync('git', ['-c', 'user.name=test', '-c', 'user.email=test@localhost', '-c', 'core.autocrlf=false', ...args], { cwd: dir, stdio: 'pipe' });
  git('init', '-q', '-b', 'main');
  git('add', '-A');
  git('commit', '-q', '-m', 'снимок');
  execFileSync('git', ['clone', '-q', '--bare', dir, remote], { stdio: 'pipe' });
  git('remote', 'add', 'origin', remote);
  git('fetch', '-q', 'origin');
  git('branch', '-q', '--set-upstream-to=origin/main', 'main');
}

// analyses: положить ли в библиотеку тестовые разборы из fixtures/scenarios. git: сделать ли папки клонами.
export function makeWorld({ analyses = true, git = false } = {}) {
  const tmp = mkdtempSync(path.join(os.tmpdir(), 'dt-world-'));
  let base = process.env.DT_BASE_DIR;
  let lib = process.env.DT_LIB_DIR;
  const real = !!(base || lib);
  if (real && !(base && lib)) throw new Error('Задайте обе папки, DT_BASE_DIR и DT_LIB_DIR, или ни одной.');
  if (!real) {
    base = baseSnapshot(path.join(tmp, 'Design-Tools'));
    lib = path.join(tmp, 'Design-tools-library');
    writeBooks(base, lib);
    mkdirSync(path.join(lib, 'analyses'), { recursive: true });
    if (analyses) cpSync(path.join(here, 'scenarios'), path.join(lib, 'analyses'), { recursive: true });
    if (git) {
      asClone(base, path.join(tmp, 'base.git'));
      asClone(lib, path.join(tmp, 'lib.git'));
    }
  }
  const userData = process.env.DT_USER_DATA || path.join(tmp, 'user');
  const shots = path.join(root, 'tests', 'screens');
  mkdirSync(shots, { recursive: true });
  return {
    root,
    base,
    lib,
    userData,
    shots,
    env: { ...process.env, DT_BASE_DIR: base, DT_LIB_DIR: lib, DT_USER_DATA: userData, DT_ALLOW_SECOND: '1', DT_NO_TRASH: '1' },
    clean: () => rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }),
  };
}
