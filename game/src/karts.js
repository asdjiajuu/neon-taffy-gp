// Kart bodies and the rival drivers. A kart is drawn top-down: chunky
// wheels, a glossy shell in its driver's colour, a spoiler and a helmet.
// Rivals follow the centreline with a personal line offset and brake for
// the bend ahead; a mild rubber-band keeps the pack honest but beatable.

import { sampleAt } from './track.js';

export const DRIVERS = [
  { name: 'YOU', color: '#00e5ff', dark: '#0077b6', helmet: '#ffffff' },
  { name: 'MISO', color: '#ff2db4', dark: '#a1006b', helmet: '#ffd6f2' },
  { name: 'BASIL', color: '#38e05c', dark: '#178a36', helmet: '#eaffea' },
  { name: 'COCOA', color: '#ff9f1c', dark: '#b25f00', helmet: '#fff3e0' },
  { name: 'PLUM', color: '#9b5cff', dark: '#5b2ea6', helmet: '#efe6ff' },
  { name: 'LEMON', color: '#ffe93d', dark: '#c2a400', helmet: '#ffffff' },
];

export function makeKart(driverIndex, isPlayer) {
  const d = DRIVERS[driverIndex];
  return {
    driver: d,
    isPlayer,
    x: 0, y: 0, vx: 0, vy: 0, angle: 0, visualAngle: 0,
    speed: 0,
    progress: 0,          // centreline samples travelled since the grid
    sampleIndex: 0,
    lap: 1,
    finished: false,
    finishTime: 0,
    spinTimer: 0,         // >0 while spinning out from a hit
    boostTimer: 0,
    // AI temperament (unused for the player)
    lineOffset: 0,
    linePhase: 0,
    skill: 1,
    aiSpeed: 0,
    aiIndex: 0,           // float position along the centreline
  };
}

export function placeOnGrid(kart, track, gridSlot) {
  // Two columns behind the start line; slot 0 is pole position.
  const back = 40 + Math.floor(gridSlot / 2) * 66;
  const side = gridSlot % 2 === 0 ? -44 : 44;
  const samplesBack = back / (track.length / track.count);
  const s = sampleAt(track, -samplesBack);
  kart.x = s.x + s.nx * side;
  kart.y = s.y + s.ny * side;
  kart.angle = s.angle;
  kart.visualAngle = s.angle;
  kart.vx = 0; kart.vy = 0; kart.speed = 0;
  kart.aiIndex = -samplesBack;
  kart.sampleIndex = Math.round(kart.aiIndex);
  // A whisper of tie-break so grid order is the standings order at lights-out.
  kart.progress = kart.aiIndex - gridSlot * 0.01;
  kart.lap = 1;
  kart.finished = false;
  kart.spinTimer = 0;
  kart.boostTimer = 0;
}

// Advance one rival. playerProgress feeds the rubber-band: rivals far
// behind gain a little pace, rivals far ahead ease off a touch, so a
// race stays a race without ever feeling scripted.
export function updateRival(kart, track, dt, playerProgress, time) {
  if (kart.spinTimer > 0) {
    kart.spinTimer -= dt;
    kart.aiSpeed = Math.max(0, kart.aiSpeed - 900 * dt);
    kart.visualAngle += dt * 11;
  } else {
    const ahead = sampleAt(track, kart.aiIndex + 14);
    const cornerSpeed = 560 - Math.min(300, ahead.bendAhead * 430);
    let target = Math.min(545 * kart.skill, cornerSpeed + 130 * kart.skill);
    const gap = playerProgress - kart.progress;
    target *= 1 + Math.max(-0.045, Math.min(0.07, gap / 9000));
    if (kart.boostTimer > 0) {
      kart.boostTimer -= dt;
      target = 760;
    }
    const accel = kart.aiSpeed < target ? 340 : 620;
    kart.aiSpeed += Math.max(-accel * dt, Math.min(accel * dt, target - kart.aiSpeed));
  }
  const sample = sampleAt(track, kart.aiIndex);
  const step = (kart.aiSpeed * dt) / Math.max(6, track.length / track.count);
  kart.aiIndex += step;
  kart.progress = kart.aiIndex;
  const here = sampleAt(track, kart.aiIndex);
  const wander = Math.sin(time * 0.35 + kart.linePhase) * 26;
  const offset = kart.lineOffset + wander;
  kart.x = here.x + here.nx * offset;
  kart.y = here.y + here.ny * offset;
  kart.speed = kart.aiSpeed;
  if (kart.spinTimer <= 0) {
    kart.angle = here.angle;
    // Lean into corners: the body yaws a little past the heading.
    kart.visualAngle = here.angle + Math.max(-0.42, Math.min(0.42, here.bendAhead * 0.55))
      * (Math.sin(kart.aiIndex * 0.02 + kart.linePhase) > 0 ? 1 : -1) * 0.4;
  }
  return sample;
}

