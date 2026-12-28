/* Polish names for fields and lists of the game's files, and what new things look like at first. */

export const TITLES = {
  nastroj: 'Nastrój', wejscia: 'Wejścia', przejscia: 'Przejścia', osoby: 'Ludzie', miejsca: 'Miejsca akcji', przedmioty: 'Rzeczy do wzięcia',
  lights: 'Lampy', actors: 'Bryły i grupy', light: 'Światło sceny', parts: 'Części', surroundings: 'Otoczenie',
};

export const FIELDS = {
  name: 'nazwa', at: 'miejsce', turn: 'obrót', scale: 'skala', detail: 'drobność', model: 'model', texture: 'tekstura', from: 'od', to: 'do',
  corners: 'rogi', rings: 'pierścienie', sides: 'liczba boków', r: 'promień', rx: 'promień x', rz: 'promień z', width: 'szerokość',
  height: 'wysokość', count: 'ile płaszczyzn', tint: 'barwa', glow: 'świecenie', glass: 'przezroczyste', tile: 'kafel (m)', repeat: 'powtórzenia',
  repeatU: 'powt. wzdłuż', repeatV: 'powt. w górę', piece: 'bok kawałka', flip: 'odwróć', skip: 'pomiń boki', whole: 'cała tekstura',
  solid: 'przeszkoda', cover: 'zasłania światło', cap: 'denka', bulge: 'wypukłość', range: 'zasięg (m)', power: 'moc', electric: 'na prąd',
  number: 'nr mrugania', shadows: 'rzuca cienie', bounces: 'odbija się', soft: 'miękka', color: 'barwa', ground: 'podłoże', axis: 'wzdłuż osi',
  y: 'wysokość', y2: 'wys. na końcu', id: 'numer', x: 'x', z: 'z', obrot: 'obrót', imie: 'imię', etykieta: 'podpis', postac: 'postać', poza: 'poza',
  zasieg: 'zasięg', opisy: 'opisy', mgla: 'mgła', od: 'od (m)', do: 'do (m)', kolorMgly: 'barwa mgły', swiatloOtoczenia: 'światło otoczenia',
  zGory: 'z góry', zDolu: 'z dołu', podloga: 'podłoga', poglos: 'pogłos', box: 'pudełko', quad: 'płaszczyzna', lathe: 'bryła obrotowa',
  tube: 'rura', cross: 'krzyżak', limit: 'granica świata', floor: 'podłoga', ambient: 'siła otoczenia', above: 'z góry', below: 'z dołu',
  sun: 'słońce lub księżyc', direction: 'kierunek', parts: 'części', dx: 'przesunięcie x', dz: 'przesunięcie z', v: 'tekstura w górę',
};

/** Fields that hold colours: three numbers from 0. */
export const COLOURS = new Set(['tint', 'color', 'kolorMgly', 'zGory', 'zDolu', 'above', 'below']);

const box = (size) => [[-size, 0, -size], [size, size * 2, size]];

/** [title, list, name or '', what is put there] */
export const NEW_THINGS = [
  ['Pudełko', 'actors', '', { box: { from: box(0.25)[0], to: box(0.25)[1], texture: 'deski' } }],
  ['Płaszczyzna', 'actors', '', { quad: { corners: [[-0.5, 0, 0], [0.5, 0, 0], [0.5, 1, 0], [-0.5, 1, 0]], texture: 'deski' } }],
  ['Bryła obrotowa', 'actors', '', { lathe: { rings: [{ y: 0, r: 0.2, v: 0 }, { y: 0.3, r: 0.25, v: 0.5 }, { y: 0.6, r: 0.1, v: 1 }], sides: 10, texture: 'metal' } }],
  ['Rura', 'actors', '', { tube: { from: [0, 0, 0], to: [0, 1, 0], r: 0.04, texture: 'metal' } }],
  ['Krzyżak (roślina)', 'actors', '', { cross: { at: [0, 0, 0], width: 1, height: 1, texture: 'krzak' } }],
  ['Pusta grupa', 'actors', '', { name: 'grupa', at: [0, 0, 0], parts: [] }],
  '-',
  ['Lampa', 'lights', '', { at: [0, 0, 0], tint: [1, 0.8, 0.5], range: 6, power: 1 }],
  ['Zasłona światła', 'actors', '', { cover: { from: box(0.25)[0], to: box(0.25)[1] } }],
  ['Przeszkoda', 'actors', '', { solid: { from: box(0.25)[0], to: box(0.25)[1] } }],
  ['Podłoga', 'actors', '', { floor: { x0: -1, z0: -1, x1: 1, z1: 1, y: 0 } }],
  '-',
  ['Człowiek', 'osoby', 'osoba', { postac: 'mama', imie: 'Ktoś', x: 0, y: 0, z: 0, obrot: 0 }],
  ['Miejsce akcji', 'miejsca', 'miejsce', { etykieta: 'Coś', x: 0, y: 1, z: 0 }],
  ['Wejście', 'wejscia', 'wejscie', { x: 0, y: 0, z: 0, obrot: 0 }],
];
