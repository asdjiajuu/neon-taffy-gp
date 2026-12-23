// Neon Taffy GP — a midnight kart race on the Moonmallow Circuit.
// The page opens on the grid and the countdown starts by itself: no menu,
// no loading. You auto-accelerate; steer with arrows / A,D / touch / mouse,
// hold SPACE (or SHIFT) through a corner to drift, release for the boost,
// and spend items with E. Three laps against five rivals; first across
// the line wins. A glowing taffy bridge cuts the big sweeper if you dare.

import { makeRng, seedFromUrl } from './rng.js';
import {
  buildTrack, buildBridge, buildBoostPads, buildScenery, sampleAt,
  nearestSample, distanceToBridge, drawTrack, drawScenery,
  TRACK_HALF_WIDTH, BARRIER_DISTANCE, WORLD_W, WORLD_H,
} from './track.js';
import { makeKart, placeOnGrid, updateRival, drawKart, roundRect } from './karts.js';
import {
  ITEM_INFO, rollItem, buildItemBoxes, drawItemBox, drawPeel, drawOrb, updateOrbs,
} from './items.js';
import { SoundEngine } from './audio.js';

const TOTAL_LAPS = 3;
const PLAYER_TOP_SPEED = 562;
const BOOST_TOP_SPEED = 792;
const OFFROAD_TOP_SPEED = 255;

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
let viewW = 0;
let viewH = 0;
let dpr = 1;

function resize() {
  dpr = Math.min(2, window.devicePixelRatio || 1);
  viewW = window.innerWidth;
  viewH = window.innerHeight;
  canvas.width = Math.round(viewW * dpr);
  canvas.height = Math.round(viewH * dpr);
}
window.addEventListener('resize', resize);
resize();

const rng = makeRng(seedFromUrl());
const track = buildTrack();
const bridge = buildBridge(track);
const pads = buildBoostPads(track);
const scenery = buildScenery(track, bridge, rng);
const sound = new SoundEngine();

const player = makeKart(0, true);
const rivals = [1, 2, 3, 4, 5].map((i) => makeKart(i, false));
const karts = [player, ...rivals];

const state = {
  phase: 'countdown',        // countdown | racing | finished
  countdown: 2.7,
  lastBeep: 4,
  raceTime: 0,
  lapStart: 0,
  lapTimes: [],
  bestLap: Infinity,
  position: 6,
  finishPosition: 0,
  banner: '',
  bannerColor: '#ffffff',
  bannerTimer: 0,
  item: null,
  roulette: 0,
  rouletteFace: 'taffy',
  driftCharge: 0,
  drifting: false,
  driftTierAnnounced: 0,
  shake: 0,
  scrapeCooldown: 0,
  hintTimer: 11,
  titleTimer: 7,
  paused: false,
  frozen: false,             // screenshot staging
  time: 0,
};

let boxes = buildItemBoxes(track);
let peels = [];
let orbs = [];
let particles = [];
let skidMarks = [];
const camera = { x: 0, y: 0, zoom: 1 };

function resetRace() {
  // Grid: player starts last — five karts to hunt down in 30 seconds.
  const slots = [5, 0, 1, 2, 3, 4];
  karts.forEach((kart, i) => placeOnGrid(kart, track, slots[i]));
  rivals.forEach((kart, i) => {
    kart.skill = 0.9 + rng() * 0.085;
    kart.lineOffset = (rng() - 0.5) * 74;
    kart.linePhase = rng() * Math.PI * 2;
    kart.aiSpeed = 0;
  });
  boxes = buildItemBoxes(track);
  peels = [];
  orbs = [];
  particles = [];
  skidMarks = [];
  state.phase = 'countdown';
  state.countdown = 2.7;
  state.lastBeep = 4;
  state.raceTime = 0;
  state.lapStart = 0;
  state.lapTimes = [];
  state.bestLap = Infinity;
  state.position = 6;
  state.finishPosition = 0;
  state.banner = '';
  state.bannerTimer = 0;
  state.item = null;
  state.roulette = 0;
  state.driftCharge = 0;
  state.drifting = false;
  state.hintTimer = 11;
  state.titleTimer = 7;
  camera.x = player.x;
  camera.y = player.y;
}

// ------------------------------------------------------------------ input

const keys = new Set();
const touch = { left: false, right: false, drift: false };
let mouseSteer = 0;
let mouseDown = false;

window.addEventListener('keydown', (e) => {
  if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space'].includes(e.code)) {
    e.preventDefault();
  }
  sound.ensureStarted();
  if (e.repeat) return;
  keys.add(e.code);
  if (e.code === 'KeyE' || e.code === 'Enter') useItem();
  if (e.code === 'KeyR') resetRace();
  if (e.code === 'KeyP') state.paused = !state.paused;
  if (e.code === 'KeyM') showBanner(sound.toggleMute() ? 'SOUND OFF' : 'SOUND ON', '#aef7ff', 1.2);
});
window.addEventListener('keyup', (e) => keys.delete(e.code));

function bindTouch(id, prop) {
  const el = document.getElementById(id);
  if (!el) return;
  const on = (e) => { e.preventDefault(); sound.ensureStarted(); touch[prop] = true; };
  const off = (e) => { e.preventDefault(); touch[prop] = false; };
  el.addEventListener('pointerdown', on);
  el.addEventListener('pointerup', off);
  el.addEventListener('pointercancel', off);
  el.addEventListener('pointerleave', off);
}
bindTouch('btn-left', 'left');
bindTouch('btn-right', 'right');
bindTouch('btn-drift', 'drift');
document.getElementById('btn-item')?.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  sound.ensureStarted();
  useItem();
});

