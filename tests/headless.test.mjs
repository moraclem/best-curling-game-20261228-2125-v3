// Headless logic tests: sheet-memory delta, draw/takeout viability,
// free-guard rule, and a full AI-vs-AI 8-end match on remembered ice.
import { SheetMemory, SHEET } from '../game/src/sheet-memory.js';
import { simulateShot, drawSpeedTo, makeStone } from '../game/src/physics.js';
import { createMatch, startEnd, endComplete, closeEnd, scoreEnd, applyFreeGuardRule, judgeCalledShot } from '../game/src/rules.js';
import { SKIPS, chooseShot } from '../game/src/skips.js';

let failures = 0;
function check(name, ok, detail = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`);
  if (!ok) failures++;
}
// Deterministic rng for repeatable matches.
function seeded(seed) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

// 1. Sheet-memory delta: identical delivery, plain ice vs polished lane.
{
  const plain = new SheetMemory();
  const speed = drawSpeedTo(SHEET.buttonX, plain);
  const shot = { team: 0, angle: Math.atan2(-0.7, SHEET.hogX - SHEET.hackX), speed, spin: 1 };
  const a = simulateShot([], plain, shot);
  // Build a lane the way a player does: three hard-swept draws down it.
  let polished = new SheetMemory();
  for (let i = 0; i < 3; i++) {
    polished = simulateShot([], polished, { ...shot, speed: speed * 0.9, sweepPlan: { fromX: 4, toX: 31, strength: 1 } }).memory;
  }
  const b = simulateShot([], polished, shot);
  const carryCm = Math.round((b.stone.x - a.stone.x) * 100);
  // Curl compared where both stones cross the button line, so the extra
  // carry does not mask the straighter line.
  const yAtButton = (sim) => {
    const p = sim.path.find((pt) => pt.x >= SHEET.buttonX) || sim.path[sim.path.length - 1];
    return p.y;
  };
  const curlCm = Math.round((yAtButton(a) - yAtButton(b)) * 100);
  console.log(`plain rest (${a.stone.x.toFixed(2)}, ${a.stone.y.toFixed(2)}) polished rest (${b.stone.x.toFixed(2)}, ${b.stone.y.toFixed(2)})`);
  check('draw reaches house on plain ice', Math.abs(a.stone.x - SHEET.buttonX) < 1.6 && Math.abs(a.stone.y) < 1.2);
  check('polished lane carries further', carryCm >= 25, `+${carryCm} cm carry`);
  check('polished lane curls less', curlCm >= 8, `${curlCm} cm less curl`);
  // Scar does the opposite.
  const scarred = new SheetMemory();
  for (let x = 20; x < 36; x += 0.3) scarred.scarAt(x, 0, 3);
  const c = simulateShot([], scarred, shot);
  check('scarred ice stops stone shorter', c.stone.x < a.stone.x - 0.15,
    `${Math.round((a.stone.x - c.stone.x) * 100)} cm shorter`);
  // Sweeping lays polish that persists.
  const swept = simulateShot([], new SheetMemory(), { ...shot, speed: speed * 0.9, sweepPlan: { fromX: 4, toX: 31, strength: 1 } });
  const lane = swept.memory.laneReadout(SHEET.buttonX - 7, 0);
  check('one swept draw lays a readable lane', lane.polish > 0.05, `polish ${lane.polish.toFixed(2)}, readout +${lane.carryCm} cm / ${lane.curlCm} cm curl`);
}

// 2. Takeout viability: peel removes a house stone and scars the ice.
{
  const memory = new SheetMemory();
  const target = makeStone(1, SHEET.buttonX, 0);
  const draw = drawSpeedTo(SHEET.buttonX, memory);
  const sim = simulateShot([target], memory, {
    team: 0, angle: Math.atan2(0.2, SHEET.hogX - SHEET.hackX), speed: draw * 1.4, spin: -1,
  });
  const targetAfter = sim.stones.find((s) => s.id === target.id);
  check('takeout removes the house stone', targetAfter.removed || Math.hypot(targetAfter.x - SHEET.buttonX, targetAfter.y) > 1.9,
    `target at (${targetAfter.x.toFixed(2)}, ${targetAfter.y.toFixed(2)}) removed=${targetAfter.removed}`);
  check('hard hit scars the ice', sim.memory.scarsCut >= 1 && sim.memory.valueAt(SHEET.buttonX, 0) < -0.1,
    `scar value ${sim.memory.valueAt(SHEET.buttonX, 0).toFixed(2)}`);
}

// 3. Free-guard rule bites before the sixth stone.
{
  const guard = makeStone(1, SHEET.hogX + 1.5, 0);
  const before = [{ ...guard }];
  const delivered = makeStone(0, SHEET.hogX + 2.2, 0.1);
  guard.removed = true; guard.x = 37;
  const msg = applyFreeGuardRule([guard, delivered], before, delivered.id, 3);
  check('free-guard rule restores guard, removes delivered', msg !== '' && !guard.removed && delivered.removed, msg);
}

// 4. Scoring + hammer + extra end.
{
  const match = createMatch('Test');
  const stones = [makeStone(0, SHEET.buttonX + 0.2, 0), makeStone(0, SHEET.buttonX - 0.5, 0.3), makeStone(1, SHEET.buttonX + 1.0, 0)];
  const scored = scoreEnd(stones);
  check('closest team counts two', scored.team === 0 && scored.points === 2);
  check('called draw judged', judgeCalledShot('draw', [], stones, stones[0].id) === true);
}

// 5. Full AI-vs-AI match: 8 ends, 16 stones each, sheet memory persists.
{
  const rng = seeded(20270101);
  const memory = new SheetMemory();
  const match = createMatch(SKIPS[4].name);
  const t0 = Date.now();
  let guard = 0;
  while (!match.finished && guard++ < 12) {
    startEnd(match);
    let stones = [];
    while (!endComplete(match)) {
      const team = match.turn;
      const skip = team === 0 ? SKIPS[2] : SKIPS[4];
      const shot = chooseShot(match, stones, memory, team, skip, rng);
      const before = stones.map((s) => ({ ...s }));
      const sim = simulateShot(stones, memory, { team, ...shot });
      stones = sim.stones;
      memory.cells.set(sim.memory.cells);
      memory.sweepsLaid = sim.memory.sweepsLaid;
      memory.scarsCut = sim.memory.scarsCut;
      const thrown = match.stonesThrown[0] + match.stonesThrown[1] + 1;
      applyFreeGuardRule(stones, before, sim.stone.id, thrown);
      match.stonesThrown[team]++;
      match.turn = team === 0 ? 1 : 0;
    }
    const { line } = closeEnd(match, stones);
    console.log(`  end done: ${line} | score ${match.score[0]}-${match.score[1]} hammer=${match.hammer}`);
    memory.dressBetweenEnds();
  }
  const cov = memory.coverage();
  console.log(`match finished=${match.finished} winner=${match.winner} score=${match.score} ends=${match.endScores.length} time=${Date.now() - t0}ms`);
  console.log(`sheet memory after match: polished ${(cov.polished * 100).toFixed(1)}% scarred ${(cov.scarred * 100).toFixed(1)}% sweeps=${memory.sweepsLaid} scars=${memory.scarsCut}`);
  check('AI-vs-AI 8-end match completes', match.finished && match.endScores.length >= 8);
  check('sheet memory accumulated over the match', cov.polished > 0.02, `${(cov.polished * 100).toFixed(1)}% polished`);
}

console.log(failures === 0 ? 'ALL TESTS PASS' : `${failures} FAILURES`);
process.exit(failures === 0 ? 0 : 1);
