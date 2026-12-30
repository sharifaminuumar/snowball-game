// Game controller support through the browser's Gamepad API (Xbox, PlayStation
// and most Android or PC controllers use the "standard" button layout).
// Polled once a frame; the game reads SG.pad.state.
(() => {
  const SG = window.SG;
  const B = { A: 0, B: 1, X: 2, Y: 3, LB: 4, RB: 5, LT: 6, RT: 7, BACK: 8, START: 9, UP: 12, DOWN: 13, LEFT: 14, RIGHT: 15 };
  const state = {
    connected: false,
    used: false,
    aimY: 0,
    held: {},
    sx: 0,
    sy: 0,
    charge: false,
    duck: false,
    pressed: {},
  };
  let prev = {};
  let repeatT = 0;
  const DEAD = 0.3;

  // Some browsers report PlayStation pads without the standard layout, where the
  // buttons are numbered Square, Cross, Circle, Triangle.
  const PS_RAW = { A: 1, B: 2, X: 0, Y: 3, LB: 4, RB: 5, LT: 6, RT: 7, BACK: 8, START: 9, UP: 12, DOWN: 13, LEFT: 14, RIGHT: 15 };
  const isPS = (id) => /054c|sony|playstation|dualsense|dualshock|wireless controller/i.test(id || '');
  let activeIndex = -1;
  const lastStamp = {};

  // With several devices listed (some PCs add virtual ones), follow the one in use.
  function pick() {
    let pads = [];
    try {
      pads = navigator.getGamepads ? Array.from(navigator.getGamepads() || []) : [];
    } catch (e) {
      return null;
    }
    pads = pads.filter((p) => p && p.connected);
    if (!pads.length) return null;
    for (const p of pads) {
      const busy = p.buttons.some((b) => b && (b.pressed || b.value > 0.4)) || p.axes.some((a) => Math.abs(a) > 0.5);
      if (busy && lastStamp[p.index] !== p.timestamp) activeIndex = p.index;
      lastStamp[p.index] = p.timestamp;
    }
    return pads.find((p) => p.index === activeIndex) || pads.find((p) => p.mapping === 'standard') || pads[0];
  }

  SG.pad = {
    state,
    B,
    poll(dt) {
      const p = pick();
      state.pressed = {};
      if (!p) {
        state.held = {};
        state.sx = state.sy = 0;
        state.connected = false;
        state.charge = state.duck = false;
        state.aimY = 0;
        prev = {};
        return state;
      }
      if (!state.connected) {
        state.connected = true;
        SG.pad.onConnect && SG.pad.onConnect(p.id);
      }
      state.ps = isPS(p.id);
      const map = p.mapping !== 'standard' && state.ps ? PS_RAW : B;
      const btn = (i) => {
        const b = p.buttons[i];
        return !!b && (b.pressed || b.value > 0.4);
      };
      const now = {};
      for (const k of Object.keys(map)) now[k] = btn(map[k]);
      const sx = p.axes[0] || 0, sy = p.axes[1] || 0;
      now.SUP = sy < -0.55;
      now.SDOWN = sy > 0.55;
      now.SLEFT = sx < -0.55;
      now.SRIGHT = sx > 0.55;
      // Fresh presses, with gentle auto-repeat for menu movement.
      repeatT -= dt;
      for (const k of Object.keys(now)) {
        if (now[k] && !prev[k]) {
          state.pressed[k] = true;
          if (/UP|DOWN|LEFT|RIGHT/.test(k)) repeatT = 0.4;
        } else if (now[k] && /UP|DOWN|LEFT|RIGHT/.test(k) && repeatT <= 0) {
          state.pressed[k] = true;
          repeatT = 0.14;
        }
      }
      prev = now;
      state.held = now;
      state.sx = Math.abs(sx) > DEAD ? sx : 0;
      state.sy = Math.abs(sy) > DEAD ? sy : 0;
      let ay = Math.abs(sy) > DEAD ? sy : 0;
      if (now.UP) ay = -1;
      if (now.DOWN) ay = 1;
      state.aimY = ay;
      state.charge = now.A || now.RT || now.X;
      state.duck = now.B || now.LT || now.LB;
      if (Object.values(now).some(Boolean) || ay) state.used = true;
      return state;
    },
  };
  addEventListener('gamepadconnected', () => {});
})();
