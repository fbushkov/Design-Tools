// Описание правок файла вне программы словами (план 0.6, этап 5; ADR-2).
// Сверку текста с отпечатком делает electron/fingerprint.cjs; здесь — только текст для окон.
const list = (names) => names.map((n) => `«${n}»`).join(', ');

export function editSummary(check) {
  if (!check || check.state !== 'changed') return '';
  const parts = [];
  if (check.changed?.length) parts.push(`${check.changed.length === 1 ? 'изменён раздел' : 'изменены разделы'} ${list(check.changed)}`);
  if (check.added?.length) parts.push(`${check.added.length === 1 ? 'добавлен раздел' : 'добавлены разделы'} ${list(check.added)}`);
  if (check.removed?.length) parts.push(`${check.removed.length === 1 ? 'удалён раздел' : 'удалены разделы'} ${list(check.removed)}`);
  return parts.length ? parts.join('; ') : 'изменён текст';
}

export const isEditedOutside = (a) => a?.textCheck?.state === 'changed';
