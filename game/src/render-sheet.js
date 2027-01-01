// Drawing the sheet from above: ice, remembered lanes, house, stones.
//
// The sheet is drawn with the length compressed (a real sheet is eight
// times longer than wide), which is how curling reads on a screen: the
// house stays big and round enough to judge, stones stay readable, and
// the whole 38 metres still fit in one glance. Sheet memory is painted
// under everything: polished lanes glow amber, scars sit dark and rough,
// so the ice the physics reads is the ice the player sees.

import { SHEET } from './sheet-memory.js';

export const VIEW = {
  width: 1280,
  height: 720,
  sheetX: 30, // px of hack end
  scaleX: 30.4, // px per metre along the sheet
  centreY: 298,
  scaleY: 54, // px per metre across the sheet
};

export function sheetToPx(x, y) {
  return {
    px: VIEW.sheetX + x * VIEW.scaleX,
    py: VIEW.centreY + y * VIEW.scaleY,
  };
}

export function pxToSheet(px, py) {
  return {
    x: (px - VIEW.sheetX) / VIEW.scaleX,
    y: (py - VIEW.centreY) / VIEW.scaleY,
  };
}

export const TEAM_COLOURS = ['#d63a2f', '#f2c230'];
export const TEAM_NAMES = ['YOU', 'RIVAL'];

function roundedRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
export { roundedRect };

/**
 * Paint the remembered ice as a smooth heat map: the memory grid is
 * rendered once into a tiny offscreen canvas (one pixel per cell) and
 * scaled up with smoothing, so polished lanes glow as continuous glass
 * ribbons and scars sit as soft dark patches — never a blocky grid.
 */
let memoryCanvas = null;
function drawSheetMemory(ctx, memory) {
  if (!memoryCanvas) memoryCanvas = document.createElement('canvas');
  if (memoryCanvas.width !== memory.cols || memoryCanvas.height !== memory.rows) {
    memoryCanvas.width = memory.cols;
    memoryCanvas.height = memory.rows;
  }
  const mctx = memoryCanvas.getContext('2d');
  const image = mctx.createImageData(memory.cols, memory.rows);
  for (let i = 0; i < memory.cells.length; i++) {
    const v = memory.cells[i];
    const o = i * 4;
    if (v > 0.03) {
      // Polished: warm amber glass, brighter toward white at full shine.
      image.data[o] = 255;
      image.data[o + 1] = Math.round(138 + v * 78);
      image.data[o + 2] = Math.round(8 + v * 70);
      image.data[o + 3] = Math.round(Math.min(1, v * 1.35) * 205);
    } else if (v < -0.03) {
      // Scar: cold slate roughness.
      image.data[o] = 34;
      image.data[o + 1] = 50;
      image.data[o + 2] = 74;
      image.data[o + 3] = Math.round(Math.min(1, -v * 1.2) * 170);
    }
  }
  mctx.putImageData(image, 0, 0);
  const top = sheetToPx(0, -SHEET.halfWidth);
  const bottom = sheetToPx(SHEET.length, SHEET.halfWidth);
  ctx.save();
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(memoryCanvas, top.px, top.py, bottom.px - top.px, bottom.py - top.py);
  ctx.restore();
}

