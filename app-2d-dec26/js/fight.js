// The fighting game: two fighters walk, jump, duck and block on a snowy street.
// Up close they punch and kick, which hurts most; from far away they throw snowballs.
// Each fighter has a snowy special move that charges as the fight goes on.
// Nothing here draws or plays sound; it tells listeners what happened.
(() => {
  const SG = window.SG;
  const { W, GROUND } = SG;
  const GRAV = 2700;
  const LEFT = 90, RIGHT = W - 90;
  const BANDS = { high: [0.55, 1.02], mid: [0.18, 0.82], low: [0, 0.34], all: [0, 1.2] };

  // Attack timings in seconds, reach in world units from the front of the body.
  const ATK = {
    // Reach matches how far the drawn fist or foot gets, so a hit only lands when it visibly touches.
    punch: { start: 0.07, active: 0.08, rec: 0.15, reach: 86, band: 'high', dmg: 6, push: 150, stun: 0.3, lunge: 70, chain: { punch: 'punch2', kick: 'kick' } },
    punch2: { start: 0.06, active: 0.08, rec: 0.16, reach: 88, band: 'high', dmg: 7, push: 180, stun: 0.32, lunge: 60, chain: { punch: 'hook', kick: 'kick' } },
    hook: { start: 0.1, active: 0.09, rec: 0.26, reach: 90, band: 'high', dmg: 10, push: 380, stun: 0.5, knock: true, lunge: 90 },
    kick: { start: 0.14, active: 0.1, rec: 0.24, reach: 106, band: 'mid', dmg: 11, push: 320, stun: 0.4, lunge: 110 },
    sweep: { start: 0.12, active: 0.12, rec: 0.3, reach: 104, band: 'low', dmg: 8, push: 140, stun: 0.5, knock: true, low: true },
    airkick: { start: 0.05, active: 0.3, rec: 0.08, reach: 94, band: 'mid', dmg: 10, push: 260, stun: 0.38 },
    // The finisher: a short lunge that only works when the other fighter is nearly out.
    fin: { start: 0.16, active: 0.14, rec: 0.55, reach: 112, band: 'all', dmg: 0, fin: true, lunge: 300 },
    toss: { start: 0.09, active: 0, rec: 0.18, proj: 'toss' },
    lob: { start: 0.14, active: 0, rec: 0.24, proj: 'lob' },
    upper: { start: 0.07, active: 0.26, rec: 0.42, reach: 96, band: 'all', dmg: 20, push: 360, stun: 0.6, knock: true, launch: true, special: true, inv: true },
    slide: { start: 0.1, active: 0.42, rec: 0.32, reach: 70, band: 'low', dmg: 17, push: 340, stun: 0.6, knock: true, special: true, dash: 1150 },
    boulder: { start: 0.24, active: 0, rec: 0.4, proj: 'boulder', special: true },
  };
  SG.ATK = ATK;

  class Fighter {
    constructor(side, charId, ctrl) {
      this.side = side;
      this.id = charId;
      this.c = SG.CHARS[charId];
      this.ctrl = ctrl;
      this.rounds = 0;
      this.stats = { throws: 0, hits: 0, landed: 0, best: 0 };
      this.reset();
    }
    reset() {
      this.x = this.side ? W - 360 : 360;
      this.y = 0;
      this.vx = 0;
      this.vy = 0;
      this.facing = this.side ? -1 : 1;
      this.hp = this.c.hp;
      this.trail = this.hp;
      this.trailT = 0;
      this.meter = 0;
      this.ammo = 3;
      this.scoopT = 0;
      this.state = 'idle';
      this.atk = null;
      this.stun = 0;
      this.downT = 0;
      this.inv = 0;
      this.duck = 0;
      this.walk = 0;
      this.flash = 0;
      this.hurt = 0;
      this.shield = 0;
      this.frozen = false;
      this.freezeT = 0;
      this.happy = false;
      this.combo = 0;
      this.comboT = 0;
      this.throwCool = 0;
      this.airAtk = false;
      this.triple = false;
      this.sq = 1;
      this.sqv = 0;
      this.arm = 0.3;
      this.kick = 0;
      this.kext = 0;
      this.punch = 0;
      this.buried = null;
      this.tilt = 0;
      this.blinkT = SG.rand(1.5, 4);
      this.blink = false;
      this.intent = { mx: 0, duck: false, block: false };
    }
    get max() {
      return this.c.hp;
    }
    get grounded() {
      return this.y <= 0.01 && this.vy <= 0;
    }
    // Heights above the ground (y up), x in world units.
    hurtbox() {
      const h = this.state === 'down' ? 42 : this.state === 'atk' && this.atk.type === 'slide' ? 50 : this.c.h * (1 - (1 - this.c.duckH) * this.duck);
      return { l: this.x - this.c.w * 0.75, r: this.x + this.c.w * 0.75, b: this.y, t: this.y + h };
    }
    take(k) {
      return this.ctrl.take ? this.ctrl.take(k) : false;
    }
    startAtk(type, m) {
      const a = ATK[type];
      this.atk = { type, a, t: 0, hit: false, blocked: false, spawned: false };
      this.state = 'atk';
      if (a.special) {
        this.meter = 0;
        m.emit('special', { p: this, name: this.c.specialName });
      }
      if (this.grounded && !a.dash && !a.lunge) this.vx *= 0.25;
      m.emit('swing', { p: this, type });
    }
    update(d, m) {
      const c = this.c, it = this.intent, op = m.players[1 - this.side];
      this.hurt = Math.max(0, this.hurt - d * 2.6);
      this.flash = Math.max(0, this.flash - d * 6);
      this.shield = Math.max(0, this.shield - d * 4);
      this.inv -= d;
      this.throwCool -= d;
      this.comboT -= d;
      if (this.comboT <= 0) this.combo = 0;
      this.sqv += (1 - this.sq) * 220 * d;
      this.sqv *= Math.max(0, 1 - 12 * d);
      this.sq += this.sqv * d;
      // The red-orange part of the health bar drains behind the real value.
      this.trailT -= d;
      if (this.trailT <= 0) this.trail = SG.approach(this.trail, this.hp, d * 60);
      this.blinkT -= d;
      if (this.blinkT < 0) {
        this.blink = true;
        if (this.blinkT < -0.13) {
          this.blink = false;
          this.blinkT = SG.rand(2, 4.5);
        }
      }
      // Body physics
      if (this.y > 0 || this.vy > 0) {
        this.vy -= GRAV * d;
        this.y += this.vy * d;
        if (this.y <= 0) {
          this.y = 0;
          if (this.vy < -500) {
            this.sqv = 6;
            SG.fx.splat(this.x, GROUND - 2);
            m.emit('land', { p: this });
          }
          this.vy = 0;
          this.airAtk = false;
          if (this.state === 'jump') this.state = 'idle';
          if (this.state === 'atk' && this.atk.type === 'airkick') {
            this.atk = null;
            this.state = 'idle';
          }
        }
      }
      this.x += this.vx * d;
      if (this.x < LEFT || this.x > RIGHT) {
        this.x = SG.clamp(this.x, LEFT, RIGHT);
        this.vx = 0;
      }
      if (this.frozen) {
        this.freezeT += d;
        this.vx *= Math.max(0, 1 - 6 * d);
        this.duck = SG.approach(this.duck, 0, d * 4);
        return;
      }
      const playing = m.state === 'play';
      switch (this.state) {
        case 'stun':
          this.stun -= d;
          if (this.grounded) this.vx *= Math.max(0, 1 - 7 * d);
          if (this.stun <= 0) this.state = this.grounded ? 'idle' : 'jump';
          break;
        case 'down':
          this.downT += d;
          if (this.grounded) this.vx *= Math.max(0, 1 - 6 * d);
          if (this.grounded && this.downT > 0.95) {
            this.state = 'idle';
            this.inv = 0.45;
          }
          break;
        case 'atk':
          this.updateAttack(d, m, op);
          break;
        case 'win':
          this.vx = 0;
          break;
        default:
          if (playing) this.control(d, m);
          else {
            this.vx *= Math.max(0, 1 - 10 * d);
            if (this.grounded && this.state !== 'win') this.state = 'idle';
          }
      }
      // Face the other fighter whenever free to turn.
      if (this.grounded && (this.state === 'idle' || this.state === 'walk' || this.state === 'duck' || this.state === 'block')) {
        const f = Math.sign(op.x - this.x);
        if (f) this.facing = f;
      }
      this.duck = SG.approach(this.duck, this.state === 'duck' || (this.state === 'atk' && (this.atk.type === 'sweep' || this.atk.type === 'slide')) ? 1 : 0, d * 12);
      // Ducking scoops snow for more snowballs.
      if (this.state === 'duck' && this.ammo < 3) {
        this.scoopT += d;
        if (this.scoopT >= c.scoop + 0.1) {
          this.scoopT = 0;
          this.ammo++;
          m.emit('scoop', { p: this });
        }
      } else this.scoopT = 0;
      if (this.state === 'walk') this.walk += d * Math.abs(this.vx) / 24;
      if (this.meter >= 100 && Math.random() < d * 5) SG.fx.sparkle(this.x + SG.rand(-30, 30), GROUND - this.y - SG.rand(20, c.h), 1, '#bfefff');
      this.animate(d, m);
    }
    control(d, m) {
      const c = this.c, it = this.intent;
      if (this.take('special')) {
        if (this.grounded && m.canFinish(this)) return this.startAtk('fin', m);
        if (this.meter >= 100 && this.grounded) return this.startAtk(c.special, m);
        m.emit('deny', { p: this, why: 'special' });
      }
      if (this.grounded) {
        if (this.take('jump')) {
          this.vy = c.jump * (1 - 0.08 * m.storm);
          this.y = 0.01;
          this.vx = it.mx * c.speed * 1.05;
          this.state = 'jump';
          this.sqv = -6;
          m.emit('jump', { p: this });
          return;
        }
        if (this.take('kick')) return this.startAtk(it.duck ? 'sweep' : 'kick', m);
        if (this.take('punch')) return this.startAtk('punch', m);
        if (this.take('throw')) {
          if (this.ammo > 0) return this.startAtk(this.ctrl.lob ? 'lob' : 'toss', m);
          m.emit('deny', { p: this, why: 'ammo' });
        }
        if (it.block) {
          this.state = 'block';
          this.vx *= Math.max(0, 1 - 14 * d);
          return;
        }
        if (it.duck) {
          this.state = 'duck';
          this.vx = 0;
          return;
        }
        if (it.mx) {
          this.state = 'walk';
          const back = Math.sign(it.mx) !== this.facing;
          this.vx = it.mx * c.speed * (back ? 0.78 : 1) * (1 - 0.22 * m.storm);
        } else {
          this.state = 'idle';
          this.vx = SG.approach(this.vx, 0, d * 3000);
        }
      } else {
        if (!this.airAtk && (this.take('kick') || this.take('punch'))) {
          this.airAtk = true;
          return this.startAtk('airkick', m);
        }
        if (this.take('throw') && this.ammo > 0) return this.startAtk('toss', m);
        this.vx = SG.clamp(this.vx + it.mx * c.speed * 2.5 * d, -c.speed * 1.1, c.speed * 1.1);
        this.state = 'jump';
      }
    }
    updateAttack(d, m, op) {
      const k = this.atk, a = k.a;
      k.t += d * (1 - 0.15 * m.storm);
      const t0 = a.start, t1 = a.start + (a.active || 0), end = t1 + a.rec;
      if (a.lunge && k.t < t1) this.vx = this.facing * a.lunge;
      else if (this.grounded && !a.dash) this.vx *= Math.max(0, 1 - 12 * d);
      if (a.dash) this.vx = k.t < t0 ? this.facing * 200 : k.t < t1 ? this.facing * a.dash : this.vx * Math.max(0, 1 - 8 * d);
      if (a.launch && k.t >= t0 && !k.rose) {
        k.rose = true;
        this.vy = 820;
        this.y = 0.01;
        this.vx = this.facing * 120;
      }
      if (a.inv && k.t < t1) this.inv = Math.max(this.inv, 0.02);
      if (a.proj && !k.spawned && k.t >= t0) {
        k.spawned = true;
        m.spawnProj(this, a.proj);
      }
      if (a.dash && k.t >= t0 && k.t < t1 && Math.random() < d * 40) SG.fx.scoopBits(this.x - this.facing * 20);
      if (a.reach && !k.hit && k.t >= t0 && k.t < t1) m.checkHit(this, op);
      // A landed punch can chain into the next hit of a combo.
      if (a.chain && k.hit && !k.blocked && k.t >= t1 - 0.02) {
        if (a.chain.punch && this.take('punch')) return this.startAtk(a.chain.punch, m);
        if (a.chain.kick && this.take('kick')) return this.startAtk(a.chain.kick, m);
      }
      if (k.t >= end) {
        this.atk = null;
        this.state = this.grounded ? 'idle' : 'jump';
      }
    }
    animate(d, m) {
      const k = this.atk;
      let arm = 0.3 + Math.sin(m.clock * 2 + this.side) * 0.06, kick = 0, kext = 0, punch = 0, tilt = 0, rate = 14, snap = false;
      switch (this.state) {
        case 'walk':
          arm = 0.35 + Math.sin(this.walk) * 0.45;
          break;
        case 'duck':
          arm = this.ammo < 3 ? 1 + Math.sin(m.clock * 13) * 0.55 : 0.7;
          break;
        case 'block':
          arm = 2.45;
          break;
        case 'jump':
          arm = 2.3;
          break;
        case 'stun':
          // Knocked back by the hit: head snaps away, arms fly up.
          arm = 2.6;
          tilt = -0.32 * Math.min(1, this.stun * 4 + 0.3);
          break;
        case 'down': {
          const u = this.downT > 0.72 ? 1 - (this.downT - 0.72) / 0.23 : Math.min(1, this.downT * 6);
          tilt = -1.35 * SG.clamp(u, 0, 1);
          arm = 2.6;
          break;
        }
        case 'win':
          arm = 2.8 + Math.sin(m.clock * 11) * 0.35;
          break;
        case 'atk': {
          const a = k.a, ph = k.t < a.start ? 'start' : k.t < a.start + (a.active || 0) ? 'active' : 'rec';
          const recU = ph === 'rec' ? SG.clamp((k.t - a.start - (a.active || 0)) / a.rec, 0, 1) : 0;
          rate = 30;
          // Strikes snap to full reach on the first active frame, so the limb is out when the hit lands.
          snap = ph === 'active';
          const nanaKick = this.id === 'nana' && (k.type === 'kick' || k.type === 'sweep' || k.type === 'airkick');
          if (k.type === 'punch' || k.type === 'punch2' || k.type === 'hook' || nanaKick) {
            const high = k.type === 'hook' ? 1.95 : nanaKick ? (k.type === 'sweep' ? 1.05 : 1.3) : 1.6;
            if (ph === 'start') {
              arm = -0.35;
              punch = 0;
              tilt = -0.1;
            } else if (ph === 'active') {
              arm = high;
              punch = 1;
              tilt = nanaKick ? 0.3 : 0.17;
            } else {
              arm = SG.lerp(high - 0.2, 0.5, recU);
              punch = 0.55 * (1 - recU);
              tilt = 0.12 * (1 - recU);
            }
          } else if (k.type === 'kick' || k.type === 'sweep' || k.type === 'airkick') {
            const full = k.type === 'sweep' ? 0.85 : k.type === 'airkick' ? 0.8 : 1;
            if (ph === 'start') {
              kick = 0.8;
              kext = 0;
              tilt = -0.14;
            } else if (ph === 'active') {
              kick = full;
              kext = 1;
              tilt = k.type === 'kick' ? -0.24 : -0.08;
            } else {
              kick = full * (1 - recU * 0.6);
              kext = 0.5 * (1 - recU);
              tilt = -0.1 * (1 - recU);
            }
            arm = ph === 'start' ? 0.9 : -0.6;
          } else if (k.type === 'fin') {
            arm = ph === 'start' ? -0.6 : 1.7;
            punch = ph === 'start' ? 0 : 1;
            tilt = ph === 'start' ? -0.16 : 0.22;
          } else if (k.type === 'toss' || k.type === 'lob' || k.type === 'boulder') {
            arm = ph === 'start' ? -2.3 : 1.9;
            snap = false;
          } else if (k.type === 'upper') {
            arm = ph === 'start' ? 0.8 : Math.PI - 0.15;
            punch = ph === 'start' ? 0 : 1;
          } else if (k.type === 'slide') {
            tilt = ph === 'start' ? 0.3 : ph === 'active' ? 1.25 : 0.4;
            arm = 1.6;
            kick = ph === 'active' ? 0.6 : 0;
            kext = kick;
          }
          break;
        }
      }
      if (snap) {
        this.arm = arm;
        this.kick = kick;
        this.kext = kext;
        this.punch = punch;
        this.tilt += (tilt - this.tilt) * Math.min(1, 40 * d);
        return;
      }
      this.arm += (arm - this.arm) * Math.min(1, rate * d);
      this.kick += (kick - this.kick) * Math.min(1, 30 * d);
      this.kext += (kext - this.kext) * Math.min(1, 30 * d);
      this.punch += (punch - this.punch) * Math.min(1, 30 * d);
      this.tilt += (tilt - this.tilt) * Math.min(1, 16 * d);
    }
  }

  class Fight {
    constructor(opts) {
      this.on = opts.on || (() => {});
      this.attract = !!opts.attract;
      this.players = [new Fighter(0, opts.p0, opts.c0), new Fighter(1, opts.p1, opts.c1)];
      this.walls = [];
      this.projs = [];
      this.pups = [];
      this.round = 1;
      this.clock = 0;
      this.timeScale = 1;
      this.hitStop = 0;
      this.winner = null;
      this.startRound();
    }
    emit(e, d) {
      this.on(e, d || {}, this);
    }
    startRound() {
      for (const p of this.players) p.reset();
      this.projs.length = 0;
      this.pups.length = 0;
      this.time = 0;
      this.wind = 0;
      this.gust = null;
      this.nextGust = 18;
      this.gustWarned = false;
      this.thawOn = false;
      this.thaw = 0;
      this.nextPup = SG.rand(12, 16);
      // Most rounds a blizzard rolls in for a while, then clears.
      this.storm = 0;
      this.stormPhase = null;
      this.stormAt = this.attract || Math.random() < 0.8 ? SG.rand(8, 18) : 999;
      this.stormLen = SG.rand(10, 13);
      this.stormDir = Math.random() < 0.5 ? -1 : 1;
      this.finish = null;
      this.punchCam = 0;
      this.state = 'intro';
      this.stateT = 0;
      this.focus = null;
      this.timeScale = 1;
      this.emit('round', { round: this.round });
    }
    handPoint(p) {
      return { x: p.x + p.facing * (p.c.w * 0.6), y: GROUND - p.y - p.c.h * 0.7 };
    }
    spawnProj(p, kind) {
      const op = this.players[1 - p.side];
      const H = this.handPoint(p);
      const add = (o) => this.projs.push(Object.assign({ owner: p, alive: true, t: 0, trail: [], rot: 0 }, o));
      if (kind === 'boulder') {
        add({ kind, x: p.x + p.facing * 70, y: GROUND - 36, vx: p.facing * 560, vy: 0, g: 0, r: 36, dmg: 18, push: 380, stun: 0.6, knock: true });
        this.emit('boulder', { p });
        return;
      }
      const tri = p.triple;
      p.triple = false;
      p.ammo--;
      p.stats.throws++;
      p.throwCool = 0.2;
      const spread = tri ? [-1, 0, 1] : [0];
      for (const s of spread) {
        if (kind === 'toss') {
          const sl = 1 - 0.32 * this.storm;
          add({ kind, x: H.x, y: H.y, vx: p.facing * 1000 * sl, vy: (-150 + s * 120) * sl, g: 450 * sl * sl, r: 10, dmg: tri ? 4 : 5, push: 130, stun: 0.24 });
        } else {
          const T = 0.82 * (1 + 0.35 * this.storm);
          const tx = op.x + s * 40, ty = GROUND - op.y - op.c.h * 0.55;
          const vx = SG.clamp((tx - H.x) / T, -1150, 1150);
          const vy = (ty - H.y - 0.5 * 1400 * T * T) / T;
          add({ kind, x: H.x, y: H.y, vx, vy, g: 1400, nowind: true, r: 13.5, dmg: tri ? 7 : 10, push: 240, stun: 0.42 });
        }
      }
      this.emit('throw', { p, big: kind === 'lob' });
    }
    // Does this fighter's attack touch the other one right now?
    checkHit(att, tgt) {
      if (tgt.inv > 0 || tgt.frozen) return;
      const a = att.atk.a, c = att.c;
      const front = att.x + att.facing * c.w * 0.25;
      const reach = a.reach * (c.reach || 1);
      const x0 = Math.min(front, front + att.facing * reach), x1 = Math.max(front, front + att.facing * reach);
      const band = BANDS[a.band];
      const y0 = att.y + c.h * band[0], y1 = att.y + c.h * band[1];
      const hb = tgt.hurtbox();
      if (x1 < hb.l || x0 > hb.r || y1 < hb.b || y0 > hb.t) return;
      if (a.low && !tgt.grounded) return;
      const px = SG.clamp(front + att.facing * reach * 0.9, hb.l, hb.r);
      const py = GROUND - SG.clamp((y0 + y1) / 2, hb.b, hb.t);
      att.atk.hit = true;
      if (a.fin) {
        // Blocking stops a finisher, so the one who is nearly out still has a way to survive.
        if (tgt.state === 'block' && tgt.grounded) {
          att.atk.blocked = true;
          tgt.shield = 1;
          SG.fx.sparkle(px, py, 10, '#bfefff');
          this.hitStop = 0.05;
          this.emit('block', { p: tgt });
          return;
        }
        return this.startFinish(att, tgt);
      }
      this.resolveHit(att, tgt, a, px, py, att.facing, false);
      if (att.atk) att.atk.blocked = tgt.state === 'block';
    }
    resolveHit(att, tgt, a, px, py, dir, proj) {
      const blocked = tgt.state === 'block' && tgt.grounded && (proj ? -dir === tgt.facing : (Math.sign(att.x - tgt.x) || -dir) === tgt.facing);
      const base = a.dmg * att.c.dmg;
      if (blocked) {
        const dmg = base * 0.12;
        tgt.hp = Math.max(1, tgt.hp - dmg);
        tgt.trailT = 0.5;
        tgt.vx = dir * a.push * 0.55;
        tgt.shield = 1;
        if (!proj) att.vx = -dir * 90;
        tgt.meter = Math.min(100, tgt.meter + 4);
        SG.fx.sparkle(px, py, 8, '#bfefff');
        this.hitStop = 0.035;
        this.emit('block', { p: tgt });
        return;
      }
      const dmg = Math.max(1, Math.round(base));
      tgt.hp = Math.max(0, tgt.hp - dmg);
      tgt.trailT = 0.6;
      tgt.hurt = 1;
      tgt.flash = 1;
      tgt.sqv = 7;
      tgt.atk = null;
      att.combo = att.comboT > 0 ? att.combo + 1 : 1;
      att.comboT = proj ? 0.6 : 0.9;
      att.stats.hits++;
      att.stats.best = Math.max(att.stats.best, att.combo);
      att.meter = Math.min(100, att.meter + dmg * 1.5);
      tgt.meter = Math.min(100, tgt.meter + dmg * 0.9);
      const knock = a.knock || !tgt.grounded || att.combo >= 4;
      if (knock) {
        tgt.state = 'down';
        tgt.downT = 0;
        tgt.vy = a.launch ? 950 : 560;
        tgt.y = Math.max(tgt.y, 0.01);
        tgt.vx = dir * a.push * 0.9;
      } else {
        tgt.state = 'stun';
        tgt.stun = a.stun;
        tgt.vx = dir * a.push;
      }
      const big = dmg >= 10;
      SG.fx.puff(px, py, big, dir);
      SG.fx.impact(px, py, big || !proj, dir);
      if (!proj) for (let i = 0; i < (big ? 2 : 1); i++) SG.fx.sparkle(px, py, 6, '#d8f6ff');
      SG.fx.addShake(big ? 0.55 : proj ? 0.22 : 0.3);
      SG.fx.text(tgt.x, GROUND - tgt.y - tgt.c.h - 30, `-${dmg}`, '#ffe07a', big ? 40 : 32);
      if (att.combo >= 2) SG.fx.text(att.x, GROUND - att.y - att.c.h - 70, `${att.combo} hit combo!`, '#bfefff', 30 + Math.min(att.combo, 6) * 2, 'combo' + att.side);
      this.hitStop = big ? 0.11 : proj ? 0.05 : 0.075;
      if (!proj) this.punchCam = big ? 1 : 0.5;
      this.emit('hit', { target: tgt, att, big, proj });
      if (tgt.hp <= 0) this.knockout(tgt);
    }
    update(dt) {
      this.clock += dt;
      if (this.hitStop > 0) {
        this.hitStop -= dt;
        return 0;
      }
      this.punchCam = Math.max(0, this.punchCam - dt * 5);
      if (this.state === 'ko' && this.stateT < 0.9 && !this.finish) this.timeScale = 0.3;
      else this.timeScale = SG.approach(this.timeScale, 1, dt * 1.4);
      const d = dt * this.timeScale;
      this.stateT += dt;
      if (this.state === 'intro' && this.stateT >= 1.6) {
        this.state = 'play';
        this.stateT = 0;
        this.emit('go');
      }
      for (const p of this.players) {
        if (this.state === 'play') p.ctrl.update(d, this, p);
        else if (p.ctrl.idle) p.ctrl.idle(d);
      }
      if (this.state === 'play') {
        this.time += d;
        this.schedule(d);
      } else this.weather(0);
      if (this.state === 'finish') this.updateFinish(d);
      for (const p of this.players) p.update(d, this);
      this.separate();
      const steps = Math.max(1, Math.ceil(d / (1 / 120)));
      for (let i = 0; i < steps; i++) this.stepProjs(d / steps);
      this.projs = this.projs.filter((b) => b.alive);
      for (const u of this.pups) {
        u.t += d;
        u.x += u.vx * d;
        u.y = u.baseY + Math.sin(u.t * 2.2) * 14;
      }
      this.pups = this.pups.filter((u) => !u.gone && u.x > -100 && u.x < W + 100);
      if (this.state === 'ko' && this.stateT > 2.8) {
        if (this.winner && this.winner.rounds >= SG.ROUNDS_TO_WIN) {
          this.state = 'end';
          this.stateT = 0;
          this.emit('end', { winner: this.winner, loser: this.players[1 - this.winner.side] });
        } else {
          this.round++;
          this.startRound();
        }
      }
      return d;
    }
    // Fighters can't walk through each other, but can jump over.
    separate() {
      const [a, b] = this.players;
      if (a.state === 'down' || b.state === 'down' || this.state === 'finish') return;
      if (Math.abs(a.y - b.y) > 70) return;
      const min = (a.c.w + b.c.w) * 1.2;
      const dx = b.x - a.x;
      if (Math.abs(dx) < min) {
        const push = (min - Math.abs(dx)) / 2;
        const s = Math.sign(dx) || (a.side ? -1 : 1);
        a.x = SG.clamp(a.x - s * push, LEFT, RIGHT);
        b.x = SG.clamp(b.x + s * push, LEFT, RIGHT);
      }
    }
    // Can this fighter end the round with a finisher right now?
    canFinish(p) {
      const op = this.players[1 - p.side];
      return this.state === 'play' && op.hp > 0 && op.hp <= op.max * SG.FIN_HP && !op.frozen && Math.abs(op.x - p.x) < 260;
    }
    weather(d) {
      if (this.stormPhase === null && this.time >= this.stormAt - 2) {
        this.stormPhase = 'warn';
        this.emit('stormWarn');
      }
      if (this.stormPhase === 'warn' && this.time >= this.stormAt) {
        this.stormPhase = 'on';
        this.emit('storm');
      }
      if (this.stormPhase === 'on' && this.time >= this.stormAt + this.stormLen) {
        this.stormPhase = 'off';
        this.emit('stormEnd');
      }
      const target = this.stormPhase === 'on' ? 1 : 0;
      this.storm = SG.approach(this.storm, target, d / (target ? 2.2 : 2.6));
    }
    schedule(d) {
      this.weather(d);
      if (!this.gust && this.stormPhase !== 'on' && this.stormPhase !== 'warn' && !this.gustWarned && !this.gustWarned && this.time >= this.nextGust - 1.2) {
        this.gustWarned = true;
        this.gustDir = Math.random() < 0.5 ? -1 : 1;
        this.emit('gustWarn', { dir: this.gustDir });
      }
      if (!this.gust && this.time >= this.nextGust && this.nextGust < SG.ROUND_TIME - 5) {
        this.gust = { t: 0, dir: this.gustDir || 1, str: SG.rand(220, 360), dur: 5 };
        this.emit('gust', this.gust);
      }
      if (this.gust) {
        const g = this.gust;
        g.t += d;
        const env = Math.min(1, g.t / 0.8, (g.dur - g.t) / 0.8);
        this.wind = g.dir * g.str * Math.max(0, env);
      } else if (this.storm > 0) {
        this.wind = this.stormDir * 140 * this.storm;
        if (Math.random() < d * 30 * this.storm) SG.fx.gustFlake(this.stormDir, this.storm);
      } else this.wind = 0;
      if (this.gust) {
        const g = this.gust;
        if (Math.random() < d * 40) SG.fx.leaf(g.dir > 0 ? SG.rand(-320, -80) : SG.rand(W + 80, W + 320), SG.rand(120, GROUND - 20), this.wind * 1.4);
        if (g.t >= g.dur) {
          this.gust = null;
          this.wind = 0;
          this.nextGust += 20;
          this.gustWarned = false;
        }
      }
      if (this.time >= this.nextPup && this.pups.length === 0 && this.time < SG.ROUND_TIME - 8) {
        const dir = Math.random() < 0.5 ? 1 : -1;
        this.pups.push({ type: Math.random() < 0.5 ? 'cocoa' : 'triple', x: dir > 0 ? -60 : W + 60, baseY: SG.rand(250, 320), y: 0, vx: dir * SG.rand(100, 130), t: 0 });
        this.nextPup = this.time + SG.rand(14, 20);
      }
      if (this.time >= SG.ROUND_TIME) this.timeout();
    }
    stepProjs(h) {
      for (const b of this.projs) {
        if (!b.alive) continue;
        b.vy += b.g * h;
        if (b.kind !== 'boulder' && !(b.nowind && this.storm > 0 && !this.gust)) b.vx += this.wind * h;
        b.x += b.vx * h;
        b.y += b.vy * h;
        b.t += h;
        b.rot += (b.vx / b.r) * h;
        b.trailT = (b.trailT || 0) + h;
        if (b.trailT > 1 / 60 && b.kind !== 'boulder') {
          b.trailT = 0;
          b.trail.push(b.x, b.y);
          if (b.trail.length > 14) b.trail.splice(0, 2);
        }
        const tgt = this.players[1 - b.owner.side];
        if (!tgt.frozen && tgt.inv <= 0 && this.state !== 'end') {
          const hb = tgt.hurtbox();
          const top = GROUND - hb.t, bot = GROUND - hb.b;
          const cx = SG.clamp(b.x, hb.l, hb.r), cy = SG.clamp(b.y, top, bot);
          if ((b.x - cx) ** 2 + (b.y - cy) ** 2 < b.r * b.r) {
            b.alive = false;
            this.resolveHit(b.owner, tgt, b, b.x, b.y, Math.sign(b.vx) || b.owner.facing, true);
            continue;
          }
        }
        for (const o of this.projs) {
          if (o === b || !o.alive || o.owner === b.owner) continue;
          if ((o.x - b.x) ** 2 + (o.y - b.y) ** 2 < (o.r + b.r) ** 2) {
            if (o.kind === 'boulder' && b.kind !== 'boulder') b.alive = false;
            else if (b.kind === 'boulder' && o.kind !== 'boulder') o.alive = false;
            else o.alive = b.alive = false;
            SG.fx.sparkle((o.x + b.x) / 2, (o.y + b.y) / 2, 10, '#bfefff');
            SG.fx.puff((o.x + b.x) / 2, (o.y + b.y) / 2, false);
            this.emit('clash');
            break;
          }
        }
        if (!b.alive) continue;
        for (const u of this.pups) {
          if (!u.gone && (u.x - b.x) ** 2 + (u.y - b.y) ** 2 < (30 + b.r) ** 2) {
            u.gone = true;
            if (b.kind !== 'boulder') b.alive = false;
            const p = b.owner;
            if (u.type === 'cocoa') {
              p.hp = Math.min(p.max, p.hp + 30);
              p.trail = Math.max(p.trail, p.hp);
              SG.fx.text(p.x, GROUND - p.y - p.c.h - 40, 'Hot cocoa! +30', '#ffd15c', 32);
            } else {
              p.triple = true;
              SG.fx.text(p.x, GROUND - p.y - p.c.h - 40, 'Triple toss!', '#ffd15c', 32);
            }
            SG.fx.sparkle(u.x, u.y, 16, '#ffd15c');
            this.emit('power', { p, type: u.type });
          }
        }
        if (!b.alive) continue;
        if (b.kind === 'boulder') {
          if (Math.random() < h * 30) SG.fx.scoopBits(b.x - Math.sign(b.vx) * 20);
          if (b.x < -80 || b.x > W + 80) b.alive = false;
        } else if (b.y + b.r >= GROUND) {
          b.alive = false;
          SG.fx.splat(b.x, GROUND - 2);
          this.emit('splat');
        } else if (b.x < -260 || b.x > W + 260) b.alive = false;
      }
    }
    // The finisher connected: everything stops while snow piles onto the loser.
    startFinish(att, tgt) {
      if (this.state !== 'play') return;
      this.finish = { att, tgt, type: att.c.fin, name: att.c.finName, t: 0 };
      this.state = 'finish';
      this.stateT = 0;
      this.focus = tgt;
      this.projs.length = 0;
      tgt.atk = null;
      tgt.state = 'stun';
      tgt.stun = 99;
      tgt.vx = 0;
      tgt.hurt = 1;
      att.atk = null;
      att.state = 'idle';
      att.vx = 0;
      att.stats.fin = (att.stats.fin || 0) + 1;
      SG.fx.impact(tgt.x, GROUND - tgt.c.h * 0.55, true, att.facing);
      SG.fx.addShake(0.4);
      this.hitStop = 0.14;
      this.emit('finish', this.finish);
    }
    updateFinish(d) {
      const f = this.finish;
      f.t += d;
      const { att, tgt } = f;
      // The loser's life drains to nothing while the snow piles up.
      tgt.hp = Math.max(0, tgt.hp - d * tgt.max * 0.25);
      tgt.trailT = 0;
      if (f.type === 'snowman' && f.t < 1.4 && Math.random() < d * 30) SG.fx.scoopBits(SG.lerp(att.x, tgt.x, SG.clamp(f.t / 0.9, 0, 1)));
      if (f.type === 'wave' && f.t < 1.2 && Math.random() < d * 50) SG.fx.scoopBits(SG.lerp(att.x, tgt.x + tgt.facing * -40, SG.clamp(f.t / 0.8, 0, 1)));
      if (!f.thud && ((f.type === 'drop' && f.t > 0.75) || (f.type === 'snowman' && f.t > 0.9) || (f.type === 'wave' && f.t > 0.85))) {
        f.thud = true;
        SG.fx.puff(tgt.x, GROUND - 40, true, 0);
        SG.fx.puff(tgt.x, GROUND - 100, true, 0);
        SG.fx.addShake(0.7);
        this.emit('finishThud', f);
      }
      if (f.t >= 2.3) {
        tgt.hp = 0;
        tgt.stun = 0;
        this.state = 'play';
        this.knockout(tgt, f.type);
      }
    }
    knockout(loser, fin) {
      if (this.state !== 'play') return;
      const winner = this.players[1 - loser.side];
      loser.frozen = true;
      loser.freezeT = 0;
      loser.buried = fin || null;
      loser.hp = 0;
      loser.state = 'ko';
      loser.atk = null;
      winner.rounds++;
      winner.happy = true;
      winner.state = 'win';
      winner.atk = null;
      this.winner = winner;
      this.focus = loser;
      this.state = 'ko';
      this.stateT = 0;
      if (!fin) {
        SG.fx.shards(loser.x, GROUND - loser.y - loser.c.h * 0.5);
        SG.fx.addShake(0.8);
      } else SG.fx.confetti(loser.x, GROUND - 200);
      this.emit('ko', { winner, loser, fin });
    }
    timeout() {
      const [a, b] = this.players;
      const fa = a.hp / a.max, fb = b.hp / b.max;
      if (Math.abs(fa - fb) < 0.01) {
        this.state = 'ko';
        this.stateT = 0;
        this.winner = null;
        this.emit('draw');
      } else this.knockout(fa < fb ? a : b);
    }
  }

  SG.Fight = Fight;
})();
