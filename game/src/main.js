// POLISH THE LANE — game orchestration.
//
// Eight ends against one of five skips. The sheet-memory map is created
// once per match and never reset: lanes you polish in end 1 are still
// fast in end 8, scars torn by takeouts still grab, and both you and
// the rival skip plan on the same remembered ice. This file owns the
// turn flow (aim, deliver, sweep, resolve, close the end); physics,
// rules, AI search and drawing live in their own modules.

import { SheetMemory, SHEET } from './sheet-memory.js';
import { stepPhysics, simulateShot, drawSpeedTo, weightName, makeStone, anyMoving, SUBSTEP } from './physics.js';
import { createMatch, startEnd, endComplete, closeEnd, applyFreeGuardRule, applyHogLineRule, judgeCalledShot } from './rules.js';
import { SKIPS, chooseShot } from './skips.js';
import { VIEW, drawSheet, drawStone, drawBrushTrail, drawSweepers, drawGhostPath, drawAimBroom } from './render-sheet.js';
import { drawScoreboard, drawMemoryPanel, drawCallPanel, drawMessagePanel, drawLadder, drawMemoryMap } from './render-hud.js';
import { createInput } from './input.js';
import { unlockSound, stoneClick, brushSwish, scoreChime } from './sound.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const CALLS = ['draw', 'guard', 'takeout', 'freeze'];

const game = {
  screen: 'ladder', // ladder | play | memory
  phase: 'aim', // aim | ai-think | sliding | end-break
  ladderIndex: 0,
  skip: SKIPS[0],
  match: createMatch(SKIPS[0].name),
  stones: [],
  memory: new SheetMemory(),
  aimY: -0.7,
  weightRatio: 1.0,
  spin: 1,
  call: 'draw',
  calledStreak: 0,
  message: 'Pick your skip',
  ghostPath: null,
  ghostDirty: true,
  brushTrail: [],
  activeStone: null,
  aiSweepPlan: null,
  autoSweep: false,
  beforeShot: [],
  deliveredId: -1,
  deliveredCall: 'draw',
  fast: false,
  paused: false,
  shake: 0,
  particles: [],
  lastSwish: 0,
  accumulator: 0,
};

function drawSpeed() {
  return drawSpeedTo(SHEET.buttonX, game.memory);
}

function playerDelivery() {
  return {
    team: 0,
    angle: Math.atan2(game.aimY, SHEET.hogX - SHEET.hackX),
    speed: game.weightRatio * drawSpeed(),
    spin: game.spin,
  };
}

function refreshGhost() {
  if (!game.ghostDirty || game.phase !== 'aim') return;
  const sim = simulateShot(game.stones, game.memory, playerDelivery());
  game.ghostPath = sim.path;
  game.ghostDirty = false;
}

function startMatch(skipIndex) {
  game.skip = SKIPS[skipIndex];
  game.match = createMatch(game.skip.name);
  game.memory = new SheetMemory(); // fresh ice for a fresh match
  game.calledStreak = 0;
  game.screen = 'play';
  beginEnd();
}

function beginEnd() {
  game.stones = [];
  game.brushTrail = [];
  game.activeStone = null;
  startEnd(game.match);
  game.message = game.match.message + (game.match.hammer === 0 ? ' — your hammer' : ` — ${game.skip.name} has hammer`);
  nextTurn();
}

function nextTurn() {
  game.ghostDirty = true;
  if (game.match.turn === 0) {
    game.phase = 'aim';
    game.message = game.match.stonesThrown[0] === 7 && game.match.hammer === 0
      ? 'HAMMER STONE — make it count'
      : 'Your stone — aim, call it, deliver';
  } else {
    game.phase = 'ai-think';
    game.message = `${game.skip.name} is reading the ice…`;
    setTimeout(aiDeliver, 750);
  }
}

