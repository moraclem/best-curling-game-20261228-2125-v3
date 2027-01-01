// Match rules: 8 ends, 16 stones an end, hammer, free-guard zone.
//
// Regulation shape, kept readable: eight stones per team per end thrown
// alternately, the team without hammer throws first, only the closest
// team's stones inside the house count, scoring loses you the hammer,
// a blank end keeps it, and a tied match goes to an extra end. The
// five-rock free-guard rule protects early guards: knock one out before
// the sixth stone of the end and your own stone is removed instead and
// the guard is put back — so early takeouts are a real decision.

import { SHEET } from './sheet-memory.js';

export const ENDS_IN_MATCH = 8;
export const STONES_PER_TEAM = 8;

export function createMatch(rivalName) {
  return {
    rivalName,
    end: 1,
    extraEnd: false,
    score: [0, 0], // [player, rival]
    endScores: [], // { end, team, points } per finished end, -1 = blank
    hammer: 1, // rival holds hammer in end 1; earn it by scoring
    stonesThrown: [0, 0],
    turn: 0, // team to throw next
    finished: false,
    winner: -1,
    message: '',
  };
}

export function startEnd(match) {
  match.stonesThrown = [0, 0];
  match.turn = match.hammer === 0 ? 1 : 0; // non-hammer throws first
  match.message = match.extraEnd ? 'Extra end — winner takes the match' : `End ${match.end} of ${ENDS_IN_MATCH}`;
}

/** True when `team` throws the last stone of the end. */
export function hasHammer(match, team) {
  return match.hammer === team;
}

export function stonesLeftInEnd(match, team) {
  return STONES_PER_TEAM - match.stonesThrown[team];
}

export function endComplete(match) {
  return match.stonesThrown[0] >= STONES_PER_TEAM && match.stonesThrown[1] >= STONES_PER_TEAM;
}

export function distanceToButton(stone) {
  return Math.hypot(stone.x - SHEET.buttonX, stone.y);
}

export function inHouse(stone) {
  return !stone.removed && distanceToButton(stone) <= SHEET.houseRadii[0] + SHEET.stoneRadius;
}

/** Free-guard zone: between hog line and tee, outside the house. */
export function inFreeGuardZone(stone) {
  return !stone.removed && stone.x > SHEET.hogX && stone.x < SHEET.buttonX && !inHouse(stone)
    && Math.abs(stone.y) < SHEET.halfWidth;
}

/**
 * Score the stones as they lie. Returns { team, points, counting } where
 * counting lists the stones that score, closest first. A stone counts
 * only if it is in the house and closer than every opposing stone.
 */
export function scoreEnd(stones) {
  const live = stones.filter((s) => inHouse(s));
  if (live.length === 0) return { team: -1, points: 0, counting: [] };
  live.sort((a, b) => distanceToButton(a) - distanceToButton(b));
  const team = live[0].team;
  const counting = [];
  for (const s of live) {
    if (s.team !== team) break;
    counting.push(s);
  }
  return { team, points: counting.length, counting };
}

/** Who is shot rock right now, and by how much — for HUD and AI. */
export function shotRock(stones) {
  const live = stones.filter((s) => inHouse(s)).sort((a, b) => distanceToButton(a) - distanceToButton(b));
  if (live.length === 0) return null;
  return { stone: live[0], team: live[0].team, distance: distanceToButton(live[0]) };
}

/**
 * Apply the free-guard rule after a delivery. `before` is a snapshot of
 * stone positions taken before the shot; `thrownNumber` is which stone
 * of the end was just thrown (1-based, both teams counted). If an
 * opposing guard that sat in the zone was removed or knocked out of
 * play before the sixth stone, restore it and remove the delivered
 * stone. Returns a message when the rule bites, else ''.
 */
export function applyFreeGuardRule(stones, before, deliveredId, thrownNumber) {
  if (thrownNumber >= 6) return '';
  const delivered = stones.find((s) => s.id === deliveredId);
  if (!delivered) return '';
  for (const snap of before) {
    if (snap.team === delivered.team || snap.removed) continue;
    if (!inFreeGuardZone(snap)) continue;
    const now = stones.find((s) => s.id === snap.id);
    if (!now) continue;
    const knockedOut = now.removed || now.x > SHEET.backX || Math.abs(now.y) > SHEET.halfWidth;
    const movedFar = Math.hypot(now.x - snap.x, now.y - snap.y) > 0.02;
    if (knockedOut && movedFar) {
      now.x = snap.x;
      now.y = snap.y;
      now.vx = 0; now.vy = 0;
      now.removed = false;
      now.moving = false;
      delivered.removed = true;
      delivered.moving = false;
      return 'Free-guard rule: guard restored, delivered stone removed';
    }
  }
  return '';
}

/** A delivered stone that never crosses the hog line is removed. */
export function applyHogLineRule(stones, deliveredId) {
  const delivered = stones.find((s) => s.id === deliveredId);
  if (!delivered || delivered.removed) return '';
  const touchedPlay = stones.some((s) => s.id !== deliveredId && !s.removed
    && Math.hypot(s.x - delivered.x, s.y - delivered.y) <= SHEET.stoneRadius * 2 + 0.01);
  if (delivered.x < SHEET.hogX && !touchedPlay) {
    delivered.removed = true;
    return 'Hogged: stone never crossed the hog line';
  }
  return '';
}

/**
 * Close an end: bank the points, move the hammer, decide extra end or
 * match end. Returns a summary line for the scoreboard.
 */
export function closeEnd(match, stones) {
  const result = scoreEnd(stones);
  match.endScores.push({ end: match.extraEnd ? 'X' : match.end, team: result.team, points: result.points });
  let line;
  if (result.team === -1) {
    line = `End ${match.extraEnd ? 'extra' : match.end} blank — hammer stays`;
  } else {
    match.score[result.team] += result.points;
    match.hammer = result.team === 0 ? 1 : 0; // scoring team gives up hammer
    line = `${result.team === 0 ? 'You score' : match.rivalName + ' scores'} ${result.points}`;
  }
  const lastRegulation = !match.extraEnd && match.end >= ENDS_IN_MATCH;
  if (match.extraEnd) {
    if (result.team !== -1) {
      match.finished = true;
      match.winner = match.score[0] > match.score[1] ? 0 : 1;
    }
    // A blank extra end is replayed with hammer unchanged.
  } else if (lastRegulation) {
    if (match.score[0] === match.score[1]) {
      match.extraEnd = true;
      line += ' — tied, extra end!';
    } else {
      match.finished = true;
      match.winner = match.score[0] > match.score[1] ? 0 : 1;
    }
  } else {
    match.end++;
  }
  return { result, line };
}

/** Called-shot verdict: did the delivery do what the skip called? */
export function judgeCalledShot(call, before, stones, deliveredId) {
  const delivered = stones.find((s) => s.id === deliveredId);
  if (!delivered) return false;
  const oppBefore = before.filter((s) => s.team !== delivered.team && !s.removed).length;
  const oppAfter = stones.filter((s) => s.team !== delivered.team && !s.removed).length;
  switch (call) {
    case 'draw': return inHouse(delivered);
    case 'guard': return inFreeGuardZone(delivered) && !delivered.removed;
    case 'takeout': return oppAfter < oppBefore;
    case 'freeze': {
      if (delivered.removed) return false;
      return stones.some((s) => s.id !== deliveredId && s.team !== delivered.team && !s.removed
        && Math.hypot(s.x - delivered.x, s.y - delivered.y) <= SHEET.stoneRadius * 2 + 0.06);
    }
    default: return false;
  }
}
