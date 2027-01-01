// Keyboard and mouse, translated into named game actions.
//
// The game reads actions (aim, weight, turn, call, deliver, sweep),
// never raw events, so bindings can change without touching game logic.
// Mouse aims the broom and holding it sweeps; the wheel trims weight;
// keys mirror everything for keyboard-only play.

import { pxToSheet } from './render-sheet.js';

export function createInput(canvas, actions) {
  const state = { sweepHeld: false, mouseInSheet: false };

  function canvasPoint(event) {
    const rect = canvas.getBoundingClientRect();
    return {
      px: (event.clientX - rect.left) * (canvas.width / rect.width),
      py: (event.clientY - rect.top) * (canvas.height / rect.height),
    };
  }

  canvas.addEventListener('mousemove', (event) => {
    const { px, py } = canvasPoint(event);
    const sheet = pxToSheet(px, py);
    state.mouseInSheet = true;
    actions.aim(sheet.y);
  });

  canvas.addEventListener('mousedown', (event) => {
    const { px, py } = canvasPoint(event);
    state.sweepHeld = true;
    actions.press(px, py);
  });
  window.addEventListener('mouseup', () => { state.sweepHeld = false; });

  // Touch mirrors mouse: drag aims, holding sweeps.
  canvas.addEventListener('touchstart', (event) => {
    const touch = event.touches[0];
    const { px, py } = canvasPoint(touch);
    state.sweepHeld = true;
    actions.aim(pxToSheet(px, py).y);
    actions.press(px, py);
    event.preventDefault();
  }, { passive: false });
  canvas.addEventListener('touchmove', (event) => {
    const touch = event.touches[0];
    const { px, py } = canvasPoint(touch);
    actions.aim(pxToSheet(px, py).y);
    event.preventDefault();
  }, { passive: false });
  window.addEventListener('touchend', () => { state.sweepHeld = false; });

  canvas.addEventListener('wheel', (event) => {
    event.preventDefault();
    actions.weight(event.deltaY < 0 ? 0.012 : -0.012);
  }, { passive: false });

  window.addEventListener('keydown', (event) => {
    const key = event.key.toLowerCase();
    if (key === ' ') {
      state.sweepHeld = true;
      actions.sweepKey(true);
      event.preventDefault();
    } else if (key === 'enter') actions.confirm();
    else if (key === 'arrowleft' || key === 'a') actions.turn(-1);
    else if (key === 'arrowright' || key === 'd') actions.turn(1);
    else if (key === 'arrowup' || key === 'w') actions.weight(0.015);
    else if (key === 'arrowdown' || key === 's') actions.weight(-0.015);
    else if (key >= '1' && key <= '4') actions.call(Number(key) - 1);
    else if (key === 'f') actions.fastForward();
    else if (key === 'p') actions.pause();
    else if (key === 'r') actions.restart();
    else if (key === 'm') actions.toggleMemory();
    if (key.startsWith('arrow')) event.preventDefault();
  });

  window.addEventListener('keyup', (event) => {
    if (event.key === ' ') {
      state.sweepHeld = false;
      actions.sweepKey(false);
    }
  });

  return state;
}
