// Core helpers, constants and game data shared by every module.
// Everything hangs off one global, SG, so the files stay plain scripts.
window.SG = window.SG || {};
(() => {
  const SG = window.SG;

  // The world is laid out on a fixed 1280 x 720 stage and scaled to the screen.
  SG.W = 1280;
  SG.H = 720;
  SG.GROUND = 604;
  SG.GRAVITY = 1400;
  SG.SPEED_MIN = 560;
  SG.SPEED_MAX = 1320;
  SG.BIG_POWER = 0.72;
  SG.ROUND_TIME = 75;
  SG.FIN_HP = 0.2; // A finisher works once the other fighter is down to a fifth of their life.
  SG.THAW_AT = 75;
  SG.ROUNDS_TO_WIN = 2;

  SG.clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  SG.lerp = (a, b, t) => a + (b - a) * t;
  SG.rand = (a, b) => a + Math.random() * (b - a);
  SG.pick = (a) => a[(Math.random() * a.length) | 0];
  SG.randn = () => (Math.random() + Math.random() + Math.random() - 1.5) / 0.5;
  SG.approach = (v, t, d) => (v < t ? Math.min(v + d, t) : Math.max(v - d, t));

  SG.ease = {
    outCubic: (t) => 1 - Math.pow(1 - t, 3),
    inOut: (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2),
    outBack: (t) => {
      const c = 1.70158;
      return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2);
    },
  };

  // Seeded random, so the street looks the same every time it is drawn.
  SG.seeded = (seed) => {
    let s = seed >>> 0;
    return () => {
      s = (s + 0x6d2b79f5) >>> 0;
      let t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };

  SG.store = {
    get(k, d) {
      try {
        const v = localStorage.getItem('sg.' + k);
        return v == null ? d : JSON.parse(v);
      } catch (e) {
        return d;
      }
    },
    set(k, v) {
      try {
        localStorage.setItem('sg.' + k, JSON.stringify(v));
      } catch (e) {}
    },
  };

  // Rounded rectangle path (works where ctx.roundRect is missing).
  SG.rr = (ctx, x, y, w, h, r) => {
    r = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  };

  // Characters. These are suggestions for now; the stats give each a feel.
  SG.CHARS = {
    kofi: {
      id: 'kofi', name: 'Kofi', tag: 'All-rounder',
      blurb: 'Quick hands and the fastest snow scoop. Special: Icicle Uppercut.',
      hp: 180, speed: 300, jump: 980, special: 'upper', specialName: 'Icicle Uppercut', reach: 1, fin: 'snowman', finName: 'Snowman Roll-Up',
      scoop: 0.36, cool: 0.3, dmg: 1, maxMeter: 100, duckH: 0.5, duckVis: 0.64,
      w: 30, h: 128, hand: { x: 16, y: -86 }, accent: '#e8433f',
    },
    pip: {
      id: 'pip', name: 'Pip', tag: 'Quick',
      blurb: 'Small, fast and slippery, but hits softer. Special: Toboggan Slide.',
      hp: 166, speed: 370, jump: 1040, special: 'slide', specialName: 'Toboggan Slide', reach: 0.96, fin: 'drop', finName: 'Sky Drift',
      scoop: 0.5, cool: 0.2, dmg: 0.85, maxMeter: 100, duckH: 0.42, duckVis: 0.86,
      w: 30, h: 108, hand: { x: 24, y: -64 }, accent: '#2fa36b',
    },
    nana: {
      id: 'nana', name: 'Nana Snow', tag: 'Tough',
      blurb: 'Big, slow and tough, and hits hardest. Special: Snow Boulder.',
      hp: 210, speed: 240, jump: 880, special: 'boulder', specialName: 'Snow Boulder', reach: 1.06, fin: 'wave', finName: 'Snow Wave',
      scoop: 0.6, cool: 0.42, dmg: 1.15, maxMeter: 120, duckH: 0.62, duckVis: 0.95,
      w: 38, h: 150, hand: { x: 26, y: -104 }, accent: '#f2b632',
    },
  };
  SG.CHAR_ORDER = ['kofi', 'pip', 'nana'];
  // Characters and walls are drawn larger than their base art so they read well on a phone.
  SG.CS = 1.38;
  SG.WS = 1.3;
  SG.WALL_HW = 38 * SG.WS;
  for (const c of Object.values(SG.CHARS)) {
    c.w *= SG.CS;
    c.h *= SG.CS;
    c.hand = { x: c.hand.x * SG.CS, y: c.hand.y * SG.CS };
  }

  // Computer opponent levels.
  SG.DIFF = {
    easy: { block: 0.15, combo: 0.2, aggro: 0.35, dodge: 0.2, label: 'Easy', think: 1.0, err: 0.15, wind: 0, react: 0.55, duckSkill: 0.3, aimTime: 0.6, lob: 0.15, greed: 0 },
    medium: { block: 0.42, combo: 0.55, aggro: 0.6, dodge: 0.45, label: 'Medium', think: 0.62, err: 0.07, wind: 0.6, react: 0.34, duckSkill: 0.65, aimTime: 0.45, lob: 0.5, greed: 0.25 },
    hard: { block: 0.7, combo: 0.85, aggro: 0.8, dodge: 0.7, label: 'Hard', think: 0.38, err: 0.03, wind: 1, react: 0.2, duckSkill: 0.92, aimTime: 0.32, lob: 0.85, greed: 0.5 },
  };

  // Turns a throw's power (0..1) into a launch speed.
  SG.speedFor = (power) => SG.SPEED_MIN + SG.clamp(power, 0, 1) * (SG.SPEED_MAX - SG.SPEED_MIN);
  SG.powerFor = (speed) => SG.clamp((speed - SG.SPEED_MIN) / (SG.SPEED_MAX - SG.SPEED_MIN), 0, 1);
})();
