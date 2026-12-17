// Общее для тестовых разборов: снимок базы на метке выпуска.
// Карточки базы меняются почти каждый день; эталоны проверок от этого меняться не должны.
import { execSync } from 'child_process';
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
  execSync(`git archive ${BASE_TAG} problems approaches sources cases templates context taxonomy.md | tar -x -C "${dir}"`, { cwd: repo, shell: '/bin/bash' });
  return dir;
}
