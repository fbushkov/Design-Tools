// Тестовые разборы для проверок 0.6 (этап 0 плана docs/plan-0.6-ekran-razbora.md).
//
// Каждый файл собирается кодом записи той версии программы, которая его записала бы:
// из метки выпуска берутся Analysis.jsx и lib/base.js, собираются esbuild и вызываются
// так же, как кнопка «Сохранить». Так в наборе лежат настоящие форматы 0.3.0–0.5.0,
// а не их пересказ. База знаний — снимок на метке v0.5.0 (BASE_TAG), чтобы результат
// не менялся вместе с карточками.
//
// Ситуации вымышленные: ни компаний, ни людей. Разборы клиентов сюда не кладутся.
//
// Запуск из папки app:  node tests/fixtures/make.mjs
// Пишет tests/fixtures/analyses/*.md. Повторный запуск даёт те же файлы байт в байт.
import { build } from 'esbuild';
import { execSync } from 'child_process';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, appendFileSync, rmSync, existsSync } from 'fs';
import { createRequire } from 'module';
import os from 'os';
import path from 'path';
import { here, app, repo, baseSnapshot } from './base.mjs';

const out = path.join(here, 'analyses');
const FIXED_DATE = '2026-11-20';
const require = createRequire(import.meta.url);

// Код записи из метки выпуска.
async function loadVersion(tag, tmp) {
  const dir = path.join(tmp, tag);
  mkdirSync(dir, { recursive: true });
  execSync(`git archive ${tag} app/src | tar -x -C "${dir}"`, { cwd: repo, shell: '/bin/bash' });
  const file = path.join(dir, 'app/src/components/Analysis.jsx');
  // С 0.6 экрана Analysis.jsx нет: src остаётся пустым, его читают только старые выпуски.
  const src = existsSync(file) ? readFileSync(file, 'utf8') : '';
  if (existsSync(path.join(dir, 'app/src/lib/analysis/serialize.js'))) {
    // С 0.6 логика записи — в src/lib/analysis, экран её только вызывает.
    const a = './app/src/lib/analysis/';
    writeFileSync(
      path.join(dir, 'entry.mjs'),
      [
        `export { toMarkdown as __toMarkdown } from '${a}serialize.js';`,
        `export { EMPTY as __EMPTY } from '${a}model.js';`,
        `export { sigOf } from '${a}sig.js';`,
        `export { planFromBase, planFromAI as __planFromAI } from '${a}plan.js';`,
        `export { aiIntake as __aiIntake } from '${a}derive.js';`,
        "export * as lib from './app/src/lib/base.js';",
        '',
      ].join('\n')
    );
  } else {
    const extra = ['toMarkdown as __toMarkdown', 'EMPTY as __EMPTY'];
    if (/^function planFromAI/m.test(src)) extra.push('planFromAI as __planFromAI');
    if (/^function aiIntake/m.test(src)) extra.push('aiIntake as __aiIntake');
    appendFileSync(file, `\nexport { ${extra.join(', ')} };\n`);
    writeFileSync(path.join(dir, 'entry.mjs'), "export * from './app/src/components/Analysis.jsx';\nexport * as lib from './app/src/lib/base.js';\n");
  }
  await build({
    entryPoints: [path.join(dir, 'entry.mjs')],
    bundle: true,
    platform: 'node',
    format: 'esm',
    outfile: path.join(dir, 'out.mjs'),
    jsx: 'automatic',
    loader: { '.jsx': 'jsx', '.css': 'empty' },
    nodePaths: [path.join(app, 'node_modules')],
    define: { 'process.env.NODE_ENV': '"production"' },
    logLevel: 'error',
    banner: { js: "import { createRequire as __cr } from 'module'; const require = __cr(import.meta.url);" },
  });
  const m = await import(path.join(dir, 'out.mjs'));
  return { tag, m, src };
}

