// Черновик на каждый разбор (план 0.6, этап 5; цель Ц7).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeDraft } from '../../src/lib/analysis/model.js';
import { sigOf } from '../../src/lib/analysis/sig.js';
import * as d from '../../src/lib/analysis/drafts.js';

// localStorage в памяти — тот же интерфейс, что у браузера.
function store(init = {}) {
  const m = new Map(Object.entries(init));
  return {
    get length() {
      return m.size;
    },
    key: (i) => [...m.keys()][i] ?? null,
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k),
    dump: () => Object.fromEntries(m),
  };
}
const saved = (o) => {
  const f = makeDraft(o);
  f.savedSig = sigOf(f);
  return f;
};

test('черновик 0.5 переносится один раз и остаётся копией; ключ — по файлу', () => {
  const old = saved({ title: 'А', situation: 'с', file: 'a.md' });
  old.situation = 'с и правка'; // несохранённая работа
  const s = store({ 'dt-draft': JSON.stringify(old) });
  assert.equal(d.currentKey(s), 'file:a.md');
  assert.equal(s.getItem('dt-draft-backup-0.5'), JSON.stringify(old));
  assert.equal(d.readDraft(undefined, s).situation, 'с и правка');
  // Повторный запуск ничего не переносит заново.
  s.setItem('dt-draft', JSON.stringify(makeDraft({ title: 'другое' })));
  d.migrateDrafts(s);
  assert.equal(d.readDraft('file:a.md', s).situation, 'с и правка');
});

test('новая установка: черновиков нет, открыт пустой новый разбор', () => {
  const s = store();
  assert.equal(d.currentKey(s), d.NEW);
  assert.deepEqual(d.readDraft(undefined, s), makeDraft({}));
  assert.deepEqual(d.listDrafts(s), []);
});

test('переход между разборами не затирает несохранённую работу ни в одном из них (Ц7)', () => {
  const s = store();
  const a = saved({ title: 'А', situation: 'а', file: 'a.md' });
  const b = saved({ title: 'Б', situation: 'б', file: 'b.md' });
  d.openDraft(a, s);
  d.saveCurrentDraft({ ...a, situation: 'а + правка' }, s);
  d.openDraft(b, s);
  d.saveCurrentDraft({ ...b, situation: 'б + правка' }, s);
  d.saveCurrentDraft(makeDraft({ title: 'Новый', situation: 'н' }), s);
  assert.equal(d.draftFor('a.md', s).situation, 'а + правка');
  assert.equal(d.draftFor('b.md', s).situation, 'б + правка');
  assert.equal(d.readDraft(d.NEW, s).title, 'Новый');
  assert.deepEqual(d.dirtyDrafts(s).map((x) => x.key), ['file:a.md', 'file:b.md', 'new']);
});

test('для отката на 0.5: dt-draft — копия открытого черновика', () => {
  const s = store();
  const a = saved({ title: 'А', situation: 'а', file: 'a.md' });
  d.openDraft(a, s);
  assert.equal(JSON.parse(s.getItem('dt-draft')).title, 'А');
  // Правка в редакторе пишет копию только по просьбе (уход с экрана, закрытие окна).
  d.saveCurrentDraft({ ...a, title: 'А2' }, s);
  assert.equal(JSON.parse(s.getItem('dt-draft')).title, 'А');
  d.saveCurrentDraft({ ...a, title: 'А2' }, s, { mirror: true });
  assert.equal(JSON.parse(s.getItem('dt-draft')).title, 'А2');
  d.saveCurrentDraft(a, s, { mirror: true });
  // Правка другого черновика из «Моих разборов» не меняет открытый.
  d.putDraft(saved({ title: 'Б', situation: 'б', file: 'b.md' }), s);
  assert.equal(JSON.parse(s.getItem('dt-draft')).title, 'А');
  d.putDraft({ ...a, outcome: 'итог' }, s);
  assert.equal(JSON.parse(s.getItem('dt-draft')).outcome, 'итог');
});

test('уборка: черновики без несохранённой работы удаляются, открытый остаётся', () => {
  const s = store();
  const a = saved({ title: 'А', situation: 'а', file: 'a.md' });
  const b = saved({ title: 'Б', situation: 'б', file: 'b.md' });
  d.putDraft(a, s); // чистый
  d.putDraft({ ...b, situation: 'б + правка' }, s); // с правкой
  d.openDraft(saved({ title: 'В', situation: 'в', file: 'c.md' }), s); // открыт, чистый
  assert.deepEqual(
    d.listDrafts(s).map((x) => x.key),
    ['file:b.md', 'file:c.md']
  );
});

test('переполненное хранилище не ломает программу', () => {
  const s = store();
  s.setItem = () => {
    throw new Error('QuotaExceededError');
  };
  assert.doesNotThrow(() => d.saveCurrentDraft(makeDraft({ title: 'т' }), s));
});
