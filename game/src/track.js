// The Moonmallow Circuit: a closed neon loop described by control points,
// smoothed into a dense centreline. Everything that needs to know where
// the road is — physics, AI, items, the minimap — asks this module.

export const TRACK_HALF_WIDTH = 96;
export const BARRIER_DISTANCE = 150;
// The circuit is drawn at 2.2x the sketch below, so a lap at full pace
// runs about 24 seconds and three laps make a proper minute-long race.
export const WORLD_SCALE = 2.2;
export const WORLD_W = 2600 * WORLD_SCALE;
export const WORLD_H = 1760 * WORLD_SCALE;

// Control points, clockwise from the start straight (bottom, heading east).
// The loop mixes a long start straight, a fast right sweeper, an S-bend
// across the top and a tight left hairpin before the run home.
const CONTROL = [
  [430, 1500], [1050, 1530], [1660, 1450], [2130, 1190],
  [2290, 770], [1990, 440], [1510, 540], [1180, 310],
  [770, 250], [440, 440], [300, 830], [520, 1140],
];

const SAMPLES_PER_SEGMENT = 56;

function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return [
    0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t
      + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2
      + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t
      + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2
      + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
  ];
}

export function buildTrack() {
  const points = [];
  const n = CONTROL.length;
  for (let i = 0; i < n; i++) {
    const p0 = CONTROL[(i - 1 + n) % n];
    const p1 = CONTROL[i];
    const p2 = CONTROL[(i + 1) % n];
    const p3 = CONTROL[(i + 2) % n];
    for (let j = 0; j < SAMPLES_PER_SEGMENT; j++) {
      const [x, y] = catmullRom(p0, p1, p2, p3, j / SAMPLES_PER_SEGMENT);
      points.push({ x: x * WORLD_SCALE, y: y * WORLD_SCALE });
    }
  }
  // Rotate the loop so sample 0 — the start line — sits mid-way along
  // the bottom straight, and the grid forms up on tarmac, not a bend.
  let startAt = 0;
  let startD2 = Infinity;
  points.forEach((p, i) => {
    const dx = p.x - 760 * WORLD_SCALE;
    const dy = p.y - 1515 * WORLD_SCALE;
    const d2 = dx * dx + dy * dy;
    if (d2 < startD2) { startD2 = d2; startAt = i; }
  });
  const rotated = points.slice(startAt).concat(points.slice(0, startAt));
  points.length = 0;
  points.push(...rotated);
  const count = points.length;
  let length = 0;
  for (let i = 0; i < count; i++) {
    const a = points[i];
    const b = points[(i + 1) % count];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    a.segLength = Math.hypot(dx, dy);
    length += a.segLength;
    a.angle = Math.atan2(dy, dx);
    a.nx = -Math.sin(a.angle);
    a.ny = Math.cos(a.angle);
  }
  // Curvature ahead of each sample, so AI can brake for corners in time.
  for (let i = 0; i < count; i++) {
    let bend = 0;
    for (let k = 4; k <= 26; k += 4) {
      const a = points[(i + k) % count].angle;
      const b = points[(i + k + 6) % count].angle;
      let d = Math.abs(a - b);
      if (d > Math.PI) d = 2 * Math.PI - d;
      bend = Math.max(bend, d);
    }
    points[i].bendAhead = bend;
  }
  return { points, count, length };
}

export function sampleAt(track, indexFloat) {
  const n = track.count;
  const i = ((Math.floor(indexFloat) % n) + n) % n;
  const j = (i + 1) % n;
  const f = indexFloat - Math.floor(indexFloat);
  const a = track.points[i];
  const b = track.points[j];
  let da = b.angle - a.angle;
  if (da > Math.PI) da -= 2 * Math.PI;
  if (da < -Math.PI) da += 2 * Math.PI;
  return {
    x: a.x + (b.x - a.x) * f,
    y: a.y + (b.y - a.y) * f,
    angle: a.angle + da * f,
    nx: a.nx + (b.nx - a.nx) * f,
    ny: a.ny + (b.ny - a.ny) * f,
    bendAhead: a.bendAhead,
  };
}

