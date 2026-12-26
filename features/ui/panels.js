import { FLAGSHIP_CLASSES } from '../../shared/constants.js';
import { s } from '../../shared/state.js';
import { offers } from '../charter/index.js';
import { esc } from './cards.js';

function formatDelta(label, val, unit = '') {
  if (!val) return '';
  const sign = val > 0 ? '+' : '';
  const cls = val > 0 ? 'delta-pos' : 'delta-neg';
  return `<span class="${cls}">${label} ${sign}${val}${unit}</span>`;
}

export function fleetPanel() {
  const clsName = FLAGSHIP_CLASSES[s.flagshipClass]?.name || s.fleet[0]?.name || 'Kestrel Cutter';
  const rows = s.fleet.map((ship, i) => {
    const title = i === 0 ? `${esc(ship.name)} · Flagship` : esc(ship.name);
    const sub = i === 0 && ship.name !== clsName ? ` (${esc(clsName)})` : '';
    return `<div class="ship-row"><div><strong>${title}${sub}</strong><div class="ship-stats">Hull ${ship.hull}/${ship.maxHull} · Shield ${Math.round(ship.shield)}/${ship.maxShield} · Guns ${ship.guns} · Engine ${ship.engine}%</div></div></div>`;
  }).join('');
  return `<div class="card-box"><div class="card-title">Active Squadron (Fleet ${s.fleet.length}/3)</div>${rows}<button id="btn-toggle-formation" class="btn btn-primary">Formation: ${esc(s.formation)} · Change</button></div>`;
}

export function servicesPanel(planetId) {
  const list = offers(planetId);
  const items = list.map((o) => {
    if (o.classId && o.cls) {
      const d = o.deltas || {};
      const deltaHtml = [
        formatDelta('Hull', d.hull),
        formatDelta('Shld', d.shield),
        formatDelta('Guns', d.guns),
        formatDelta('Eng', d.engine, '%'),
      ].filter(Boolean).join(' · ');
      return `<button class="btn class-offer" data-offer="${esc(o.id)}" ${o.blocked ? 'disabled' : ''}>
        <div class="class-offer-row">
          <canvas class="ship-preview" data-ship-class="${esc(o.classId)}" width="48" height="36"></canvas>
          <div class="class-offer-info">
            <div><strong>${esc(o.cls.name)}</strong> — ${o.cls.cost} Cr</div>
            <div class="ship-stats">Hull ${o.cls.hull} · Shield ${o.cls.shield} · Guns ${o.cls.guns} · Eng ${o.cls.engine}%</div>
            ${deltaHtml ? `<div class="ship-deltas">${deltaHtml}</div>` : ''}
          </div>
        </div>
        ${o.blocked ? `<span class="gate-tag">${esc(o.blocked)}</span>` : ''}
      </button>`;
    }
    return `<button class="btn" data-offer="${esc(o.id)}" ${o.blocked ? 'disabled' : ''}><span>${esc(o.label)}</span>${o.blocked ? `<span class="gate-tag">${esc(o.blocked)}</span>` : ''}</button>`;
  }).join('');
  return `<div class="card-box"><div class="card-title">Port Services &amp; Charter Board</div><p class="card-prose">Repairs, flagship refits, and contract postings are handled at this dock. A completed objective must be turned in at its named port.</p><div class="choice-list">${items || '<p class="card-prose">No services are posted here.</p>'}</div></div>`;
}

export function logPanel() {
  const entries = s.log.slice().reverse().map((entry) => `<div class="log-entry"><div class="log-tag">${esc(entry.tag)}</div>${esc(entry.text)}</div>`).join('');
  const contracts = s.contracts.map((c) => `<div class="log-entry"><div class="log-tag">${esc(c.status)} · Charter</div>${esc(c.title)} — ${esc(c.summary)}</div>`).join('');
  return `<div class="card-box"><div class="card-title">Captain's Log</div>${contracts}${entries || 'No entries yet.'}</div>`;
}

export function howtoPanel() {
  return `<div class="card-box"><div class="card-title">How to Play</div><p class="card-prose">Drag the joystick to steer and thrust; release to coast. LAND docks at a nearby planet or opens an event and battle prompt. Choose a reply on each story card, then Continue. Gated choices show the credits or Glory they need. The Fleet panel lists your squadron and formation. Shipyards sell new flagship classes, escorts, and upgrades; repair docks restore damaged hulls for Credits. Fly into east or west jump gates to change sectors and return through the opposite gate. In combat, steer with the joystick or WASD, tap an enemy to target it, and hold FIRE (or Space) for continuous laser fire; Retreat exits with damage intact. Honour three charter contracts and earn 800 trade or bounty Credits for the Charter.</p></div>`;
}