function launch(delivery, call, sweepPlan) {
  game.beforeShot = game.stones.map((s) => ({ ...s }));
  const stone = makeStone(delivery.team, SHEET.hackX, 0);
  stone.vx = Math.cos(delivery.angle) * delivery.speed;
  stone.vy = Math.sin(delivery.angle) * delivery.speed;
  stone.spin = delivery.spin;
  stone.moving = true;
  stone.delivered = true;
  game.stones.push(stone);
  game.activeStone = stone;
  game.deliveredId = stone.id;
  game.deliveredCall = call;
  game.aiSweepPlan = sweepPlan || null;
  game.brushTrail = [];
  game.match.stonesThrown[delivery.team]++;
  game.phase = 'sliding';
  game.ghostPath = null;
}

function playerDeliver() {
  if (game.screen !== 'play' || game.phase !== 'aim') return;
  unlockSound();
  game.message = `Called ${game.call} — sweep to polish your lane!`;
  launch(playerDelivery(), game.call, null);
}

function aiDeliver() {
  if (game.screen !== 'play' || game.phase !== 'ai-think' || game.paused) {
    if (game.phase === 'ai-think') setTimeout(aiDeliver, 400);
    return;
  }
  const shot = chooseShot(game.match, game.stones, game.memory, 1, game.skip);
  game.message = `${game.skip.name} calls ${shot.call} — ${shot.label}`;
  launch({ team: 1, angle: shot.angle, speed: shot.speed, spin: shot.spin }, shot.call, shot.sweepPlan);
}

function resolveShot() {
  const thrownNumber = game.match.stonesThrown[0] + game.match.stonesThrown[1];
  const fgz = applyFreeGuardRule(game.stones, game.beforeShot, game.deliveredId, thrownNumber);
  const hog = fgz ? '' : applyHogLineRule(game.stones, game.deliveredId);
  const delivered = game.stones.find((s) => s.id === game.deliveredId);
  if (delivered && delivered.team === 0 && !fgz && !hog) {
    if (judgeCalledShot(game.deliveredCall, game.beforeShot, game.stones, game.deliveredId)) {
      game.calledStreak++;
      game.message = `Called it! ${game.deliveredCall} made — streak ×${game.calledStreak}`;
    } else {
      game.calledStreak = 0;
    }
  }
  if (fgz || hog) game.message = fgz || hog;
  game.activeStone = null;
  game.aiSweepPlan = null;
  game.autoSweep = false;

  if (endComplete(game.match)) {
    const { result, line } = closeEnd(game.match, game.stones);
    game.message = line;
    scoreChime(result.team === 0);
    game.memory.dressBetweenEnds();
    game.phase = 'end-break';
    game.screen = 'memory';
    if (game.match.finished) {
      game.message = game.match.winner === 0
        ? `YOU WIN ${game.match.score[0]}–${game.match.score[1]} — the lane you built held`
        : `${game.skip.name} wins ${game.match.score[1]}–${game.match.score[0]} — read the ice, run it back`;
    }
    return;
  }
  game.match.turn = game.match.turn === 0 ? 1 : 0;
  nextTurn();
}

function advanceFromMemory() {
  if (game.match.finished) {
    game.screen = 'ladder';
    game.message = 'Pick your skip';
    return;
  }
  game.screen = 'play';
  beginEnd();
}

