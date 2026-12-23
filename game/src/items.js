// Items: glowing prize boxes on the racing line deal one of three toys —
// a Turbo Taffy (instant boost), a Slip Peel (dropped behind you; whoever
// touches it spins exactly once) and a Seeker Orb (homes to the kart ahead
// and spins it). Boxes respawn, peels wait, orbs hunt.

import { sampleAt } from './track.js';
import { roundRect } from './karts.js';

export const ITEM_INFO = {
  taffy: { label: 'TURBO TAFFY', icon: '🍬', color: '#ff5da2' },
  peel: { label: 'SLIP PEEL', icon: '🍌', color: '#ffe93d' },
  orb: { label: 'SEEKER ORB', icon: '🔮', color: '#9b5cff' },
};

// Comeback weighting: the further back you are, the stronger the deal.
export function rollItem(rng, position, fieldSize) {
  const backness = fieldSize <= 1 ? 0 : (position - 1) / (fieldSize - 1);
  const r = rng();
  const orbChance = 0.18 + backness * 0.34;
  const taffyChance = 0.34 + backness * 0.18;
  if (r < orbChance) return 'orb';
  if (r < orbChance + taffyChance) return 'taffy';
  return 'peel';
}

export function buildItemBoxes(track) {
  const rows = [0.085, 0.27, 0.45, 0.63, 0.8, 0.945];
  const boxes = [];
  for (const f of rows) {
    for (const side of [-52, 0, 52]) {
      const s = sampleAt(track, f * track.count);
      boxes.push({
        x: s.x + s.nx * side,
        y: s.y + s.ny * side,
        angle: s.angle,
        respawn: 0,
        phase: f * 40 + side,
      });
    }
  }
  return boxes;
}

export function drawItemBox(ctx, box, time) {
  if (box.respawn > 0) return;
  const bob = Math.sin(time * 3.2 + box.phase) * 4;
  ctx.save();
  ctx.translate(box.x, box.y + bob);
  ctx.rotate(Math.sin(time * 1.7 + box.phase) * 0.35);
  ctx.fillStyle = 'rgba(255,45,180,0.28)';
  ctx.beginPath();
  ctx.arc(0, 0, 30, 0, Math.PI * 2);
  ctx.fill();
  const grad = ctx.createLinearGradient(-17, -17, 17, 17);
  grad.addColorStop(0, '#ff2db4');
  grad.addColorStop(0.55, '#ffb3e2');
  grad.addColorStop(1, '#00e5ff');
  ctx.fillStyle = grad;
  roundRect(ctx, -17, -17, 34, 34, 9);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.95)';
  ctx.lineWidth = 2.5;
  roundRect(ctx, -17, -17, 34, 34, 9);
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 22px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('?', 0, 1);
  ctx.restore();
}

export function drawPeel(ctx, peel, time) {
  ctx.save();
  ctx.translate(peel.x, peel.y);
  ctx.rotate(peel.angle + Math.sin(time * 2 + peel.x) * 0.15);
  ctx.fillStyle = 'rgba(255,233,61,0.25)';
  ctx.beginPath();
  ctx.arc(0, 0, 24, 0, Math.PI * 2);
  ctx.fill();
  ctx.font = '30px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('🍌', 0, 1);
  ctx.restore();
}

export function drawOrb(ctx, orb, time) {
  ctx.save();
  ctx.translate(orb.x, orb.y);
  const pulse = 1 + Math.sin(time * 14) * 0.14;
  ctx.fillStyle = 'rgba(155,92,255,0.4)';
  ctx.beginPath();
  ctx.arc(0, 0, 26 * pulse, 0, Math.PI * 2);
  ctx.fill();
  ctx.font = '30px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('🔮', 0, 1);
  ctx.restore();
}

// Move seeker orbs toward their target kart; returns hit events so the
// caller can spin the victim, burst sparks and play the sound.
export function updateOrbs(orbs, karts, dt) {
  const hits = [];
  for (let i = orbs.length - 1; i >= 0; i--) {
    const orb = orbs[i];
    orb.life -= dt;
    const target = orb.target;
    if (orb.life <= 0 || !target || target.finished) {
      orbs.splice(i, 1);
      continue;
    }
    const dx = target.x - orb.x;
    const dy = target.y - orb.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 40) {
      hits.push({ orb, target });
      orbs.splice(i, 1);
      continue;
    }
    const want = Math.atan2(dy, dx);
    let turn = want - orb.angle;
    while (turn > Math.PI) turn -= Math.PI * 2;
    while (turn < -Math.PI) turn += Math.PI * 2;
    orb.angle += Math.max(-3.4 * dt, Math.min(3.4 * dt, turn));
    orb.x += Math.cos(orb.angle) * 880 * dt;
    orb.y += Math.sin(orb.angle) * 880 * dt;
  }
  return hits;
}
