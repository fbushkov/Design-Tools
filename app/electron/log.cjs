// Журнал ошибок установленной программы: файл в папке данных программы, последние строки — кнопкой в настройках.
const fs = require('fs');
const path = require('path');

let file = '';
const MAX = 1024 * 1024; // при 1 МБ старый журнал переименовывается в .1

function init(dir) {
  fs.mkdirSync(dir, { recursive: true });
  file = path.join(dir, 'design-tools.log');
}

function write(level, ...parts) {
  if (!file) return;
  const text = parts.map((p) => (p instanceof Error ? p.stack || p.message : typeof p === 'string' ? p : JSON.stringify(p))).join(' ');
  const line = `${new Date().toISOString()} ${level} ${text.replace(/\n/g, '\n    ')}\n`;
  try {
    if (fs.existsSync(file) && fs.statSync(file).size > MAX) fs.renameSync(file, file + '.1');
    fs.appendFileSync(file, line);
  } catch (e) {}
}

// Последние строки журнала (не больше limit) — чтобы вставить в чат.
function tail(limit = 300) {
  if (!file || !fs.existsSync(file)) return '';
  const lines = fs.readFileSync(file, 'utf8').split('\n');
  return lines.slice(-limit - 1).join('\n').trim();
}

module.exports = { init, write, tail, path: () => file };
