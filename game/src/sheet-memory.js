// Sheet memory: the ice remembers every brush stroke and every hard hit.
//
// The sheet is a grid of cells. Each cell holds one signed number:
//   +1  glassy polished lane, rubbed smooth by sweeping
//    0  fresh pebbled ice
//   -1  rough scar, torn up by a hard takeout
// The map is never wiped between ends. It only fades a little while the
// stones are carried back, so a lane polished in end 2 is still a faster,
// straighter lane when the hammer stone slides in end 8. Physics reads
// this map at every substep; the renderer paints it as glowing lanes and
// dark scars; the HUD turns the lane under the stone into centimetres.

export const SHEET = {
  length: 38, // metres, hack end to back boards
  halfWidth: 2.375, // a regulation sheet is 4.75 m wide
  buttonX: 33, // the tee / button, centre of the house
  hogX: 26.6, // far hog line, 6.4 m in front of the tee
  backX: 35.05, // back line, just behind the house
  hackX: 1.6, // where stones are delivered from
  houseRadii: [1.83, 1.22, 0.61, 0.15], // 12, 8, 4 foot rings and the button
  stoneRadius: 0.145,
};

const CELL = 0.25; // metres per memory cell
const COLS = Math.ceil(SHEET.length / CELL);
const ROWS = Math.ceil((SHEET.halfWidth * 2) / CELL);

export class SheetMemory {
  constructor() {
    this.cells = new Float32Array(COLS * ROWS);
    this.cols = COLS;
    this.rows = ROWS;
    this.cell = CELL;
    this.sweepsLaid = 0; // brush strokes that polished ice this match
    this.scarsCut = 0; // hard impacts that scarred it
  }

  clone() {
    const copy = new SheetMemory();
    copy.cells.set(this.cells);
    copy.sweepsLaid = this.sweepsLaid;
    copy.scarsCut = this.scarsCut;
    return copy;
  }

  indexAt(x, y) {
    const col = Math.floor(x / CELL);
    const row = Math.floor((y + SHEET.halfWidth) / CELL);
    if (col < 0 || col >= COLS || row < 0 || row >= ROWS) return -1;
    return row * COLS + col;
  }

  /** Polish value at a point, bilinearly smoothed so lanes feel like lanes. */
  valueAt(x, y) {
    const fx = x / CELL - 0.5;
    const fy = (y + SHEET.halfWidth) / CELL - 0.5;
    const x0 = Math.floor(fx);
    const y0 = Math.floor(fy);
    const tx = fx - x0;
    const ty = fy - y0;
    const read = (cx, cy) => {
      if (cx < 0 || cx >= COLS || cy < 0 || cy >= ROWS) return 0;
      return this.cells[cy * COLS + cx];
    };
    const top = read(x0, y0) * (1 - tx) + read(x0 + 1, y0) * tx;
    const bottom = read(x0, y0 + 1) * (1 - tx) + read(x0 + 1, y0 + 1) * tx;
    return top * (1 - ty) + bottom * ty;
  }

  /** Friction multiplier: polished ice lets a stone run, a scar grabs it. */
  frictionFactorAt(x, y) {
    return 1 - 0.2 * this.valueAt(x, y);
  }

  /** Curl multiplier: a polished lane straightens the bend, a scar bites. */
  curlFactorAt(x, y) {
    return 1 - 0.55 * this.valueAt(x, y);
  }

  /**
   * One brush stroke ahead of a moving stone. `strength` is 0..1 (how hard
   * the sweepers are working). Polishing is strongest right in front of
   * the stone and feathers out sideways, like a real broom path.
   */
  polishAhead(x, y, dirX, dirY, strength) {
    const reach = 1.15; // metres of ice the brooms work
    const halfBrush = 0.34;
    const gain = 0.0007 * strength; // per 240 Hz substep under the brooms
    let touched = false;
    for (let d = 0.1; d <= reach; d += CELL * 0.8) {
      for (let side = -halfBrush; side <= halfBrush; side += CELL * 0.8) {
        const px = x + dirX * d - dirY * side;
        const py = y + dirY * d + dirX * side;
        const i = this.indexAt(px, py);
        if (i < 0) continue;
        const feather = 1 - Math.abs(side) / (halfBrush + 0.12);
        const before = this.cells[i];
        this.cells[i] = Math.min(1, before + gain * feather);
        if (this.cells[i] > before + 0.0001) touched = true;
      }
    }
    if (touched) this.sweepsLaid++;
  }

  /** A stone sliding by itself burnishes the ice a whisper. */
  stonePass(x, y) {
    const i = this.indexAt(x, y);
    if (i >= 0) this.cells[i] = Math.min(1, this.cells[i] + 0.00004);
  }

  /**
   * A hard takeout tears the surface where the stones met. The scar is a
   * rough patch the next stones must cross: more friction, more curl.
   */
  scarAt(x, y, impactSpeed) {
    const depth = Math.min(1, 0.35 + impactSpeed * 0.16);
    const radius = 0.42;
    for (let dx = -radius; dx <= radius; dx += CELL * 0.7) {
      for (let dy = -radius; dy <= radius; dy += CELL * 0.7) {
        const fall = 1 - Math.hypot(dx, dy) / (radius + 0.1);
        if (fall <= 0) continue;
        const i = this.indexAt(x + dx, y + dy);
        if (i < 0) continue;
        this.cells[i] = Math.max(-1, this.cells[i] - depth * fall);
      }
    }
    this.scarsCut++;
  }

  /** Between ends the ice is dressed, not remade: lanes keep 94% of shine. */
  dressBetweenEnds() {
    for (let i = 0; i < this.cells.length; i++) this.cells[i] *= 0.94;
  }

  /**
   * What the lane under a point is worth, in the units a skip thinks in:
   * extra carry and lost curl over the run to the house, in centimetres.
   * Measured from the same factors physics applies, sampled down the lane.
   */
  laneReadout(x, y) {
    let polish = 0;
    let samples = 0;
    for (let d = 0; d <= 6; d += 0.5) {
      // The lane a stone can ride may sit a brush-width to either side.
      polish += Math.max(this.valueAt(x + d, y - 0.3), this.valueAt(x + d, y), this.valueAt(x + d, y + 0.3));
      samples++;
    }
    polish /= samples;
    return {
      polish,
      carryCm: Math.round(polish * 96), // +96 cm at full glass, -96 on a scar
      curlCm: Math.round(-polish * 30), // polished lanes bend less
      label: polish > 0.45 ? 'GLASS LANE' : polish > 0.15 ? 'POLISHED' : polish < -0.3 ? 'SCARRED' : polish < -0.08 ? 'ROUGH' : 'FRESH ICE',
    };
  }

  /** Share of the playing surface that is polished or scarred, for the HUD. */
  coverage() {
    let polished = 0;
    let scarred = 0;
    let total = 0;
    for (let row = 0; row < ROWS; row++) {
      for (let col = 0; col < COLS; col++) {
        const x = col * CELL;
        if (x < 8 || x > 36) continue; // the ice stones actually travel
        total++;
        const v = this.cells[row * COLS + col];
        if (v > 0.3) polished++;
        else if (v < -0.3) scarred++;
      }
    }
    return { polished: polished / total, scarred: scarred / total };
  }
}
