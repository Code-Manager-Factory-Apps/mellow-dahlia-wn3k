import { drawShipSilhouette } from '../flight/render.js';

const hostile = '#f87171';
const friendly = '#38bdf8';
const patrol = '#34d399';
const gold = '#fbbf24';

const ARENA_HALF_W = 650;
const ARENA_HALF_H = 950;

function hullBar(ctx, x, y, width, value, max, color) {
  ctx.fillStyle = 'rgba(2, 6, 14, .82)';
  ctx.fillRect(x - width / 2, y, width, 5);
  ctx.fillStyle = color;
  ctx.fillRect(x - width / 2 + 1, y + 1, Math.max(0, (width - 2) * value / Math.max(1, max)), 3);
}

function drawCombatShip(ctx, actor) {
  if (actor.hull <= 0) return;
  const isEnemy = actor.side === 'enemy';
  const isAlly = actor.side === 'ally';
  const color = isEnemy ? hostile : (isAlly ? patrol : friendly);
  const size = isEnemy ? 16 : (isAlly ? 17 : 20);

  ctx.save();
  ctx.translate(actor.x, actor.y);
  ctx.rotate(actor.angle);

  if (isEnemy) {
    drawShipSilhouette(ctx, 'sparrow', {
      thrusting: actor.thrusting,
      scale: 0.9,
      fill: hostile,
      stroke: '#fecaca',
      flash: actor.flash > 0.1,
    });
  } else if (isAlly) {
    drawShipSilhouette(ctx, 'falcon', {
      thrusting: actor.thrusting,
      scale: 0.78,
      fill: patrol,
      stroke: '#a7f3d0',
      flash: actor.flash > 0.1,
    });
  } else if (actor.fleetIndex === 0) {
    drawShipSilhouette(ctx, actor.shipClass || 'kestrel', {
      thrusting: actor.thrusting,
      scale: 1,
      flash: actor.flash > 0.1,
    });
  } else {
    drawShipSilhouette(ctx, 'sparrow', {
      thrusting: actor.thrusting,
      scale: 0.72,
      fill: patrol,
      stroke: '#a7f3d0',
      flash: actor.flash > 0.1,
    });
  }

  // Muzzle glow on fire
  if (actor.muzzle > 0) {
    const alpha = Math.min(1, actor.muzzle / 0.09);
    ctx.globalAlpha = alpha;
    ctx.fillStyle = isEnemy ? '#fca5a5' : '#bae6fd';
    ctx.beginPath();
    ctx.arc(20, 0, 5.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  }
  ctx.restore();

  // Hull bar & shield arc
  hullBar(ctx, actor.x, actor.y - size - 12, 39, actor.hull, actor.maxHull, color);
  if (actor.maxShield > 0 && actor.shield > 0) {
    ctx.strokeStyle = `rgba(125,211,252,${0.25 + 0.5 * actor.shield / actor.maxShield})`;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(actor.x, actor.y, size + 6, -Math.PI * 0.82, -Math.PI * 0.82 + Math.PI * 1.64 * actor.shield / actor.maxShield);
    ctx.stroke();
  }

  ctx.font = '9px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = color;
  const label = isEnemy ? actor.id.toUpperCase() : (isAlly ? 'PATROL' : actor.fleetIndex === 0 ? 'FLAGSHIP' : `ESCORT ${actor.fleetIndex}`);
  ctx.fillText(label, actor.x, actor.y + size + 14);
}

function drawArenaBackground(ctx, w, h, t, camX, camY) {
  const grad = ctx.createRadialGradient(w / 2, h / 2, 20, w / 2, h / 2, Math.max(w, h) * 0.78);
  grad.addColorStop(0, '#172640');
  grad.addColorStop(0.52, '#0b1325');
  grad.addColorStop(1, '#070b14');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Parallax stars
  ctx.save();
  for (let i = 0; i < 110; i += 1) {
    const p = 0.22 + (i % 3) * 0.16;
    const rawX = ((i * 137.5) % 1600) - camX * p;
    const rawY = ((i * 93.7) % 1600) - camY * p;
    const x = ((rawX % w) + w) % w;
    const y = ((rawY % h) + h) % h;
    ctx.globalAlpha = 0.34 + 0.36 * Math.sin(t * 1.4 + i * 1.7);
    ctx.fillStyle = i % 8 === 0 ? '#7dd3fc' : '#cbd5e1';
    ctx.fillRect(x, y, i % 11 === 0 ? 2 : 1, i % 11 === 0 ? 2 : 1);
  }
  ctx.restore();
}

function drawTargetReticle(ctx, actor, t) {
  const r = 26 + Math.sin(t * 6) * 2;
  ctx.save();
  ctx.translate(actor.x, actor.y);
  ctx.strokeStyle = gold;
  ctx.lineWidth = 1.6;
  ctx.setLineDash([5, 4]);
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  // Lock chevron above target
  ctx.fillStyle = gold;
  ctx.beginPath();
  ctx.moveTo(0, -r - 4);
  ctx.lineTo(-5, -r - 11);
  ctx.lineTo(5, -r - 11);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawOffscreenIndicators(ctx, w, h, camX, camY, battle) {
  const minX = 28;
  const maxX = w - 28;
  const minY = 178;
  const maxY = h - 178;
  battle.enemies.forEach((actor, idx) => {
    if (actor.hull <= 0) return;
    const sx = w / 2 + (actor.x - camX);
    const sy = h / 2 + (actor.y - camY);
    if (sx >= minX && sx <= maxX && sy >= minY && sy <= maxY) return;
    const angle = Math.atan2(sy - h / 2, sx - w / 2);
    const px = Math.max(minX, Math.min(maxX, sx));
    const py = Math.max(minY, Math.min(maxY, sy));
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(angle);
    ctx.fillStyle = idx === battle.selected ? gold : hostile;
    ctx.beginPath();
    ctx.moveTo(9, 0);
    ctx.lineTo(-5, -5);
    ctx.lineTo(-5, 5);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  });
}

export function drawBattle(ctx, w, h, t, battle) {
  const halfW = Math.max(0, ARENA_HALF_W - w / 2);
  const halfH = Math.max(0, ARENA_HALF_H - h / 2);
  const camX = Math.max(-halfW, Math.min(halfW, battle.camX));
  const camY = Math.max(-halfH, Math.min(halfH, battle.camY));

  const shakeX = battle.shake > 0 ? (Math.random() - 0.5) * battle.shake : 0;
  const shakeY = battle.shake > 0 ? (Math.random() - 0.5) * battle.shake : 0;

  drawArenaBackground(ctx, w, h, t, camX, camY);

  ctx.save();
  ctx.translate(w / 2 - camX + shakeX, h / 2 - camY + shakeY);

  // Subtle arena boundary & grid lines
  ctx.strokeStyle = 'rgba(248, 113, 113, 0.22)';
  ctx.lineWidth = 2;
  ctx.strokeRect(-ARENA_HALF_W, -ARENA_HALF_H, ARENA_HALF_W * 2, ARENA_HALF_H * 2);

  ctx.strokeStyle = 'rgba(148, 163, 184, 0.06)';
  ctx.lineWidth = 1;
  for (let gx = -500; gx <= 500; gx += 250) {
    ctx.beginPath();
    ctx.moveTo(gx, -ARENA_HALF_H);
    ctx.lineTo(gx, ARENA_HALF_H);
    ctx.stroke();
  }
  for (let gy = -750; gy <= 750; gy += 250) {
    ctx.beginPath();
    ctx.moveTo(-ARENA_HALF_W, gy);
    ctx.lineTo(ARENA_HALF_W, gy);
    ctx.stroke();
  }

  // Bolts
  battle.bolts.forEach((b) => {
    const angle = Math.atan2(b.vy, b.vx);
    ctx.save();
    ctx.translate(b.x, b.y);
    ctx.rotate(angle);
    ctx.shadowColor = b.color;
    ctx.shadowBlur = 10;
    ctx.strokeStyle = b.color;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-9, 0);
    ctx.lineTo(6, 0);
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(4, 0, 1.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  });

  // Sparks
  battle.sparks.forEach((spark) => {
    const progress = 1 - spark.ttl / 0.4;
    for (let i = 0; i < 7; i += 1) {
      const a = i * 0.897 + spark.seed;
      const d = progress * (6 + i * 2.5);
      ctx.globalAlpha = Math.max(0, spark.ttl / 0.4);
      ctx.fillStyle = i % 2 ? '#fbbf24' : '#fb7185';
      ctx.fillRect(spark.x + Math.cos(a) * d, spark.y + Math.sin(a) * d, 2.5, 2.5);
    }
  });
  ctx.globalAlpha = 1;

  battle.allies.forEach((actor) => drawCombatShip(ctx, actor));
  battle.player.forEach((actor) => drawCombatShip(ctx, actor));
  battle.enemies.forEach((actor, index) => {
    drawCombatShip(ctx, actor);
    if (actor.hull > 0 && index === battle.selected) {
      drawTargetReticle(ctx, actor, t);
    }
  });

  ctx.restore();

  drawOffscreenIndicators(ctx, w, h, camX, camY, battle);
}
