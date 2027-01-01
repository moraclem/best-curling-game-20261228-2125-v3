// Stone physics on remembered ice.
//
// Fixed 240 Hz substeps, fully deterministic: the same delivery on the
// same sheet-memory map always stops on the same centimetre, which is
// what lets the AI skips search with this exact simulator and lets the
// ghost preview tell the player the truth. Friction and curl are read
// from the sheet-memory map at the stone's position every substep, so a
// polished lane genuinely carries a stone further and straighter, and a
// scar genuinely grabs it. Sweeping lowers friction and curl right now
// AND lays polish that stays for later ends.

import { SHEET } from './sheet-memory.js';

export const BASE_FRICTION = 0.42; // m/s^2 deceleration on fresh ice
export const SUBSTEP = 1 / 240;
const REST_SPEED = 0.035; // below this a stone is at rest
const RESTITUTION = 0.92; // granite on granite, lively but not billiards

let nextStoneId = 1;

export function makeStone(team, x, y) {
  return {
    id: nextStoneId++,
    team, // 0 = player (red), 1 = rival skip (yellow)
    x, y,
    vx: 0, vy: 0,
    spin: 1, // +1 in-turn (curls left as seen from hack), -1 out-turn
    moving: false,
    removed: false,
    delivered: false,
    guardZone: false, // came to rest in the free-guard zone
  };
}

export function cloneStones(stones) {
  return stones.map((s) => ({ ...s }));
}

/**
 * Lateral curl acceleration. Real curl grows as the stone slows and the
 * running band bites; we model that shape, scaled by the ice under the
 * stone (polished lanes straighten, scars bite) and by sweeping.
 */
export function curlAcceleration(speed, spin, iceCurlFactor, sweeping) {
  const slowBite = Math.max(0.28, 1.15 - speed / 5.2);
  const sweepCalm = sweeping ? 0.8 : 1;
  return spin * 0.058 * slowBite * iceCurlFactor * sweepCalm;
}

/**
 * Advance every moving stone by one fixed substep.
 * `sweep` is null or { stoneId, strength } for the stone being swept.
 * `events` collects impacts (for scars, sound, shake) as {x,y,speed,a,b}.
 */
export function stepPhysics(stones, memory, sweep, events) {
  const dt = SUBSTEP;
  for (const s of stones) {
    if (!s.moving || s.removed) continue;
    const speed = Math.hypot(s.vx, s.vy);
    if (speed < REST_SPEED) {
      s.vx = 0; s.vy = 0; s.moving = false;
      continue;
    }
    const dirX = s.vx / speed;
    const dirY = s.vy / speed;
    const isSwept = sweep && sweep.stoneId === s.id;
    const friction = BASE_FRICTION * memory.frictionFactorAt(s.x, s.y) * (isSwept ? 1 - 0.09 * sweep.strength : 1);
    // Friction opposes travel; curl bends across it.
    let ax = -dirX * friction;
    let ay = -dirY * friction;
    const curl = curlAcceleration(speed, s.spin, memory.curlFactorAt(s.x, s.y), isSwept);
    ax += -dirY * curl;
    ay += dirX * curl;
    s.vx += ax * dt;
    s.vy += ay * dt;
    // Never let friction reverse a stone inside one substep.
    const newSpeed = Math.hypot(s.vx, s.vy);
    if (newSpeed < REST_SPEED && speed < 0.25) {
      s.vx = 0; s.vy = 0; s.moving = false;
      continue;
    }
    s.x += s.vx * dt;
    s.y += s.vy * dt;
    memory.stonePass(s.x, s.y);
    if (isSwept) memory.polishAhead(s.x, s.y, dirX, dirY, sweep.strength);
    // Side boards and back boards: a stone that leaves play is removed.
    if (Math.abs(s.y) > SHEET.halfWidth + 0.05 || s.x > SHEET.length - 0.1 || s.x < -0.2) {
      s.removed = true;
      s.moving = false;
      s.vx = 0; s.vy = 0;
      if (events) events.push({ type: 'out', x: s.x, y: s.y, speed, a: s.id, b: -1 });
    }
  }
  collide(stones, memory, events);
}