/** One fixed-step slice of sliding, with sweeping and impact feedback. */
function stepSliding(realSeconds) {
  const timeScale = game.fast ? 3.6 : 1.7;
  game.accumulator += realSeconds * timeScale;
  let guard = 0;
  while (game.accumulator >= SUBSTEP && guard++ < 2400) {
    game.accumulator -= SUBSTEP;
    let sweep = null;
    const stone = game.activeStone;
    if (stone && stone.moving) {
      if (stone.team === 0 && (input.sweepHeld || game.autoSweep)) {
        sweep = { stoneId: stone.id, strength: 1 };
      } else if (stone.team === 1 && game.aiSweepPlan
        && stone.x >= game.aiSweepPlan.fromX && stone.x <= game.aiSweepPlan.toX) {
        sweep = { stoneId: stone.id, strength: game.aiSweepPlan.strength ?? 1 };
      } else if (stone.team === 1 && game.autoSweep) {
        sweep = { stoneId: stone.id, strength: 1 };
      }
    }
    const events = [];
    stepPhysics(game.stones, game.memory, sweep, events);
    for (const event of events) {
      if (event.type === 'hit') {
        stoneClick(event.speed);
        game.shake = Math.min(7, event.speed * 2.2);
        for (let i = 0; i < 10; i++) {
          game.particles.push({
            x: event.x, y: event.y,
            vx: (Math.random() - 0.5) * 1.6, vy: (Math.random() - 0.5) * 1.6,
            life: 0.5,
          });
        }
      }
    }
    if (sweep && stone) {
      const last = game.brushTrail[game.brushTrail.length - 1];
      if (!last || Math.hypot(stone.x - last.x, stone.y - last.y) > 0.22) {
        game.brushTrail.push({ x: stone.x + 0.55, y: stone.y });
        if (game.brushTrail.length > 90) game.brushTrail.shift();
      }
      const now = performance.now();
      if (now - game.lastSwish > 240) {
        brushSwish();
        game.lastSwish = now;
      }
    }
    if (!anyMoving(game.stones)) break;
  }
  if (game.phase === 'sliding' && !anyMoving(game.stones)) resolveShot();
}

const input = createInput(canvas, {
  aim(sheetY) {
    if (game.screen === 'play' && game.phase === 'aim') {
      game.aimY = Math.max(-2.1, Math.min(2.1, sheetY));
      game.ghostDirty = true;
    }
  },
  weight(delta) {
    if (game.phase === 'aim') {
      game.weightRatio = Math.max(0.7, Math.min(1.65, game.weightRatio + delta));
      game.ghostDirty = true;
    }
  },
  turn(direction) {
    if (game.screen === 'ladder') {
      game.ladderIndex = (game.ladderIndex + direction + SKIPS.length) % SKIPS.length;
    } else if (game.phase === 'aim') {
      game.spin = direction > 0 ? -1 : 1;
      game.ghostDirty = true;
    }
  },
  call(index) {
    game.call = CALLS[index];
  },
  confirm() {
    unlockSound();
    if (game.screen === 'ladder') startMatch(game.ladderIndex);
    else if (game.screen === 'memory') advanceFromMemory();
    else playerDeliver();
  },
  press(px, py) {
    unlockSound();
    if (game.screen === 'ladder') {
      const index = Math.floor((px - 44) / 244);
      if (index >= 0 && index < SKIPS.length && py > 196 && py < 576) {
        game.ladderIndex = index;
        startMatch(index);
      }
    } else if (game.screen === 'memory') {
      advanceFromMemory();
    } else if (game.phase === 'aim' && py < 470) {
      playerDeliver();
    }
  },
  sweepKey() {},
  fastForward() { game.fast = !game.fast; },
  pause() { game.paused = !game.paused; },
  restart() {
    game.screen = 'ladder';
    game.phase = 'aim';
    game.message = 'Pick your skip';
  },
  toggleMemory() {
    if (game.screen === 'play') game.screen = 'memory';
    else if (game.screen === 'memory' && game.phase !== 'end-break') game.screen = 'play';
  },
});

function viewState() {
  return {
    match: game.match,
    skip: game.skip,
    skips: SKIPS,
    ladderIndex: game.ladderIndex,
    stones: game.stones,
    memory: game.memory,
    phase: game.phase,
    call: game.call,
    spin: game.spin,
    weightRatio: game.weightRatio,
    weightLabel: weightName(game.weightRatio * drawSpeed(), game.memory),
    message: game.message,
    calledStreak: game.calledStreak,
    focusStone: game.activeStone && game.activeStone.moving
      ? game.activeStone
      : game.phase === 'aim'
        ? { x: SHEET.hogX, y: game.aimY }
        : game.stones.filter((s) => !s.removed).slice(-1)[0] || null,
  };
}

