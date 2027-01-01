// The five rival skips, and the search they think with.
//
// Every skip plans by simulating candidate deliveries through the real
// physics on the real sheet-memory map — same friction, same curl, same
// polished lanes and scars the player sees. They differ in what they
// value: one hunts takeouts, one deliberately sweeps a glass lane into
// the ice ends before she needs it, one peels stones just to tear scars
// across your lane, and the last one reads the map better than you do
// and rides your polished ice home. Execution error shrinks up the
// ladder, so the top skip is beaten by strategy, not by her mistakes.

import { SHEET } from './sheet-memory.js';
import { simulateShot, drawSpeedTo } from './physics.js';
import { scoreEnd, inHouse, inFreeGuardZone, distanceToButton, stonesLeftInEnd } from './rules.js';

export const SKIPS = [
  {
    name: 'Pippa Moss', title: 'Club-night rookie', colour: '#f2c230',
    blurb: 'Draws at everything. Beat her to learn the sheet.',
    skill: 0.55, aggression: 0.25, caution: 0.3, laneLove: 0.2, scarLove: 0,
  },
  {
    name: 'Dario Venn', title: 'Takeout hunter', colour: '#f2c230',
    blurb: 'If your stone can be hit, it will be hit.',
    skill: 0.72, aggression: 1.0, caution: 0.15, laneLove: 0.1, scarLove: 0.35,
  },
  {
    name: 'Sana Iqbal', title: 'Lane builder', colour: '#f2c230',
    blurb: 'Sweeps hard from the hack, laying a glass lane for hammer.',
    skill: 0.82, aggression: 0.45, caution: 0.55, laneLove: 1.4, scarLove: 0.1,
  },
  {
    name: 'Kurt Halden', title: 'Scar vandal', colour: '#f2c230',
    blurb: 'Peels at full weight to scar the lane you polished.',
    skill: 0.88, aggression: 0.9, caution: 0.35, laneLove: 0.3, scarLove: 1.3,
  },
  {
    name: 'Elif Sarac', title: 'Ice reader', colour: '#f2c230',
    blurb: 'Reads the ice like a ledger. Your lane is her lane.',
    skill: 0.97, aggression: 0.65, caution: 0.7, laneLove: 1.0, scarLove: 0.5,
  },
];

/**
 * How good a resting position is for `team`. Counting stones dominate;
 * then shot rock, buried stones, guards over counting stones, and the
 * state of the ice itself — a polished lane into the house is an asset
 * that survives the end, which is the whole point of sheet memory.
 */
export function evaluatePosition(stones, memory, team, context = {}) {
  const opp = team === 0 ? 1 : 0;
  const scored = scoreEnd(stones);
  let value = 0;
  if (scored.team === team) value += 100 + scored.points * 55;
  else if (scored.team === opp) value -= 100 + scored.points * 55;

  for (const s of stones) {
    if (s.removed) continue;
    const d = distanceToButton(s);
    const sign = s.team === team ? 1 : -1;
    if (inHouse(s)) {
      value += sign * Math.max(0, 26 - d * 11);
      // A stone sitting on polished ice is harder to move and easier to
      // draw behind: the lane itself is worth points.
      value += sign * Math.max(0, memory.valueAt(s.x, s.y)) * 6;
    } else if (inFreeGuardZone(s)) {
      // A guard is worth most when it covers a counting stone.
      const covers = stones.some((t) => t.team === s.team && inHouse(t)
        && Math.abs(t.y - s.y) < 0.45 && t.x > s.x);
      value += sign * (covers ? 17 : 6);
    }
  }

  // The lane into the house, whoever polished it, helps the team that
  // still has stones to throw — most of all the hammer team.
  const lane = memory.laneReadout(SHEET.buttonX - 7, 0);
  const laneWeight = (context.laneLove ?? 0.4) * (context.hasHammer ? 14 : 7);
  value += lane.polish * laneWeight;
  const coverage = memory.coverage();
  value += coverage.scarred * (context.scarLove ?? 0) * 60;

  // Late in the end, leaving the opponent shot rock is worse.
  if (context.stonesLeft !== undefined && context.stonesLeft <= 1 && scored.team === opp) {
    value -= 35;
  }
  return value;
}

/** Estimated sideways bend by the time a stone reaches x, for aiming. */
function bendEstimate(speed, memory, toX) {
  const draw = drawSpeedTo(SHEET.buttonX, memory);
  const base = 0.98 * Math.min(1, (toX - SHEET.hackX) / (SHEET.buttonX - SHEET.hackX));
  return base * Math.pow(draw / Math.max(speed, 0.5), 2.2);
}

function deliveryTo(targetX, targetY, speed, spin, memory, sweepPlan = null) {
  const bend = bendEstimate(speed, memory, targetX);
  const aimY = targetY - spin * bend;
  const angle = Math.atan2(aimY, SHEET.hogX - SHEET.hackX);
  return { angle, speed, spin, sweepPlan };
}