export function drawKart(ctx, kart, time, isLeader) {
  const { color, dark, helmet } = kart.driver;
  ctx.save();
  ctx.translate(kart.x, kart.y);
  // Soft shadow and a coloured ground glow so karts read at speed.
  ctx.fillStyle = 'rgba(0,0,0,0.4)';
  ctx.beginPath();
  ctx.ellipse(3, 6, 30, 19, kart.visualAngle, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = color + '33';
  ctx.beginPath();
  ctx.ellipse(0, 0, 38, 26, kart.visualAngle, 0, Math.PI * 2);
  ctx.fill();

  ctx.rotate(kart.visualAngle);
  // Wheels
  ctx.fillStyle = '#12101f';
  for (const [wx, wy] of [[16, -17], [16, 17], [-17, -18], [-17, 18]]) {
    roundRect(ctx, wx - 9, wy - 6, 18, 12, 5);
    ctx.fill();
  }
  // Shell
  const shell = ctx.createLinearGradient(-26, 0, 30, 0);
  shell.addColorStop(0, dark);
  shell.addColorStop(0.55, color);
  shell.addColorStop(1, '#ffffff');
  ctx.fillStyle = shell;
  roundRect(ctx, -27, -16, 56, 32, 13);
  ctx.fill();
  // Nose stripe
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  roundRect(ctx, 12, -5, 17, 10, 5);
  ctx.fill();
  // Spoiler
  ctx.fillStyle = dark;
  roundRect(ctx, -31, -19, 9, 38, 4);
  ctx.fill();
  // Cockpit and helmet
  ctx.fillStyle = '#1b1740';
  ctx.beginPath();
  ctx.ellipse(-4, 0, 15, 12, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = helmet;
  ctx.beginPath();
  ctx.arc(-4, 0, 9.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(-4, 0, 9.5, -0.7, 0.7);
  ctx.lineTo(-4, 0);
  ctx.fill();
  ctx.restore();

  // Name plate, and a bouncing marker over the player's kart.
  ctx.font = '700 13px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(5,2,20,0.55)';
  const label = kart.driver.name + (isLeader ? '  ★' : '');
  const w = ctx.measureText(label).width + 12;
  roundRect(ctx, kart.x - w / 2, kart.y - 52, w, 18, 9);
  ctx.fill();
  ctx.fillStyle = kart.isPlayer ? '#aef7ff' : '#ffffff';
  ctx.fillText(label, kart.x, kart.y - 38.5);
  if (kart.isPlayer) {
    const bob = Math.sin(time * 6) * 4;
    ctx.fillStyle = '#00e5ff';
    ctx.beginPath();
    ctx.moveTo(kart.x - 9, kart.y - 66 + bob);
    ctx.lineTo(kart.x + 9, kart.y - 66 + bob);
    ctx.lineTo(kart.x, kart.y - 54 + bob);
    ctx.closePath();
    ctx.fill();
  }
}

export function roundRect(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}