canvas.addEventListener('pointerdown', (e) => {
  sound.ensureStarted();
  mouseDown = true;
  mouseSteer = e.clientX < viewW / 2 ? -1 : 1;
});
window.addEventListener('pointermove', (e) => {
  if (!mouseDown) return;
  const offset = (e.clientX - viewW / 2) / (viewW / 2);
  mouseSteer = Math.max(-1, Math.min(1, offset * 1.6));
});
window.addEventListener('pointerup', () => { mouseDown = false; mouseSteer = 0; });

function steerInput() {
  let s = 0;
  if (keys.has('ArrowLeft') || keys.has('KeyA') || touch.left) s -= 1;
  if (keys.has('ArrowRight') || keys.has('KeyD') || touch.right) s += 1;
  if (s === 0 && mouseDown) s = mouseSteer;
  return s;
}
function driftHeld() {
  return keys.has('Space') || keys.has('ShiftLeft') || keys.has('ShiftRight') || touch.drift;
}
function braking() {
  return keys.has('ArrowDown') || keys.has('KeyS');
}

// ---------------------------------------------------------------- effects

function showBanner(text, color = '#ffffff', seconds = 1.8) {
  state.banner = text;
  state.bannerColor = color;
  state.bannerTimer = seconds;
}

function burst(x, y, count, color, speed, life, size, type = 'spark') {
  for (let i = 0; i < count; i++) {
    const a = rng() * Math.PI * 2;
    const v = speed * (0.3 + rng() * 0.9);
    particles.push({
      x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v,
      life: life * (0.5 + rng() * 0.8), maxLife: life,
      size: size * (0.6 + rng() * 0.8), color, type,
    });
  }
}

function smoke(x, y, color = 'rgba(220,225,255,') {
  particles.push({
    x: x + (rng() - 0.5) * 16, y: y + (rng() - 0.5) * 16,
    vx: (rng() - 0.5) * 40, vy: (rng() - 0.5) * 40 - 22,
    life: 0.55 + rng() * 0.4, maxLife: 0.9,
    size: 9 + rng() * 11, color, type: 'smoke',
  });
}

function updateParticles(dt) {
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.life -= dt;
    if (p.life <= 0) { particles.splice(i, 1); continue; }
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    if (p.type === 'confetti') {
      p.vy += 260 * dt;
      p.vx *= 1 - 1.6 * dt;
    } else if (p.type === 'smoke') {
      p.size += 26 * dt;
    } else {
      p.vx *= 1 - 3.2 * dt;
      p.vy *= 1 - 3.2 * dt;
    }
  }
  for (let i = skidMarks.length - 1; i >= 0; i--) {
    skidMarks[i].life -= dt;
    if (skidMarks[i].life <= 0) skidMarks.splice(i, 1);
  }
}

// ------------------------------------------------------------------- items

function grantItem() {
  if (state.item || state.roulette > 0) return false;
  state.roulette = 0.75;
  sound.pickup();
  return true;
}

function useItem() {
  if (!state.item || state.phase === 'countdown') return;
  const item = state.item;
  state.item = null;
  if (item === 'taffy') {
    player.boostTimer = Math.max(player.boostTimer, 1.7);
    showBanner('🍬 TURBO TAFFY!', '#ff8fc0', 1.1);
    sound.boost();
    burst(player.x, player.y, 22, '#ff5da2', 240, 0.5, 5);
  } else if (item === 'peel') {
    const bx = player.x - Math.cos(player.angle) * 46;
    const by = player.y - Math.sin(player.angle) * 46;
    peels.push({ x: bx, y: by, angle: player.angle, owner: player, grace: 2.5 });
    showBanner('🍌 PEEL DROPPED', '#ffe93d', 1.0);
    sound.tone(520, 0.16, 'triangle', 0.12, 300);
  } else if (item === 'orb') {
    const ahead = rivals
      .filter((r) => !r.finished)
      .sort((a, b) => Math.abs(a.progress - player.progress) - Math.abs(b.progress - player.progress))[0];
    if (ahead) {
      orbs.push({
        x: player.x + Math.cos(player.angle) * 40,
        y: player.y + Math.sin(player.angle) * 40,
        angle: player.angle, target: ahead, life: 9,
      });
      showBanner(`🔮 ORB HUNTS ${ahead.driver.name}!`, '#c4a6ff', 1.2);
      sound.tone(740, 0.3, 'sine', 0.14, 1480);
    }
  }
}

function spinKart(kart, cause) {
  if (kart.spinTimer > 0 || kart.finished) return;
  kart.spinTimer = 1.35;
  burst(kart.x, kart.y, 26, '#ffe93d', 300, 0.55, 5);
  if (kart.isPlayer) {
    showBanner(cause === 'peel' ? '🍌 SLIPPED!' : '💥 SPUN OUT!', '#ffe93d', 1.4);
    state.shake = Math.max(state.shake, 7);
    sound.spinOut();
  } else {
    showBanner(`💥 ${kart.driver.name} SPINS!`, '#aef7ff', 1.3);
    sound.hit();
  }
}

