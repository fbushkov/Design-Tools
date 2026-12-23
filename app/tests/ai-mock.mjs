// Проверка ИИ-помощника без ключей: локальный сервер, совместимый с OpenAI, отвечает готовым JSON.
import http from 'http';
import { _electron as electron } from 'playwright-core';
import path from 'path';
import { makeWorld } from './fixtures/world.mjs';

const world = makeWorld();
const { root } = world;
let lastPrompt = '';
let matchPrompt = '';
const server = http
  .createServer((req, res) => {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      const j = JSON.parse(body || '{}');
      lastPrompt = j.messages?.map((m) => m.content).join('\n') || '';
      const plan = {
        summary: 'Тестовый ответ модели: сначала разобрать спрос, потом менять показатели.',
        steps: [{ title: 'Разметить обращения', why: 'Понять долю спроса-сбоя', items: ['Выгрузить 200 обращений (Седдон, с. 38)', 'Разметить с операторами (гипотеза)'] }],
        risks: ['Разметка по кодам CRM теряет взгляд клиента'],
        questions_to_client: ['Кто владеет данными обращений?'],
      };
      // Запрос подбора проблем узнаём по схеме ответа: в ней есть поле matches.
      const isMatch = (j.messages?.[0]?.content || '').includes('"matches"');
      if (isMatch) matchPrompt = lastPrompt;
      const matches = {
        matches: [
          { id: 'ai-data-ungoverned', reason: 'Тестовый ответ: сотрудники загружают документы во внешний сервис без правил' },
          { id: 'no-such-problem', reason: 'Несуществующий id должен отброситься' },
          { id: 'ai-trust-gap', reason: 'Тестовый ответ: ответы модели не проверяют' },
        ],
      };
      const content = isMatch ? JSON.stringify(matches) : j.response_format ? JSON.stringify(plan) : 'работает';
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ model: 'mock-model', choices: [{ message: { content } }] }));
    });
  })
  .listen(0);
await new Promise((r) => (server.listening ? r() : server.once('listening', r)));
const port = server.address().port;

const app = await electron.launch({ args: [root, '--no-sandbox'], env: world.env });
const win = await app.firstWindow();
const errors = [];
win.on('pageerror', (e) => errors.push(String(e)));
win.on('dialog', (d) => d.accept());
await win.setViewportSize({ width: 1440, height: 900 });
await win.waitForSelector('text=Новый разбор', { timeout: 30000 });
const cfg = await win.evaluate(async (port) => {
  const c = await window.dt.ai.save({ kind: 'openai', name: 'Тестовая локальная модель', baseURL: `http://localhost:${port}/v1`, model: 'mock-model' }, '');
  const p = c.providers.find((x) => x.name === 'Тестовая локальная модель');
  await window.dt.ai.setActive(p.id);
  return { id: p.id, test: await window.dt.ai.test(p.id) };
}, port);
console.log('Проверка подключения:', cfg.test.message);
if (!cfg.test.ok) errors.push('проверка подключения не прошла: ' + cfg.test.message);
await win.getByRole('button', { name: 'Настройки' }).click();
await win.waitForTimeout(700);
await win.getByText('ИИ-помощник').scrollIntoViewIfNeeded();
await win.screenshot({ path: path.join(root, 'tests', 'screens', 'ai-settings.png') });
// Открыть тестовый разбор и собрать черновик с ИИ. Разбор выбирается по названию: первым в списке может быть любой.
await win.getByRole('button', { name: /Мои разборы/ }).click();
await win.waitForTimeout(600);
await win.locator('ul button', { hasText: 'Тест: производство' }).first().click();
await win.waitForTimeout(300);
await win.getByRole('button', { name: 'Продолжить' }).click();
await win.waitForTimeout(400);
if (await win.getByRole('button', { name: 'Открыть без сохранения' }).count()) await win.getByRole('button', { name: 'Открыть без сохранения' }).click();
await win.waitForTimeout(900);
// Подбор проблем по смыслу на шаге «Проблемы и вопросы».
await win.locator('button[title="Проблемы и вопросы"]').click();
await win.waitForTimeout(700);
await win.getByRole('button', { name: /Подобрать по смыслу/ }).click();
await win.waitForSelector('text=Тестовый ответ: сотрудники загружают', { timeout: 15000 });
const reasons = await win.locator('span.font-medium', { hasText: 'По смыслу (ИИ):' }).count();
await win.screenshot({ path: path.join(root, 'tests', 'screens', 'ai-match.png') });
console.log('Подбор по смыслу: проблем с объяснением —', reasons, '(ожидается 2) · список проблем передан:', matchPrompt.includes('ai-trust-gap'));
if (!matchPrompt.includes('ai-trust-gap')) errors.push('модели не передан список проблем базы');
if (reasons !== 2) errors.push('Подбор по смыслу: ожидалось 2 проблемы с объяснением, получено ' + reasons);
await win.locator('button[title="Регламент"]').click();
await win.waitForTimeout(700);
await win.getByRole('button', { name: 'Черновик с ИИ' }).click();
await win.waitForTimeout(400);
if (await win.getByRole('button', { name: 'Заменить', exact: true }).count()) await win.getByRole('button', { name: 'Заменить', exact: true }).click();
await win.waitForTimeout(2000);
const ok = (await win.getByText('Выгрузить 200 обращений').count()) + (await win.locator('input[value="Разметить обращения"]').count());
await win.screenshot({ path: path.join(root, 'tests', 'screens', 'ai-plan.png') });
if (!ok) errors.push('черновик ИИ не попал в регламент');
if (!lastPrompt.includes('Выбранный подход')) errors.push('модели не передан выбранный подход');
console.log('Черновик ИИ в регламенте:', ok > 0, '· контекст передан:', lastPrompt.includes('Выбранный подход'));
// Вернуть настройки: удалить тестовую модель.
await win.evaluate(async (id) => window.dt.ai.remove(id), cfg.id);
console.log(errors.length ? 'ОШИБКИ:\n' + errors.join('\n') : 'Ошибок нет');
await app.close();
server.close();
world.clean();
process.exit(errors.length ? 1 : 0);
