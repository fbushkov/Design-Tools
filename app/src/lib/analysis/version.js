// Та ли версия разбора лежит в файле, с которой начинали работу в редакторе (аудит 0.6, № 3).
//
// Отпечаток текста (ADR-2) ловит только правки вне программы. Если новую версию записала сама программа
// на другом компьютере, отпечаток в порядке, и старый черновик затирал её молча. Здесь сравнивается
// содержимое: savedSig черновика — подпись той версии, которую он считает сохранённой.
import { makeDraft } from './model.js';
import { sigOf } from './sig.js';
import { readState } from './serialize.js';

// Итог и пометка «тестовый» меняются прямо в «Моих разборах», это не новая версия разбора.
const contentSig = (state) => sigOf(makeDraft({ ...state, outcome: '', real: true }));

// true — в файле другая версия. Если сравнить не с чем (файла нет, в нём нет состояния, черновик
// никогда не сохранялся), ответ false: сохранение идёт как обычно.
export function isOtherVersion(fileText, f) {
  const inFile = readState(fileText);
  if (!inFile || !f.savedSig) return false;
  try {
    return contentSig(inFile) !== contentSig(JSON.parse(f.savedSig));
  } catch (e) {
    return false;
  }
}