function updateItems(dt) {
  for (const box of boxes) {
    if (box.respawn > 0) { box.respawn -= dt; continue; }
    if (state.phase === 'racing'
      && Math.hypot(box.x - player.x, box.y - player.y) < 44
      && grantItem()) {
      box.respawn = 6;
      burst(box.x, box.y, 18, '#ff8fe0', 220, 0.45, 5);
    }
  }
  if (state.roulette > 0) {
    state.roulette -= dt;
    const faces = ['taffy', 'peel', 'orb'];
    const face = faces[Math.floor(state.time * 14) % 3];
    if (face !== state.rouletteFace) {
      state.rouletteFace = face;
      sound.rouletteTick();
    }
    if (state.roulette <= 0) {
      state.item = rollItem(rng, state.position, karts.length);
      showBanner(`${ITEM_INFO[state.item].icon} ${ITEM_INFO[state.item].label} — press E`,
        ITEM_INFO[state.item].color, 1.5);
    }
  }
  for (let i = peels.length - 1; i >= 0; i--) {
    const peel = peels[i];
    if (peel.grace > 0) peel.grace -= dt;
    for (const kart of karts) {
      if (kart === peel.owner && peel.grace > 0) continue;
      if (Math.hypot(kart.x - peel.x, kart.y - peel.y) < 38) {
        spinKart(kart, 'peel');
        peels.splice(i, 1);
        break;
      }
    }
  }
  for (const hit of updateOrbs(orbs, karts, dt)) {
    spinKart(hit.target, 'orb');
  }
  for (const pad of pads) {
    if (pad.cooldown > 0) pad.cooldown -= dt;
    if (state.phase === 'racing' && pad.cooldown <= 0
      && Math.hypot(pad.x - player.x, pad.y - player.y) < 58) {
      pad.cooldown = 1.2;
      player.boostTimer = Math.max(player.boostTimer, 1.05);
      showBanner('⚡ BOOST PAD!', '#5cffd1', 0.9);
      sound.boost();
    }
    for (const rival of rivals) {
      if (Math.hypot(pad.x - rival.x, pad.y - rival.y) < 58) {
        rival.boostTimer = Math.max(rival.boostTimer, 0.9);
      }
    }
  }
}

// ------------------------------------------------------------------ player

function updatePlayer(dt) {
  const steer = steerInput();
  const speed = Math.hypot(player.vx, player.vy);
  const near = nearestSample(track, player.x, player.y);
  const onBridge = distanceToBridge(bridge, player.x, player.y) < bridge.halfWidth;
  const offroad = near.distance > TRACK_HALF_WIDTH && !onBridge;

  if (player.spinTimer > 0) {
    player.spinTimer -= dt;
    player.visualAngle += dt * 12;
    player.vx *= 1 - 2.6 * dt;
    player.vy *= 1 - 2.6 * dt;
    state.drifting = false;
    state.driftCharge = 0;
  } else {
    // Drift: hold the button and steer at speed. Charge builds in two
    // tiers (blue, then pink); releasing fires the stored boost.
    const wantDrift = driftHeld() && steer !== 0 && speed > 235 && !offroad;
    if (wantDrift) {
      if (!state.drifting) state.driftTierAnnounced = 0;
      state.drifting = true;
      state.driftCharge += dt;
      const tier = state.driftCharge >= 1.15 ? 2 : state.driftCharge >= 0.55 ? 1 : 0;
      if (tier > state.driftTierAnnounced) {
        state.driftTierAnnounced = tier;
        sound.driftReady();
      }
      const rearX = player.x - Math.cos(player.angle) * 24;
      const rearY = player.y - Math.sin(player.angle) * 24;
      smoke(rearX, rearY, tier === 2 ? 'rgba(255,110,200,' : tier === 1 ? 'rgba(110,220,255,' : 'rgba(220,225,255,');
      if (skidMarks.length < 420) {
        skidMarks.push({ x: rearX, y: rearY, angle: player.angle, life: 5 });
      }
    } else if (state.drifting) {
      state.drifting = false;
      if (state.driftCharge >= 0.55) {
        const big = state.driftCharge >= 1.15;
        player.boostTimer = Math.max(player.boostTimer, big ? 1.55 : 0.9);
        showBanner(big ? '🔥 PINK DRIFT BOOST!' : '💨 DRIFT BOOST!', big ? '#ff8fc0' : '#8fe8ff', 1.0);
        sound.boost();
      }
      state.driftCharge = 0;
    }

    const turnRate = (state.drifting ? 3.35 : 2.45)
      * Math.min(1, speed / 300 + 0.25)
      * (speed > 620 ? 0.82 : 1);
    player.angle += steer * turnRate * dt;
    player.visualAngle = player.angle + (state.drifting ? steer * 0.52 : steer * 0.12);
  }

  // Grip: kill sideways velocity, less of it while drifting, so the kart
  // slides wide and the boost points where the nose points.
  const fx = Math.cos(player.angle);
  const fy = Math.sin(player.angle);
  const forwardSpeed = player.vx * fx + player.vy * fy;
  const lateralSpeed = -player.vx * fy + player.vy * fx;
  const grip = state.drifting ? 2.1 : 8.5;
  const keptLateral = lateralSpeed * Math.exp(-grip * dt);
  player.vx = fx * forwardSpeed - fy * keptLateral;
  player.vy = fy * forwardSpeed + fx * keptLateral;

  if (player.boostTimer > 0) player.boostTimer -= dt;
  const boosting = player.boostTimer > 0;
  let topSpeed = boosting ? BOOST_TOP_SPEED : PLAYER_TOP_SPEED;
  if (offroad && !boosting) topSpeed = OFFROAD_TOP_SPEED;

  if (state.phase !== 'countdown' && player.spinTimer <= 0) {
    const accel = boosting ? 780 : 520;
    if (braking()) {
      player.vx -= fx * 640 * dt;
      player.vy -= fy * 640 * dt;
    } else {
      // Auto-accelerate: the race is about lines, drifts and items.
      player.vx += fx * accel * dt;
      player.vy += fy * accel * dt;
    }
  }
  const drag = offroad ? 1.5 : 0.22;
  player.vx *= 1 - drag * dt * 0.35;
  player.vy *= 1 - drag * dt * 0.35;
  const newSpeed = Math.hypot(player.vx, player.vy);
  if (newSpeed > topSpeed) {
    const excess = Math.exp(-(offroad ? 2.6 : 1.1) * dt);
    const capped = topSpeed + (newSpeed - topSpeed) * excess;
    player.vx *= capped / newSpeed;
    player.vy *= capped / newSpeed;
  }

  player.x += player.vx * dt;
  player.y += player.vy * dt;
  player.speed = Math.hypot(player.vx, player.vy);

  // Neon barrier: scrape, spark, lose a little pace — never a dead stop.
  const after = nearestSample(track, player.x, player.y);
  const bridgeDist = distanceToBridge(bridge, player.x, player.y);
  if (after.distance > BARRIER_DISTANCE && bridgeDist > bridge.halfWidth + 52) {
    const centre = track.points[after.index];
    const dx = player.x - centre.x;
    const dy = player.y - centre.y;
    const d = Math.hypot(dx, dy) || 1;
    player.x = centre.x + (dx / d) * BARRIER_DISTANCE;
    player.y = centre.y + (dy / d) * BARRIER_DISTANCE;
    const outward = (player.vx * dx + player.vy * dy) / d;
    if (outward > 0) {
      player.vx -= (dx / d) * outward * 1.35;
      player.vy -= (dy / d) * outward * 1.35;
    }
    if (state.scrapeCooldown <= 0 && player.speed > 140) {
      state.scrapeCooldown = 0.35;
      state.shake = Math.max(state.shake, 4);
      burst(player.x, player.y, 14, '#ffd166', 260, 0.4, 4);
      sound.wallScrape();
    }
  }
  if (state.scrapeCooldown > 0) state.scrapeCooldown -= dt;

  if (offroad && player.speed > 120) {
    smoke(player.x, player.y, 'rgba(150,255,190,');
    state.shake = Math.max(state.shake, 1.6);
  }
  if (boosting && player.speed > 300) {
    const bx = player.x - Math.cos(player.angle) * 34;
    const by = player.y - Math.sin(player.angle) * 34;
    particles.push({
      x: bx, y: by,
      vx: -Math.cos(player.angle) * 190 + (rng() - 0.5) * 60,
      vy: -Math.sin(player.angle) * 190 + (rng() - 0.5) * 60,
      life: 0.32, maxLife: 0.32, size: 13 + rng() * 9,
      color: rng() > 0.5 ? 'rgba(255,150,40,' : 'rgba(80,220,255,', type: 'smoke',
    });
  }

  // Progress along the centreline (the bridge shortcut jumps it forward).
  let delta = after.index - player.sampleIndex;
  if (delta > track.count / 2) delta -= track.count;
  if (delta < -track.count / 2) delta += track.count;
  player.sampleIndex = after.index;
  if (state.phase !== 'countdown') player.progress += delta;
}

