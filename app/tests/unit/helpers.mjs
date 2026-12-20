// Общее для модульных тестов: база знаний на метке выпуска, загруженная так же, как её читает программа.
import { createRequire } from 'module';
import { mkdtempSync } from 'fs';
import os from 'os';
import path from 'path';
import { baseSnapshot } from '../fixtures/base.mjs';

const require = createRequire(import.meta.url);
const { loadBase } = require('../../electron/data.cjs');

let cached;
export function base() {
  if (!cached) {
    const dir = baseSnapshot(path.join(mkdtempSync(path.join(os.tmpdir(), 'dt-unit-')), 'base'));
    cached = loadBase(dir, null);
    cached.byId = new Map([...cached.problems, ...cached.approaches, ...cached.sources].map((c) => [c.id, c]));
  }
  return cached;
}
