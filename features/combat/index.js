import { sectors } from '../../shared/constants.js';
import { s, apply, save } from '../../shared/state.js';
import { emit } from '../../shared/events.js';
import { getInput } from '../flight/index.js';
import { getEscortPos } from '../flight/render.js';
import { drawBattle } from './render.js';

export const ARENA_HALF_W = 650;
export const ARENA_HALF_H = 950;

const TURN_SPEED = Math.PI;
const BASE_ACCEL = 230;
const BASE_MAX_SPEED = 240;
const HIT_RADIUS = 18;

let battle = null;
let sequence = 0;
const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
const alive = (ship) => ship?.hull > 0;

function angleDiff(targetAngle, currentAngle) {
  let d = targetAngle - currentAngle;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

function makeActor(id, side, x, y, hull, shield, guns, fleetIndex = -1, extra = {}) {
  return {
    id,
    side,
    x,
    y,
    vx: extra.vx || 0,
    vy: extra.vy || 0,
    angle: extra.angle ?? -Math.PI / 2,
    hull,
    maxHull: hull,
    shield,
    maxShield: shield,
    guns,
    fleetIndex,
    cooldown: extra.cooldown ?? Math.random() * 0.25,
    muzzle: 0,
    thrusting: false,
    disabled: false,
    hit: 0,
    flash: 0,
    orbitDir: extra.orbitDir ?? 1,
    preferredDist: extra.preferredDist ?? 180,
    shipClass: extra.shipClass || 'kestrel',
  };
}

function syncFleet() {
  if (!battle) return;
  battle.player.forEach((actor) => {
    if (actor.fleetIndex < 0) return;
    const ship = s.fleet[actor.fleetIndex];
    if (!ship) return;
    ship.hull = Math.max(0, Math.round(actor.hull));
    ship.shield = Math.max(0, Math.round(actor.shield));
    actor.disabled = ship.hull <= 0;
  });
}

function nearest(from, candidates) {
  let best = null;
  let bestDist = Infinity;
  for (const c of candidates) {
    if (!alive(c)) continue;
    const d = (c.x - from.x) ** 2 + (c.y - from.y) ** 2;
    if (d < bestDist) {
      bestDist = d;
      best = c;
    }
  }
  return best;
}

function nearestIndex(from, candidates) {
  const best = nearest(from, candidates);
  return best ? candidates.indexOf(best) : -1;
}

export function start(type = 'skirmish') {
  const patrol = type === 'patrol';
  const key = `${patrol ? 'patrol' : 'skirmish'}${s.sector}`;
  if (battle || s.cleared[key]) return false;
  sequence += 1;

  const startX = 0;
  const startY = 480;
  const startAngle = -Math.PI / 2;

  const player = s.fleet.map((ship, i) => {
    const pos = i === 0 ? { x: startX, y: startY } : getEscortPos(i, startX, startY, startAngle, s.formation);
    const actor = makeActor(
      `player-${i}`,
      'player',
      pos.x,
      pos.y,
      ship.hull,
      ship.shield,
      ship.guns,
      i,
      {
        angle: startAngle,
        cooldown: i === 0 ? 0 : undefined,
        shipClass: i === 0 ? (s.flagshipClass || 'kestrel') : 'sparrow',
      },
    );
    actor.maxHull = ship.maxHull;
    actor.maxShield = ship.maxShield;
    actor.engine = ship.engine || 100;
    return actor;
  });

  const enemies = patrol
    ? [
        makeActor('raider-1', 'enemy', -380, -90, 105, 25, 13, -1, { vx: 120, vy: 170, angle: 0.95, orbitDir: 1, preferredDist: 170, cooldown: 0.55 }),
        makeActor('raider-2', 'enemy', 380, -110, 105, 25, 13, -1, { vx: -120, vy: 170, angle: 2.19, orbitDir: -1, preferredDist: 185, cooldown: 0.85 }),
        makeActor('raider-3', 'enemy', 0, -210, 115, 30, 14, -1, { vx: 60, vy: 190, angle: 1.26, orbitDir: 1, preferredDist: 205, cooldown: 1.1 }),
      ]
    : [
        makeActor('raider-1', 'enemy', -210, 140, 62, 12, 11, -1, { vx: 95, vy: 170, angle: 1.06, orbitDir: 1, preferredDist: 175, cooldown: 0.45 }),
        makeActor('raider-2', 'enemy', 220, 110, 62, 12, 11, -1, { vx: -95, vy: 175, angle: 2.07, orbitDir: -1, preferredDist: 190, cooldown: 0.8 }),
      ];

  const allies = patrol
    ? [0, 1].map((idx) => {
        const pos = getAllySlotPos(idx, player[0], player.length);
        return makeActor(`patrol-${idx + 1}`, 'ally', pos.x, pos.y, 125, 40, 14, -1, {
          angle: startAngle,
          orbitDir: idx === 0 ? -1 : 1,
          preferredDist: 175,
          shipClass: 'falcon',
        });
      })
    : [];

  battle = {
    id: sequence,
    type: patrol ? 'patrol' : 'skirmish',
    key,
    player,
    enemies,
    allies,
    bolts: [],
    sparks: [],
    selected: 0,
    elapsed: 0,
    firing: false,
    queuedShot: false,
    boltsFired: 0,
    camX: startX,
    camY: startY,
    shake: 0,
    paid: false,
  };
  battle.selected = Math.max(0, nearestIndex(player[0], enemies));
  emit('sfx', 'battle');
  return true;
}

export function clearBattle() {
  battle = null;
}

function spawnBolt(actor, aimAngle, speed, damage, color) {
  battle.bolts.push({
    x: actor.x + Math.cos(aimAngle) * 18,
    y: actor.y + Math.sin(aimAngle) * 18,
    vx: Math.cos(aimAngle) * speed,
    vy: Math.sin(aimAngle) * speed,
    damage,
    side: actor.side,
    color,
    ttl: 1.35,
  });
  actor.muzzle = 0.09;
}

function firePlayerVolley() {
  if (!battle) return false;
  const p0 = battle.player[0];
  if (!alive(p0) || p0.cooldown > 0) return false;

  const targetActor = alive(battle.enemies[battle.selected])
    ? battle.enemies[battle.selected]
    : nearest(p0, battle.enemies);

  const aim = targetActor
    ? Math.atan2(targetActor.y - p0.y, targetActor.x - p0.x)
    : p0.angle;

  const rate = Math.max(0.14, 0.21 - (p0.guns - 12) * 0.003);
  p0.cooldown = rate;
  battle.queuedShot = false;
  const damage = p0.guns * 0.75;
  spawnBolt(p0, aim, 640, damage, '#38bdf8');
  battle.boltsFired += 1;
  emit('sfx', 'laser');
  return true;
}

export function setFiring(active) {
  if (!battle) return;
  battle.firing = Boolean(active);
  if (battle.firing && !firePlayerVolley()) {
    battle.queuedShot = true;
  }
}

export function fire() {
  if (!battle) return false;
  if (firePlayerVolley()) return true;
  battle.queuedShot = true;
  return false;
}

function damageActor(target, amount) {
  if (!target || !alive(target)) return;
  const absorbed = Math.min(target.shield, amount);
  target.shield -= absorbed;
  const hullDamage = amount - absorbed;
  target.hull = Math.max(0, target.hull - hullDamage);
  target.hit = 0.16;
  target.flash = 1;
  battle.shake = Math.min(8, battle.shake + (target.fleetIndex === 0 ? 4.5 : 2.8));
  battle.sparks.push({ x: target.x, y: target.y, ttl: 0.4, seed: Math.random() * 10 });
  if (!alive(target) && target === battle.enemies[battle.selected]) {
    battle.selected = nearestIndex(battle.player[0], battle.enemies);
  }
  if (target.fleetIndex >= 0) syncFleet();
}

function finish(won, retreated = false) {
  if (!battle) return null;
  const current = battle;
  syncFleet();
  battle = null;

  if (retreated) {
    save();
    return {
      title: 'Retreat',
      text: 'Your ships break contact and drift clear of the engagement. Hull and shield damage remain; the raider wing is still out there.',
      delta: {},
    };
  }

  if (!won) {
    // Rescue: tow flagship to nearest port at 35% hull, 0 shield, -60 Cr (floor 0)
    const flagship = s.fleet[0];
    if (flagship) {
      flagship.hull = Math.max(1, Math.ceil(flagship.maxHull * 0.35));
      flagship.shield = 0;
    }
    const delta = apply({ credits: -60 });
    const sectorPlanets = (sectors[s.sector]?.markers || []).filter((m) => m.type === 'planet');
    const port = sectorPlanets.sort(
      (a, b) => Math.hypot(s.ship.x - a.x, s.ship.y - a.y) - Math.hypot(s.ship.x - b.x, s.ship.y - b.y),
    )[0];
    if (port) {
      s.ship.x = port.x;
      s.ship.y = port.y + port.r + 22;
      s.ship.vx = 0;
      s.ship.vy = 0;
    }
    s.log.push({
      tag: 'Rescue',
      text: `Flagship towed to ${port ? port.name : 'nearest port'} after hull failure (${delta.credits} Credits rescue fee).`,
      key: `rescue-${Date.now()}`,
    });
    if (s.log.length > 500) s.log.splice(0, s.log.length - 500);
    save();
    emit('toast', 'Towed to port · 35% hull restored');
    return {
      title: 'Towed to Port',
      text: `Your flagship’s hull buckled under fire, but a passing salvage tug answered your distress beacon and towed you to ${port ? port.name : 'the nearest port'}. Emergency plating restored hull integrity to 35% for a 60 Credit rescue fee.`,
      delta,
    };
  }

  if (current.paid || s.cleared[current.key]) {
    save();
    return { title: 'Engagement won', text: 'The raiders scatter. This engagement has already been recorded.', delta: {} };
  }

  current.paid = true;
  s.cleared[current.key] = true;
  const credits = current.type === 'patrol' ? 180 : 90;
  const glory = current.type === 'patrol' ? 10 : 6;
  const delta = apply({ credits, glory, earned: credits });
  s.log.push({
    tag: 'Bounty',
    text: `${current.type === 'patrol' ? 'Patrol wing' : 'Raider pair'} defeated · ${delta.credits} credits and ${delta.glory} Glory paid.`,
    key: `combat-${current.key}`,
  });
  if (s.log.length > 500) s.log.splice(0, s.log.length - 500);
  save();
  emit('toast', `Bounty paid: ${delta.credits} credits`);
  return {
    title: 'Raiders driven off',
    text: 'The last raider breaks away. Your fleet holds formation and the sector patrol confirms the kill. Bounty and recognition are logged.',
    delta,
  };
}

function stepPlayer(step) {
  const p0 = battle.player[0];
  if (!alive(p0)) return;

  const input = getInput();
  let thrust = input.thrust;

  if (input.stickMag > 0) {
    const diff = angleDiff(input.stickAngle, p0.angle);
    p0.angle += Math.sign(diff) * Math.min(Math.abs(diff), TURN_SPEED * step);
  } else if (input.turnRate !== 0) {
    p0.angle += input.turnRate * step;
  }

  const engineVal = Number(p0.engine) || 100;
  const engineMult = engineVal >= 50 ? engineVal / 100 : 1 + engineVal * 0.01;
  const accel = BASE_ACCEL * engineMult;
  const maxSpeed = BASE_MAX_SPEED * engineMult;

  p0.thrusting = thrust > 0;
  if (p0.thrusting) {
    p0.vx += Math.cos(p0.angle) * accel * thrust * step;
    p0.vy += Math.sin(p0.angle) * accel * thrust * step;
  }

  const drag = Math.pow(0.985, step * 60);
  p0.vx *= drag;
  p0.vy *= drag;

  const speed = Math.hypot(p0.vx, p0.vy);
  if (speed > maxSpeed) {
    p0.vx = (p0.vx / speed) * maxSpeed;
    p0.vy = (p0.vy / speed) * maxSpeed;
  }

  p0.x += p0.vx * step;
  p0.y += p0.vy * step;

  const pad = 28;
  if (p0.x < -ARENA_HALF_W + pad) { p0.x = -ARENA_HALF_W + pad; p0.vx = Math.max(0, p0.vx); }
  if (p0.x > ARENA_HALF_W - pad) { p0.x = ARENA_HALF_W - pad; p0.vx = Math.min(0, p0.vx); }
  if (p0.y < -ARENA_HALF_H + pad) { p0.y = -ARENA_HALF_H + pad; p0.vy = Math.max(0, p0.vy); }
  if (p0.y > ARENA_HALF_H - pad) { p0.y = ARENA_HALF_H - pad; p0.vy = Math.min(0, p0.vy); }

  // Camera dead-zone follow
  const dzX = 32;
  const dzY = 44;
  if (p0.x - battle.camX > dzX) battle.camX = p0.x - dzX;
  else if (p0.x - battle.camX < -dzX) battle.camX = p0.x + dzX;
  if (p0.y - battle.camY > dzY) battle.camY = p0.y - dzY;
  else if (p0.y - battle.camY < -dzY) battle.camY = p0.y + dzY;

  p0.cooldown = Math.max(0, p0.cooldown - step);
  if ((battle.firing || battle.queuedShot) && p0.cooldown <= 0) {
    firePlayerVolley();
  }
}

function getAllySlotPos(allyIdx, leader, fleetCount) {
  const slot = fleetCount + allyIdx;
  if (s.formation === 'line') {
    return getEscortPos(slot, leader.x, leader.y, leader.angle, s.formation);
  }
  const fx = Math.cos(leader.angle);
  const fy = Math.sin(leader.angle);
  const rx = -fy;
  const ry = fx;
  const side = allyIdx % 2 === 0 ? -1 : 1;
  const tier = Math.floor((fleetCount + 1) / 2);
  const back = 34 + tier * 24;
  const lateral = 34 + tier * 42;
  return {
    x: leader.x - fx * back + rx * (lateral * side),
    y: leader.y - fy * back + ry * (lateral * side),
  };
}

function stepFollower(actor, leader, targetPos, step, opts) {
  if (!alive(actor)) return;
  const dx = targetPos.x - actor.x;
  const dy = targetPos.y - actor.y;
  const desiredVx = leader.vx + clamp(dx * 3.5, -220, 220);
  const desiredVy = leader.vy + clamp(dy * 3.5, -220, 220);
  actor.vx += (desiredVx - actor.vx) * Math.min(1, step * 6);
  actor.vy += (desiredVy - actor.vy) * Math.min(1, step * 6);
  actor.x = clamp(actor.x + actor.vx * step, -ARENA_HALF_W + 24, ARENA_HALF_W - 24);
  actor.y = clamp(actor.y + actor.vy * step, -ARENA_HALF_H + 24, ARENA_HALF_H - 24);
  actor.thrusting = leader.thrusting || Math.hypot(dx, dy) > 12;
  actor.angle = Math.hypot(dx, dy) > 25 ? Math.atan2(actor.vy, actor.vx) : leader.angle;

  actor.cooldown = Math.max(0, actor.cooldown - step);
  const enemy = nearest(actor, battle.enemies);
  if (enemy && actor.cooldown <= 0 && Math.hypot(enemy.x - actor.x, enemy.y - actor.y) <= opts.range) {
    actor.cooldown = opts.cooldown;
    const aim = Math.atan2(enemy.y - actor.y, enemy.x - actor.x);
    spawnBolt(actor, aim, opts.boltSpeed, opts.damage, '#34d399');
  }
}

function stepEscorts(step) {
  const p0 = battle.player[0];
  for (let i = 1; i < battle.player.length; i += 1) {
    const actor = battle.player[i];
    const targetPos = getEscortPos(actor.fleetIndex, p0.x, p0.y, p0.angle, s.formation);
    stepFollower(actor, p0, targetPos, step, {
      range: 380,
      cooldown: Math.max(0.38, 0.55 - actor.guns * 0.008),
      boltSpeed: 560,
      damage: actor.guns * 0.6,
    });
  }
}

function stepAllies(step) {
  const p0 = battle.player[0];
  const fleetCount = battle.player.length;
  battle.allies.forEach((actor, idx) => {
    const targetPos = getAllySlotPos(idx, p0, fleetCount);
    stepFollower(actor, p0, targetPos, step, {
      range: 360,
      cooldown: 0.65,
      boltSpeed: 520,
      damage: actor.guns * 0.65,
    });
  });
}

function stepOrbitActor(actor, target, step, speedCap, idx, fireRange, fireCooldown, boltSpeed, boltDamage, boltColor) {
  if (!alive(actor)) return;
  if (target) {
    const dx = target.x - actor.x;
    const dy = target.y - actor.y;
    const dist = Math.hypot(dx, dy) || 1;
    const nx = dx / dist;
    const ny = dy / dist;
    const tx = -ny * actor.orbitDir;
    const ty = nx * actor.orbitDir;

    let radial = 0;
    if (dist > actor.preferredDist + 24) radial = speedCap * 0.92;
    else if (dist < actor.preferredDist - 24) radial = -speedCap * 0.68;

    const weave = 0.85 + 0.25 * Math.sin(battle.elapsed * 1.4 + idx * 1.9);
    const strafe = speedCap * 0.82 * weave;
    const desiredVx = nx * radial + tx * strafe;
    const desiredVy = ny * radial + ty * strafe;

    actor.vx += (desiredVx - actor.vx) * Math.min(1, step * 3.8);
    actor.vy += (desiredVy - actor.vy) * Math.min(1, step * 3.8);
  }

  // Keep inside arena bounds
  const pad = 42;
  if (actor.x < -ARENA_HALF_W + pad) actor.vx += 240 * step;
  if (actor.x > ARENA_HALF_W - pad) actor.vx -= 240 * step;
  if (actor.y < -ARENA_HALF_H + pad) actor.vy += 240 * step;
  if (actor.y > ARENA_HALF_H - pad) actor.vy -= 240 * step;

  let spd = Math.hypot(actor.vx, actor.vy);
  if (spd < 95) {
    const a = actor.angle || 0;
    actor.vx = Math.cos(a) * 120;
    actor.vy = Math.sin(a) * 120;
    spd = 120;
  }
  if (spd > speedCap) {
    actor.vx = (actor.vx / spd) * speedCap;
    actor.vy = (actor.vy / spd) * speedCap;
  }

  actor.x = clamp(actor.x + actor.vx * step, -ARENA_HALF_W + 24, ARENA_HALF_W - 24);
  actor.y = clamp(actor.y + actor.vy * step, -ARENA_HALF_H + 24, ARENA_HALF_H - 24);
  actor.angle = Math.atan2(actor.vy, actor.vx);
  actor.thrusting = true;

  actor.cooldown = Math.max(0, actor.cooldown - step);
  if (target && actor.cooldown <= 0 && Math.hypot(target.x - actor.x, target.y - actor.y) <= fireRange) {
    actor.cooldown = fireCooldown;
    const aim = Math.atan2(target.y - actor.y, target.x - actor.x);
    spawnBolt(actor, aim, boltSpeed, boltDamage, boltColor);
  }
}

export function tick(dt) {
  if (!battle) return null;
  const step = clamp(Number(dt) || 0, 0, 0.1);
  battle.elapsed += step;
  battle.shake = Math.max(0, battle.shake - step * 18);

  stepPlayer(step);
  stepEscorts(step);
  stepAllies(step);

  const friendTargets = [...battle.player.filter(alive), ...battle.allies.filter(alive)];
  const enemyCd = battle.type === 'patrol' ? 1.45 : 1.55;
  const enemySpeed = battle.type === 'patrol' ? 205 : 195;

  battle.enemies.forEach((actor, idx) => {
    const targetActor = nearest(actor, friendTargets);
    stepOrbitActor(actor, targetActor, step, enemySpeed, idx, 380, enemyCd, 400, actor.guns * 0.64, '#f87171');
  });

  // Step bolts and check collisions
  for (let i = battle.bolts.length - 1; i >= 0; i -= 1) {
    const b = battle.bolts[i];
    b.x += b.vx * step;
    b.y += b.vy * step;
    b.ttl -= step;
    if (b.ttl <= 0 || Math.abs(b.x) > ARENA_HALF_W + 40 || Math.abs(b.y) > ARENA_HALF_H + 40) {
      battle.bolts.splice(i, 1);
      continue;
    }
    const candidates = b.side === 'enemy' ? friendTargets : battle.enemies;
    let hitTarget = null;
    for (const c of candidates) {
      if (!alive(c)) continue;
      if (Math.hypot(c.x - b.x, c.y - b.y) <= HIT_RADIUS) {
        hitTarget = c;
        break;
      }
    }
    if (hitTarget) {
      damageActor(hitTarget, b.damage);
      battle.bolts.splice(i, 1);
    }
  }

  [...battle.player, ...battle.enemies, ...battle.allies].forEach((actor) => {
    actor.hit = Math.max(0, actor.hit - step);
    actor.flash = Math.max(0, actor.flash - step * 4);
    actor.muzzle = Math.max(0, actor.muzzle - step);
  });
  battle.sparks = battle.sparks.filter((spark) => (spark.ttl -= step) > 0);

  if (!alive(battle.player[0])) return finish(false);
  if (battle.enemies.every((actor) => !alive(actor))) return finish(true);
  return null;
}

export function draw(ctx, w, h, t) {
  if (battle) drawBattle(ctx, w, h, t, battle);
}

export function target(screenX, screenY, viewportW = 390, viewportH = 844) {
  if (!battle) return null;
  const halfW = Math.max(0, ARENA_HALF_W - viewportW / 2);
  const halfH = Math.max(0, ARENA_HALF_H - viewportH / 2);
  const camX = clamp(battle.camX, -halfW, halfW);
  const camY = clamp(battle.camY, -halfH, halfH);
  const wx = camX + (screenX - viewportW / 2);
  const wy = camY + (screenY - viewportH / 2);

  const actor = battle.enemies
    .filter(alive)
    .sort((a, b) => Math.hypot(a.x - wx, a.y - wy) - Math.hypot(b.x - wx, b.y - wy))[0];
  if (actor && Math.hypot(actor.x - wx, actor.y - wy) < 95) {
    battle.selected = battle.enemies.indexOf(actor);
  }
  return battle.enemies[battle.selected] || null;
}

export function retreat() {
  if (!battle) return null;
  return finish(false, true);
}

export function enemies() {
  if (!battle) return [];
  return battle.enemies
    .filter(alive)
    .map((actor) => ({ hull: Math.max(0, Math.round(actor.hull)), maxHull: actor.maxHull, x: actor.x, y: actor.y, id: actor.id }));
}

export function getBattle() {
  if (!battle) return null;
  const p0 = battle.player[0];
  const sel = battle.enemies[battle.selected];
  return {
    player: {
      x: p0.x,
      y: p0.y,
      angle: p0.angle,
      speed: Math.hypot(p0.vx, p0.vy),
      hull: Math.round(p0.hull),
      maxHull: p0.maxHull,
      shield: Math.round(p0.shield),
    },
    enemies: battle.enemies
      .filter(alive)
      .map((e) => ({ id: e.id, x: e.x, y: e.y, hull: Math.round(e.hull), maxHull: e.maxHull })),
    targetId: sel && alive(sel) ? sel.id : null,
    firing: battle.firing,
    boltsFired: battle.boltsFired,
  };
}