/** Equal-mass circle collisions with a whisper of tangential loss. */
function collide(stones, memory, events) {
  const diameter = SHEET.stoneRadius * 2;
  for (let i = 0; i < stones.length; i++) {
    const a = stones[i];
    if (a.removed) continue;
    for (let j = i + 1; j < stones.length; j++) {
      const b = stones[j];
      if (b.removed) continue;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const distSq = dx * dx + dy * dy;
      if (distSq >= diameter * diameter || distSq === 0) continue;
      const dist = Math.sqrt(distSq);
      const nx = dx / dist;
      const ny = dy / dist;
      // Separate the overlap so stones never interpenetrate on screen.
      const push = (diameter - dist) / 2;
      a.x -= nx * push; a.y -= ny * push;
      b.x += nx * push; b.y += ny * push;
      const relNormal = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
      if (relNormal <= 0) continue; // already parting
      const impulse = (relNormal * (1 + RESTITUTION)) / 2;
      a.vx -= impulse * nx; a.vy -= impulse * ny;
      b.vx += impulse * nx; b.vy += impulse * ny;
      a.moving = Math.hypot(a.vx, a.vy) >= REST_SPEED;
      b.moving = Math.hypot(b.vx, b.vy) >= REST_SPEED;
      // A hard hit tears the ice where the stones met: that scar stays.
      if (relNormal > 1.15) memory.scarAt((a.x + b.x) / 2, (a.y + b.y) / 2, relNormal);
      if (events) events.push({ type: 'hit', x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, speed: relNormal, a: a.id, b: b.id });
    }
  }
}

export function anyMoving(stones) {
  return stones.some((s) => s.moving && !s.removed);
}

/**
 * Run one delivery to rest on cloned state (the search/ghost workhorse).
 * delivery: { team, angle, speed, spin, sweepPlan } where sweepPlan is
 * null or { fromX, toX, strength } — sweepers work that stretch of ice,
 * which is also how a skip deliberately lays a lane for later.
 * Returns { stones, memory, path, events, restX, restY }.
 */
export function simulateShot(stones, memory, delivery) {
  const simStones = cloneStones(stones);
  const simMemory = memory.clone();
  const stone = makeStone(delivery.team, SHEET.hackX, 0);
  stone.vx = Math.cos(delivery.angle) * delivery.speed;
  stone.vy = Math.sin(delivery.angle) * delivery.speed;
  stone.spin = delivery.spin;
  stone.moving = true;
  stone.delivered = true;
  simStones.push(stone);
  const path = [{ x: stone.x, y: stone.y }];
  const events = [];
  let steps = 0;
  const maxSteps = 240 * 30;
  while (anyMoving(simStones) && steps < maxSteps) {
    let sweep = null;
    const plan = delivery.sweepPlan;
    if (plan && stone.moving && stone.x >= plan.fromX && stone.x <= plan.toX) {
      sweep = { stoneId: stone.id, strength: plan.strength ?? 1 };
    }
    stepPhysics(simStones, simMemory, sweep, events);
    steps++;
    if (steps % 24 === 0 && stone.moving) path.push({ x: stone.x, y: stone.y });
  }
  path.push({ x: stone.x, y: stone.y });
  return { stones: simStones, memory: simMemory, stone, path, events, seconds: steps * SUBSTEP };
}

/** Speed that stops a draw on the button on fresh ice, for weight labels. */
export function drawSpeedTo(targetX, memory, y = 0) {
  // Integrate the friction the stone would meet along the centre line.
  let work = 0;
  for (let x = SHEET.hackX; x < targetX; x += 0.25) {
    work += BASE_FRICTION * memory.frictionFactorAt(x, y) * 0.25;
  }
  return Math.sqrt(2 * work);
}

/** Named weights a skip calls, as speeds on this sheet. */
export function weightName(speed, memory) {
  const draw = drawSpeedTo(SHEET.buttonX, memory);
  const ratio = speed / draw;
  if (ratio < 0.82) return 'guard weight';
  if (ratio < 0.93) return 'front-house weight';
  if (ratio < 1.04) return 'draw weight';
  if (ratio < 1.14) return 'back-house weight';
  if (ratio < 1.3) return 'hack weight';
  if (ratio < 1.55) return 'normal takeout';
  return 'peel weight';
}
