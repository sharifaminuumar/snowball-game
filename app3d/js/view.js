// Draws the fight: fighters, snowballs, boulders, power-ups, the score bar and
// the on-screen buttons for phones.
(() => {
  const SG = window.SG;
  const { W, GROUND, rr } = SG;
  const TAU = Math.PI * 2;
  const layers = [document.createElement('canvas'), document.createElement('canvas')];
  const LW = 380, LH = 400;

  function pose(p, m) {
    const throwing = p.state === 'atk' && (p.atk.type === 'toss' || p.atk.type === 'lob') && !p.atk.spawned;
    return {
      t: m.clock + p.side * 1.7,
      duck: p.duck,
      arm: p.arm,
      holding: throwing || (p.state === 'idle' && p.ammo > 0),
      ballR: p.atk && p.atk.type === 'lob' ? 13 : 9.5,
      hurt: p.frozen ? 0.6 : Math.max(p.hurt, p.state === 'down' ? 0.8 : 0),
      blink: p.blink && !p.frozen,
      happy: p.happy,
      wind: (m.wind / 400) * p.facing,
      kick: p.kick,
      kext: p.kext,
      punch: p.punch,
      walk: p.state === 'walk' ? p.walk : 0,
    };
  }

  // Where the striking fist or foot travels, as a height above the ground (share of body height).
  const SWING = { punch: 0.64, punch2: 0.6, hook: 0.74, kick: 0.42, sweep: 0.1, airkick: 0.32, fin: 0.6 };

  // A motion arc in front of a fighter while a punch or kick is out.
  function swoosh(ctx, p) {
    const k = p.atk, a = k.a;
    const hy = SWING[k.type];
    if (hy == null) return;
    const t0 = a.start, t1 = a.start + a.active;
    if (k.t < t0 || k.t > t1 + 0.07) return;
    const fade = k.t <= t1 ? 1 : 1 - (k.t - t1) / 0.07;
    const f = p.facing, base = GROUND - p.y;
    const reach = a.reach * (p.c.reach || 1) + p.c.w * 0.25;
    const yTip = base - p.c.h * hy * (k.type === 'sweep' ? 1 : 1 - p.duck * 0.3);
    const kickLike = k.type === 'kick' || k.type === 'sweep' || k.type === 'airkick';
    const yFrom = kickLike ? base - p.c.h * (hy + 0.38) : yTip - 4;
    const x0 = p.x + f * p.c.w * 0.5, x1 = p.x + f * reach;
    ctx.save();
    ctx.globalAlpha = 0.55 * fade;
    const g = ctx.createLinearGradient(x0, 0, x1, 0);
    g.addColorStop(0, 'rgba(220,245,255,0)');
    g.addColorStop(1, 'rgba(255,255,255,1)');
    ctx.fillStyle = g;
    ctx.beginPath();
    if (kickLike) {
      // A crescent sweeping down and out.
      ctx.moveTo(x0, yFrom);
      ctx.quadraticCurveTo(x1 + f * 10, yFrom + 6, x1, yTip);
      ctx.quadraticCurveTo(x1 - f * 30, yFrom + 30, x0 + f * 6, yFrom + 18);
    } else {
      // A tapered streak along the punch.
      ctx.moveTo(x0, yTip - 3);
      ctx.quadraticCurveTo((x0 + x1) / 2, yTip - 15, x1, yTip - 2);
      ctx.lineTo(x1, yTip + 6);
      ctx.quadraticCurveTo((x0 + x1) / 2, yTip + 4, x0, yTip + 3);
    }
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function drawFighter(ctx, p, m, s) {
    // Once snow covers a fighter, only the snow is drawn.
    if (p.buried || (m.finish && m.finish.tgt === p && m.finish.thud)) return;
    const tint = p.frozen ? 0.55 : 0;
    const flash = p.flash;
    const sx = 2 - p.sq, sy = p.sq;
    const lift = SG.clamp(p.y / 300, 0, 1);
    SG.art.shadow(ctx, p.x, p.c.w * (1.25 - lift * 0.5), 0.22 * (1 - lift * 0.6));
    const yy = GROUND - p.y;
    const tilt = p.tilt * p.facing;
    const drawIt = (x, ox, oy, k) => {
      x.translate(ox, oy);
      x.rotate(tilt);
      const dsq = 1 - p.duck * (1 - p.c.duckVis);
      x.scale(sx * p.facing * SG.CS * k * (1 + (1 - dsq) * 0.3), sy * SG.CS * k * dsq);
      SG.art.drawChar(x, p.id, pose(p, m));
    };
    if (tint < 0.02 && flash < 0.02) {
      ctx.save();
      drawIt(ctx, p.x, yy, 1);
      ctx.restore();
    } else {
      const L = layers[p.side];
      const k = Math.min(s, 2.4);
      const w = Math.ceil(LW * k), h = Math.ceil(LH * k);
      if (L.width !== w || L.height !== h) {
        L.width = w;
        L.height = h;
      }
      const x = L.getContext('2d');
      x.setTransform(1, 0, 0, 1, 0, 0);
      x.globalCompositeOperation = 'source-over';
      x.clearRect(0, 0, w, h);
      x.setTransform(k, 0, 0, k, 0, 0);
      x.save();
      drawIt(x, LW / 2, LH - 40, 1);
      x.restore();
      x.setTransform(1, 0, 0, 1, 0, 0);
      x.globalCompositeOperation = 'source-atop';
      if (tint > 0.02) {
        x.fillStyle = `rgba(165,225,255,${tint})`;
        x.fillRect(0, 0, w, h);
      }
      if (flash > 0.02) {
        x.fillStyle = `rgba(255,255,255,${flash * 0.6})`;
        x.fillRect(0, 0, w, h);
      }
      ctx.drawImage(L, p.x - LW / 2, yy + 40 - LH, LW, LH);
    }
    if (p.state === 'atk') swoosh(ctx, p);
    // Ice shield while blocking
    if (p.state === 'block' || p.shield > 0.05) {
      const a = p.state === 'block' ? 0.35 + p.shield * 0.5 : p.shield * 0.6;
      const cx = p.x + p.facing * p.c.w * 0.95, cy = yy - p.c.h * 0.52;
      ctx.save();
      ctx.globalAlpha = a;
      const g = ctx.createLinearGradient(cx - 20, 0, cx + 20, 0);
      g.addColorStop(0, 'rgba(210,245,255,.9)');
      g.addColorStop(1, 'rgba(120,200,255,.5)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(cx, cy, 18, p.c.h * 0.5, 0, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.restore();
    }
    if (p.frozen) {
      ctx.save();
      ctx.translate(p.x, yy + 2);
      SG.art.ice(ctx, p.c.w * 2 + 50, p.c.h + 34, m.clock, p.freezeT * 2.5);
      ctx.restore();
    }
  }

  function drawProjs(ctx, m) {
    for (const b of m.projs) {
      const hgt = SG.clamp((GROUND - b.y) / 500, 0, 1);
      ctx.fillStyle = `rgba(70,90,150,${0.22 * (1 - hgt * 0.7)})`;
      ctx.beginPath();
      ctx.ellipse(b.x, GROUND + 3, b.r * (1.3 - hgt * 0.5), 5, 0, 0, TAU);
      ctx.fill();
      if (b.kind === 'boulder') {
        ctx.save();
        ctx.translate(b.x, b.y);
        ctx.rotate(b.rot);
        SG.art.snowball(ctx, 0, 0, b.r);
        ctx.strokeStyle = 'rgba(140,170,215,.55)';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(0, 0, b.r * 0.62, 0.3, 2.2);
        ctx.moveTo(-b.r * 0.4, -b.r * 0.2);
        ctx.lineTo(b.r * 0.1, -b.r * 0.55);
        ctx.stroke();
        ctx.restore();
        continue;
      }
      const tr = b.trail;
      for (let i = 0; i < tr.length; i += 2) {
        const k = i / tr.length;
        ctx.fillStyle = `rgba(255,255,255,${0.08 + k * 0.32})`;
        ctx.beginPath();
        ctx.arc(tr[i], tr[i + 1], b.r * (0.35 + k * 0.55), 0, TAU);
        ctx.fill();
      }
      SG.art.snowball(ctx, b.x, b.y, b.r);
    }
  }

  function pill(ctx, x, y, w, h, fill) {
    rr(ctx, x, y, w, h, h / 2);
    ctx.fillStyle = fill;
    ctx.fill();
  }

  function flake(ctx, x, y, r, on) {
    ctx.strokeStyle = on ? '#ffd15c' : 'rgba(255,255,255,.35)';
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI;
      ctx.moveTo(x - Math.cos(a) * r, y - Math.sin(a) * r);
      ctx.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
    }
    ctx.stroke();
  }

  function panel(ctx, p, x, y, right, m, label) {
    const dir = right ? -1 : 1;
    const por = SG.art.portrait(p.id, 160);
    const px = right ? x - 70 : x;
    ctx.beginPath();
    ctx.arc(px + 35, y + 38, 37, 0, TAU);
    ctx.fillStyle = 'rgba(0,0,30,.3)';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(px + 35, y + 35, 37, 0, TAU);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    if (right) {
      ctx.save();
      ctx.translate(px + 70, y);
      ctx.scale(-1, 1);
      ctx.drawImage(por, 0, 0, 70, 70);
      ctx.restore();
    } else ctx.drawImage(por, px, y, 70, 70);
    ctx.font = '26px "Lilita One", system-ui, sans-serif';
    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = right ? 'right' : 'left';
    const tx = x + dir * 84;
    ctx.lineWidth = 5;
    ctx.strokeStyle = 'rgba(15,18,60,.7)';
    ctx.strokeText(label, tx, y + 24);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(label, tx, y + 24);
    for (let i = 0; i < SG.ROUNDS_TO_WIN; i++) flake(ctx, tx + dir * (ctx.measureText(label).width + 22 + i * 26), y + 15, 9, p.rounds > i);
    // Health bar: the warm part is health left, the red part drains behind it.
    const bw = 300, bh = 24, bx = right ? x - 84 - bw : x + 84, by = y + 34;
    pill(ctx, bx - 3, by - 3, bw + 6, bh + 6, 'rgba(12,16,58,.65)');
    const f = SG.clamp(p.hp / p.max, 0, 1), ft = SG.clamp(p.trail / p.max, 0, 1);
    const seg = (frac, fill) => {
      if (frac <= 0.005) return;
      const fw = Math.max(bh, bw * frac);
      pill(ctx, right ? bx + bw - fw : bx, by, fw, bh, fill);
    };
    seg(ft, '#ff5a4e');
    const g = ctx.createLinearGradient(bx, 0, bx + bw, 0);
    const low = f < 0.25;
    g.addColorStop(0, low ? '#ffb36b' : '#fff3a0');
    g.addColorStop(1, low ? '#ff6a3d' : '#ffae3d');
    ctx.save();
    if (low) ctx.globalAlpha = 0.75 + Math.sin(m.clock * 12) * 0.25;
    seg(f, g);
    ctx.restore();
    // Special meter
    const sw = 200, sh = 10, sx = right ? bx + bw - sw : bx, sy = by + bh + 10;
    pill(ctx, sx - 2, sy - 2, sw + 4, sh + 4, 'rgba(12,16,58,.6)');
    const sf = SG.clamp(p.meter / 100, 0, 1);
    if (sf > 0.01) {
      const full = sf >= 1;
      const fw = Math.max(sh, sw * sf);
      const gg = ctx.createLinearGradient(sx, 0, sx + sw, 0);
      gg.addColorStop(0, '#dff8ff');
      gg.addColorStop(1, full ? '#4fd2ff' : '#8fd3ff');
      ctx.save();
      if (full) ctx.globalAlpha = 0.75 + Math.sin(m.clock * 9) * 0.25;
      pill(ctx, right ? sx + sw - fw : sx, sy, fw, sh, gg);
      ctx.restore();
    }
    ctx.font = '17px "Lilita One", system-ui, sans-serif';
    ctx.textAlign = right ? 'right' : 'left';
    ctx.fillStyle = sf >= 1 ? '#bfefff' : 'rgba(255,255,255,.6)';
    ctx.fillText(sf >= 1 ? 'Special ready!' : 'Special', right ? sx - 12 : sx + sw + 12, sy + 10);
    // Snowballs in hand
    for (let i = 0; i < 3; i++) {
      const ax = right ? bx + bw - 12 - i * 28 : bx + 12 + i * 28;
      const ay = sy + sh + 24;
      if (i < p.ammo) SG.art.snowball(ctx, ax, ay, 10);
      else {
        const empty = p.ammo === 0 && m.state === 'play' && !right;
        ctx.strokeStyle = empty ? `rgba(255,209,92,${0.6 + Math.sin(m.clock * 10) * 0.4})` : 'rgba(255,255,255,.45)';
        ctx.lineWidth = empty ? 3 : 2;
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.arc(ax, ay, 9, 0, TAU);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }
    if (p.triple) {
      ctx.font = '18px "Lilita One", system-ui, sans-serif';
      ctx.fillStyle = '#ffd15c';
      ctx.textAlign = right ? 'right' : 'left';
      ctx.fillText('Triple toss ready', right ? bx + bw - 96 : bx + 96, sy + sh + 30);
    }
  }

  // ---------- Finishers ----------
  function ball(ctx, x, y, r, rot) {
    const g = ctx.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.1, x, y, r);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(0.7, '#eef5ff');
    g.addColorStop(1, '#c6dcf5');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = 'rgba(120,150,200,.45)';
    ctx.lineWidth = 2.5;
    ctx.stroke();
    // Lumps that turn as it rolls
    ctx.strokeStyle = 'rgba(150,180,220,.55)';
    ctx.lineWidth = 3;
    for (let i = 0; i < 3; i++) {
      const a = rot + i * 2.1;
      ctx.beginPath();
      ctx.arc(x + Math.cos(a) * r * 0.55, y + Math.sin(a) * r * 0.55, r * 0.18, a, a + 1.6);
      ctx.stroke();
    }
  }
  function drift(ctx, cx, w, h) {
    if (h < 2) return;
    const b = GROUND + 6;
    const g = ctx.createLinearGradient(0, b - h, 0, b);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(1, '#cfe2f8');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(cx - w / 2, b);
    ctx.bezierCurveTo(cx - w * 0.42, b - h * 0.55, cx - w * 0.3, b - h * 0.9, cx - w * 0.1, b - h * 0.96);
    ctx.bezierCurveTo(cx - w * 0.02, b - h * 1.04, cx + w * 0.08, b - h * 1.02, cx + w * 0.16, b - h * 0.9);
    ctx.bezierCurveTo(cx + w * 0.3, b - h * 0.8, cx + w * 0.42, b - h * 0.5, cx + w / 2, b);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(120,150,200,.4)';
    ctx.lineWidth = 2.5;
    ctx.stroke();
    ctx.fillStyle = 'rgba(160,195,235,.35)';
    ctx.beginPath();
    ctx.ellipse(cx + w * 0.18, b - h * 0.35, w * 0.18, h * 0.3, -0.4, 0, TAU);
    ctx.fill();
  }
  // The loser's mitten waving out of the top of a snowdrift.
  function mitten(ctx, x, y, color, t, k) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(Math.sin(t * 9) * 0.45 - 0.2);
    ctx.scale(k, k);
    ctx.fillStyle = color;
    rr(ctx, -8, -46, 16, 48, 8);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    rr(ctx, -10, -18, 20, 8, 4);
    ctx.fill();
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(0, -52, 13, 0, TAU);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(-12, -48, 5, 8, -0.5, 0, TAU);
    ctx.fill();
    ctx.restore();
  }
  function drawFinish(ctx, m) {
    const f = m.finish;
    if (!f) return;
    const { att, tgt, type } = f;
    const t = f.t, lx = tgt.x, dir = Math.sign(tgt.x - att.x) || att.facing;
    const accent = tgt.c.accent;
    if (type === 'snowman') {
      const R0 = 92, R1 = 62, R2 = 44;
      if (t < 0.9) {
        const u = SG.ease.outCubic ? SG.ease.outCubic(t / 0.9) : t / 0.9;
        const r = SG.lerp(26, R0, u), x = SG.lerp(att.x + dir * 50, lx, u);
        SG.art.shadow(ctx, x, r * 1.1, 0.25);
        ball(ctx, x, GROUND - r, r, (x / r) * dir);
        return;
      }
      const sq = t < 1.05 ? 1 + Math.sin(((t - 0.9) / 0.15) * Math.PI) * 0.08 : 1;
      SG.art.shadow(ctx, lx, R0 * 1.15, 0.28);
      const y0 = GROUND - R0 / sq;
      ctx.save();
      ctx.translate(lx, GROUND);
      ctx.scale(sq, 1 / sq);
      ball(ctx, 0, -R0, R0, 1);
      ctx.restore();
      const drop = (start, rest) => {
        const u = SG.clamp((t - start) / 0.28, 0, 1);
        return SG.lerp(rest - 520, rest, u * u) - (u >= 1 ? Math.max(0, Math.sin((t - start - 0.28) * 18) * 10 * Math.exp(-(t - start - 0.28) * 8)) : 0);
      };
      const midRest = y0 - R0 - R1 + 20, headRest = midRest - R1 - R2 + 16;
      if (t > 1.0) {
        const my = drop(1.0, midRest);
        ball(ctx, lx, my, R1, 2);
        // Twig arms and coal buttons
        if (t > 1.3) {
          ctx.strokeStyle = '#5a3a22';
          ctx.lineWidth = 6;
          ctx.lineCap = 'round';
          const wav = Math.sin(t * 7) * 0.15;
          for (const sd of [-1, 1]) {
            ctx.beginPath();
            ctx.moveTo(lx + sd * R1 * 0.85, my - 6);
            ctx.lineTo(lx + sd * (R1 + 46), my - 40 + sd * wav * 30);
            ctx.moveTo(lx + sd * (R1 + 26), my - 24);
            ctx.lineTo(lx + sd * (R1 + 34), my - 48);
            ctx.stroke();
          }
          ctx.fillStyle = '#26262f';
          for (const by of [-18, 6, 30]) {
            ctx.beginPath();
            ctx.arc(lx, my + by, 5.5, 0, TAU);
            ctx.fill();
          }
        }
      }
      if (t > 1.3) {
        const hy = drop(1.3, headRest);
        // The loser's scarf, so you know who is inside.
        ctx.fillStyle = accent;
        rr(ctx, lx - R2 - 4, hy + R2 - 14, R2 * 2 + 8, 20, 9);
        ctx.fill();
        rr(ctx, lx + dir * -R2 * 0.6 - 8, hy + R2 - 2, 16, 42, 7);
        ctx.fill();
        ball(ctx, lx, hy, R2, 0.5);
        if (t > 1.6) {
          const blink = Math.sin(t * 2.6) > 0.96;
          ctx.fillStyle = '#26262f';
          for (const sd of [-1, 1]) {
            ctx.beginPath();
            if (blink) ctx.fillRect(lx + sd * 14 - 6, hy - 9, 12, 3);
            else ctx.arc(lx + sd * 14, hy - 8, 5.5, 0, TAU);
            ctx.fill();
          }
          // Grumpy eyebrows
          ctx.strokeStyle = '#26262f';
          ctx.lineWidth = 3.5;
          ctx.beginPath();
          ctx.moveTo(lx - 22, hy - 24);
          ctx.lineTo(lx - 8, hy - 18);
          ctx.moveTo(lx + 22, hy - 24);
          ctx.lineTo(lx + 8, hy - 18);
          ctx.stroke();
          // Carrot nose
          ctx.fillStyle = '#ff8a3d';
          ctx.beginPath();
          ctx.moveTo(lx, hy - 2);
          ctx.lineTo(lx - dir * 30, hy + 3);
          ctx.lineTo(lx, hy + 7);
          ctx.closePath();
          ctx.fill();
          ctx.strokeStyle = '#26262f';
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.arc(lx, hy + 22, 9, 1.2 * Math.PI, 1.8 * Math.PI);
          ctx.stroke();
        }
      }
      return;
    }
    const W0 = 290, H0 = 230;
    if (type === 'drop') {
      if (!f.thud) {
        const u = SG.clamp((t - 0.3) / 0.45, 0, 1);
        const y = SG.lerp(-560, GROUND - 120, u * u);
        SG.art.shadow(ctx, lx, 60 + u * 110, 0.12 + u * 0.2);
        if (t > 0.3) {
          ctx.save();
          ctx.translate(lx, y);
          ctx.scale(1, 1 + u * 0.15);
          for (const [ox, oy, r] of [[-70, 10, 70], [0, -18, 92], [72, 8, 74], [-20, 30, 70], [40, 30, 64]]) ball(ctx, ox, oy, r, ox);
          ctx.restore();
        }
        return;
      }
    } else if (!f.thud) {
      // A wave of snow rushes across the ground, tallest at the front.
      const u = SG.clamp(t / 0.85, 0, 1);
      const x0 = att.x + dir * 50, xf = SG.lerp(x0, lx + dir * 20, u);
      const n = 7;
      for (let j = 0; j < n; j++) {
        const q = j / (n - 1);
        const r = (18 + 92 * q * q) * (0.4 + 0.6 * u);
        const x = SG.lerp(x0, xf, q);
        const y = GROUND - r * 0.85 - (q > 0.8 ? Math.sin(m.clock * 20 + j) * 4 : 0);
        ball(ctx, x, y, r, x / 40);
      }
      return;
    }
    // Both end in a big drift with the loser's mitten sticking out.
    const tt = t - (type === 'drop' ? 0.75 : 0.85);
    const g2 = SG.ease.outBack(SG.clamp(tt / 0.3, 0, 1));
    // The drift sits a little past the loser, so the winner stays in view.
    const dx = lx + dir * 45;
    drift(ctx, dx, W0 * (0.8 + 0.2 * g2), H0 * g2);
    if (tt > 0.4) mitten(ctx, dx - dir * 10, GROUND - H0 + 28, accent, m.clock, SG.clamp((tt - 0.4) / 0.2, 0, 1));
  }

  const HINTS = {
    touch: [['Drag here to move', 'Drag up to jump, down to duck'], ['Tap the buttons to fight', 'Hold Snow for a big lob']],
    keys: [['A and D move, W jumps', 'S ducks, hold Shift to block'], ['J punch, K kick, L snowball', 'U is your special move']],
    pad: [['Stick moves, up jumps', 'Down ducks, hold L1 or R1 to block'], ['X punch, Y kick, A snowball', 'B is your special move']],
    ps: [['Stick moves, up jumps', 'Down ducks, hold L1 or R1 to block'], ['Square punch, Triangle kick', 'Cross snowball, Circle special']],
  };

  SG.view = {
    pauseBtn: null,
    drawWorld(ctx, m, s) {
      for (const u of m.pups) {
        ctx.save();
        ctx.translate(u.x, u.y);
        SG.art.powerup(ctx, u.type, m.clock);
        ctx.restore();
      }
      // The fighter who is attacking is drawn in front.
      const [a, b] = m.players;
      const order = b.state === 'atk' && a.state !== 'atk' ? [a, b] : [b, a];
      for (const p of order) drawFighter(ctx, p, m, s);
      drawProjs(ctx, m);
      drawFinish(ctx, m);
      // Blizzard: the farther from you, the more the snow hides.
      if (m.storm > 0.01) {
        const me = m.players[0];
        const cx = me.x, cy = GROUND - me.y - me.c.h * 0.5;
        const g = ctx.createRadialGradient(cx, cy, 130, cx, cy, 620);
        g.addColorStop(0, `rgba(228,238,252,${0.1 * m.storm})`);
        g.addColorStop(0.5, `rgba(228,238,252,${0.42 * m.storm})`);
        g.addColorStop(1, `rgba(236,243,255,${0.8 * m.storm})`);
        ctx.fillStyle = g;
        ctx.fillRect(-800, -800, W + 1600, GROUND + 1400);
      }
    },
    drawHUD(ctx, m, view, opts) {
      const vl = view.vl + 28, vr = view.vr - 28, vt = Math.max(view.vt, -200) + 20;
      panel(ctx, m.players[0], vl, vt, false, m, opts.names[0]);
      panel(ctx, m.players[1], vr, vt, true, m, opts.names[1]);
      const cx = W / 2;
      const left = Math.max(0, Math.ceil(SG.ROUND_TIME - m.time));
      pill(ctx, cx - 58, vt + 2, 116, 56, 'rgba(12,16,58,.6)');
      ctx.font = '40px "Lilita One", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = left <= 10 ? '#ffb03a' : '#ffffff';
      ctx.fillText(String(left), cx, vt + 32);
      const pb = { x: cx + 96, y: vt + 30, r: 26 };
      ctx.beginPath();
      ctx.arc(pb.x, pb.y, pb.r, 0, TAU);
      ctx.fillStyle = 'rgba(12,16,58,.6)';
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      rr(ctx, pb.x - 9, pb.y - 10, 6, 20, 3);
      ctx.fill();
      rr(ctx, pb.x + 3, pb.y - 10, 6, 20, 3);
      ctx.fill();
      this.pauseBtn = pb;
      if (Math.abs(m.wind) > 25) {
        const dir = Math.sign(m.wind), str = Math.abs(m.wind) / 360;
        const y = vt + 84;
        pill(ctx, cx - 104, y - 18, 208, 36, 'rgba(120,70,20,.55)');
        ctx.strokeStyle = '#ffd9a0';
        ctx.lineWidth = 5;
        ctx.lineCap = 'round';
        const len = 30 + str * 34, ax = cx + 36;
        ctx.beginPath();
        ctx.moveTo(ax - (dir * len) / 2, y);
        ctx.lineTo(ax + (dir * len) / 2, y);
        ctx.moveTo(ax + (dir * len) / 2, y);
        ctx.lineTo(ax + (dir * len) / 2 - dir * 10, y - 8);
        ctx.moveTo(ax + (dir * len) / 2, y);
        ctx.lineTo(ax + (dir * len) / 2 - dir * 10, y + 8);
        ctx.stroke();
        ctx.font = '20px "Lilita One", system-ui, sans-serif';
        ctx.fillStyle = '#ffe9c8';
        ctx.fillText(m.storm > 0.3 ? 'Snow' : 'Wind', cx - 46, y + 1);
      }
      // Finisher prompt when the computer is nearly out.
      const me = m.players[0], op = m.players[1];
      if (m.state === 'play' && op.hp > 0 && op.hp <= op.max * SG.FIN_HP && !m.attract) {
        const btn = opts.mode === 'touch' ? 'tap Finish' : opts.mode === 'pad' ? (opts.ps ? 'press Circle' : 'press B') : 'press U';
        const close = m.canFinish(me);
        const pulse = 1 + Math.sin(m.clock * 9) * 0.05;
        const y = vt + 150;
        ctx.save();
        ctx.translate(cx, y);
        ctx.scale(pulse, pulse);
        pill(ctx, -190, -34, 380, 68, close ? 'rgba(242,182,50,.92)' : 'rgba(12,16,58,.7)');
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = '30px "Lilita One", system-ui, sans-serif';
        ctx.lineWidth = 6;
        ctx.strokeStyle = 'rgba(20,24,70,.8)';
        const line = close ? `Finish it! ${btn[0].toUpperCase() + btn.slice(1)}` : 'Finisher ready';
        ctx.strokeText(line, 0, -6);
        ctx.fillStyle = '#ffffff';
        ctx.fillText(line, 0, -6);
        ctx.font = '16px Nunito, system-ui, sans-serif';
        ctx.fillStyle = close ? '#2a1a00' : '#d6e6ff';
        ctx.fillText(close ? me.c.finName : `Get close and ${btn}`, 0, 21);
        ctx.restore();
      }
      if (opts.hints > 0.01 && opts.mode !== 'touch') {
        const H = HINTS[opts.mode === 'pad' && opts.ps ? 'ps' : opts.mode] || HINTS.keys;
        ctx.globalAlpha = opts.hints;
        const by = view.vb - 70;
        const hint = (x, text, sub) => {
          ctx.textAlign = 'center';
          pill(ctx, x - 175, by - 30, 350, 62, 'rgba(12,16,58,.6)');
          ctx.font = '22px "Lilita One", system-ui, sans-serif';
          ctx.fillStyle = '#ffffff';
          ctx.fillText(text, x, by - 8);
          ctx.font = '16px Nunito, system-ui, sans-serif';
          ctx.fillStyle = '#d6e6ff';
          ctx.fillText(sub, x, by + 16);
        };
        hint(view.vl + 220, H[0][0], H[0][1]);
        hint(view.vr - 220, H[1][0], H[1][1]);
        ctx.globalAlpha = 1;
      }
    },
    // Phone buttons, drawn in screen pixels.
    drawTouch(ctx, dpr, ctrl, m, flashes) {
      const L = SG.touchUI.layout();
      const me = m.players[0];
      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const st = ctrl && ctrl.touch.stick;
      const bx = st ? st.sx : L.stick.x, by = st ? st.sy : L.stick.y;
      ctx.globalAlpha = st ? 0.9 : 0.5;
      ctx.fillStyle = 'rgba(12,16,58,.35)';
      ctx.strokeStyle = 'rgba(255,255,255,.55)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(bx, by, L.stick.r, 0, TAU);
      ctx.fill();
      ctx.stroke();
      let kx = bx, ky = by;
      if (st) {
        const dx = st.x - st.sx, dy = st.y - st.sy, len = Math.hypot(dx, dy), max = L.stick.r * 0.6;
        const k = len > max ? max / len : 1;
        kx = bx + dx * k;
        ky = by + dy * k;
      }
      ctx.fillStyle = 'rgba(255,255,255,.85)';
      ctx.beginPath();
      ctx.arc(kx, ky, L.stick.r * 0.42, 0, TAU);
      ctx.fill();
      for (const b of L.btns) {
        const fl = flashes[b.id] || 0;
        const fin = b.id === 'special' && m.canFinish(me);
        const ready = b.id === 'special' ? me.meter >= 100 || fin : b.id === 'throw' ? me.ammo > 0 : true;
        ctx.globalAlpha = ready ? 0.85 : 0.4;
        ctx.beginPath();
        ctx.arc(b.x, b.y, b.r * (1 - fl * 0.1), 0, TAU);
        const col = fin ? 'rgba(242,182,50,.95)' : b.id === 'special' ? (ready ? 'rgba(79,210,255,.75)' : 'rgba(12,16,58,.45)') : b.id === 'block' ? 'rgba(160,220,255,.35)' : 'rgba(255,138,61,.55)';
        ctx.fillStyle = fl > 0 ? 'rgba(255,255,255,.75)' : col;
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,.8)';
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.font = `${Math.round(b.r * 0.42)}px "Lilita One", system-ui, sans-serif`;
        ctx.lineWidth = 4;
        ctx.strokeStyle = 'rgba(12,16,58,.7)';
        const lab = fin ? 'Finish' : b.label;
        ctx.strokeText(lab, b.x, b.y + 1);
        ctx.fillStyle = '#ffffff';
        ctx.fillText(lab, b.x, b.y + 1);
      }
      ctx.restore();
    },
  };
})();
