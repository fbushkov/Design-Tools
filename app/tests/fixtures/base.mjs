// Общее для тестовых разборов: снимок базы на метке выпуска.
// Карточки базы меняются почти каждый день; эталоны проверок от этого меняться не должны.
import { execFileSync } from 'child_process';
import { mkdirSync } from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

export const here = path.dirname(fileURLToPath(import.meta.url));
export const app = path.resolve(here, '..', '..');
export const repo = path.resolve(app, '..');
export const BASE_TAG = 'v0.5.0';

// Только то, что читает программа. Нужна история git с меткой BASE_TAG.
export function baseSnapshot(dir) {
  mkdirSync(dir, { recursive: true });
  // Без оболочки, конвейера и tar: так же работает в Windows (сборка выпуска).
  // restore --worktree выкладывает файлы метки в чужую папку и не трогает индекс и рабочую копию репозитория.
  execFileSync('git', [`--work-tree=${dir}`, 'restore', `--source=${BASE_TAG}`, '--worktree', '--', 'problems', 'approaches', 'sources', 'cases', 'templates', 'context', 'taxonomy.md'], {
    cwd: repo,
    // Свой временный индекс: параллельные тесты не спорят за блокировку, индекс репозитория не трогается.
    env: { ...process.env, GIT_INDEX_FILE: path.join(dir, '..', `.index-${process.pid}`) },
  });
  return dir;
}