// Повторяемые id пунктов регламента: uid() в программе берёт Math.random.
function seedRandom(seed) {
  let s = seed >>> 0;
  Math.random = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

// Сохранение так, как его делает save() в Analysis.jsx соответствующей версии.
function saveAs(v, base, spec) {
  const { m, src } = v;
  const L = m.lib;
  const byId = new Map([...base.problems, ...base.approaches].map((c) => [c.id, c]));
  const E = m.__EMPTY;
  const f = { ...E };
  for (const [k, val] of Object.entries(spec.f)) if (k in E) f[k] = val;
  if (!Array.isArray(E.model)) f.model = [].concat(spec.f.model || [])[0] || '';
  const selected = f.problems.map((id) => byId.get(id)).filter(Boolean);
  const questions = selected.flatMap((p) =>
    L.tableRows(L.sectionStarting(L.sections(p.body), 'Вопросы для диагностики')).map((r, i) => ({
      key: `${p.id}#${i}`,
      problem: p,
      q: r[0],
      who: r[1] || '',
      hyp: r[2] || '',
      src: (r[3] || '').replace(/\s*\(вопрос выведен [^)]*\)/g, ''),
    }))
  );
  if (spec.questions === 'all') f.questions = questions.map((q) => q.key);
  else if (spec.questions) f.questions = questions.filter((q, i) => spec.questions(q, i)).map((q) => q.key);
  const ai = spec.ai && m.__aiIntake;
  const intakeQs = [...L.tableRows(base.intake).map((r) => ({ n: r[0], q: r[1], why: r[2] })), ...(ai ? m.__aiIntake(base.intake) : [])];
  const extra = (n) => !/^\d+$/.test(String(n)) || Number(n) > 4;
  const unanswered = intakeQs.filter((x) => (f.mode === 'full' || !extra(x.n)) && !(f.intake[x.n] || '').trim());
  const approach = byId.get(f.approach);
  if (approach) {
    if (spec.aiPlan && m.__planFromAI) f.plan = m.__planFromAI(approach, spec.aiPlan, 'mock-model');
    else f.plan = m.planFromBase(approach, selected, questions, f.questions, unanswered);
    if (spec.editPlan) {
      spec.editPlan(f.plan, { uid: () => Math.random().toString(36).slice(2, 9) });
      if (/edited: true/.test(src)) f.plan.edited = true;
    }
  }
  if (spec.stash && 'planStash' in E) {
    f.planStash = {};
    for (const [id, edit] of Object.entries(spec.stash)) {
      const p = m.planFromBase(byId.get(id), selected, questions, f.questions, unanswered);
      edit(p, { uid: () => Math.random().toString(36).slice(2, 9) });
      if (/edited: true/.test(src)) p.edited = true;
      f.planStash[id] = p;
    }
  }
  if (spec.goals && 'goals' in E) f.goals = Object.fromEntries(spec.goals.map((k) => [k, true]));
  if (spec.aiMatch && 'aiMatch' in E) f.aiMatch = { ...spec.aiMatch, query: [f.title, f.situation, ...Object.values(f.intake)].join(' ') };
  const name = `${FIXED_DATE}-${spec.slug}.md`;
  const stamp = { savedAt: '12:00', ...(m.sigOf && 'savedSig' in E ? { savedSig: m.sigOf(f) } : {}) };
  let text = m.__toMarkdown({ ...f, ...stamp, file: name }, { selected, questions, approach, intakeQs });
  text = text.replace(/^date: \d{4}-\d\d-\d\d$/m, `date: ${FIXED_DATE}`);
  return { name, text };
}

// Правка шапки из «Моих разборов» — текущим кодом программы.
const { patchHeader } = require(path.join(app, 'electron/data.cjs'));

