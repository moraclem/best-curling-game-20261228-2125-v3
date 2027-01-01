// HUD and screens: scoreboard in the sport's own spirit, the sheet-
// memory panel with its centimetre readouts, called-shot and weight
// controls, the five-skip ladder, and the between-ends memory map.

import { SHEET } from './sheet-memory.js';
import { VIEW, TEAM_COLOURS, roundedRect, sheetToPx } from './render-sheet.js';
import { ENDS_IN_MATCH, STONES_PER_TEAM, scoreEnd, shotRock } from './rules.js';

const INK = '#eaf2f9';
const DIM = '#9db8cf';
const AMBER = '#ffb020';
const PANEL = 'rgba(16, 32, 52, 0.92)';

function panel(ctx, x, y, w, h) {
  ctx.fillStyle = PANEL;
  roundedRect(ctx, x, y, w, h, 14);
  ctx.fill();
  ctx.strokeStyle = 'rgba(120, 170, 220, 0.35)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
}

function text(ctx, value, x, y, size, colour = INK, align = 'left', weight = 700) {
  ctx.fillStyle = colour;
  ctx.font = `${weight} ${size}px system-ui, sans-serif`;
  ctx.textAlign = align;
  ctx.fillText(value, x, y);
}

/** Stone pips: how many stones each team still holds this end. */
function drawStonePips(ctx, x, y, left, team) {
  for (let i = 0; i < STONES_PER_TEAM; i++) {
    ctx.beginPath();
    ctx.arc(x + i * 19, y, 7.5, 0, Math.PI * 2);
    ctx.fillStyle = i < left ? TEAM_COLOURS[team] : 'rgba(140,165,190,0.25)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(10,25,45,0.6)';
    ctx.lineWidth = 1.4;
    ctx.stroke();
  }
}

/** Top scoreboard: title, end, hammer, score, stones in hand. */
export function drawScoreboard(ctx, view) {
  const { match, skip } = view;
  panel(ctx, 14, 10, VIEW.width - 28, 104);
  text(ctx, 'POLISH THE LANE', 34, 52, 36, AMBER, 'left', 900);
  text(ctx, 'every sweep lays a faster lane that lasts all 8 ends', 36, 82, 17, DIM, 'left', 600);

  const endLabel = match.extraEnd ? 'EXTRA END' : `END ${match.end} / ${ENDS_IN_MATCH}`;
  text(ctx, endLabel, VIEW.width / 2, 50, 34, INK, 'center', 900);
  const hammerName = match.hammer === 0 ? 'YOU' : skip.name.toUpperCase();
  text(ctx, `⚒ HAMMER: ${hammerName}`, VIEW.width / 2, 84, 21, match.hammer === 0 ? AMBER : '#ffd76a', 'center', 800);

  // Score, big enough to read in a thumbnail.
  text(ctx, 'YOU', VIEW.width - 430, 44, 19, TEAM_COLOURS[0], 'center', 900);
  text(ctx, String(match.score[0]), VIEW.width - 430, 92, 46, INK, 'center', 900);
  text(ctx, '—', VIEW.width - 368, 88, 36, DIM, 'center', 800);
  text(ctx, skip.name.toUpperCase(), VIEW.width - 235, 44, 19, TEAM_COLOURS[1], 'center', 900);
  text(ctx, String(match.score[1]), VIEW.width - 235, 92, 46, INK, 'center', 900);
  drawStonePips(ctx, VIEW.width - 492, 100, STONES_PER_TEAM - match.stonesThrown[0], 0);
  drawStonePips(ctx, VIEW.width - 298, 100, STONES_PER_TEAM - match.stonesThrown[1], 1);

  // Per-end score line, like a rink scoreboard.
  let sx = 36;
  text(ctx, 'ENDS', sx, 106, 13, DIM, 'left', 800);
  sx += 52;
  for (let e = 1; e <= ENDS_IN_MATCH; e++) {
    const rec = match.endScores.find((r) => r.end === e);
    const label = rec ? (rec.team === -1 ? '0' : `${rec.team === 0 ? 'R' : 'Y'}${rec.points}`) : '·';
    text(ctx, label, sx, 106, 14, rec ? INK : DIM, 'center', 800);
    sx += 34;
  }
}