/** Ice, boards, lines, house rings and the free-guard zone tint. */
export function drawSheet(ctx, memory, timeMs) {
  const top = sheetToPx(0, -SHEET.halfWidth);
  const bottom = sheetToPx(SHEET.length, SHEET.halfWidth);
  // Rink surround and boards.
  ctx.fillStyle = '#101c2e';
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  ctx.fillStyle = '#1d3350';
  roundedRect(ctx, top.px - 16, top.py - 18, bottom.px - top.px + 32, bottom.py - top.py + 36, 18);
  ctx.fill();
  // Ice with a soft sheen running down its length.
  const ice = ctx.createLinearGradient(top.px, 0, bottom.px, 0);
  ice.addColorStop(0, '#dfeaf2');
  ice.addColorStop(0.55, '#f4f9fc');
  ice.addColorStop(1, '#e3eef6');
  ctx.fillStyle = ice;
  ctx.fillRect(top.px, top.py, bottom.px - top.px, bottom.py - top.py);
  // Pebble speckle, fixed pattern so the ice does not shimmer.
  ctx.fillStyle = 'rgba(150, 180, 205, 0.25)';
  for (let i = 0; i < 420; i++) {
    const sx = top.px + ((i * 137.5) % (bottom.px - top.px));
    const sy = top.py + ((i * 89.3) % (bottom.py - top.py));
    ctx.fillRect(sx, sy, 2, 2);
  }

  drawSheetMemory(ctx, memory);

  // Free-guard zone tint between hog line and house.
  const fgzA = sheetToPx(SHEET.hogX, -SHEET.halfWidth);
  const fgzB = sheetToPx(SHEET.buttonX, SHEET.halfWidth);
  ctx.fillStyle = 'rgba(70, 140, 220, 0.07)';
  ctx.fillRect(fgzA.px, fgzA.py, fgzB.px - fgzA.px, fgzB.py - fgzA.py);

  // House rings, largest first.
  const button = sheetToPx(SHEET.buttonX, 0);
  const ringColours = ['#2b6cb0', '#f7fafc', '#c53030', '#f7fafc'];
  SHEET.houseRadii.forEach((radius, i) => {
    ctx.beginPath();
    ctx.ellipse(button.px, button.py, radius * VIEW.scaleX, radius * VIEW.scaleY, 0, 0, Math.PI * 2);
    ctx.fillStyle = ringColours[i];
    ctx.fill();
    ctx.strokeStyle = 'rgba(20, 40, 70, 0.35)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
  });
  // Re-paint memory glow over the rings lightly so lanes read into the house.
  ctx.save();
  ctx.globalAlpha = 0.5;
  drawSheetMemory(ctx, memory);
  ctx.restore();

  // Lines: hog, tee, back, centre.
  const line = (x, colour, width) => {
    const a = sheetToPx(x, -SHEET.halfWidth);
    const b = sheetToPx(x, SHEET.halfWidth);
    ctx.strokeStyle = colour;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(a.px, a.py);
    ctx.lineTo(b.px, b.py);
    ctx.stroke();
  };
  line(SHEET.hogX, '#c53030', 5);
  line(SHEET.buttonX, 'rgba(30,60,100,0.5)', 2);
  line(SHEET.backX, 'rgba(30,60,100,0.45)', 3);
  const c1 = sheetToPx(0.4, 0);
  const c2 = sheetToPx(SHEET.length - 0.4, 0);
  ctx.strokeStyle = 'rgba(30, 60, 100, 0.28)';
  ctx.lineWidth = 2;
  ctx.setLineDash([10, 8]);
  ctx.beginPath();
  ctx.moveTo(c1.px, c1.py);
  ctx.lineTo(c2.px, c2.py);
  ctx.stroke();
  ctx.setLineDash([]);

  // Hack at the delivery end.
  const hack = sheetToPx(SHEET.hackX, 0);
  ctx.fillStyle = '#33475f';
  roundedRect(ctx, hack.px - 14, hack.py - 26, 10, 52, 4);
  ctx.fill();
  ctx.fillStyle = '#5b7a9e';
  ctx.font = '700 13px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('HOG LINE', sheetToPx(SHEET.hogX, 0).px, top.py - 24);
  ctx.fillStyle = 'rgba(43, 108, 176, 0.75)';
  ctx.fillText('FREE-GUARD ZONE', (fgzA.px + fgzB.px) / 2, bottom.py - 12);
  ctx.fillStyle = '#5b7a9e';
  ctx.fillText('HOUSE', button.px, top.py - 24);
  void timeMs;
}