function draw(timeMs) {
  ctx.save();
  if (game.shake > 0.2) {
    ctx.translate((Math.random() - 0.5) * game.shake, (Math.random() - 0.5) * game.shake);
    game.shake *= 0.86;
  }
  if (game.screen === 'ladder') {
    drawLadder(ctx, viewState());
    ctx.restore();
    return;
  }
  drawSheet(ctx, game.memory, timeMs);
  if (game.phase === 'aim') {
    refreshGhost();
    drawGhostPath(ctx, game.ghostPath);
    drawAimBroom(ctx, game.aimY, game.spin);
    // The stone in hand, waiting in the hack.
    drawStone(ctx, { team: 0, x: SHEET.hackX, y: 0, spin: game.spin }, { ghost: true });
  }
  drawBrushTrail(ctx, game.brushTrail);
  const ordered = [...game.stones].filter((s) => !s.removed).sort((a, b) => a.y - b.y);
  for (const stone of ordered) {
    drawStone(ctx, stone, {
      highlight: game.activeStone && stone.id === game.activeStone.id ? timeMs / 160 : 0,
      handleAngle: stone.moving ? timeMs / 300 * stone.spin : 0,
    });
  }
  const sweepingNow = game.activeStone && game.activeStone.moving
    && (input.sweepHeld || game.autoSweep || (game.aiSweepPlan
      && game.activeStone.x >= game.aiSweepPlan.fromX && game.activeStone.x <= game.aiSweepPlan.toX));
  if (sweepingNow) drawSweepers(ctx, game.activeStone, game.activeStone.team, timeMs, 1);
  // Ice chips from impacts.
  ctx.fillStyle = 'rgba(240, 248, 255, 0.9)';
  for (const p of game.particles) {
    const px = VIEW.sheetX + p.x * VIEW.scaleX;
    const py = VIEW.centreY + p.y * VIEW.scaleY;
    ctx.fillRect(px, py, 3, 3);
  }
  const view = viewState();
  if (game.screen !== 'memory') {
    drawScoreboard(ctx, view);
    drawMemoryPanel(ctx, view);
    drawCallPanel(ctx, view);
    drawMessagePanel(ctx, view);
  }
  if (game.paused) {
    ctx.fillStyle = 'rgba(8,16,28,0.55)';
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    ctx.fillStyle = '#eaf2f9';
    ctx.font = '900 44px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('PAUSED — P to resume', VIEW.width / 2, VIEW.height / 2);
  }
  if (game.screen === 'memory') drawMemoryMap(ctx, view);
  ctx.restore();
}

let lastFrame = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - lastFrame) / 1000);
  lastFrame = now;
  if (!game.paused && game.screen === 'play' && game.phase === 'sliding') stepSliding(dt);
  for (const p of game.particles) {
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.life -= dt;
  }
  game.particles = game.particles.filter((p) => p.life > 0);
  draw(now);
  requestAnimationFrame(frame);
}

// ---------------------------------------------------------------- scenes
// Deterministic staged states for screenshots (?scene=cover|aim|ladder|
// memory). Each is a real game state rendered by the same code; the
// cover is a hammer stone mid-slide, sweeping down a polished lane.

function buildLaneMemory(passes = 5) {
  let memory = new SheetMemory();
  const speed = drawSpeedTo(SHEET.buttonX, memory);
  for (let i = 0; i < passes; i++) {
    const spin = i === passes - 1 ? -1 : 1; // one in-turn lane, curving in
    const sim = simulateShot([], memory, {
      team: i % 2,
      angle: Math.atan2(-0.7 * spin, SHEET.hogX - SHEET.hackX),
      speed: speed * 0.9,
      spin,
      sweepPlan: { fromX: 4, toX: 31.5, strength: 1 },
    });
    memory = sim.memory;
  }
  memory.scarAt(SHEET.buttonX - 1.4, -1.15, 2.6);
  memory.scarAt(SHEET.hogX + 2.2, 1.25, 2.2);
  return memory;
}

