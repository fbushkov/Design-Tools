// Хранилище черновика разбора на этом компьютере (localStorage).
// Сейчас черновик один на программу; черновик на каждый разбор — этап 5 плана 0.6 (цель Ц7).
import { makeDraft } from './model.js';

export function readDraft() {
  try {
    return makeDraft(JSON.parse(localStorage.getItem('dt-draft') || '{}'));
  } catch (e) {
    return makeDraft({});
  }
}
