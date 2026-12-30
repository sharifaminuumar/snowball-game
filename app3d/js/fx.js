// Particles, floating text and screen shake. Particles come from a fixed pool,
// so nothing is created or thrown away during play.
(() => {
  const SG = window.SG;
  const TAU = Math.PI * 2;
  const MAX = 420;
  const pool = [];
  for (let i = 0; i < MAX; i++) pool.push({ on: false });
  let cap = MAX;
  const texts = [];
  // Impact rings: a white flash, a ring that grows and streaks that fly out from a hit.
  const rings = [];

  function spawn(o) {
    for (let i = 0; i < cap; i++) {
      const p = pool[i];
      if (!p.on) {
        p.on = true;
        p.x = o.x; p.y = o.y;
        p.vx = o.vx || 0; p.vy = o.vy || 0;
        p.life = 0; p.max = o.max || 0.6;
        p.r = o.r || 4; p.kind = o.kind || 'puff';
        p.rot = o.rot || 0; p.vr = o.vr || 0;
        p.color = o.color || '#ffffff';
        p.g = o.g == null ? 900 : o.g;
        p.drag = o.drag == null ? 2 : o.drag;
        return p;
      }
    }
    return null;
  }

  const LEAF = ['#c9822e', '#e0a040', '#a8692b', '#d9b36c'];
  const CONF = ['#ff8a3d', '#f2b632', '#1f8a5b', '#e8433f', '#ffffff', '#8fd3ff'];

  SG.fx = {
    shake: 0,
    setQuality(q) {
      cap = q >= 2 ? MAX : q === 1 ? 260 : 150;
      for (let i = cap; i < MAX; i++) pool[i].on = false;
    },
    clear() {
      for (const p of pool) p.on = false;
      texts.length = 0;
      rings.length = 0;
      this.shake = 0;
    },
    addShake(a) {
      this.shake = Math.min(1, this.shake + a);
    },
    // A burst of snow where a snowball lands.
    puff(x, y, big, dir = 0) {
      const n = big ? 22 : 13;
      for (let i = 0; i < n; i++) {
        const a = Math.random() * TAU;
        const sp = SG.rand(80, big ? 420 : 300);
        spawn({ x, y, vx: Math.cos(a) * sp + dir * 120, vy: Math.sin(a) * sp - 120, r: SG.rand(2.5, big ? 7 : 5), max: SG.rand(0.4, 0.8), kind: 'chunk' });
      }
      for (let i = 0; i < (big ? 6 : 4); i++) {
        spawn({ x: x + SG.rand(-8, 8), y: y + SG.rand(-8, 8), vx: SG.rand(-40, 40), vy: SG.rand(-60, -10), r: SG.rand(10, big ? 22 : 16), max: SG.rand(0.35, 0.6), kind: 'cloud', g: -40 });
      }
    },
    impact(x, y, big, dir = 0) {
      if (rings.length > 6) rings.shift();
      const n = big ? 8 : 6, rays = [];
      for (let i = 0; i < n; i++) rays.push({ a: (i / n) * TAU + SG.rand(-0.25, 0.25) + (dir < 0 ? Math.PI : 0), l: SG.rand(0.7, 1.15) });
      rings.push({ x, y, big, life: 0, max: big ? 0.3 : 0.22, rays, dir });
    },
    // Snow streaks blown sideways in a blizzard.
    gustFlake(dir, k) {
      const x = dir > 0 ? SG.rand(-300, SG.W * 0.6) : SG.rand(SG.W * 0.4, SG.W + 300);
      spawn({ x, y: SG.rand(-200, SG.GROUND), vx: dir * SG.rand(700, 1100), vy: SG.rand(40, 140), r: SG.rand(10, 26) * (0.6 + k * 0.5), max: SG.rand(0.6, 1.1), kind: 'streak', g: 0, drag: 0 });
    },
    splat(x, y) {
      for (let i = 0; i < 9; i++) {
        spawn({ x, y, vx: SG.rand(-160, 160), vy: SG.rand(-260, -60), r: SG.rand(2, 4.5), max: SG.rand(0.3, 0.6), kind: 'chunk' });
      }
      spawn({ x, y: y - 4, r: 14, max: 0.4, kind: 'cloud', g: -20 });
    },
    sparkle(x, y, n = 8, color = '#ffffff') {
      for (let i = 0; i < n; i++) {
        const a = Math.random() * TAU, sp = SG.rand(60, 260);
        spawn({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, r: SG.rand(4, 8), max: SG.rand(0.4, 0.8), kind: 'star', g: 120, color, vr: SG.rand(-6, 6) });
      }
    },
    shards(x, y) {
      for (let i = 0; i < 26; i++) {
        const a = -Math.PI / 2 + SG.rand(-1.4, 1.4), sp = SG.rand(200, 620);
        spawn({ x: x + SG.rand(-30, 30), y: y + SG.rand(-60, 0), vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, r: SG.rand(5, 11), max: SG.rand(0.7, 1.3), kind: 'shard', rot: Math.random() * TAU, vr: SG.rand(-10, 10), color: Math.random() < 0.5 ? '#d8f3ff' : '#9fd8ff', drag: 1 });
      }
    },
    leaf(x, y, wind) {
      spawn({ x, y, vx: wind * SG.rand(0.9, 1.6), vy: SG.rand(-30, 40), r: SG.rand(4, 7), max: SG.rand(1.6, 2.6), kind: 'leaf', rot: Math.random() * TAU, vr: SG.rand(-8, 8), color: SG.pick(LEAF), g: 30, drag: 0.2 });
    },
    confetti(x, y) {
      for (let i = 0; i < 70; i++) {
        const a = -Math.PI / 2 + SG.rand(-1.1, 1.1), sp = SG.rand(300, 800);
        spawn({ x: x + SG.rand(-40, 40), y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, r: SG.rand(4, 8), max: SG.rand(1.5, 2.5), kind: 'conf', rot: Math.random() * TAU, vr: SG.rand(-12, 12), color: SG.pick(CONF), g: 500, drag: 1.6 });
      }
    },
    scoopBits(x) {
      for (let i = 0; i < 6; i++) spawn({ x: x + SG.rand(-14, 14), y: SG.GROUND - 4, vx: SG.rand(-90, 90), vy: SG.rand(-220, -90), r: SG.rand(2, 4), max: 0.45, kind: 'chunk' });
    },
    text(x, y, str, color = '#ffffff', size = 34, key = null) {
      if (key) for (let i = texts.length - 1; i >= 0; i--) if (texts[i].key === key) texts.splice(i, 1);
      texts.push({ x, y, str, color, size, life: 0, max: 1.1, key });
      if (texts.length > 12) texts.shift();
    },
    update(dt) {
      this.shake = Math.max(0, this.shake - dt * 2.2);
      for (let i = 0; i < cap; i++) {
        const p = pool[i];
        if (!p.on) continue;
        p.life += dt;
        if (p.life >= p.max) {
          p.on = false;
          continue;
        }
        p.vy += p.g * dt;
        const k = Math.max(0, 1 - p.drag * dt);
        p.vx *= k;
        if (p.kind !== 'chunk') p.vy *= k;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.rot += p.vr * dt;
        if (p.kind === 'chunk' && p.y > SG.GROUND + 4) {
          p.y = SG.GROUND + 4;
          p.vy *= -0.3;
          p.vx *= 0.6;
        }
        if (p.kind === 'leaf') p.vy += Math.sin(p.life * 6 + p.rot) * 40 * dt;
      }
      for (let i = rings.length - 1; i >= 0; i--) {
        rings[i].life += dt;
        if (rings[i].life > rings[i].max) rings.splice(i, 1);
      }
      for (let i = texts.length - 1; i >= 0; i--) {
        const t = texts[i];
        t.life += dt;
        t.y -= 50 * dt;
        if (t.life > t.max) texts.splice(i, 1);
      }
    },
    draw(ctx) {
      // Chunks and clouds share one colour, so they are batched into one path each.
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      for (let i = 0; i < cap; i++) {
        const p = pool[i];
        if (!p.on || p.kind !== 'chunk') continue;
        const r = p.r * (1 - (p.life / p.max) * 0.5);
        ctx.moveTo(p.x + r, p.y);
        ctx.arc(p.x, p.y, r, 0, TAU);
      }
      ctx.fill();
      for (let i = 0; i < cap; i++) {
        const p = pool[i];
        if (!p.on || p.kind === 'chunk') continue;
        const k = p.life / p.max;
        if (p.kind === 'streak') {
          ctx.globalAlpha = Math.min(1, (1 - k) * 2.5) * 0.55;
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 2.2;
          ctx.beginPath();
          ctx.moveTo(p.x, p.y);
          ctx.lineTo(p.x - Math.sign(p.vx) * p.r * 2.4, p.y - p.r * 0.25);
          ctx.stroke();
        } else if (p.kind === 'cloud') {
          ctx.globalAlpha = (1 - k) * 0.75;
          ctx.fillStyle = '#f4f8ff';
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.r * (1 + k * 1.2), 0, TAU);
          ctx.fill();
        } else if (p.kind === 'star') {
          ctx.globalAlpha = 1 - k;
          ctx.fillStyle = p.color;
          SG.art.star(ctx, p.x, p.y, p.r * (1 - k * 0.5));
        } else {
          ctx.globalAlpha = p.kind === 'leaf' ? Math.min(1, (1 - k) * 3) : 1 - k * k;
          ctx.fillStyle = p.color;
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rot);
          if (p.kind === 'shard') {
            ctx.beginPath();
            ctx.moveTo(0, -p.r);
            ctx.lineTo(p.r * 0.6, p.r * 0.7);
            ctx.lineTo(-p.r * 0.6, p.r * 0.5);
            ctx.closePath();
            ctx.fill();
          } else if (p.kind === 'leaf') {
            ctx.beginPath();
            ctx.ellipse(0, 0, p.r * 1.4, p.r * 0.6, 0, 0, TAU);
            ctx.fill();
          } else {
            ctx.scale(1, Math.abs(Math.cos(p.rot * 1.5)) + 0.2);
            ctx.fillRect(-p.r / 2, -p.r / 2, p.r, p.r * 0.6);
          }
          ctx.restore();
        }
      }
      ctx.globalAlpha = 1;
      for (const r of rings) {
        const k = r.life / r.max, e = 1 - (1 - k) * (1 - k);
        const R = (r.big ? 70 : 50) * (0.35 + e);
        ctx.save();
        ctx.translate(r.x, r.y);
        if (k < 0.3) {
          ctx.globalAlpha = 1 - k / 0.3;
          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.arc(0, 0, (r.big ? 34 : 24) * (1 - k), 0, TAU);
          ctx.fill();
        }
        ctx.globalAlpha = 1 - k;
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = (r.big ? 7 : 5) * (1 - k) + 1;
        ctx.beginPath();
        ctx.ellipse(0, 0, R * 0.6, R, 0, 0, TAU);
        ctx.stroke();
        ctx.strokeStyle = r.big ? '#ffe9a8' : '#d8f6ff';
        ctx.lineCap = 'round';
        ctx.lineWidth = r.big ? 6 : 4;
        ctx.beginPath();
        for (const ray of r.rays) {
          const c = Math.cos(ray.a), sn = Math.sin(ray.a);
          const a0 = R * 0.55 * ray.l, a1 = R * (1.15 + 0.4 * e) * ray.l;
          ctx.moveTo(c * a0, sn * a0);
          ctx.lineTo(c * a1, sn * a1);
        }
        ctx.stroke();
        ctx.restore();
      }
      ctx.globalAlpha = 1;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (const t of texts) {
        const k = t.life / t.max;
        const pop = k < 0.15 ? SG.ease.outBack(k / 0.15) : 1;
        ctx.globalAlpha = k > 0.7 ? 1 - (k - 0.7) / 0.3 : 1;
        ctx.font = `${t.size * pop}px "Lilita One", system-ui, sans-serif`;
        ctx.lineWidth = 6;
        ctx.strokeStyle = 'rgba(20,24,70,.85)';
        ctx.strokeText(t.str, t.x, t.y);
        ctx.fillStyle = t.color;
        ctx.fillText(t.str, t.x, t.y);
      }
      ctx.globalAlpha = 1;
    },
  };
})();
