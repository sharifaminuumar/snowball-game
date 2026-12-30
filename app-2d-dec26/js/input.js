// The human fighter's controls.
// Controller: stick or d-pad moves, up jumps, down ducks; Square/X punch,
//   Triangle/Y kick, Cross/A snowball (hold for a big lob), Circle/B or R2 special,
//   L1/R1/L2 block, Start pause.
// Keyboard: A/D or arrows move, W/Up/Space jump, S/Down duck; J punch, K kick,
//   L snowball (hold for a lob), U special, Shift or I block. Mouse: left punch, right kick.
// Phone: drag on the left half to move, jump and duck; buttons on the right.
// Every press is remembered for a moment, so a press during another move still counts.
(() => {
  const SG = window.SG;
  const BUFFER = 0.24;

  class HumanCtrl {
    constructor() {
      this.buf = {};
      this.now = 0;
      this.lob = false;
      this.keys = {};
      this.mode = null;
      this.used = { move: false, attack: false };
      this.throwT = null;
      this.throwSrc = null;
      this.spent = null;
      this.touch = { stick: null, block: 0, btn: new Map() };
    }
    press(k) {
      this.buf[k] = this.now;
      if (k !== 'jump') this.used.attack = true;
    }
    take(k) {
      const t = this.buf[k];
      if (t != null && this.now - t <= BUFFER) {
        this.buf[k] = null;
        return true;
      }
      return false;
    }
    idle() {
      this.buf = {};
      this.throwT = null;
    }
    // A quick tap throws a fast snowball; holding past 0.3 seconds lobs a big one.
    throwDown(src) {
      if (this.throwT == null && this.spent !== src) {
        this.throwT = 0;
        this.throwSrc = src;
      }
    }
    throwUp(src) {
      if (this.spent === src) this.spent = null;
      if (this.throwT != null && this.throwSrc === src) {
        this.throwT = null;
        this.lob = false;
        this.press('throw');
      }
    }
    update(dt, m, me) {
      this.now = m.clock;
      const k = this.keys, g = SG.pad.state, it = me.intent;
      let mx = (k.right ? 1 : 0) - (k.left ? 1 : 0);
      let duck = !!k.down, block = !!k.block;
      if (g.connected) {
        const h = g.held || {}, pr = g.pressed || {};
        const dpx = (h.RIGHT ? 1 : 0) - (h.LEFT ? 1 : 0);
        const px = dpx || (g.sx ? Math.sign(g.sx) * Math.min(1, Math.abs(g.sx) * 1.4) : 0);
        if (px) {
          mx = px;
          this.mode = 'pad';
        }
        if (pr.UP || pr.SUP) {
          this.press('jump');
          this.mode = 'pad';
        }
        if (h.DOWN || g.sy > 0.6) duck = true;
        if (pr.X) this.press('punch');
        if (pr.Y) this.press('kick');
        if (pr.B || pr.RT) this.press('special');
        if (h.LB || h.RB || h.LT) block = true;
        if (pr.X || pr.Y || pr.B || pr.RT || h.LB || h.RB || h.LT || h.A) this.mode = 'pad';
        if (h.A) this.throwDown('pad');
        else this.throwUp('pad');
      }
      const ts = this.touch.stick;
      if (ts) {
        const dx = ts.x - ts.sx, dy = ts.y - ts.sy;
        if (Math.abs(dx) > 14) mx = SG.clamp(dx / 46, -1, 1);
        if (dy > 32 && dy > Math.abs(dx) * 0.7) duck = true;
        if (dy < -38 && !ts.jumped) {
          ts.jumped = true;
          this.press('jump');
        }
        if (dy > -16) ts.jumped = false;
      }
      if (this.touch.block > 0) block = true;
      if (this.throwT != null) {
        this.throwT += dt;
        if (this.throwT >= 0.3) {
          this.lob = true;
          this.press('throw');
          this.spent = this.throwSrc;
          this.throwT = null;
        }
      }
      if (mx || duck) this.used.move = true;
      it.mx = mx;
      it.duck = duck;
      it.block = block;
    }
    reset() {
      this.buf = {};
      this.keys = {};
      this.throwT = null;
      this.spent = null;
      this.touch = { stick: null, block: 0, btn: new Map() };
    }
  }

  // On-screen buttons for phones, in CSS pixels.
  SG.touchUI = {
    layout() {
      const w = innerWidth, h = innerHeight;
      const u = SG.clamp(Math.min(w, h) * 0.13, 42, 76);
      const cx = w - u * 2.3, cy = h - u * 1.95;
      return {
        u,
        stick: { x: u * 2, y: h - u * 1.9, r: u * 0.95 },
        btns: [
          { id: 'punch', label: 'Punch', x: cx - u * 1.18, y: cy + u * 0.2, r: u * 0.58 },
          { id: 'kick', label: 'Kick', x: cx, y: cy - u * 0.95, r: u * 0.58 },
          { id: 'throw', label: 'Snow', x: cx + u * 1.18, y: cy + u * 0.2, r: u * 0.58 },
          { id: 'block', label: 'Block', x: cx, y: cy + u * 1.12, r: u * 0.52 },
          { id: 'special', label: 'Special', x: cx - u * 2.4, y: cy - u * 0.85, r: u * 0.5 },
        ],
      };
    },
    hit(x, y) {
      for (const b of this.layout().btns) if ((x - b.x) ** 2 + (y - b.y) ** 2 < (b.r * 1.15) ** 2) return b.id;
      return null;
    },
  };

  SG.bindInput = (canvas, getCtrl, hooks) => {
    const kinds = new Map();
    canvas.addEventListener('pointerdown', (e) => {
      SG.audio.unlock();
      const ctrl = getCtrl();
      if (!ctrl || !hooks.active()) return;
      if (hooks.hud(e.clientX, e.clientY)) return;
      e.preventDefault();
      try {
        canvas.setPointerCapture(e.pointerId);
      } catch (err) {}
      if (e.pointerType !== 'touch') {
        if (ctrl.mode !== 'pad') ctrl.mode = 'keys';
        if (e.button === 2) ctrl.press('kick');
        else if (e.button === 0) ctrl.press('punch');
        return;
      }
      ctrl.mode = 'touch';
      hooks.touched();
      const b = SG.touchUI.hit(e.clientX, e.clientY);
      if (b) {
        kinds.set(e.pointerId, b);
        if (b === 'throw') ctrl.throwDown('t' + e.pointerId);
        else if (b === 'block') ctrl.touch.block++;
        else ctrl.press(b);
        hooks.flash(b);
      } else if (e.clientX < innerWidth * 0.5 && !ctrl.touch.stick) {
        kinds.set(e.pointerId, 'stick');
        ctrl.touch.stick = { id: e.pointerId, sx: e.clientX, sy: e.clientY, x: e.clientX, y: e.clientY, jumped: false };
      }
    }, { passive: false });
    canvas.addEventListener('pointermove', (e) => {
      const ctrl = getCtrl();
      if (!ctrl || kinds.get(e.pointerId) !== 'stick' || !ctrl.touch.stick) return;
      e.preventDefault();
      const s = ctrl.touch.stick;
      s.x = e.clientX;
      s.y = e.clientY;
      // Let the base follow a long drag, so the thumb never runs out of room.
      const dx = s.x - s.sx, dy = s.y - s.sy, len = Math.hypot(dx, dy), max = 70;
      if (len > max) {
        s.sx += (dx / len) * (len - max);
        s.sy += (dy / len) * (len - max);
      }
    }, { passive: false });
    const end = (e) => {
      const ctrl = getCtrl();
      const kind = kinds.get(e.pointerId);
      kinds.delete(e.pointerId);
      if (!ctrl || !kind) return;
      if (kind === 'stick') ctrl.touch.stick = null;
      else if (kind === 'throw') ctrl.throwUp('t' + e.pointerId);
      else if (kind === 'block') ctrl.touch.block = Math.max(0, ctrl.touch.block - 1);
    };
    canvas.addEventListener('pointerup', end);
    canvas.addEventListener('pointercancel', end);
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());

    const map = (key) => {
      switch (key) {
        case 'a': case 'A': case 'ArrowLeft': return 'left';
        case 'd': case 'D': case 'ArrowRight': return 'right';
        case 'w': case 'W': case 'ArrowUp': case ' ': return 'jump';
        case 's': case 'S': case 'ArrowDown': return 'down';
        case 'j': case 'J': return 'punch';
        case 'k': case 'K': return 'kick';
        case 'l': case 'L': return 'throw';
        case 'u': case 'U': return 'special';
        case 'i': case 'I': case 'Shift': return 'block';
        default: return null;
      }
    };
    addEventListener('keydown', (e) => {
      if (e.key === 'Escape' || e.key === 'p' || e.key === 'P') {
        hooks.pause();
        return;
      }
      const act = map(e.key);
      const ctrl = getCtrl();
      if (!act || !ctrl || !hooks.active()) return;
      e.preventDefault();
      SG.audio.unlock();
      ctrl.mode = 'keys';
      if (act === 'left' || act === 'right' || act === 'down' || act === 'block') ctrl.keys[act] = true;
      else if (e.repeat) return;
      else if (act === 'throw') ctrl.throwDown('key');
      else ctrl.press(act);
    });
    addEventListener('keyup', (e) => {
      const act = map(e.key);
      const ctrl = getCtrl();
      if (!act || !ctrl) return;
      if (act === 'throw') ctrl.throwUp('key');
      else ctrl.keys[act] = false;
    });
    addEventListener('blur', () => getCtrl()?.reset());
  };

  SG.HumanCtrl = HumanCtrl;
})();