function collideKarts() {
  for (const rival of rivals) {
    const dx = player.x - rival.x;
    const dy = player.y - rival.y;
    const d = Math.hypot(dx, dy);
    if (d > 0 && d < 52) {
      const push = (52 - d) / 2;
      player.x += (dx / d) * push;
      player.y += (dy / d) * push;
      player.vx += (dx / d) * 90;
      player.vy += (dy / d) * 90;
      if (state.scrapeCooldown <= 0) {
        state.scrapeCooldown = 0.4;
        burst((player.x + rival.x) / 2, (player.y + rival.y) / 2, 12, '#ffffff', 240, 0.35, 4);
        sound.hit();
        state.shake = Math.max(state.shake, 3);
      }
    }
  }
}

// -------------------------------------------------------------------- race

function ranking() {
  return [...karts].sort((a, b) => b.progress - a.progress);
}

function updateRace(dt) {
  state.time += dt;
  if (state.bannerTimer > 0) state.bannerTimer -= dt;
  if (state.hintTimer > 0) state.hintTimer -= dt;
  if (state.titleTimer > 0) state.titleTimer -= dt;
  if (state.shake > 0) state.shake = Math.max(0, state.shake - dt * 26);

  if (state.phase === 'countdown') {
    state.countdown -= dt;
    const beep = Math.ceil(state.countdown - 0.7);
    if (beep !== state.lastBeep && beep >= 0) {
      state.lastBeep = beep;
      sound.countdownBeep(beep === 0);
    }
    if (state.countdown <= 0.7) {
      state.phase = 'racing';
      state.raceTime = 0;
      state.lapStart = 0;
      showBanner('GO! 🏁', '#5cffd1', 1.1);
    }
    updateParticles(dt);
    return;
  }

  state.raceTime += dt;
  updatePlayer(dt);
  for (const rival of rivals) {
    if (!rival.finished) updateRival(rival, track, dt, player.progress, state.time);
    if (rival.progress >= track.count * TOTAL_LAPS && !rival.finished) {
      rival.finished = true;
      rival.finishTime = state.raceTime;
    }
    const lap = Math.min(TOTAL_LAPS, Math.floor(rival.progress / track.count) + 1);
    rival.lap = Math.max(1, lap);
  }
  collideKarts();
  updateItems(dt);
  updateParticles(dt);

  // Player laps and finish.
  const lapNow = Math.floor(player.progress / track.count) + 1;
  if (lapNow > player.lap && state.phase === 'racing') {
    const lapTime = state.raceTime - state.lapStart;
    state.lapTimes.push(lapTime);
    state.bestLap = Math.min(state.bestLap, lapTime);
    state.lapStart = state.raceTime;
    if (lapNow > TOTAL_LAPS) {
      state.phase = 'finished';
      player.finished = true;
      player.finishTime = state.raceTime;
      state.finishPosition = ranking().indexOf(player) + 1;
      const medal = ['🏆 YOU WIN!', '🥈 P2 — SO CLOSE!', '🥉 P3 — PODIUM!'][state.finishPosition - 1]
        || `🏁 P${state.finishPosition} — FINISH!`;
      showBanner(medal, '#ffe93d', 6);
      sound.fanfare();
      for (let i = 0; i < 130; i++) {
        particles.push({
          x: player.x + (rng() - 0.5) * 420, y: player.y - 160 - rng() * 160,
          vx: (rng() - 0.5) * 160, vy: rng() * 120,
          life: 1.6 + rng() * 1.4, maxLife: 3, size: 5 + rng() * 6,
          color: ['#ff2db4', '#00e5ff', '#ffe93d', '#5cffd1', '#9b5cff'][i % 5],
          type: 'confetti',
        });
      }
    } else {
      player.lap = lapNow;
      showBanner(lapNow === TOTAL_LAPS ? '🔔 FINAL LAP!' : `LAP ${lapNow} — ${formatTime(lapTime)}`,
        lapNow === TOTAL_LAPS ? '#ffe93d' : '#aef7ff', 1.7);
      sound.lapChime();
    }
  }

  // Live position, with a banner whenever it changes.
  const order = ranking();
  const pos = order.indexOf(player) + 1;
  if (pos !== state.position && state.phase === 'racing' && state.raceTime > 1.5) {
    if (pos < state.position) {
      showBanner(`P${pos} ▲`, '#5cffd1', 1.2);
      sound.positionUp();
    } else {
      showBanner(`P${pos} ▼`, '#ff8fa3', 1.2);
    }
  }
  state.position = pos;

  const driftAmount = state.drifting ? Math.min(1, state.driftCharge) : 0;
  sound.updateEngine(Math.min(1.25, player.speed / PLAYER_TOP_SPEED),
    driftAmount, state.phase === 'racing');
}

