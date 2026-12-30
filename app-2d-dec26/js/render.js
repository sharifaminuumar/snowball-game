// Draws a match: walls, players, snowballs, power-ups, the aim guide and the score bar.
(() => {
  const SG = window.SG;
  const { W, GROUND, rr } = SG;
  const TAU = Math.PI * 2;
  const layers = [document.createElement('canvas'), document.createElement('canvas')];
  const LW = 340, LH = 380;

  function pose(p, m) {
    return {
      t: m.clock + p.side * 1.7,
      duck: p.duck,
      arm: p.arm,
      holding: p.state === 'aim' || (p.state === 'idle' && p.ammo > 0 && p.duck < 0.3),
      ballR: p.aim && p.aim.power >= SG.BIG_POWER ? 13 : 9.5,
      hurt: p.frozen ? 0.6 : p.hurt,
      blink: p.blink && !p.frozen,
      happy: p.happy,
      wind: (m.wind / 400) * p.facing,
    };
  }

  function drawPlayer(ctx, p, m, s) {
    const tint = p.frozen ? 0.55 : (p.meter / p.max) * 0.32;
    const flash = p.flash;
    const dsq = 1 - p.duck * (1 - p.c.duckVis);
    const sx = (2 - p.sq) * (1 + (1 - dsq) * 0.3), sy = p.sq * dsq;
    const lean = -p.facing * p.hurt * 0.12;
    SG.art.shadow(ctx, p.x, p.c.w * 1.25 + p.duck * 6);
    const direct = tint < 0.02 && flash < 0.02;
    if (direct) {
      ctx.save();
      ctx.translate(p.x, GROUND);
      ctx.rotate(lean);
      ctx.scale(sx * p.facing * SG.CS, sy * SG.CS);
      SG.art.drawChar(ctx, p.id, pose(p, m));
      ctx.restore();
    } else {
      // Draw into a small layer so frost and hit flashes tint only the character.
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
      x.setTransform(k, 0, 0, k, w / 2, h - 24 * k);
      x.rotate(lean);
      x.scale(sx * p.facing * SG.CS, sy * SG.CS);
      SG.art.drawChar(x, p.id, pose(p, m));
      x.setTransform(1, 0, 0, 1, 0, 0);
      x.globalCompositeOperation = 'source-atop';
      if (tint > 0.02) {
        x.fillStyle = `rgba(165,225,255,${tint})`;
        x.fillRect(0, 0, w, h);
      }
      if (flash > 0.02) {
        x.fillStyle = `rgba(255,255,255,${flash * 0.85})`;
        x.fillRect(0, 0, w, h);
      }
      ctx.drawImage(L, p.x - LW / 2, GROUND + 24 - LH, LW, LH);
    }
    if (p.frozen) {
      ctx.save();
      ctx.translate(p.x, GROUND + 2);
      SG.art.ice(ctx, p.c.w * 2 + 50, p.c.h + 34, m.clock, p.freezeT * 2.5);
      ctx.restore();
    }
    // Frost crystals creep up the legs as the meter fills.
    const f = p.meter / p.max;
    if (f > 0.15 && !p.frozen) {
      ctx.fillStyle = `rgba(220,245,255,${0.5 + f * 0.4})`;
      const n = Math.floor(f * 7);
      for (let i = 0; i < n; i++) {
        const a = i * 2.4;
        SG.art.star(ctx, p.x + Math.cos(a) * p.c.w * 0.9, GROUND - 6 - ((i * 13) % 40) * f, 4 + (i % 3));
      }
    }
  }

  function drawBalls(ctx, m) {
    for (const b of m.balls) {
      const hgt = SG.clamp((GROUND - b.y) / 500, 0, 1);
      ctx.fillStyle = `rgba(70,90,150,${0.22 * (1 - hgt * 0.7)})`;
      ctx.beginPath();
      ctx.ellipse(b.x, GROUND + 3, b.r * (1.3 - hgt * 0.5), 4, 0, 0, TAU);
      ctx.fill();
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

  function drawAimHint(ctx, m, p, angle) {
    if (p.state === 'aim' || p.ammo <= 0 || p.duck > 0.3 || m.state !== 'play') return;
    const L = m.launchPoint(p);
    const sp = SG.speedFor(0.5);
    let x = L.x, y = L.y, vx = Math.cos(angle) * sp * p.facing, vy = -Math.sin(angle) * sp;
    ctx.fillStyle = '#ffffff';
    for (let i = 0; i < 9; i++) {
      for (let j = 0; j < 2; j++) {
        vy += SG.GRAVITY * (1 / 60);
        x += vx / 60;
        y += vy / 60;
      }
      if (i < 1) continue;
      ctx.globalAlpha = 0.5 * (1 - i / 9);
      ctx.beginPath();
      ctx.arc(x, y, 4, 0, TAU);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function drawAim(ctx, m, p) {
    if (p.state !== 'aim' || !p.aim) return;
    const L = m.launchPoint(p);
    const sp = SG.speedFor(p.aim.power);
    let x = L.x, y = L.y, vx = Math.cos(p.aim.angle) * sp * p.facing, vy = -Math.sin(p.aim.angle) * sp;
    const big = p.aim.power >= SG.BIG_POWER;
    const h = 1 / 60;
    ctx.fillStyle = big ? '#ffd15c' : '#ffffff';
    for (let i = 0; i < 40; i++) {
      for (let j = 0; j < 2; j++) {
        vy += SG.GRAVITY * h;
        x += vx * h;
        y += vy * h;
      }
      if (y > GROUND) break;
      const k = 1 - i / 40;
      if (i < 1) continue;
      ctx.globalAlpha = k * 0.9;
      ctx.beginPath();
      ctx.arc(x, y, 2.5 + k * 3.5, 0, TAU);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    // Power ring around the throwing hand
    ctx.lineWidth = 6;
    ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(20,24,70,.45)';
    ctx.beginPath();
    ctx.arc(p.x, GROUND - p.c.h * 0.55, p.c.h * 0.62, -Math.PI * 0.85, -Math.PI * 0.15);
    ctx.stroke();
    ctx.strokeStyle = big ? '#ffb03a' : '#bfefff';
    ctx.beginPath();
    ctx.arc(p.x, GROUND - p.c.h * 0.55, p.c.h * 0.62, -Math.PI * 0.85, -Math.PI * 0.85 + Math.PI * 0.7 * p.aim.power);
    ctx.stroke();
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
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,30,.35)';
    ctx.shadowBlur = 10;
    ctx.beginPath();
    ctx.arc(px + 35, y + 35, 37, 0, TAU);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.restore();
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
    // Freeze meter
    const bw = 280, bh = 22, bx = right ? x - 84 - bw : x + 84, by = y + 34;
    pill(ctx, bx - 3, by - 3, bw + 6, bh + 6, 'rgba(12,16,58,.6)');
    const f = SG.clamp(p.meter / p.max, 0, 1);
    if (f > 0.01) {
      const fw = Math.max(bh, bw * f);
      const g = ctx.createLinearGradient(bx, 0, bx + bw, 0);
      g.addColorStop(0, '#effcff');
      g.addColorStop(1, '#5cc8ff');
      ctx.save();
      if (f > 0.7) {
        ctx.shadowColor = '#7fd8ff';
        ctx.shadowBlur = 12 + Math.sin(m.clock * 10) * 6;
      }
      pill(ctx, right ? bx + bw - fw : bx, by, fw, bh, g);
      ctx.restore();
    }
    ctx.strokeStyle = 'rgba(12,16,58,.35)';
    ctx.lineWidth = 2;
    const steps = Math.round(p.max / 20);
    for (let i = 1; i < steps; i++) {
      const lx = bx + (bw * i) / steps;
      ctx.beginPath();
      ctx.moveTo(lx, by + 4);
      ctx.lineTo(lx, by + bh - 4);
      ctx.stroke();
    }
    // Snowballs in hand
    for (let i = 0; i < 3; i++) {
      const ax = right ? bx + bw - 12 - i * 28 : bx + 12 + i * 28;
      if (i < p.ammo) SG.art.snowball(ctx, ax, by + bh + 22, 10);
      else {
        const empty = p.ammo === 0 && m.state === 'play' && !right;
        ctx.strokeStyle = empty ? `rgba(255,209,92,${0.6 + Math.sin(m.clock * 10) * 0.4})` : 'rgba(255,255,255,.45)';
        ctx.lineWidth = empty ? 3 : 2;
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.arc(ax, by + bh + 22, 9, 0, TAU);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }
    if (p.triple) {
      ctx.font = '18px "Lilita One", system-ui, sans-serif';
      ctx.fillStyle = '#ffd15c';
      ctx.textAlign = right ? 'right' : 'left';
      ctx.fillText('Triple toss ready', right ? bx + bw - 96 : bx + 96, by + bh + 28);
    }
  }

  SG.render = {
    drawWorld(ctx, m, s, opts = {}) {
      for (const w of m.walls) SG.art.wall(ctx, w.x, w.hp, w.melt, w.hitT);
      for (const p of m.players) drawPlayer(ctx, p, m, s);
      for (const u of m.pups) {
        ctx.save();
        ctx.translate(u.x, u.y);
        SG.art.powerup(ctx, u.type, m.clock);
        ctx.restore();
      }
      drawBalls(ctx, m);
      if (opts.aimFor) {
        drawAim(ctx, m, opts.aimFor);
        if (opts.hintAngle != null) drawAimHint(ctx, m, opts.aimFor, opts.hintAngle);
      }
    },
    // The score bar, timer and pause button, anchored to the visible edges.
    drawHUD(ctx, m, view, opts) {
      const vl = view.vl + 28, vr = view.vr - 28, vt = Math.max(view.vt, -200) + 20;
      panel(ctx, m.players[0], vl, vt, false, m, opts.names[0]);
      panel(ctx, m.players[1], vr, vt, true, m, opts.names[1]);
      const cx = W / 2;
      const left = Math.max(0, Math.ceil(SG.ROUND_TIME - m.time));
      pill(ctx, cx - 58, vt + 2, 116, 56, m.thawOn ? 'rgba(160,60,20,.7)' : 'rgba(12,16,58,.6)');
      ctx.font = '40px "Lilita One", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = left <= 10 ? '#ffb03a' : '#ffffff';
      ctx.fillText(String(left), cx, vt + 32);
      // Pause button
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
      // Wind
      if (Math.abs(m.wind) > 25) {
        const dir = Math.sign(m.wind), str = Math.abs(m.wind) / 420;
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
        ctx.fillText('Wind', cx - 46, y + 1);
      }
      // First-time hints
      if (opts.hints > 0.01) {
        ctx.globalAlpha = opts.hints;
        const by = view.vb - 70;
        ctx.font = '22px "Lilita One", system-ui, sans-serif';
        const hint = (x, text, sub) => {
          ctx.textAlign = 'center';
          pill(ctx, x - 150, by - 30, 300, 62, 'rgba(12,16,58,.55)');
          ctx.fillStyle = '#ffffff';
          ctx.fillText(text, x, by - 8);
          ctx.font = '16px Nunito, system-ui, sans-serif';
          ctx.fillStyle = '#d6e6ff';
          ctx.fillText(sub, x, by + 16);
          ctx.font = '22px "Lilita One", system-ui, sans-serif';
        };
        const H = {
          touch: [['Hold here to duck', 'Ducking also scoops snowballs'], ['Pull back here, let go', 'A longer pull throws a big lob']],
          pad: opts.ps ? [['Hold Circle to duck', 'Ducking also scoops snowballs'], ['Hold Cross, let go to throw', 'Stick or d-pad aims up and down']] : [['Hold B to duck', 'Ducking also scoops snowballs'], ['Hold A, let go to throw', 'Stick or d-pad aims up and down']],
          keys: [['Hold S or Down to duck', 'Ducking also scoops snowballs'], ['Hold Space or W, let go', 'A and D aim up and down']],
          mouse: [['Hold S or Down to duck', 'Ducking also scoops snowballs'], ['Drag back with the mouse', 'Let go to throw. Or hold Space']],
        }[opts.mode] || [];
        hint(view.vl + 200, H[0][0], H[0][1]);
        const wob = Math.sin(m.clock * 4) * 12;
        hint(view.vr - 200, H[1][0], H[1][1]);
        if (opts.mode === 'touch' || opts.mode === 'mouse') {
        ctx.strokeStyle = '#ffd15c';
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.moveTo(view.vr - 150 + wob, by - 70 + wob * 0.6);
        ctx.lineTo(view.vr - 230, by - 110);
        ctx.stroke();
        ctx.fillStyle = '#ffd15c';
        ctx.beginPath();
        ctx.arc(view.vr - 150 + wob, by - 70 + wob * 0.6, 10, 0, TAU);
        ctx.fill();
        }
        ctx.globalAlpha = 1;
      }
    },
    pauseBtn: null,
  };
})();