/** Sheet-memory panel: the lane's worth in centimetres, live. */
export function drawMemoryPanel(ctx, view) {
  const x = 14;
  const y = 478;
  const w = 408;
  const h = 228;
  panel(ctx, x, y, w, h);
  text(ctx, 'SHEET MEMORY', x + 20, y + 36, 24, AMBER, 'left', 900);
  text(ctx, 'lasts all 8 ends', x + w - 20, y + 36, 15, DIM, 'right', 600);

  const focus = view.focusStone;
  const readout = view.memory.laneReadout(focus ? focus.x : SHEET.buttonX - 7, focus ? focus.y : 0);
  const coverage = view.memory.coverage();
  text(ctx, readout.label, x + 20, y + 78, 30, readout.polish > 0.15 ? AMBER : readout.polish < -0.08 ? '#8fb6dd' : INK, 'left', 900);
  const carry = `${readout.carryCm >= 0 ? '+' : ''}${readout.carryCm} cm carry`;
  const curl = `${readout.curlCm > 0 ? '+' : ''}${readout.curlCm} cm curl`;
  text(ctx, carry, x + 20, y + 118, 26, INK, 'left', 800);
  text(ctx, curl, x + 215, y + 118, 26, INK, 'left', 800);
  text(ctx, 'on the lane ahead of the stone', x + 20, y + 144, 15, DIM, 'left', 600);

  // Polish/scar coverage bars.
  const bar = (label, frac, colour, by) => {
    text(ctx, label, x + 20, by + 5, 15, DIM, 'left', 700);
    ctx.fillStyle = 'rgba(140,165,190,0.2)';
    roundedRect(ctx, x + 118, by - 9, 200, 15, 7);
    ctx.fill();
    ctx.fillStyle = colour;
    if (frac > 0.005) {
      roundedRect(ctx, x + 118, by - 9, Math.max(10, 200 * Math.min(1, frac * 2.2)), 15, 7);
      ctx.fill();
    }
    text(ctx, `${Math.round(frac * 100)}%`, x + 330, by + 5, 16, INK, 'left', 800);
  };
  bar('POLISHED', coverage.polished, AMBER, y + 176);
  bar('SCARRED', coverage.scarred, '#5b7a9e', y + 206);
}

/** Called shot, weight meter and turn for the delivery being aimed. */
export function drawCallPanel(ctx, view) {
  const x = 438;
  const y = 478;
  const w = 404;
  const h = 228;
  panel(ctx, x, y, w, h);
  const calls = ['draw', 'guard', 'takeout', 'freeze'];
  text(ctx, 'CALLED SHOT', x + 20, y + 36, 22, AMBER, 'left', 900);
  calls.forEach((call, i) => {
    const cx = x + 20 + i * 96;
    const active = view.call === call;
    ctx.fillStyle = active ? AMBER : 'rgba(140,165,190,0.16)';
    roundedRect(ctx, cx, y + 52, 88, 40, 10);
    ctx.fill();
    text(ctx, `${i + 1} ${call.toUpperCase()}`, cx + 44, y + 79, 16, active ? '#1a2a3d' : INK, 'center', 900);
  });

  text(ctx, 'WEIGHT', x + 20, y + 132, 18, DIM, 'left', 800);
  text(ctx, view.weightLabel, x + w - 20, y + 132, 20, INK, 'right', 800);
  // Weight meter: guard to peel, marker at the chosen weight.
  const meterX = x + 20;
  const meterW = w - 40;
  const grad = ctx.createLinearGradient(meterX, 0, meterX + meterW, 0);
  grad.addColorStop(0, '#3d7ab8');
  grad.addColorStop(0.45, '#57b06a');
  grad.addColorStop(0.75, '#ffb020');
  grad.addColorStop(1, '#d63a2f');
  ctx.fillStyle = grad;
  roundedRect(ctx, meterX, y + 146, meterW, 20, 10);
  ctx.fill();
  const frac = Math.max(0, Math.min(1, (view.weightRatio - 0.7) / 0.95));
  const markerX = meterX + frac * meterW;
  ctx.fillStyle = '#fff';
  ctx.beginPath();
  ctx.moveTo(markerX, y + 170);
  ctx.lineTo(markerX - 8, y + 184);
  ctx.lineTo(markerX + 8, y + 184);
  ctx.closePath();
  ctx.fill();
  ctx.fillRect(markerX - 2.5, y + 144, 5, 24);
  text(ctx, view.spin > 0 ? 'IN-TURN ↷' : 'OUT-TURN ↶', x + 20, y + 198, 19, INK, 'left', 800);
  text(ctx, view.phase === 'aim' ? 'ENTER / click sheet = DELIVER' : 'hold SPACE to sweep', x + w - 20, y + 198, 16, AMBER, 'right', 800);
}