// ------------------------------------------------------------------ render

function formatTime(seconds) {
  if (!Number.isFinite(seconds)) return '--:--.-';
  const m = Math.floor(seconds / 60);
  const s = seconds - m * 60;
  return `${m}:${s.toFixed(1).padStart(4, '0')}`;
}

function render() {
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  // Night sky ground.
  const sky = ctx.createRadialGradient(viewW / 2, viewH / 2, 80, viewW / 2, viewH / 2, Math.max(viewW, viewH));
  sky.addColorStop(0, '#1d1145');
  sky.addColorStop(0.6, '#120a33');
  sky.addColorStop(1, '#07031a');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, viewW, viewH);

  const speedZoom = 1 - Math.min(0.16, player.speed / 5200);
  const baseZoom = Math.min(viewW / 1180, viewH / 820);
  const targetZoom = Math.max(0.52, baseZoom) * speedZoom;
  if (!state.frozen) camera.zoom += (targetZoom - camera.zoom) * 0.06;
  const lookX = player.x + Math.cos(player.angle) * Math.min(150, player.speed * 0.24);
  const lookY = player.y + Math.sin(player.angle) * Math.min(150, player.speed * 0.24);
  if (!state.frozen) {
    camera.x += (lookX - camera.x) * 0.09;
    camera.y += (lookY - camera.y) * 0.09;
  }
  const shakeX = state.shake ? (rng() - 0.5) * state.shake : 0;
  const shakeY = state.shake ? (rng() - 0.5) * state.shake : 0;

  ctx.save();
  ctx.translate(viewW / 2 + shakeX, viewH / 2 + shakeY);
  ctx.scale(camera.zoom, camera.zoom);
  ctx.translate(-camera.x, -camera.y);

  drawScenery(ctx, scenery, state.time);
  drawTrack(ctx, track, bridge, pads, state.time);
  for (const mark of skidMarks) {
    ctx.save();
    ctx.translate(mark.x, mark.y);
    ctx.rotate(mark.angle);
    ctx.fillStyle = `rgba(8,6,24,${Math.min(0.55, mark.life * 0.16)})`;
    ctx.fillRect(-14, -17, 28, 7);
    ctx.fillRect(-14, 10, 28, 7);
    ctx.restore();
  }
  for (const box of boxes) drawItemBox(ctx, box, state.time);
  for (const peel of peels) drawPeel(ctx, peel, state.time);
  for (const orb of orbs) drawOrb(ctx, orb, state.time);
  const leader = ranking()[0];
  for (const kart of [...rivals].sort((a, b) => a.y - b.y)) {
    drawKart(ctx, kart, state.time, kart === leader);
  }
  drawKart(ctx, player, state.time, player === leader);
  for (const p of particles) {
    const a = Math.max(0, p.life / p.maxLife);
    if (p.type === 'smoke') {
      ctx.fillStyle = p.color + (a * 0.34) + ')';
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
    } else if (p.type === 'confetti') {
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.x * 0.05 + state.time * 4);
      ctx.fillStyle = p.color;
      ctx.globalAlpha = a;
      ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2);
      ctx.restore();
      ctx.globalAlpha = 1;
    } else {
      ctx.fillStyle = p.color;
      ctx.globalAlpha = a;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * a + 0.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    }
  }
  ctx.restore();

  if (player.boostTimer > 0 && player.speed > 480) drawSpeedLines();
  drawHud();
}

function drawSpeedLines() {
  ctx.save();
  ctx.strokeStyle = 'rgba(180,245,255,0.35)';
  ctx.lineWidth = 3;
  for (let i = 0; i < 26; i++) {
    const edge = i % 4;
    const t = ((i * 137.5 + state.time * 900) % 100) / 100;
    let x; let y; let dx; let dy;
    if (edge === 0) { x = t * viewW; y = 0; dx = 0; dy = 64; }
    else if (edge === 1) { x = t * viewW; y = viewH; dx = 0; dy = -64; }
    else if (edge === 2) { x = 0; y = t * viewH; dx = 64; dy = 0; }
    else { x = viewW; y = t * viewH; dx = -64; dy = 0; }
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + dx, y + dy);
    ctx.stroke();
  }
  ctx.restore();
}

