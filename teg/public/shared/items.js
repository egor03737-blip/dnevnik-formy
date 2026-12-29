// Лут: что появляется на открытой территории. slot = куда вещь надевается на героя.
export const RARITY = {
  common: { name: 'Обычная', points: 10, weight: 780, color: '#dfe3ea' },
  uncommon: { name: 'Крутая', points: 30, weight: 180, color: '#38bdff' },
  rare: { name: 'Эпик', points: 150, weight: 34, color: '#b05cff' },
  legend: { name: 'Легендарка', points: 500, weight: 6, color: '#ffb800' },
};
export const SLOTS = { head: 'голова', face: 'лицо', neck: 'шея', body: 'верх', feet: 'обувь', hand: 'в руке', back: 'за спиной' };
export const ITEMS = [
  ['cap', 'Кепка', 'common', 'head', 'Козырьком вперёд, взглядом тоже.'],
  ['beanie', 'Бини', 'common', 'head', 'Кислотная. Видно за квартал.'],
  ['shades', 'Узкие очки', 'common', 'face', 'Розовые стёкла, холодный взгляд.'],
  ['keds', 'Высокие кеды', 'common', 'feet', 'Классика. Стёрты об асфальт.'],
  ['can', 'Энергетик', 'common', 'hand', 'Ещё холодный. Кто-то был тут минуту назад.'],
  ['pad', 'Геймпад', 'common', 'hand', 'Стик немного дрифтит. Ты тоже.'],
  ['phones', 'Наушники', 'uncommon', 'head', 'Город на беззвучном.'],
  ['puffer', 'Дутый пуховик', 'uncommon', 'body', 'Объём как у двоих.'],
  ['kicks', 'Кроссы', 'uncommon', 'feet', 'Массивная подошва. Идут сами.'],
  ['skate', 'Скейт', 'uncommon', 'back', 'Носим за спиной: здесь ходят пешком.'],
  ['spray', 'Баллончик', 'uncommon', 'hand', 'Рисовать можно и без него. С ним просто красивее.'],
  ['boombox', 'Бумбокс', 'rare', 'hand', 'Слышно раньше, чем видно.'],
  ['katana', 'Катана', 'rare', 'back', 'Никто не спросит зачем.'],
  ['chain', 'Цепь с камнем', 'rare', 'neck', 'Тяжёлая. Блестит даже ночью.'],
  ['jetpack', 'Джетпак', 'legend', 'back', 'Топлива нет, зато вид какой.'],
  ['helmet', 'Хромовый шлем', 'legend', 'head', 'В визоре отражается весь город.'],
].map(([id, name, rarity, slot, text]) => ({ id, name, rarity, slot, text, points: RARITY[rarity].points }));
export const ITEM = Object.fromEntries(ITEMS.map((i) => [i.id, i]));

// Уровни за километры. Вместе с уровнем меняется цвет кольца под героем.
export const RANKS = [
  { km: 0, name: 'Новичок' }, { km: 5, name: 'Местный' }, { km: 25, name: 'Бродяга' },
  { km: 100, name: 'Кочевник' }, { km: 300, name: 'Рейнджер' }, { km: 1000, name: 'Легенда' },
];
export const rankOf = (metres) => RANKS.findLastIndex((r) => metres >= r.km * 1000);

export const COLORS = ['#ff3b2f', '#ff8a00', '#ffc400', '#19c257', '#00b8c4', '#2f6bff', '#8a3ffc', '#ff2e88'];

// Краски для граффити
export const PAINT = ['#ff2e88', '#c8ff2e', '#2f6bff', '#ff6a00', '#8a3ffc', '#00c8c8', '#ffffff', '#101114'];