/** Candidate deliveries a skip considers, labelled by the call she'd make. */
export function candidateShots(match, stones, memory, team, skip) {
  const opp = team === 0 ? 1 : 0;
  const draw = drawSpeedTo(SHEET.buttonX, memory);
  const thrown = match.stonesThrown[0] + match.stonesThrown[1];
  const candidates = [];
  const add = (call, label, delivery) => candidates.push({ call, label, ...delivery });

  // Draws: button, front, back and both sides of the house, both turns.
  const drawTargets = [
    [SHEET.buttonX, 0], [SHEET.buttonX - 0.8, 0.25], [SHEET.buttonX + 0.7, -0.2],
    [SHEET.buttonX - 0.3, 0.75], [SHEET.buttonX - 0.3, -0.75], [SHEET.buttonX + 1.1, 0.45],
  ];
  for (const [tx, ty] of drawTargets) {
    for (const spin of [1, -1]) {
      add('draw', `draw to ${ty === 0 ? 'button' : 'house'}`, deliveryTo(tx, ty, draw * 0.995, spin, memory));
    }
  }
  // The lane-builder's signature: a draw swept hard from early on, which
  // lays polish the whole way in. Slightly soft weight, because the
  // sweeping itself carries the stone.
  add('draw', 'sweep a lane in', deliveryTo(SHEET.buttonX, 0, draw * 0.94, 1, memory,
    { fromX: 5, toX: 30, strength: 1 }));
  add('draw', 'sweep a lane in', deliveryTo(SHEET.buttonX, 0, draw * 0.94, -1, memory,
    { fromX: 5, toX: 30, strength: 1 }));

  // Guards: centre and corner, protecting whatever is counting.
  const shot = stones.filter((s) => s.team === team && inHouse(s))
    .sort((a, b) => distanceToButton(a) - distanceToButton(b))[0];
  const guardY = shot ? shot.y : 0;
  for (const gy of [guardY, 0.85, -0.85]) {
    add('guard', 'guard', deliveryTo(SHEET.hogX + 1.6, gy, draw * 0.86, gy >= 0 ? -1 : 1, memory));
  }

  // Takeouts and freezes on every opposing stone that matters. Before
  // the sixth stone, a free-guard-zone guard is off limits (the rule
  // would hand it back), so only house stones are targets then.
  const targets = stones.filter((s) => s.team === opp && !s.removed
    && (inHouse(s) || (thrown >= 5 && inFreeGuardZone(s))));
  for (const t of targets.slice(0, 5)) {
    for (const ratio of [1.22, 1.42]) {
      for (const offset of [-0.16, 0, 0.16]) {
        add('takeout', ratio > 1.3 ? 'peel' : 'takeout',
          deliveryTo(t.x, t.y + offset, draw * ratio, t.y >= 0 ? -1 : 1, memory));
      }
    }
    add('freeze', 'freeze', deliveryTo(t.x - 0.3, t.y, draw * 0.99, t.y >= 0 ? -1 : 1, memory));
    // Hit and roll behind cover.
    add('takeout', 'hit and roll', deliveryTo(t.x, t.y + (t.y >= 0 ? 0.16 : -0.16), draw * 1.12, t.y >= 0 ? -1 : 1, memory));
  }
  return candidates;
}

/**
 * Pick a delivery: simulate every candidate on the real ice, value the
 * resting position through this skip's personality, then add execution
 * error scaled by (1 - skill). `rng` is injectable for headless tests.
 */
export function chooseShot(match, stones, memory, team, skip, rng = Math.random) {
  const context = {
    laneLove: skip.laneLove,
    scarLove: skip.scarLove,
    hasHammer: match.hammer === team,
    stonesLeft: stonesLeftInEnd(match, team),
  };
  let best = null;
  for (const cand of candidateShots(match, stones, memory, team, skip)) {
    const sim = simulateShot(stones, memory, { team, ...cand });
    let value = evaluatePosition(sim.stones, sim.memory, team, context);
    // Personality tilts: aggression rewards removing stones, caution
    // punishes a delivered stone lost out the back.
    const oppGone = stones.filter((s) => s.team !== team && !s.removed).length
      - sim.stones.filter((s) => s.team !== team && !s.removed).length;
    value += oppGone * skip.aggression * 14;
    if (sim.stone.removed) value -= 10 + skip.caution * 16;
    if (cand.sweepPlan) value += skip.laneLove * 9; // laying lane is the plan
    if (!best || value > best.value) best = { ...cand, value };
  }
  // Execution error: angle and weight wobble, shrinking up the ladder.
  const wobble = 1 - skip.skill;
  const angle = best.angle + (rng() * 2 - 1) * 0.011 * wobble * 2.2;
  const speed = best.speed * (1 + (rng() * 2 - 1) * 0.028 * wobble * 2.2);
  return {
    angle, speed, spin: best.spin, sweepPlan: best.sweepPlan,
    call: best.call, label: best.label, expectedValue: best.value,
  };
}