// Nearest centreline sample to a world position. The circuit's legs are
// far apart, so a full scan is both cheap (672 samples) and unambiguous —
// and it is what lets the taffy-bridge shortcut register as progress.
export function nearestSample(track, x, y) {
  let best = 0;
  let bestD2 = Infinity;
  for (let i = 0; i < track.count; i++) {
    const p = track.points[i];
    const dx = p.x - x;
    const dy = p.y - y;
    const d2 = dx * dx + dy * dy;
    if (d2 < bestD2) { bestD2 = d2; best = i; }
  }
  return { index: best, distance: Math.sqrt(bestD2) };
}

export function indexNear(track, x, y) {
  return nearestSample(track, x, y).index;
}

// The taffy bridge: a narrow glowing causeway that cuts the big right
// sweeper. It is road, but only just — miss the line and you are in the
// slow glitter-grass. AI karts never take it; finding it is the player's edge.
export function buildBridge(track) {
  const from = sampleAt(track, indexNear(track, 1980 * WORLD_SCALE, 1330 * WORLD_SCALE));
  const to = sampleAt(track, indexNear(track, 2070 * WORLD_SCALE, 560 * WORLD_SCALE));
  return { ax: from.x, ay: from.y, bx: to.x, by: to.y, halfWidth: 44 };
}

export function distanceToBridge(bridge, x, y) {
  const abx = bridge.bx - bridge.ax;
  const aby = bridge.by - bridge.ay;
  const t = Math.max(0, Math.min(1,
    ((x - bridge.ax) * abx + (y - bridge.ay) * aby) / (abx * abx + aby * aby)));
  const px = bridge.ax + abx * t;
  const py = bridge.ay + aby * t;
  return Math.hypot(x - px, y - py);
}

// Boost pads sit on the racing line at fixed fractions of the lap.
export function buildBoostPads(track) {
  const fractions = [0.16, 0.335, 0.52, 0.71, 0.885];
  return fractions.map((f) => {
    const s = sampleAt(track, f * track.count);
    return { x: s.x, y: s.y, angle: s.angle, cooldown: 0 };
  });
}

function tracePath(ctx, track) {
  ctx.beginPath();
  const p = track.points;
  ctx.moveTo(p[0].x, p[0].y);
  for (let i = 1; i < track.count; i++) ctx.lineTo(p[i].x, p[i].y);
  ctx.closePath();
}

export function drawTrack(ctx, track, bridge, pads, time) {
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  // Neon kerbs: magenta under-glow, cyan edge, then the asphalt itself.
  tracePath(ctx, track);
  ctx.strokeStyle = 'rgba(255,45,180,0.55)';
  ctx.lineWidth = TRACK_HALF_WIDTH * 2 + 34;
  ctx.stroke();
  tracePath(ctx, track);
  ctx.strokeStyle = '#00e5ff';
  ctx.lineWidth = TRACK_HALF_WIDTH * 2 + 14;
  ctx.stroke();
  tracePath(ctx, track);
  ctx.strokeStyle = '#23204a';
  ctx.lineWidth = TRACK_HALF_WIDTH * 2;
  ctx.stroke();
  // Kerb stripes just inside the edge.
  tracePath(ctx, track);
  ctx.strokeStyle = 'rgba(255,255,255,0.16)';
  ctx.lineWidth = TRACK_HALF_WIDTH * 2 - 10;
  ctx.setLineDash([26, 34]);
  ctx.lineDashOffset = -time * 0;
  ctx.stroke();
  ctx.setLineDash([]);
  // Centre dashes.
  tracePath(ctx, track);
  ctx.strokeStyle = 'rgba(255,240,150,0.5)';
  ctx.lineWidth = 5;
  ctx.setLineDash([30, 46]);
  ctx.stroke();
  ctx.setLineDash([]);

  drawBridge(ctx, bridge, time);
  drawStartLine(ctx, track);
  for (const pad of pads) drawBoostPad(ctx, pad, time);
}