const plain = (p) => p;
const SPECS = [
  {
    tag: 'v0.3.0',
    slug: 'v030-servis-kpi',
    f: {
      title: 'Сервисные центры: KPI по скорости и жалобы клиентов',
      situation:
        'Сеть из двенадцати сервисных центров. Руководство ввело KPI: ремонт за 48 часов и не больше трёх жалоб в месяц на мастера. Через полгода показатели в норме, а повторных обращений стало вдвое больше: мастера закрывают заказ, не доделав, и просят клиентов не писать жалобы.',
      mode: 'quick',
      scale: 'mid',
      model: ['b2c'],
      offer: 'service',
      market: 'ru',
      maturity: { management: '2', process: '2', data: '3' },
      trajectory: 'growing',
      intake: { 1: 'Повторные обращения выросли вдвое за полгода', 2: 'Ввели премию за скорость', 3: 'Руководитель сети', 4: 'Не знаю' },
      problems: ['metrics-as-target', 'busy-no-result'],
      approach: 'failure-demand-analysis',
    },
    questions: (q, i) => i % 3 === 0,
    editPlan: (p) => {
      p.steps[0].items[0].done = true;
      if (p.steps[1]?.items[0]) p.steps[1].items[0].done = true;
    },
  },
  {
    tag: 'v0.3.3',
    slug: 'v033-reshenia-direktor',
    f: {
      title: 'Производство: все решения через директора',
      situation:
        'Мебельное производство, 140 человек. Любое решение дороже 50 тысяч согласует генеральный директор. Начальники цехов ждут его по неделе, заказы срываются. Директор говорит, что без него всё развалится.',
      mode: 'full',
      scale: 'mid',
      model: ['b2b'],
      offer: 'production',
      market: 'ru',
      maturity: { management: '1', process: '2', product: '2', data: '1' },
      trajectory: 'aging',
      intake: { 1: 'Сроки заказов срываются', 2: 'Пробовали регламент согласований', 3: 'Директор', 4: 'Две недели на согласование', 5: 'Не знаю', 6: 'Начальники цехов', 7: '', 8: 'Директор боится потерять контроль' },
      problems: ['decision-bottleneck'],
      approach: 'decision-rights-clarity',
    },
    questions: 'all',
    editPlan: (p, { uid }) => {
      p.steps[0].items[0].done = true;
      p.steps[0].items.push({ id: uid(), text: 'Свой пункт: собрать список решений за месяц', done: false });
      p.steps[0].note = 'Заметка консультанта к первому шагу';
    },
    stash: {
      'rules-for-top-first': (p, { uid }) => {
        p.steps[0].items[0].done = true;
        p.steps[0].items.push({ id: uid(), text: 'Отложенный регламент: свой пункт', done: false });
      },
    },
  },
  {
    tag: 'v0.3.4',
    slug: 'v034-shkola-ottok',
    f: {
      title: 'Онлайн-школа: подписчики уходят после первого месяца',
      situation:
        'Онлайн-школа рисования по подписке, 30 человек в команде. Привлекают много, но больше половины подписчиков отказываются от сервиса после первого месяца. Команда каждый месяц добавляет новые курсы по просьбам самых активных учеников.',
      mode: 'quick',
      scale: 'small',
      model: ['b2c', 'b2b2c'],
      offer: 'it-product',
      market: 'ru',
      maturity: { product: '2', data: '2' },
      trajectory: 'growing',
      intake: { 1: 'Отток 55% после первого месяца', 2: 'Скидка на второй месяц', 3: 'Основатель', 4: 'Нет' },
      problems: ['churn', 'product-direction'],
      approach: 'jobs-to-be-done',
    },
    questions: (q, i) => i < 4,
    editPlan: plain,
  },
  {
    tag: 'v0.4.0',
    slug: 'v040-logistika-silos',
    test: true,
    outcome: 'Выбрали карту ценности снаружи внутрь, через месяц — первые общие показатели отделов.',
    f: {
      title: 'Логистика: регламенты есть, а заказ теряется между отделами',
      situation:
        'Логистическая компания, три отдела: продажи, склад, доставка. У каждого свои показатели и свои регламенты. Клиент звонит по пять раз, чтобы узнать, где груз: каждый отдел отвечает только за свой участок.',
      mode: 'quick',
      scale: 'mid',
      model: ['b2b'],
      offer: 'service',
      market: 'ru',
      maturity: { management: '3', process: '3', integration: '1' },
      trajectory: 'aging',
      intake: { 1: 'Клиенты звонят по пять раз', 2: 'Общий чат отделов', 3: 'Коммерческий директор', 4: 'Не знаю' },
      problems: ['silo-service'],
      approach: 'outside-in-value',
      real: false,
    },
    questions: (q, i) => i < 5,
    editPlan: (p) => {
      for (const it of p.steps[0].items) it.done = true;
    },
    goals: ['silo-service#0', 'silo-service#1'],
  },
  {
    tag: 'v0.5.0',
    slug: 'v050-ii-dogovory',
    ai: true,
    f: {
      title: 'Юридический отдел: договоры уходят в публичный чат-бот',
      situation:
        'Юристы холдинга вставляют договоры с персональными данными в публичный ChatGPT, чтобы быстрее делать выжимки. Правил нет, руководство узнало случайно. Половина юристов ответам модели верит без проверки.',
      mode: 'quick',
      scale: 'large',
      model: ['b2b', 'internal'],
      offer: 'service',
      market: 'ru',
      maturity: { management: '3', data: '2', ai: '1' },
      trajectory: '',
      intake: { 1: 'Утечка данных и ошибки в выжимках', 2: 'Ничего', 3: 'Директор по правовым вопросам', 4: 'Месяц', И1: 'ChatGPT, DeepSeek', И2: 'Договоры, паспортные данные', И3: 'Никак' },
      problems: ['ai-data-ungoverned', 'ai-trust-gap'],
      approach: 'ai-use-policy',
    },
    questions: (q, i) => i % 2 === 0,
    aiPlan: {
      summary: 'Тестовый ответ модели: сначала реестр и правила, потом пилот с проверкой.',
      steps: [
        { title: 'Собрать реестр сервисов', why: 'Понять, что уже используют', items: ['Опросить юристов анонимно (гипотеза)', 'Свести список сервисов и данных'] },
        { title: 'Написать правила', why: 'Закрыть утечку', items: ['Запретить персональные данные во внешних сервисах (152-ФЗ, с. 12)'] },
      ],
      risks: ['Юристы перейдут на личные телефоны'],
      questions_to_client: ['Кто отвечает за данные в холдинге?'],
    },
    editPlan: (p) => {
      p.steps[0].items[0].done = true;
    },
    aiMatch: {
      matches: [
        { id: 'ai-data-ungoverned', reason: 'Договоры с персональными данными уходят во внешний сервис без правил' },
        { id: 'ai-trust-gap', reason: 'Ответам модели верят без проверки' },
      ],
      model: 'mock-model',
    },
  },
  {
    tag: 'v0.5.0',
    slug: 'v050-bolshoy-bank',
    f: {
      title: 'Большой разбор: отделения, колл-центр и показатели',
      situation:
        'Региональная сеть отделений и колл-центр, 2000 сотрудников. Отделения выполняют план по продажам, но клиенты жалуются, что вопрос нельзя решить за одно обращение. Колл-центр меряют временем разговора, отделения — продажами, ИТ — сроками релизов. Каждый отдел хорош по своим показателям, а клиент ходит по кругу. Сотрудники перегружены ручной сверкой и уходят.',
      mode: 'full',
      scale: 'large',
      model: ['b2c', 'b2b'],
      offer: 'service',
      market: 'ru',
      maturity: { management: '3', process: '3', product: '2', data: '3', ai: '2', integration: '1' },
      trajectory: 'aging',
      intake: { 1: 'Повторные обращения', 2: 'CRM и скрипты', 3: 'Директор по клиентскому опыту', 4: 'Квартал', 5: 'Есть данные обращений', 6: 'Руководители отделений', 7: 'Бюджет есть', 8: 'Отделы защищают свои показатели' },
      problems: ['silo-service', 'metrics-as-target', 'busy-no-result', 'employee-experience'],
      approach: 'failure-demand-analysis',
    },
    // 40 отмеченных вопросов из четырёх проблем — размер большого разбора по плану 0.6 (Ц5).
    questions: (q, i) => i % 4 === 0 && i < 160,
    editPlan: (p, { uid }) => {
      // Большой регламент: 8 шагов, не меньше 60 пунктов — для замеров скорости ввода.
      while (p.steps.length < 8) p.steps.push({ id: uid(), title: `Дополнительный шаг ${p.steps.length + 1}`, hint: '', card: '', note: '', items: [] });
      let n = p.steps.reduce((a, s) => a + s.items.length, 0);
      for (let i = 0; n < 60; i++, n++) p.steps[i % 8].items.push({ id: uid(), text: `Свой пункт ${n + 1}: проверить показатель отдела на одном обращении`, done: i % 4 === 0 });
      p.steps.forEach((s, i) => (s.note = i % 2 ? '' : `Заметка к шагу ${i + 1}`));
    },
    goals: ['silo-service#0', 'metrics-as-target#0', 'metrics-as-target#1'],
  },
  {
    tag: 'v0.5.0',
    slug: 'v050-tolko-situatsia',
    f: {
      title: 'Только описание',
      situation: 'Короткое описание без проблем и подхода: разбор начат и сохранён на первом шаге.',
    },
  },
];

