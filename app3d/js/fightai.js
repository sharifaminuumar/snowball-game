// The computer fighter. It keeps its distance and throws snowballs when far,
// walks in to punch and kick when close, blocks or ducks what it sees coming
// after a short reaction delay, and saves its special for a good moment.
(() => {
  const SG = window.SG;

  class FightAI {
    constructor(level) {
      this.d = SG.DIFF[level] || SG.DIFF.medium;
      this.buf = {};
      this.queue = [];
      this.next = SG.rand(0.4, 0.9);
      this.blockUntil = 0;
      this.duckUntil = 0;
      this.seenAtk = null;
      this.seenProj = new WeakSet();
      this.wander = 0;
      this.wanderT = 0;
      this.lob = false;
      this.scoopUntil = 0;
    }
    press(k, at) {
      this.buf[k] = at;
    }
    take(k) {
      const t = this.buf[k];
      if (t != null && this.now - t < 0.3) {
        this.buf[k] = null;
        return true;
      }
      return false;
    }
    idle() {
      this.buf = {};
    }
    later(dt, fn) {
      this.queue.push({ at: this.now + dt, fn });
    }
    update(dt, m, me) {
      const d = this.d, it = me.intent, op = m.players[1 - me.side];
      this.now = m.clock;
      it.mx = 0;
      it.duck = false;
      it.block = false;
      for (let i = this.queue.length - 1; i >= 0; i--) {
        if (this.queue[i].at <= this.now) {
          const q = this.queue.splice(i, 1)[0];
          q.fn();
        }
      }
      const dist = Math.abs(op.x - me.x), toward = Math.sign(op.x - me.x) || me.facing;
      // See the other fighter start an attack and decide how to defend.
      if (op.state === 'atk' && op.atk && op.atk !== this.seenAtk) {
        this.seenAtk = op.atk;
        const a = op.atk.a;
        const near = a.reach ? dist < a.reach + me.c.w + 90 : false;
        if (near || a.dash) {
          const r = Math.random();
          const react = d.react * SG.rand(0.3, 0.6) * (1 + 0.5 * m.storm);
          const until = a.start + (a.active || 0) + 0.15;
          if (a.band === 'high' && r < d.dodge * 0.5) this.later(react, () => (this.duckUntil = this.now + until));
          else if (a.low && r < d.dodge * 0.5) this.later(react, () => this.press('jump', this.now));
          else if (r < d.block) this.later(react, () => (this.blockUntil = this.now + until));
        }
      }
      // Snowballs and boulders coming this way.
      for (const b of m.projs) {
        if (b.owner !== op || this.seenProj.has(b)) continue;
        this.seenProj.add(b);
        const r = Math.random();
        const tti = Math.abs(b.x - me.x) / Math.max(200, Math.abs(b.vx));
        const react = d.react * SG.rand(0.6, 1.1) * (1 + 0.6 * m.storm);
        if (react > tti + 0.1) continue;
        if (b.kind === 'boulder') {
          if (r < d.dodge + 0.15) this.later(Math.max(0, tti - 0.35), () => this.press('jump', this.now));
        } else if (b.kind === 'toss' && r < d.dodge * 0.6) this.later(react, () => (this.duckUntil = this.now + tti + 0.15));
        else if (r < d.block) this.later(react, () => (this.blockUntil = this.now + tti + 0.2));
      }
      if (me.state === 'stun' || me.state === 'down' || me.state === 'atk') return;
      if (this.now < this.blockUntil && me.grounded) {
        it.block = true;
        return;
      }
      if (this.now < this.duckUntil && me.grounded) {
        it.duck = true;
        return;
      }
      if (this.now < this.scoopUntil && me.ammo < 3) {
        it.duck = true;
        return;
      }
      // In the air: kick when close.
      if (!me.grounded) {
        it.mx = toward;
        if (!me.airAtk && dist < 170 && Math.random() < d.aggro * 0.2) this.press('kick', this.now);
        return;
      }
      // Finish the round with a snowy finisher when the other fighter is nearly out.
      if (m.canFinish(me)) {
        const hitAt = SG.ATK.fin.reach * (me.c.reach || 1) + me.c.w * 0.25 + op.c.w * 0.75 + 60;
        if (dist > hitAt) {
          it.mx = toward;
          return;
        }
        if (Math.random() < dt * (0.6 + d.aggro * 5)) {
          this.press('special', this.now);
          return;
        }
      }
      // The special move, when it fits the distance.
      if (me.meter >= 100) {
        const sp = me.c.special;
        const good = sp === 'upper' ? dist < 140 : sp === 'slide' ? dist < 520 && op.grounded : dist > 220;
        if (good && Math.random() < d.aggro * 0.08) {
          this.press('special', this.now);
          return;
        }
      }
      this.next -= dt;
      this.wanderT -= dt;
      if (this.wanderT <= 0) {
        this.wanderT = SG.rand(0.4, 1.1);
        this.wander = Math.random() < 0.3 ? -1 : Math.random() < 0.5 ? 0 : 1;
      }
      if (dist > 300) {
        // Far: snowballs, scooping, or walking in.
        if (me.ammo > 0 && this.next <= 0 && Math.random() < 0.6) {
          this.lob = dist > 560 && Math.random() < 0.6;
          this.press('throw', this.now);
          this.next = SG.rand(0.5, 1.2) / (0.4 + d.aggro);
          return;
        }
        if (me.ammo === 0 && dist > 480 && Math.random() < 0.02) {
          this.scoopUntil = this.now + SG.rand(0.8, 1.4);
          return;
        }
        if (dist < 420 && this.next <= 0 && Math.random() < d.aggro * 0.12) {
          this.press('jump', this.now);
          it.mx = toward;
          this.next = SG.rand(0.5, 1);
          return;
        }
        it.mx = this.wander === -1 && Math.random() > d.aggro ? -toward : toward;
        return;
      }
      const reach = me.c.w * 0.25 + op.c.w * 0.75 + (me.c.reach || 1) * 86;
      if (dist > reach + 14) {
        it.mx = this.wander === -1 && Math.random() < 0.2 ? -toward : toward;
        if (this.next <= 0 && Math.random() < 0.15 && me.ammo > 0) {
          this.lob = false;
          this.press('throw', this.now);
          this.next = SG.rand(0.4, 0.9);
        }
        return;
      }
      // Close: pick a move.
      if (this.next > 0) {
        if (Math.random() < 0.02) it.mx = -toward * 0.6;
        return;
      }
      const r = Math.random();
      if (dist < reach - 4 && r < 0.55) {
        this.press('punch', this.now);
        if (Math.random() < d.combo) {
          this.later(0.2, () => this.press('punch', this.now));
          if (Math.random() < d.combo) this.later(0.42, () => this.press(Math.random() < 0.5 ? 'punch' : 'kick', this.now));
        }
      } else if (r < 0.78) this.press('kick', this.now);
      else if (r < 0.9) {
        it.duck = true;
        this.press('kick', this.now);
      } else {
        this.blockUntil = this.now + 0.4;
      }
      this.next = SG.rand(0.35, 0.8) * (1.3 - d.aggro * 0.6);
    }
  }

  SG.FightAI = FightAI;
})();