function drawBridge(ctx, bridge, time) {
  const pulse = 0.65 + 0.35 * Math.sin(time * 5);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(bridge.ax, bridge.ay);
  ctx.lineTo(bridge.bx, bridge.by);
  ctx.strokeStyle = `rgba(255,170,0,${0.35 * pulse})`;
  ctx.lineWidth = bridge.halfWidth * 2 + 26;
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(bridge.ax, bridge.ay);
  ctx.lineTo(bridge.bx, bridge.by);
  ctx.strokeStyle = '#3a2a12';
  ctx.lineWidth = bridge.halfWidth * 2;
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(bridge.ax, bridge.ay);
  ctx.lineTo(bridge.bx, bridge.by);
  ctx.strokeStyle = `rgba(255,205,60,${pulse})`;
  ctx.lineWidth = 6;
  ctx.setLineDash([18, 22]);
  ctx.lineDashOffset = -time * 90;
  ctx.stroke();
  ctx.setLineDash([]);
}

function drawStartLine(ctx, track) {
  const s = sampleAt(track, 0);
  const rows = 8;
  const cell = (TRACK_HALF_WIDTH * 2) / rows;
  ctx.save();
  ctx.translate(s.x, s.y);
  ctx.rotate(s.angle);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < 2; c++) {
      ctx.fillStyle = (r + c) % 2 === 0 ? '#ffffff' : '#14102e';
      ctx.fillRect(-cell / 2 + c * cell, -TRACK_HALF_WIDTH + r * cell, cell, cell);
    }
  }
  ctx.restore();
}

function drawBoostPad(ctx, pad, time) {
  ctx.save();
  ctx.translate(pad.x, pad.y);
  ctx.rotate(pad.angle);
  const glow = pad.cooldown > 0 ? 0.25 : 0.75 + 0.25 * Math.sin(time * 7 + pad.x);
  ctx.fillStyle = `rgba(0,255,190,${0.16 * glow})`;
  ctx.beginPath();
  ctx.ellipse(0, 0, 52, 62, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = `rgba(0,255,190,${glow})`;
  ctx.lineWidth = 7;
  for (let i = -1; i <= 1; i++) {
    ctx.beginPath();
    ctx.moveTo(i * 26 - 12, -34);
    ctx.lineTo(i * 26 + 14, 0);
    ctx.lineTo(i * 26 - 12, 34);
    ctx.stroke();
  }
  ctx.restore();
}

// Seeded scenery: glowing candy pylons and star-dust scattered off-road.
export function buildScenery(track, bridge, rng) {
  const pylons = [];
  let guard = 0;
  while (pylons.length < 170 && guard++ < 9000) {
    const x = 60 + rng() * (WORLD_W - 120);
    const y = 40 + rng() * (WORLD_H - 80);
    if (nearestSample(track, x, y).distance < TRACK_HALF_WIDTH + 90) continue;
    if (distanceToBridge(bridge, x, y) < 110) continue;
    pylons.push({
      x, y,
      r: 7 + rng() * 15,
      hue: [320, 190, 45, 265, 140][Math.floor(rng() * 5)],
      phase: rng() * Math.PI * 2,
    });
  }
  const dust = [];
  for (let i = 0; i < 900; i++) {
    dust.push({ x: rng() * WORLD_W, y: rng() * WORLD_H, r: 1 + rng() * 2.2, a: 0.25 + rng() * 0.6 });
  }
  return { pylons, dust };
}

export function drawScenery(ctx, scenery, time) {
  for (const d of scenery.dust) {
    ctx.fillStyle = `rgba(190,220,255,${d.a})`;
    ctx.beginPath();
    ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2);
    ctx.fill();
  }
  for (const p of scenery.pylons) {
    const pulse = 0.7 + 0.3 * Math.sin(time * 2.4 + p.phase);
    ctx.fillStyle = `hsla(${p.hue},95%,62%,${0.2 * pulse})`;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r * 2.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = `hsl(${p.hue},95%,66%)`;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r * 0.55, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.beginPath();
    ctx.arc(p.x - p.r * 0.18, p.y - p.r * 0.18, p.r * 0.2, 0, Math.PI * 2);
    ctx.fill();
  }
}