function placeStone(team, x, y) {
  const stone = makeStone(team, x, y);
  stone.delivered = true;
  game.stones.push(stone);
  return stone;
}

function stageScene(name) {
  if (name === 'ladder') {
    game.screen = 'ladder';
    game.ladderIndex = 2;
    return;
  }
  game.skip = SKIPS[4];
  game.memory = buildLaneMemory(name === 'memory' ? 7 : 5);
  game.match = createMatch(game.skip.name);
  game.screen = 'play';
  if (name === 'cover') {
    game.match.end = 7;
    game.match.score = [4, 4];
    game.match.hammer = 0;
    game.match.endScores = [
      { end: 1, team: 1, points: 1 }, { end: 2, team: 0, points: 2 },
      { end: 3, team: 1, points: 1 }, { end: 4, team: 0, points: 1 },
      { end: 5, team: 1, points: 2 }, { end: 6, team: 0, points: 1 },
    ];
    game.match.stonesThrown = [8, 8];
    game.match.turn = 0;
    placeStone(1, SHEET.buttonX + 0.18, 0.12); // rival shot rock
    placeStone(0, SHEET.buttonX - 0.62, -0.58);
    placeStone(1, SHEET.buttonX + 0.78, 0.82);
    placeStone(0, SHEET.buttonX + 1.25, -0.42);
    placeStone(1, SHEET.hogX + 1.35, -0.95); // guard
    placeStone(0, SHEET.hogX + 2.1, 1.05);
    const hammer = placeStone(0, 27.7, 0.34);
    hammer.vx = 1.85;
    hammer.vy = -0.05;
    hammer.spin = 1;
    hammer.moving = true;
    game.activeStone = hammer;
    game.deliveredId = hammer.id;
    game.phase = 'sliding';
    game.autoSweep = true;
    game.call = 'draw';
    game.message = 'HAMMER STONE — ride the glass lane home';
    game.calledStreak = 2;
    for (let x = 18.5; x <= 28.2; x += 0.45) {
      game.brushTrail.push({ x, y: 0.62 - (x - 19) * 0.028 });
    }
  } else if (name === 'aim') {
    game.match.end = 3;
    game.match.score = [2, 1];
    game.match.hammer = 1;
    game.match.endScores = [{ end: 1, team: 0, points: 2 }, { end: 2, team: 1, points: 1 }];
    game.match.stonesThrown = [5, 5];
    game.match.turn = 0;
    placeStone(1, SHEET.buttonX + 0.1, -0.15);
    placeStone(0, SHEET.buttonX - 0.7, 0.55);
    placeStone(1, SHEET.hogX + 1.5, -1.05);
    placeStone(0, SHEET.buttonX + 0.9, 0.7);
    game.phase = 'aim';
    game.call = 'takeout';
    game.weightRatio = 1.32;
    game.spin = -1;
    game.aimY = 0.34;
    game.message = 'Peel her shot rock, scar her lane';
    game.ghostDirty = true;
  } else if (name === 'memory') {
    game.match.end = 7;
    game.match.score = [4, 4];
    game.match.hammer = 0;
    game.match.endScores = [
      { end: 1, team: 1, points: 1 }, { end: 2, team: 0, points: 2 },
      { end: 3, team: 1, points: 1 }, { end: 4, team: 0, points: 1 },
      { end: 5, team: 1, points: 2 }, { end: 6, team: 0, points: 1 },
    ];
    placeStone(0, SHEET.buttonX - 0.3, 0.2);
    placeStone(1, SHEET.buttonX + 0.6, -0.5);
    placeStone(0, SHEET.hogX + 1.8, 0.6);
    game.screen = 'memory';
    game.phase = 'end-break';
    game.message = 'End 6: you score 1 — tied 4–4, your hammer, your lane is glass';
  }
}

const scene = new URLSearchParams(window.location.search).get('scene');
if (scene) stageScene(scene);
draw(performance.now()); // first frame synchronously, then animate
requestAnimationFrame(frame);
