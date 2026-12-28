// Потеряшки: вещи, которые кто-то потерял в городе, и они ожили.
export const RARITY = {
  common: { name: 'Обычная', points: 10, weight: 780 },
  uncommon: { name: 'Необычная', points: 30, weight: 180 },
  rare: { name: 'Редкая', points: 150, weight: 34, unique: true },
  legend: { name: 'Легенда', points: 500, weight: 6, unique: true },
};
export const ITEMS = [
  ['mitten', 'Варежка', 'common', 'Вторая ждёт дома и волнуется.'],
  ['button', 'Пуговица', 'common', 'Закатилась под скамейку и там освоилась.'],
  ['key', 'Ключ', 'common', 'Помнит свою дверь, но не помнит адрес.'],
  ['letter', 'Письмо', 'common', 'Дошло почти до самого ящика.'],
  ['ball', 'Мячик', 'common', 'Укатился с площадки прошлым летом.'],
  ['mug', 'Кружка', 'common', 'Вышла на балкон остыть.'],
  ['umbrella', 'Зонтик', 'uncommon', 'Забыт в автобусе, доехал до конечной.'],
  ['clock', 'Будильник', 'uncommon', 'Опаздывает, потому что потерялся.'],
  ['cassette', 'Кассета', 'uncommon', 'Поёт, если перемотать карандашом.'],
  ['cactus', 'Кактус', 'uncommon', 'Сбежал с подоконника. Обниматься не любит.'],
  ['teapot', 'Чайник', 'uncommon', 'Свистит, когда рядом хорошая компания.'],
  ['compass', 'Компас', 'rare', 'Показывает туда, где вас ждут.'],
  ['lantern', 'Фонарь', 'rare', 'Горит сам, если рядом путник.'],
  ['spyglass', 'Подзорная труба', 'rare', 'Видела три моря и одну лужу.'],
  ['crown', 'Корона', 'legend', 'Чья она, никто не признаётся.'],
  ['star', 'Упавшая звезда', 'legend', 'Не потерялась. Просто решила спуститься.'],
].map(([id, name, rarity, text]) => ({ id, name, rarity, text, points: RARITY[rarity].points }));
export const ITEM = Object.fromEntries(ITEMS.map((i) => [i.id, i]));

// Звания путника. Снаряжение на рисунке героя появляется вместе с ними.
export const RANKS = [
  { km: 0, name: 'Новичок', gear: 'рюкзак' },
  { km: 5, name: 'Прохожий', gear: 'шляпа' },
  { km: 25, name: 'Путник', gear: 'посох' },
  { km: 100, name: 'Странник', gear: 'плащ' },
  { km: 300, name: 'Землепроходец', gear: 'фонарь' },
  { km: 1000, name: 'Легенда дорог', gear: 'золотая шляпа' },
];
export const rankOf = (metres) => RANKS.findLastIndex((r) => metres >= r.km * 1000);

export const COLORS = ['#e4412c', '#f08a00', '#d6a400', '#2f9e44', '#0c8599', '#1c6fe0', '#6741d9', '#d6336c'];