function panel(x, y, w, h) {
  ctx.fillStyle = 'rgba(10,5,34,0.62)';
  roundRect(ctx, x, y, w, h, 14);
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,229,255,0.45)';
  ctx.lineWidth = 1.5;
  roundRect(ctx, x, y, w, h, 14);
  ctx.stroke();
}

function drawHud() {
  ctx.textBaseline = 'alphabetic';
  // Position, big and proud.
  panel(16, 14, 118, 86);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#8fe8ff';
  ctx.font = '700 13px system-ui, sans-serif';
  ctx.fillText('POSITION', 30, 38);
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 46px system-ui, sans-serif';
  ctx.fillText(`P${state.phase === 'finished' ? state.finishPosition : state.position}`, 28, 88);
  ctx.font = '700 17px system-ui, sans-serif';
  ctx.fillStyle = '#ffd6f2';
  ctx.fillText(`/ ${karts.length}`, 96, 88);

  // Lap and clocks.
  panel(146, 14, 218, 86);
  ctx.fillStyle = '#8fe8ff';
  ctx.font = '700 13px system-ui, sans-serif';
  ctx.fillText(`LAP ${Math.min(TOTAL_LAPS, player.lap)} / ${TOTAL_LAPS}`, 160, 38);
  ctx.fillStyle = '#ffffff';
  ctx.font = '800 27px system-ui, sans-serif';
  ctx.fillText(formatTime(state.raceTime), 160, 68);
  ctx.font = '600 14px system-ui, sans-serif';
  ctx.fillStyle = '#c9c2ff';
  const currentLap = state.phase === 'racing' ? state.raceTime - state.lapStart : 0;
  ctx.fillText(`lap ${formatTime(currentLap)} · best ${formatTime(state.bestLap)}`, 160, 90);

  // Item slot.
  const slotX = viewW - 118;
  panel(slotX, 14, 102, 86);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#8fe8ff';
  ctx.font = '700 12px system-ui, sans-serif';
  ctx.fillText('ITEM [E]', slotX + 51, 34);
  const shown = state.roulette > 0 ? state.rouletteFace : state.item;
  if (shown) {
    ctx.font = '40px system-ui, sans-serif';
    ctx.fillText(ITEM_INFO[shown].icon, slotX + 51, 78);
  } else {
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.font = '900 30px system-ui, sans-serif';
    ctx.fillText('?', slotX + 51, 76);
  }

  drawMinimap();
  drawStandings();

  // Speedometer and drift charge.
  const kmh = Math.round(player.speed * 0.24);
  ctx.textAlign = 'right';
  ctx.fillStyle = player.boostTimer > 0 ? '#5cffd1' : '#ffffff';
  ctx.font = '900 40px system-ui, sans-serif';
  ctx.fillText(`${kmh}`, viewW - 58, viewH - 26);
  ctx.font = '700 14px system-ui, sans-serif';
  ctx.fillStyle = '#8fe8ff';
  ctx.fillText('km/h', viewW - 16, viewH - 26);
  const barW = 190;
  const barX = viewW / 2 - barW / 2;
  const barY = viewH - 44;
  ctx.fillStyle = 'rgba(10,5,34,0.6)';
  roundRect(ctx, barX - 8, barY - 22, barW + 16, 42, 12);
  ctx.fill();
  ctx.textAlign = 'center';
  ctx.fillStyle = '#c9c2ff';
  ctx.font = '700 11px system-ui, sans-serif';
  ctx.fillText(state.drifting ? 'DRIFT CHARGE — RELEASE TO BOOST!' : 'HOLD SPACE IN CORNERS TO DRIFT', viewW / 2, barY - 8);
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  roundRect(ctx, barX, barY, barW, 11, 6);
  ctx.fill();
  const charge = Math.min(1, state.driftCharge / 1.15);
  if (charge > 0) {
    ctx.fillStyle = state.driftCharge >= 1.15 ? '#ff2db4' : state.driftCharge >= 0.55 ? '#00e5ff' : '#8f9bb3';
    roundRect(ctx, barX, barY, barW * charge, 11, 6);
    ctx.fill();
  }

  // Title, small, then gone.
  if (state.titleTimer > 0) {
    ctx.globalAlpha = Math.min(1, state.titleTimer);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 30px system-ui, sans-serif';
    ctx.fillText('🍬 NEON TAFFY GP', viewW / 2, 44);
    ctx.font = '600 14px system-ui, sans-serif';
    ctx.fillStyle = '#ffd6f2';
    ctx.fillText('Moonmallow Circuit · 3 laps · first across the line wins', viewW / 2, 66);
    ctx.globalAlpha = 1;
  }

  if (state.hintTimer > 0 && state.phase !== 'countdown') {
    ctx.globalAlpha = Math.min(1, state.hintTimer / 2);
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(230,240,255,0.92)';
    ctx.font = '600 15px system-ui, sans-serif';
    ctx.fillText('← → steer · SPACE drift · E item · ↓ brake · R restart · M sound', viewW / 2, viewH - 62);
    ctx.globalAlpha = 1;
  }

  // Countdown numerals.
  if (state.phase === 'countdown') {
    const n = Math.ceil(state.countdown - 0.7);
    ctx.textAlign = 'center';
    ctx.font = '900 130px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(5,2,20,0.45)';
    ctx.fillText(n > 0 ? String(n) : 'GO!', viewW / 2 + 4, viewH * 0.30);
    ctx.fillStyle = n > 0 ? '#ffe93d' : '#5cffd1';
    ctx.fillText(n > 0 ? String(n) : 'GO!', viewW / 2, viewH * 0.30 - 4);
    ctx.font = '700 19px system-ui, sans-serif';
    ctx.fillStyle = '#ffffff';
    ctx.fillText('You start last. Hunt them down — drift the corners, grab a ? box.', viewW / 2, viewH * 0.30 + 32);
  }

  // Centre banner: position changes, laps, item calls, the finish.
  if (state.bannerTimer > 0 && state.banner) {
    const scale = 1 + Math.min(0.14, Math.max(0, state.bannerTimer - 1.55) * 0.5);
    ctx.save();
    ctx.translate(viewW / 2, viewH * 0.24);
    ctx.scale(scale, scale);
    ctx.textAlign = 'center';
    ctx.font = '900 44px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(5,2,20,0.6)';
    ctx.fillText(state.banner, 3, 3);
    ctx.fillStyle = state.bannerColor;
    ctx.fillText(state.banner, 0, 0);
    ctx.restore();
  }

  if (state.phase === 'finished') drawResults();
  if (state.paused) {
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 52px system-ui, sans-serif';
    ctx.fillText('PAUSED', viewW / 2, viewH / 2);
  }
}