/** Message, shot-rock state and controls reminder. */
export function drawMessagePanel(ctx, view) {
  const x = 858;
  const y = 478;
  const w = 408;
  const h = 228;
  panel(ctx, x, y, w, h);
  const scored = scoreEnd(view.stones);
  const shot = shotRock(view.stones);
  const headline = view.message || '';
  // Shrink long headlines to fit the panel instead of spilling out.
  let headlineSize = 21;
  ctx.font = `800 ${headlineSize}px system-ui, sans-serif`;
  while (ctx.measureText(headline).width > w - 40 && headlineSize > 14) {
    headlineSize -= 1;
    ctx.font = `800 ${headlineSize}px system-ui, sans-serif`;
  }
  text(ctx, headline, x + 20, y + 40, headlineSize, INK, 'left', 800);
  if (shot) {
    const who = shot.team === 0 ? 'YOU hold shot rock' : `${view.skip.name} holds shot rock`;
    const counting = scored.team === -1 ? '' : ` · counting ${scored.points}`;
    text(ctx, who + counting, x + 20, y + 76, 18, shot.team === 0 ? '#ff9a8a' : '#ffd76a', 'left', 700);
  } else {
    text(ctx, 'House is open — draw one in', x + 20, y + 76, 18, DIM, 'left', 700);
  }
  const lines = view.phase === 'sliding'
    ? ['HOLD SPACE / mouse — sweep: carry + polish', 'Sweeping lays the lane you ride later', 'F fast-forward · P pause']
    : ['Mouse aim · wheel / ↑↓ weight · ←→ turn', '1–4 call the shot · ENTER deliver', 'Sweep hard early to build your lane'];
  lines.forEach((line, i) => text(ctx, line, x + 20, y + 122 + i * 34, 17, DIM, 'left', 600));
  if (view.calledStreak > 0) {
    text(ctx, `Called it ×${view.calledStreak} — skip's eye!`, x + 20, y + 212, 17, AMBER, 'left', 800);
  }
}

/** Ladder screen: pick your rival from the five skips. */
export function drawLadder(ctx, view) {
  ctx.fillStyle = '#0d1828';
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  text(ctx, 'POLISH THE LANE', VIEW.width / 2, 84, 54, AMBER, 'center', 900);
  text(ctx, '16 stones an end · 8 ends · 5 skips · sheet-memory physics', VIEW.width / 2, 124, 22, INK, 'center', 700);
  text(ctx, 'Every sweep polishes a lane into the ice. It stays all match — build yours, ride theirs, scar the rest.',
    VIEW.width / 2, 158, 19, DIM, 'center', 600);
  view.skips.forEach((skip, i) => {
    const x = 44 + i * 244;
    const y = 196;
    const w = 228;
    const h = 380;
    const selected = view.ladderIndex === i;
    panel(ctx, x, y, w, h);
    if (selected) {
      ctx.strokeStyle = AMBER;
      ctx.lineWidth = 4;
      roundedRect(ctx, x, y, w, h, 14);
      ctx.stroke();
    }
    text(ctx, `SKIP ${i + 1}`, x + w / 2, y + 42, 17, DIM, 'center', 800);
    // Portrait: jacket, head, broom — same figure language as the sheet.
    ctx.save();
    ctx.translate(x + w / 2, y + 118);
    ctx.beginPath();
    ctx.ellipse(0, 26, 44, 34, 0, 0, Math.PI * 2);
    ctx.fillStyle = TEAM_COLOURS[1];
    ctx.fill();
    ctx.beginPath();
    ctx.arc(0, -22, 27, 0, Math.PI * 2);
    ctx.fillStyle = '#e8b98d';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(0, -30, 27, Math.PI, Math.PI * 2);
    ctx.fillStyle = '#22344a';
    ctx.fill();
    ctx.strokeStyle = '#7a5a34';
    ctx.lineWidth = 6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(30, 40);
    ctx.lineTo(62, 96);
    ctx.stroke();
    ctx.fillStyle = TEAM_COLOURS[1];
    roundedRect(ctx, 48, 92, 30, 12, 5);
    ctx.fill();
    ctx.restore();
    text(ctx, skip.name, x + w / 2, y + 252, 25, INK, 'center', 900);
    text(ctx, skip.title, x + w / 2, y + 282, 17, AMBER, 'center', 700);
    // Blurb, wrapped by hand to the card width.
    const words = skip.blurb.split(' ');
    let line = '';
    let ly = y + 308;
    for (const word of words) {
      if ((line + ' ' + word).length > 24) {
        text(ctx, line, x + w / 2, ly, 15.5, DIM, 'center', 600);
        ly += 21;
        line = word;
      } else line = line ? line + ' ' + word : word;
    }
    if (line) text(ctx, line, x + w / 2, ly, 15.5, DIM, 'center', 600);
    // Skill pips.
    for (let p = 0; p < 5; p++) {
      ctx.beginPath();
      ctx.arc(x + w / 2 - 44 + p * 22, y + h - 16, 6.5, 0, Math.PI * 2);
      ctx.fillStyle = p <= i ? AMBER : 'rgba(140,165,190,0.3)';
      ctx.fill();
    }
  });
  text(ctx, '← → choose your skip · ENTER step on the ice', VIEW.width / 2, 648, 21, INK, 'center', 800);
  text(ctx, 'Mouse aim · wheel weight · hold SPACE to sweep and polish · 1–4 call your shot',
    VIEW.width / 2, 682, 17, DIM, 'center', 600);
}

