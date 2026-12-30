// The rules of a match: players, snowballs, walls, wind, power-ups and rounds.
// Nothing here draws or plays sound; it only tells listeners what happened,
// so the same match can later run with online or keyboard players.
(() => {
  const SG = window.SG;
  const { W, GROUND, GRAVITY } = SG;

  class Player {
    constructor(side, charId, ctrl) {
      this.side = side;
      this.facing = side ? -1 : 1;
      this.x = side ? W - 200 : 200;
      this.id = charId;
      this.c = SG.CHARS[charId];
      this.ctrl = ctrl;
      this.rounds = 0;
      this.stats = { throws: 0, hits: 0 };
      this.reset();
    }
    reset() {
      this.ammo = 3;
      this.meter = 0;
      this.lastHit = -99;
      this.cool = 0;
      this.duck = 0;
      this.scoopT = 0;
      this.state = 'idle';
      this.stateT = 0;
      this.aim = null;
      this.triple = false;
      this.frozen = false;
      this.freezeT = 0;
      this.hurt = 0;
      this.flash = 0;
      this.sq = 1;
      this.sqv = 0;
      this.arm = 0.3;
      this.blinkT = SG.rand(1.5, 4);
      this.blink = false;
      this.happy = false;
      this.intent = { duck: false, aim: null, release: false };
    }
    get max() {
      return this.c.maxMeter;
    }
    hitbox() {
      const h = this.c.h * (1 - (1 - this.c.duckH) * this.duck);
      return { l: this.x - this.c.w, r: this.x + this.c.w, t: GROUND - h, b: GROUND };
    }
    update(d, m) {
      const c = this.c, it = this.intent;
      this.stateT += d;
      this.hurt = Math.max(0, this.hurt - d * 2.4);
      this.flash = Math.max(0, this.flash - d * 6);
      this.sqv += (1 - this.sq) * 220 * d;
      this.sqv *= Math.max(0, 1 - 12 * d);
      this.sq += this.sqv * d;
      if (this.frozen) {
        this.freezeT += d;
        this.duck = SG.approach(this.duck, 0, d * 4);
        return;
      }
      this.blinkT -= d;
      if (this.blinkT < 0) {
        this.blink = true;
        if (this.blinkT < -0.13) {
          this.blink = false;
          this.blinkT = SG.rand(2, 4.5);
        }
      }
      this.cool -= d;
      const playing = m.state === 'play';
      // Ducking behind the wall, and scooping snow while down there.
      const wantDuck = it.duck && playing && this.state !== 'throw';
      this.duck = SG.approach(this.duck, wantDuck ? 1 : 0, d * (c.id === 'pip' ? 15 : 10));
      if (this.duck > 0.7 && this.ammo < 3) {
        this.scoopT += d;
        if (this.scoopT >= c.scoop) {
          this.scoopT = 0;
          this.ammo++;
          m.emit('scoop', { p: this });
        }
      } else if (this.duck < 0.5) this.scoopT = 0;
      if (this.state === 'throw' && this.stateT > 0.3) this.state = 'idle';
      if (this.state === 'hit' && this.stateT > 0.32) this.state = 'idle';
      const canAim = playing && this.ammo > 0 && this.duck < 0.35;
      if (it.aim && canAim) {
        if (this.state !== 'aim' && (this.state !== 'throw' || this.stateT > 0.1)) {
          this.state = 'aim';
          this.stateT = 0;
        }
        if (this.state === 'aim') this.aim = it.aim;
      } else if (this.state === 'aim') {
        this.state = 'idle';
        this.aim = null;
      }
      if (it.release && this.state === 'aim' && this.cool <= 0 && this.aim) {
        m.throwFrom(this, this.aim);
        this.state = 'throw';
        this.stateT = 0;
        this.aim = null;
        this.cool = c.cool;
        it.release = false;
      }
      // The freeze meter thaws slowly after three seconds without a hit.
      if (playing && m.time - this.lastHit > 3 && this.meter > 0) this.meter = Math.max(0, this.meter - 7 * d);
      // Arm pose
      let target;
      if (this.state === 'aim') target = -2.2 - (this.aim ? this.aim.power * 0.4 : 0);
      else if (this.state === 'throw') target = this.stateT < 0.1 ? 1.9 : 0.5;
      else if (this.duck > 0.5) target = 1 + Math.sin(m.clock * 13) * 0.55;
      else if (this.state === 'hit') target = 2.5;
      else if (this.happy) target = 2.8 + Math.sin(m.clock * 11) * 0.35;
      else target = 0.3 + Math.sin(m.clock * 2 + this.side) * 0.06;
      const rate = this.state === 'throw' && this.stateT < 0.1 ? 45 : 14;
      this.arm += (target - this.arm) * Math.min(1, rate * d);
    }
  }

  class Match {
    constructor(opts) {
      this.on = opts.on || (() => {});
      this.attract = !!opts.attract;
      this.players = [new Player(0, opts.p0, opts.c0), new Player(1, opts.p1, opts.c1)];
      this.walls = [{ x: 305, hp: 3, melt: 0, hitT: 0 }, { x: W - 305, hp: 3, melt: 0, hitT: 0 }];
      this.balls = [];
      this.pups = [];
      this.round = 1;
      this.clock = 0;
      this.timeScale = 1;
      this.hitStop = 0;
      this.focus = null;
      this.winner = null;
      this.startRound();
    }
    emit(e, d) {
      this.on(e, d || {}, this);
    }
    startRound() {
      for (const p of this.players) p.reset();
      for (const w of this.walls) Object.assign(w, { hp: 3, melt: 0, hitT: 0 });
      this.balls.length = 0;
      this.pups.length = 0;
      this.time = 0;
      this.wind = 0;
      this.gust = null;
      this.nextGust = 20;
      this.gustWarned = false;
      this.thawOn = false;
      this.thaw = 0;
      this.nextPup = SG.rand(8, 12);
      this.state = 'intro';
      this.stateT = 0;
      this.focus = null;
      this.timeScale = 1;
      this.emit('round', { round: this.round });
    }
    launchPoint(p) {
      return { x: p.x + p.facing * (p.c.hand.x + 18), y: GROUND + p.c.hand.y - 30 };
    }
    throwFrom(p, aim) {
      const L = this.launchPoint(p);
      const sp = SG.speedFor(aim.power);
      const big = aim.power >= SG.BIG_POWER;
      const angles = p.triple ? [aim.angle - 0.11, aim.angle, aim.angle + 0.11] : [aim.angle];
      for (const a of angles) {
        this.balls.push({
          x: L.x, y: L.y,
          vx: Math.cos(a) * sp * p.facing, vy: -Math.sin(a) * sp,
          r: big ? 13 : 9.5, big, owner: p, tri: p.triple, alive: true, t: 0, trail: [],
        });
      }
      p.triple = false;
      p.ammo--;
      p.stats.throws++;
      p.sqv = -5;
      this.emit('throw', { p, big });
    }
    // Where a snowball would cross a given height, used by the computer to aim.
    static simLand(x, y, vx, vy, wind, ty) {
      const h = 1 / 120;
      for (let t = 0; t < 3; t += h) {
        vy += GRAVITY * h;
        vx += wind * h;
        x += vx * h;
        y += vy * h;
        if (vy > 0 && y >= ty) return x;
      }
      return x;
    }
    // Seconds until this ball hits the player, or null if it misses.
    predictHit(b, me) {
      let x = b.x, y = b.y, vx = b.vx, vy = b.vy;
      const h = 1 / 90;
      const hb = { l: me.x - me.c.w, r: me.x + me.c.w, t: GROUND - me.c.h };
      const wall = this.walls[me.side];
      for (let t = 0; t < 3; t += h) {
        vy += GRAVITY * h;
        vx += this.wind * h;
        x += vx * h;
        y += vy * h;
        if (wall.hp > 0 && Math.abs(x - wall.x) < SG.WALL_HW + b.r && y + b.r > SG.art.wallTop(wall.hp)) return null;
        if (x + b.r > hb.l && x - b.r < hb.r && y + b.r > hb.t) return t;
        if (y > GROUND) return null;
      }
      return null;
    }
    update(dt) {
      this.clock += dt;
      if (this.hitStop > 0) {
        this.hitStop -= dt;
        return 0;
      }
      if (this.state === 'ko' && this.stateT < 0.9) this.timeScale = 0.3;
      else this.timeScale = SG.approach(this.timeScale, 1, dt * 1.4);
      const d = dt * this.timeScale;
      this.stateT += dt;
      if (this.state === 'intro' && this.stateT >= 1.6) {
        this.state = 'play';
        this.stateT = 0;
        this.emit('go');
      }
      if (this.state === 'play') {
        this.time += d;
        this.schedule(d);
        for (const p of this.players) p.ctrl.update(d, this, p);
      } else {
        for (const p of this.players) {
          p.intent.duck = false;
          p.intent.aim = null;
          p.intent.release = false;
        }
      }
      for (const p of this.players) p.update(d, this);
      const steps = Math.max(1, Math.ceil(d / (1 / 120)));
      for (let i = 0; i < steps; i++) this.stepBalls(d / steps);
      this.balls = this.balls.filter((b) => b.alive);
      this.updatePups(d);
      for (const w of this.walls) {
        w.hitT = Math.max(0, w.hitT - dt);
        if (this.thawOn && w.melt < 1) {
          w.melt = Math.min(1, w.melt + d / 1.6);
          if (w.melt >= 1) w.hp = 0;
        }
      }
      if (this.thawOn) this.thaw = Math.min(1, this.thaw + d / 1.5);
      if (this.state === 'ko' && this.stateT > 2.7) {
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
    schedule(d) {
      // Harmattan gusts every 20 seconds, warned a second ahead.
      if (!this.gust && !this.gustWarned && this.time >= this.nextGust - 1.2) {
        this.gustWarned = true;
        this.gustDir = Math.random() < 0.5 ? -1 : 1;
        this.emit('gustWarn', { dir: this.gustDir });
      }
      if (!this.gust && this.time >= this.nextGust && this.nextGust < SG.ROUND_TIME - 5) {
        this.gust = { t: 0, dir: this.gustDir || 1, str: SG.rand(260, 420), dur: 5 };
        this.emit('gust', this.gust);
      }
      if (this.gust) {
        const g = this.gust;
        g.t += d;
        const env = Math.min(1, g.t / 0.8, (g.dur - g.t) / 0.8);
        this.wind = g.dir * g.str * Math.max(0, env);
        if (Math.random() < d * 40) SG.fx.leaf(g.dir > 0 ? SG.rand(-320, -80) : SG.rand(W + 80, W + 320), SG.rand(120, GROUND - 20), this.wind * 1.4);
        if (g.t >= g.dur) {
          this.gust = null;
          this.wind = 0;
          this.nextGust += 20;
          this.gustWarned = false;
        }
      }
      // Power-ups drift across the sky.
      if (this.time >= this.nextPup && this.pups.length === 0 && this.time < SG.ROUND_TIME - 8) {
        const dir = Math.random() < 0.5 ? 1 : -1;
        this.pups.push({ type: Math.random() < 0.5 ? 'cocoa' : 'triple', x: dir > 0 ? -60 : W + 60, baseY: SG.rand(170, 260), y: 0, vx: dir * SG.rand(110, 150), t: 0 });
        this.nextPup = this.time + SG.rand(12, 17);
      }
      if (!this.thawOn && this.time >= SG.THAW_AT) {
        this.thawOn = true;
        this.emit('thaw');
      }
      if (this.time >= SG.ROUND_TIME) this.timeout();
    }
    updatePups(d) {
      for (const u of this.pups) {
        u.t += d;
        u.x += u.vx * d;
        u.y = u.baseY + Math.sin(u.t * 2.2) * 16;
      }
      this.pups = this.pups.filter((u) => !u.gone && u.x > -100 && u.x < W + 100);
    }
    stepBalls(h) {
      for (const b of this.balls) {
        if (!b.alive) continue;
        b.vy += GRAVITY * h;
        b.vx += this.wind * h * (b.big ? 0.75 : 1);
        b.x += b.vx * h;
        b.y += b.vy * h;
        b.t += h;
        b.trailT = (b.trailT || 0) + h;
        if (b.trailT > 1 / 60) {
          b.trailT = 0;
          b.trail.push(b.x, b.y);
          if (b.trail.length > 16) b.trail.splice(0, 2);
        }
        // Walls (a thrower's own wall never blocks their throw)
        for (let i = 0; i < 2; i++) {
          const w = this.walls[i];
          if (i === b.owner.side || w.hp <= 0) continue;
          if (b.x + b.r > w.x - SG.WALL_HW && b.x - b.r < w.x + SG.WALL_HW && b.y + b.r > SG.art.wallTop(w.hp)) {
            w.hp--;
            w.hitT = 0.25;
            b.alive = false;
            SG.fx.puff(b.x, b.y, true, Math.sign(b.vx));
            SG.fx.addShake(0.15);
            this.emit('wall', { w });
            break;
          }
        }
        if (!b.alive) continue;
        const target = this.players[1 - b.owner.side];
        if (!target.frozen && this.state !== 'end') {
          const hb = target.hitbox();
          const cx = SG.clamp(b.x, hb.l, hb.r), cy = SG.clamp(b.y, hb.t, hb.b);
          if ((b.x - cx) ** 2 + (b.y - cy) ** 2 < b.r * b.r) {
            b.alive = false;
            this.applyHit(target, b);
            continue;
          }
        }
        for (const o of this.balls) {
          if (o === b || !o.alive || o.owner === b.owner) continue;
          if ((o.x - b.x) ** 2 + (o.y - b.y) ** 2 < (o.r + b.r) ** 2) {
            o.alive = b.alive = false;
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
            b.alive = false;
            const p = b.owner;
            if (u.type === 'cocoa') {
              p.meter *= 0.5;
              SG.fx.text(p.x, GROUND - p.c.h - 40, 'Hot cocoa!', '#ffd15c', 34);
            } else {
              p.triple = true;
              SG.fx.text(p.x, GROUND - p.c.h - 40, 'Triple toss!', '#ffd15c', 34);
            }
            SG.fx.sparkle(u.x, u.y, 16, '#ffd15c');
            this.emit('power', { p, type: u.type });
          }
        }
        if (!b.alive) continue;
        if (b.y + b.r >= GROUND) {
          b.alive = false;
          SG.fx.splat(b.x, GROUND - 2);
          this.emit('splat');
        } else if (b.x < -260 || b.x > W + 260) b.alive = false;
      }
    }
    applyHit(target, b) {
      const owner = b.owner;
      const dmg = Math.round((b.big ? 35 : 20) * owner.c.dmg * (this.thawOn ? 2 : 1) * (b.tri ? 0.6 : 1));
      target.meter = Math.min(target.max, target.meter + dmg);
      target.lastHit = this.time;
      target.hurt = 1;
      target.flash = 1;
      target.sqv = 7;
      target.state = 'hit';
      target.stateT = 0;
      target.aim = null;
      owner.stats.hits++;
      SG.fx.puff(b.x, b.y, b.big, Math.sign(b.vx));
      SG.fx.addShake(b.big ? 0.45 : 0.28);
      SG.fx.text(target.x, GROUND - target.c.h - 34, `+${dmg}%`, '#c8f1ff', b.big ? 40 : 32);
      this.hitStop = b.big ? 0.085 : 0.05;
      this.emit('hit', { target, big: b.big });
      if (target.meter >= target.max) this.knockout(target);
    }
    knockout(loser) {
      if (this.state !== 'play') return;
      const winner = this.players[1 - loser.side];
      loser.frozen = true;
      loser.freezeT = 0;
      loser.meter = loser.max;
      winner.rounds++;
      winner.happy = true;
      this.winner = winner;
      this.focus = loser;
      this.state = 'ko';
      this.stateT = 0;
      SG.fx.shards(loser.x, GROUND - loser.c.h * 0.5);
      SG.fx.addShake(0.8);
      this.emit('ko', { winner, loser });
    }
    timeout() {
      const [a, b] = this.players;
      const fa = a.meter / a.max, fb = b.meter / b.max;
      if (Math.abs(fa - fb) < 0.01) {
        this.state = 'ko';
        this.stateT = 0;
        this.winner = null;
        this.emit('draw');
      } else this.knockout(fa > fb ? a : b);
    }
  }

  SG.Match = Match;
})();