function drawStandings() {
  const order = ranking();
  const x = 16;
  const y = 112;
  panel(x, y, 132, 26 + order.length * 21);
  ctx.textAlign = 'left';
  ctx.font = '700 11px system-ui, sans-serif';
  ctx.fillStyle = '#8fe8ff';
  ctx.fillText('STANDINGS', x + 12, y + 19);
  order.forEach((kart, i) => {
    const ry = y + 42 + i * 21;
    ctx.fillStyle = kart.driver.color;
    ctx.beginPath();
    ctx.arc(x + 18, ry - 4, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.font = kart.isPlayer ? '800 14px system-ui, sans-serif' : '600 14px system-ui, sans-serif';
    ctx.fillStyle = kart.isPlayer ? '#aef7ff' : '#e8e4ff';
    ctx.fillText(`${i + 1}. ${kart.driver.name}`, x + 32, ry);
  });
}

function drawMinimap() {
  const w = 196;
  const h = 138;
  const x = viewW - w - 16;
  const y = 112;
  panel(x, y, w, h);
  const sx = (wx) => x + 12 + (wx / WORLD_W) * (w - 24);
  const sy = (wy) => y + 10 + (wy / WORLD_H) * (h - 20);
  ctx.strokeStyle = 'rgba(0,229,255,0.85)';
  ctx.lineWidth = 5;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  track.points.forEach((p, i) => {
    if (i === 0) ctx.moveTo(sx(p.x), sy(p.y));
    else ctx.lineTo(sx(p.x), sy(p.y));
  });
  ctx.closePath();
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,190,60,0.95)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(sx(bridge.ax), sy(bridge.ay));
  ctx.lineTo(sx(bridge.bx), sy(bridge.by));
  ctx.stroke();
  for (const kart of karts) {
    ctx.fillStyle = kart.driver.color;
    ctx.beginPath();
    ctx.arc(sx(kart.x), sy(kart.y), kart.isPlayer ? 6 : 4.5, 0, Math.PI * 2);
    ctx.fill();
    if (kart.isPlayer) {
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  }
  ctx.fillStyle = '#8fe8ff';
  ctx.font = '700 10px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('MOONMALLOW CIRCUIT', x + 12, y + h - 8);
}

function drawResults() {
  const w = 430;
  const h = 292;
  const x = viewW / 2 - w / 2;
  const y = viewH / 2 - h / 2 + 64;
  panel(x, y, w, h);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 30px system-ui, sans-serif';
  ctx.fillText(`P${state.finishPosition} of ${karts.length}`, viewW / 2, y + 46);
  ctx.font = '600 17px system-ui, sans-serif';
  ctx.fillStyle = '#e8e4ff';
  ctx.fillText(`Race time ${formatTime(player.finishTime)} · Best lap ${formatTime(state.bestLap)}`, viewW / 2, y + 78);
  ranking().forEach((kart, i) => {
    const ry = y + 112 + i * 23;
    ctx.fillStyle = kart.driver.color;
    ctx.beginPath();
    ctx.arc(x + 96, ry - 5, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.textAlign = 'left';
    ctx.font = kart.isPlayer ? '800 16px system-ui, sans-serif' : '600 16px system-ui, sans-serif';
    ctx.fillStyle = kart.isPlayer ? '#aef7ff' : '#e8e4ff';
    ctx.fillText(`${i + 1}. ${kart.driver.name}${kart.finished && !kart.isPlayer ? ` — ${formatTime(kart.finishTime)}` : ''}`, x + 114, ry);
    ctx.textAlign = 'center';
  });
  ctx.fillStyle = '#ffd6f2';
  ctx.font = '700 16px system-ui, sans-serif';
  ctx.fillText('Press R to race again', viewW / 2, y + h - 18);
}

// ------------------------------------------------------- screenshot staging
// ?shot=start|play|boost|end freezes a fixed-seed tableau so the entry's
// screenshots are real renders of this code, staged at its best moments.

function stageKart(kart, fraction, side, progressLaps = 0) {
  const idx = fraction * track.count;
  const s = sampleAt(track, idx);
  kart.x = s.x + s.nx * side;
  kart.y = s.y + s.ny * side;
  kart.angle = s.angle;
  kart.visualAngle = s.angle;
  kart.aiIndex = idx + progressLaps * track.count;
  kart.progress = kart.aiIndex;
  kart.sampleIndex = Math.round(idx);
  kart.speed = 480;
  kart.aiSpeed = 480;
  kart.vx = Math.cos(s.angle) * 480;
  kart.vy = Math.sin(s.angle) * 480;
  return s;
}

function stageShot(name) {
  state.frozen = true;
  state.hintTimer = 0;
  if (name === 'start') {
    state.phase = 'countdown';
    state.countdown = 3.4;
    state.titleTimer = 9;
    camera.x = player.x + 240;
    camera.y = player.y - 40;
    return;
  }
  state.phase = 'racing';
  state.titleTimer = 0;
  if (name === 'play') {
    // Mid S-bend, lap 2, drifting in P3 with an orb in the slot.
    stageKart(rivals[0], 0.591, -34, 1);
    stageKart(rivals[1], 0.578, 38, 1);
    const s = stageKart(player, 0.564, -8, 1);
    player.visualAngle = s.angle + 0.52;
    player.lap = 2;
    stageKart(rivals[2], 0.546, 44, 1);
    stageKart(rivals[3], 0.534, -46, 1);
    stageKart(rivals[4], 0.518, 6, 1);
    state.position = 3;
    state.raceTime = 38.6;
    state.lapStart = 15.9;
    state.bestLap = 23.4;
    state.item = 'orb';
    state.drifting = true;
    state.driftCharge = 0.92;
    showBanner('P3 ▲', '#5cffd1', 2);
    for (let i = 0; i < 42; i++) {
      const back = i * 9;
      smoke(player.x - Math.cos(s.angle) * back + (rng() - 0.5) * 26,
        player.y - Math.sin(s.angle) * back + (rng() - 0.5) * 26,
        i < 16 ? 'rgba(110,220,255,' : 'rgba(220,225,255,');
    }
    peels.push({ x: rivals[2].x + 70, y: rivals[2].y - 64, angle: 0.6, owner: rivals[1], grace: 0 });
    orbs.push({
      x: player.x + Math.cos(s.angle) * 170 - Math.sin(s.angle) * 56, y: player.y + Math.sin(s.angle) * 170 + Math.cos(s.angle) * 56,
      angle: s.angle, target: rivals[1], life: 9,
    });
    camera.x = player.x;
    camera.y = player.y;
  } else if (name === 'boost') {
    // On the taffy bridge at full boost, final lap, hunting the leader.
    const midX = bridge.ax + (bridge.bx - bridge.ax) * 0.68;
    const midY = bridge.ay + (bridge.by - bridge.ay) * 0.68;
    const heading = Math.atan2(bridge.by - bridge.ay, bridge.bx - bridge.ax);
    player.x = midX;
    player.y = midY;
    player.angle = heading;
    player.visualAngle = heading;
    player.speed = 760;
    player.vx = Math.cos(heading) * 760;
    player.vy = Math.sin(heading) * 760;
    player.boostTimer = 1.2;
    player.progress = track.count * 2 + track.count * 0.346;
    player.lap = 3;
    stageKart(rivals[0], 0.466, -20, 2);
    stageKart(rivals[1], 0.286, 30, 2);
    stageKart(rivals[2], 0.246, -40, 2);
    stageKart(rivals[3], 0.206, 44, 2);
    stageKart(rivals[4], 0.156, -6, 2);
    state.position = 2;
    state.raceTime = 63.8;
    state.lapStart = 40.2;
    state.bestLap = 23.1;
    state.item = 'taffy';
    showBanner('🍯 TAFFY BRIDGE SHORTCUT!', '#ffcf5c', 2);
    for (let i = 0; i < 30; i++) {
      particles.push({
        x: player.x - Math.cos(heading) * (34 + i * 7),
        y: player.y - Math.sin(heading) * (34 + i * 7) + (rng() - 0.5) * 20,
        vx: 0, vy: 0, life: 0.3, maxLife: 0.3, size: 12 + rng() * 10,
        color: i % 2 ? 'rgba(255,150,40,' : 'rgba(80,220,255,', type: 'smoke',
      });
    }
    camera.x = player.x + 190;
    camera.y = player.y - 70;
  } else if (name === 'end') {
    stageKart(player, 0.004, -16, 3);
    player.lap = 3;
    player.finished = true;
    player.finishTime = 71.9;
    rivals.forEach((rival, i) => {
      stageKart(rival, 0.99 - i * 0.011, i % 2 ? 40 : -42, 2);
      rival.lap = 3;
    });
    state.phase = 'finished';
    state.finishPosition = 1;
    state.position = 1;
    state.raceTime = 71.9;
    state.bestLap = 23.1;
    state.lapStart = 48.5;
    showBanner('🏆 YOU WIN!', '#ffe93d', 6);
    for (let i = 0; i < 150; i++) {
      particles.push({
        x: player.x + (rng() - 0.5) * 760, y: player.y - 60 - rng() * 320,
        vx: (rng() - 0.5) * 90, vy: rng() * 90,
        life: 2.4, maxLife: 3, size: 5 + rng() * 7,
        color: ['#ff2db4', '#00e5ff', '#ffe93d', '#5cffd1', '#9b5cff'][i % 5],
        type: 'confetti',
      });
    }
    camera.x = player.x + 430;
    camera.y = player.y - 10;
  }
  camera.zoom = Math.max(0.52, Math.min(viewW / 1180, viewH / 820));
}

// -------------------------------------------------------------------- loop

resetRace();
const shot = new URLSearchParams(location.search).get('shot');
if (shot) stageShot(shot);

let lastTimestamp = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  let dt = (now - lastTimestamp) / 1000;
  lastTimestamp = now;
  dt = Math.min(dt, 1 / 30);
  if (!state.paused && !state.frozen) updateRace(dt);
  else if (state.frozen) state.time += 0; // staged tableau stays put
  render();
}
requestAnimationFrame(frame);
