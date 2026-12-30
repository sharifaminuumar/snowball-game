// The computer opponent. It sees the same things a player sees, reacts after a
// short human-like delay, and aims with a little error that depends on the level.
(() => {
  const SG = window.SG;
  const { GROUND, GRAVITY } = SG;

  // Launch speed needed to reach a point dx ahead and dy higher at a given angle.
  function solveSpeed(dx, dy, a) {
    const c = Math.cos(a);
    const den = 2 * c * c * (dx * Math.tan(a) - dy);
    if (den <= 0) return null;
    return Math.sqrt((GRAVITY * dx * dx) / den);
  }

  class AICtrl {
    constructor(level) {
      this.d = SG.DIFF[level] || SG.DIFF.medium;
      this.next = SG.rand(0.5, 1.1);
      this.plan = null;
      this.aimLeft = 0;
      this.duckUntil = 0;
      this.scooping = false;
      this.scoopTo = 3;
      this.seen = new WeakSet();
      this.pending = [];
    }
    update(dt, m, me) {
      const d = this.d, it = me.intent, op = m.players[1 - me.side];
      it.release = false;
      // Notice new snowballs coming our way, then decide whether to duck.
      for (const b of m.balls) {
        if (b.owner === op && !this.seen.has(b)) {
          this.seen.add(b);
          this.pending.push({ b, at: m.time + d.react * SG.rand(0.8, 1.3) });
        }
      }
      for (let i = this.pending.length - 1; i >= 0; i--) {
        const pe = this.pending[i];
        if (m.time < pe.at) continue;
        this.pending.splice(i, 1);
        if (!pe.b.alive) continue;
        const t = m.predictHit(pe.b, me);
        if (t != null && Math.random() < d.duckSkill) this.duckUntil = Math.max(this.duckUntil, m.time + t + 0.22);
      }
      const threatened = m.time < this.duckUntil;
      if (me.ammo === 0 && !this.scooping) {
        this.scooping = true;
        this.scoopTo = SG.pick([2, 3, 3]);
      }
      if (this.scooping && me.ammo >= this.scoopTo) this.scooping = false;

      if (this.plan) {
        this.aimLeft -= dt;
        it.aim = { angle: this.plan.angle, power: this.plan.power };
        if (threatened && this.aimLeft > 0.1) {
          this.plan = null;
          it.aim = null;
        } else if (this.aimLeft <= 0 && me.cool <= 0 && me.state === 'aim') {
          it.release = true;
          this.plan = null;
          this.next = d.think * SG.rand(0.7, 1.5);
        }
      } else {
        it.aim = null;
        this.next -= dt;
        if (this.next <= 0 && !threatened && !this.scooping && me.ammo > 0 && me.duck < 0.2) {
          this.plan = this.makePlan(m, me, op);
          this.aimLeft = d.aimTime * SG.rand(0.8, 1.3);
          if (!this.plan) this.next = 0.3;
        } else if (this.next <= 0 && me.ammo < 3 && !threatened && Math.random() < 0.02) {
          this.scooping = true;
          this.scoopTo = me.ammo + 1;
        }
      }
      it.duck = threatened || (this.scooping && !this.plan);
    }
    makePlan(m, me, op) {
      const d = this.d;
      const L = m.launchPoint(me);
      let tx, ty, angle;
      const pu = m.pups[0];
      if (pu && !pu.gone && Math.random() < d.greed) {
        tx = pu.x + pu.vx * 0.9;
        ty = pu.baseY;
        angle = SG.rand(0.4, 0.75);
      } else {
        const hidden = op.duck > 0.5 && m.walls[op.side].hp > 0;
        tx = op.x + SG.rand(-6, 6);
        ty = GROUND - op.c.h * (op.duck > 0.5 ? op.c.duckH * 0.45 : 0.55);
        angle = hidden && Math.random() < d.lob ? SG.rand(1.05, 1.22) : SG.rand(0.5, 0.88);
      }
      const dx = Math.abs(tx - L.x);
      let sp = solveSpeed(dx, L.y - ty, angle);
      if (!sp) return null;
      if (m.wind && d.wind > 0) {
        for (let k = 0; k < 5; k++) {
          const land = SG.Match.simLand(L.x, L.y, Math.cos(angle) * sp * me.facing, -Math.sin(angle) * sp, m.wind, ty);
          const err = ((land - tx) * me.facing) / dx;
          sp *= 1 - err * 0.5 * d.wind;
        }
      }
      sp *= 1 + SG.randn() * d.err;
      angle += SG.randn() * d.err * 0.6;
      return { angle, power: SG.powerFor(sp) };
    }
  }

  SG.AICtrl = AICtrl;
})();
