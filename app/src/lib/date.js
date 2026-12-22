// Дата по часам компьютера. toISOString даёт Гринвич: ночью в Москве это ещё вчера (аудит 0.6, № 6).
export const localDay = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