/** One granite stone, top-down: body, running band, handle, team colour. */
export function drawStone(ctx, stone, options = {}) {
  const { px, py } = sheetToPx(stone.x, stone.y);
  const r = options.radius ?? 13;
  ctx.save();
  if (options.ghost) ctx.globalAlpha = 0.45;
  // Shadow, offset down-sheet.
  ctx.beginPath();
  ctx.ellipse(px + 3, py + 5, r, r * 0.92, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(15, 35, 60, 0.3)';
  ctx.fill();
  // Granite body.
  const body = ctx.createRadialGradient(px - r * 0.35, py - r * 0.4, r * 0.2, px, py, r);
  body.addColorStop(0, '#fdfdfd');
  body.addColorStop(0.65, '#cfd8e0');
  body.addColorStop(1, '#8fa3b5');
  ctx.beginPath();
  ctx.arc(px, py, r, 0, Math.PI * 2);
  ctx.fillStyle = body;
  ctx.fill();
  ctx.strokeStyle = '#54687c';
  ctx.lineWidth = 1.6;
  ctx.stroke();
  // Team band.
  ctx.beginPath();
  ctx.arc(px, py, r * 0.78, 0, Math.PI * 2);
  ctx.strokeStyle = TEAM_COLOURS[stone.team];
  ctx.lineWidth = r * 0.34;
  ctx.stroke();
  // Handle, turned by the stone's spin so rotation reads.
  const angle = (options.handleAngle ?? 0) + (stone.spin > 0 ? -0.5 : 0.5);
  ctx.strokeStyle = TEAM_COLOURS[stone.team];
  ctx.lineWidth = 4.5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(px - Math.cos(angle) * r * 0.42, py - Math.sin(angle) * r * 0.42);
  ctx.lineTo(px + Math.cos(angle) * r * 0.42, py + Math.sin(angle) * r * 0.42);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(px, py, 3.2, 0, Math.PI * 2);
  ctx.fillStyle = '#2d3e50';
  ctx.fill();
  if (options.highlight) {
    ctx.beginPath();
    ctx.arc(px, py, r + 6 + Math.sin(options.highlight) * 2, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(255, 176, 32, 0.95)';
    ctx.lineWidth = 3;
    ctx.stroke();
  }
  ctx.restore();
}

/** The fading brush trail sweepers leave on the ice. */
export function drawBrushTrail(ctx, trail) {
  if (!trail || trail.length < 2) return;
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (let i = 1; i < trail.length; i++) {
    const a = sheetToPx(trail[i - 1].x, trail[i - 1].y);
    const b = sheetToPx(trail[i].x, trail[i].y);
    const fade = i / trail.length;
    ctx.strokeStyle = `rgba(255, 190, 60, ${(0.12 + fade * 0.5).toFixed(3)})`;
    ctx.lineWidth = 10 + fade * 16;
    ctx.beginPath();
    ctx.moveTo(a.px, a.py);
    ctx.lineTo(b.px, b.py);
    ctx.stroke();
  }
  // Bristle streaks inside the trail.
  ctx.strokeStyle = 'rgba(255, 245, 210, 0.55)';
  ctx.lineWidth = 2;
  for (const offset of [-7, 0, 7]) {
    ctx.beginPath();
    trail.forEach((p, i) => {
      const q = sheetToPx(p.x, p.y);
      if (i === 0) ctx.moveTo(q.px, q.py + offset);
      else ctx.lineTo(q.px, q.py + offset);
    });
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * Two sweepers working a stone: top-down figures with brooms angled into
 * the ice ahead of the stone, scrubbing side to side. Drawn as rounded
 * bodies with heads and team jackets, never stick figures.
 */
export function drawSweepers(ctx, stone, team, timeMs, strength = 1) {
  if (!stone) return;
  const { px, py } = sheetToPx(stone.x, stone.y);
  const scrub = Math.sin(timeMs / 55) * 7 * strength;
  for (const side of [-1, 1]) {
    const sx = px + 26;
    const sy = py + side * 34;
    // Broom: shaft from hands to brush head ahead of the stone.
    const brushX = px + 34 + scrub * side;
    const brushY = py + side * 9;
    ctx.strokeStyle = '#7a5a34';
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(brushX, brushY);
    ctx.stroke();
    // Brush head with bristles.
    ctx.save();
    ctx.translate(brushX, brushY);
    ctx.rotate(side * 0.35);
    ctx.fillStyle = TEAM_COLOURS[team];
    roundedRect(ctx, -5, -17, 10, 34, 4);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    for (let i = -14; i <= 14; i += 5) ctx.fillRect(3, i, 5, 2.4);
    ctx.restore();
    // Body: jacket ellipse leaning into the sweep, head, cap.
    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(side * -0.28);
    ctx.beginPath();
    ctx.ellipse(0, 0, 17, 12.5, 0, 0, Math.PI * 2);
    ctx.fillStyle = TEAM_COLOURS[team];
    ctx.fill();
    ctx.strokeStyle = 'rgba(10,25,45,0.45)';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(-3, 0, 10, 7.5, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,255,255,0.28)';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(11, side * -3, 7.5, 0, Math.PI * 2);
    ctx.fillStyle = '#e8b98d';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(12.5, side * -3, 7.5, -1.2, 1.2);
    ctx.fillStyle = '#22344a';
    ctx.fill();
    // Legs trailing behind, mid-stride.
    ctx.strokeStyle = '#22344a';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(-13, -5);
    ctx.lineTo(-26, -9 + scrub * 0.4);
    ctx.moveTo(-13, 5);
    ctx.lineTo(-25, 10 - scrub * 0.4);
    ctx.stroke();
    ctx.restore();
  }
}

/** Ghost preview of a delivery: dotted path and resting stone outline. */
export function drawGhostPath(ctx, path) {
  if (!path || path.length < 2) return;
  ctx.save();
  ctx.fillStyle = 'rgba(20, 90, 180, 0.75)';
  path.forEach((p, i) => {
    if (i % 2 === 1) return;
    const { px, py } = sheetToPx(p.x, p.y);
    ctx.beginPath();
    ctx.arc(px, py, 3.4, 0, Math.PI * 2);
    ctx.fill();
  });
  const end = sheetToPx(path[path.length - 1].x, path[path.length - 1].y);
  ctx.beginPath();
  ctx.arc(end.px, end.py, 13, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(20, 90, 180, 0.9)';
  ctx.lineWidth = 2.6;
  ctx.setLineDash([5, 4]);
  ctx.stroke();
  ctx.restore();
}

/** Aim broom the skip holds at the hog line, plus the aim line. */
export function drawAimBroom(ctx, aimY, spin) {
  const broom = sheetToPx(SHEET.hogX, aimY);
  const hack = sheetToPx(SHEET.hackX, 0);
  ctx.save();
  ctx.strokeStyle = 'rgba(214, 58, 47, 0.55)';
  ctx.lineWidth = 2.4;
  ctx.setLineDash([8, 7]);
  ctx.beginPath();
  ctx.moveTo(hack.px, hack.py);
  ctx.lineTo(broom.px, broom.py);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = '#d63a2f';
  roundedRect(ctx, broom.px - 5, broom.py - 20, 10, 40, 4);
  ctx.fill();
  ctx.fillStyle = '#8c1d12';
  ctx.font = '900 16px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(spin > 0 ? 'IN-TURN ↷' : 'OUT-TURN ↶', broom.px, broom.py - 32);
  ctx.restore();
}