const tmp = mkdtempSync(path.join(os.tmpdir(), 'dt-fixtures-'));
try {
  const { loadBase } = require(path.join(app, 'electron/data.cjs'));
  const base = loadBase(baseSnapshot(path.join(tmp, 'base')), null);
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  const versions = new Map();
  let seed = 1;
  const written = [];
  for (const spec of SPECS) {
    if (!versions.has(spec.tag)) versions.set(spec.tag, await loadVersion(spec.tag, tmp));
    seedRandom(seed++ * 7919);
    let { name, text } = saveAs(versions.get(spec.tag), base, spec);
    // «Мои разборы»: итог и пометка «тестовый» правятся в шапке, как это делает программа.
    if (spec.outcome) text = patchHeader(text, { outcome: spec.outcome });
    if (spec.test) text = patchHeader(text, { real: false });
    writeFileSync(path.join(out, name), text);
    written.push(name);
  }
  // Ручная правка после сохранения: текст файла поменяли в редакторе, скрытая копия осталась прежней.
  const src = readFileSync(path.join(out, `${FIXED_DATE}-v034-shkola-ottok.md`), 'utf8');
  const edited = src
    .replace(/^# (.+)$/m, '# $1 (правка вручную)')
    .replace('Команда каждый месяц добавляет новые курсы', 'РУЧНАЯ ПРАВКА: команда каждый месяц добавляет новые курсы')
    .replace(/- \[ \] /, '- [x] ');
  writeFileSync(path.join(out, `${FIXED_DATE}-v034-ruchnaya-pravka.md`), edited);
  written.push(`${FIXED_DATE}-v034-ruchnaya-pravka.md`);
  // Разбор, записанный агентом-аналитиком, а не программой: шапка и текст, скрытой копии нет.
  const agent = [
    '---',
    `date: ${FIXED_DATE}`,
    'mode: quick',
    'scale: small',
    'model: b2b',
    'offer: service',
    'categories: [decision-bottleneck]',
    'real: false',
    'outcome:',
    'case:',
    '---',
    '',
    '# Агентство: всё через основателя',
    '',
    '## Ситуация',
    '',
    'Вымышленная ситуация для проверки: разбор сохранён агентом-аналитиком, а не программой.',
    '',
    '## Разбор',
    '',
    '- Тезис: решения скапливаются у основателя (гипотеза).',
    '',
  ].join('\n');
  writeFileSync(path.join(out, `${FIXED_DATE}-agent-bez-sostoyania.md`), agent);
  written.push(`${FIXED_DATE}-agent-bez-sostoyania.md`);
  console.log(`Записано ${written.length} разборов в ${path.relative(app, out)}:`);
  for (const n of written) console.log('  ' + n);
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
