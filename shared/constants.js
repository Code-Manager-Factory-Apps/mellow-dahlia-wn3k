const planetNames = [
  ['Kepler Reach', "Tinker's Yard", 'Vespera'],
  ['Lumen', 'Spindle', 'Mere'],
  ['Ash', 'Forge', 'Haven'],
];

const planetIds = [
  ['kepler', 'tinker', 'vespera'],
  ['lumen', 'spindle', 'mere'],
  ['ash', 'forge', 'haven'],
];

const planetPositions = [
  [260, -180, 44],
  [-310, -250, 40],
  [110, 340, 38],
];

const eventPositions = [
  [-150, 120],
  [180, 110],
  [20, -290],
  [-470, 340],
  [500, 290],
  [330, -460],
];

const eventNames = [
  'Distress Beacon', 'Trader Hail', 'Derelict Signal',
  'Customs Patrol', 'Drifting Cargo', 'Unregistered Contact',
];

function makeMarkers(sector) {
  const markers = [];
  for (let i = 0; i < 3; i += 1) {
    const [x, y, r] = planetPositions[i];
    markers.push({ id: planetIds[sector][i], type: 'planet', name: planetNames[sector][i], x, y, r });
  }
  for (let i = 0; i < eventPositions.length; i += 1) {
    const [x, y] = eventPositions[i];
    markers.push({ id: `e${sector}${i}`, type: 'event', name: eventNames[i], x, y, r: 16 });
  }
  if (sector > 0) {
    markers.push({ id: `g${sector}${sector - 1}`, type: 'gate', name: 'Jump Gate · West', x: -620, y: 0, r: 48, to: sector - 1 });
  }
  if (sector < 2) {
    markers.push({ id: `g${sector}${sector + 1}`, type: 'gate', name: 'Jump Gate · East', x: 620, y: 0, r: 48, to: sector + 1 });
  }
  markers.push({ id: `patrol${sector}`, type: 'patrol', name: 'Sector Patrol Beacon', x: 0, y: -560, r: 32 });
  markers.push({ id: `skirmish${sector}`, type: 'skirmish', name: 'Raider Skirmish Beacon', x: 0, y: 580, r: 32 });
  return markers;
}

function deepFreeze(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    Object.values(value).forEach(deepFreeze);
  }
  return value;
}

export const sectors = deepFreeze([
  { name: 'Kepler Sector', markers: makeMarkers(0) },
  { name: 'Veyra Drift', markers: makeMarkers(1) },
  { name: 'Cinder Verge', markers: makeMarkers(2) },
]);

export function rank(glory) {
  const value = Number.isFinite(Number(glory)) ? Number(glory) : 0;
  if (value >= 45) return 'Starfarer';
  if (value >= 25) return 'Free Captain';
  if (value >= 10) return 'Charterhand';
  return 'Cadet';
}

export const FLAGSHIP_CLASSES = deepFreeze({
  kestrel: {
    id: 'kestrel',
    name: 'Kestrel Cutter',
    hull: 100,
    shield: 40,
    guns: 12,
    engine: 100,
    cost: 0,
    minGlory: 0,
    desc: 'Balanced charter cutter with swept wings.',
  },
  sparrow: {
    id: 'sparrow',
    name: 'Sparrow Scout',
    hull: 85,
    shield: 35,
    guns: 14,
    engine: 135,
    cost: 220,
    minGlory: 0,
    desc: 'Fast, narrow-hull interceptor with twin prongs.',
  },
  falcon: {
    id: 'falcon',
    name: 'Falcon Corvette',
    hull: 130,
    shield: 60,
    guns: 16,
    engine: 115,
    cost: 420,
    minGlory: 0,
    desc: 'Mid-size swept-wing corvette with balanced power.',
  },
  bastion: {
    id: 'bastion',
    name: 'Bastion Frigate',
    hull: 190,
    shield: 95,
    guns: 20,
    engine: 90,
    cost: 650,
    minGlory: 0,
    desc: 'Heavy armoured keel with twin turret pods.',
  },
  leviathan: {
    id: 'leviathan',
    name: 'Leviathan Dreadnought',
    hull: 260,
    shield: 140,
    guns: 26,
    engine: 85,
    cost: 1000,
    minGlory: 40,
    desc: 'Multi-deck capital hull with glowing reactor core.',
  },
});
