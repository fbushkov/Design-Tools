// Запись файлов без риска оставить обрезанный файл и местная дата. Не зависит от Electron.
const fs = require('fs');
const path = require('path');

const TMP = '.dt-tmp';
const sleep = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

// Новый текст пишется рядом во временный файл, затем он одним действием заменяет старый.
// Если программа или компьютер выключатся посередине, на месте останется прежний файл целиком.
function writeFileSafe(file, text) {
  const tmp = path.join(path.dirname(file), `${path.basename(file)}.${process.pid}${TMP}`);
  try {
    const fd = fs.openSync(tmp, 'w');
    try {
      fs.writeFileSync(fd, text, 'utf8');
      fs.fsyncSync(fd);
    } finally {
      fs.closeSync(fd);
    }
    // В Windows замена может не пройти, пока файл держит антивирус или редактор: несколько коротких попыток.
    for (let i = 0; ; i++) {
      try {
        fs.renameSync(tmp, file);
        return;
      } catch (e) {
        if (i >= 5 || !['EPERM', 'EACCES', 'EBUSY'].includes(e.code)) throw e;
        sleep(40 * (i + 1));
      }
    }
  } catch (e) {
    try {
      fs.unlinkSync(tmp);
    } catch (e2) {}
    // Файл занят, но писать в него можно: обычная запись, как раньше. Нет места или прав — ошибка уйдёт наверх.
    if (['EPERM', 'EACCES', 'EBUSY'].includes(e.code)) fs.writeFileSync(file, text, 'utf8');
    else throw e;
  }
}

// Дата по часам компьютера: toISOString даёт Гринвич, и ночью в Москве это ещё вчера.
const localDay = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

module.exports = { writeFileSafe, localDay, TMP };