/** Between ends: the memory map full-screen with the scoreboard table. */
export function drawMemoryMap(ctx, view) {
  ctx.fillStyle = 'rgba(8, 16, 28, 0.52)';
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  text(ctx, 'SHEET MEMORY — THE ICE REMEMBERS', VIEW.width / 2, 70, 38, AMBER, 'center', 900);
  text(ctx, view.message || 'Lanes polished and scars cut carry into the next end. Nothing is wiped.',
    VIEW.width / 2, 106, 20, INK, 'center', 600);
  // Legend.
  ctx.fillStyle = 'rgba(255,176,32,0.85)';
  roundedRect(ctx, 330, 126, 34, 16, 5);
  ctx.fill();
  text(ctx, 'polished lane: faster, straighter', 374, 140, 17, INK, 'left', 600);
  ctx.fillStyle = 'rgba(70,95,125,0.95)';
  roundedRect(ctx, 700, 126, 34, 16, 5);
  ctx.fill();
  text(ctx, 'scar: slower, curls harder', 744, 140, 17, INK, 'left', 600);
  // Scoreboard table.
  const x = 240;
  const y = 470;
  panel(ctx, x, y, 800, 170);
  text(ctx, 'SCOREBOARD', x + 24, y + 40, 22, AMBER, 'left', 900);
  const colW = 72;
  for (let e = 1; e <= ENDS_IN_MATCH; e++) {
    text(ctx, String(e), x + 190 + (e - 1) * colW, y + 40, 18, DIM, 'center', 800);
  }
  text(ctx, 'TOTAL', x + 190 + ENDS_IN_MATCH * colW, y + 40, 18, DIM, 'center', 800);
  const rows = [['YOU', 0], [view.skip.name.toUpperCase(), 1]];
  rows.forEach(([name, team], r) => {
    const ry = y + 88 + r * 48;
    ctx.beginPath();
    ctx.arc(x + 40, ry - 7, 10, 0, Math.PI * 2);
    ctx.fillStyle = TEAM_COLOURS[team];
    ctx.fill();
    text(ctx, name, x + 62, ry, 20, INK, 'left', 800);
    for (let e = 1; e <= ENDS_IN_MATCH; e++) {
      const rec = view.match.endScores.find((s) => s.end === e);
      const label = !rec ? '·' : rec.team === team ? String(rec.points) : '0';
      text(ctx, label, x + 190 + (e - 1) * colW, ry, 22, INK, 'center', 800);
    }
    text(ctx, String(view.match.score[team]), x + 190 + ENDS_IN_MATCH * colW, ry, 26, AMBER, 'center', 900);
  });
  text(ctx, view.match.finished ? 'ENTER — back to the ladder' : 'ENTER — next end, same ice',
    VIEW.width / 2, 690, 20, INK, 'center', 800);
  void sheetToPx;
}
