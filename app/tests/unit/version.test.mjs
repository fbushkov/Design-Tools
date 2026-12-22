// Другая версия разбора в файле (аудит 0.6, № 3) и отказ записи черновика (№ 7).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeDraft } from '../../src/lib/analysis/model.js';
import { sigOf } from '../../src/lib/analysis/sig.js';
import { isOtherVersion } from '../../src/lib/analysis/version.js';
import * as d from '../../src/lib/analysis/drafts.js';

const file = (o) => `# Т\n\n<!-- dt-state:${Buffer.from(JSON.stringify(makeDraft(o))).toString('base64')} -->\n`;
const saved = (o) => {
  const f = makeDraft(o);
  f.savedSig = sigOf(f);
  return f;
};

test('другая версия — только когда содержимое файла не то, что сохранял черновик', () => {
  const o = { title: 'А', situation: 'было', file: 'a.md' };
  const f = saved(o);
  f.situation = 'моя правка';
  assert.equal(isOtherVersion(file(o), f), false, 'файл тот же, правка только в черновике');
  assert.equal(isOtherVersion(file({ ...o, situation: 'правка с другого компьютера' }), f), true);
  assert.equal(isOtherVersion(file({ ...o, outcome: 'сработало' }), f), false, 'итог ставится из списка разборов');
  assert.equal(isOtherVersion('# без состояния', f), false);
  assert.equal(isOtherVersion(file(o), makeDraft(o)), false, 'черновик не сохранялся — сравнить не с чем');
});

test('нет места: сначала убираются чистые черновики, иначе — false и открытый черновик не меняется', () => {
  const m = new Map();
  let limit = Infinity;
  const size = () => [...m.values()].reduce((a, v) => a + v.length, 0);
  const st = {
    get length() {
      return m.size;
    },
    key: (i) => [...m.keys()][i] ?? null,
    getItem: (k) => m.get(k) ?? null,
    setItem: (k, v) => {
      if (size() - (m.get(k)?.length || 0) + v.length > limit) throw new Error('QuotaExceededError');
      m.set(k, String(v));
    },
    removeItem: (k) => m.delete(k),
  };
  const clean = saved({ title: 'чистый', situation: 'x'.repeat(3000), file: 'clean.md' });
  const mine = saved({ title: 'мой', file: 'mine.md' });
  mine.situation = 'несохранённая работа';
  d.putDraft(clean, st);
  assert.equal(d.saveCurrentDraft(mine, st), true);
  limit = size() + 10;
  mine.situation += 'y'.repeat(2000);
  assert.equal(d.saveCurrentDraft(mine, st), true, 'место нашлось за счёт чистого черновика');
  assert.equal(d.draftFor('clean.md', st), null);
  limit = size();
  const next = saved({ title: 'другой', file: 'next.md' });
  next.situation = 'z'.repeat(5000);
  assert.equal(d.saveCurrentDraft(next, st), false);
  assert.equal(d.currentKey(st), 'file:mine.md');
  assert.equal(d.draftFor('mine.md', st).situation, mine.situation, 'прежняя работа цела');
});
