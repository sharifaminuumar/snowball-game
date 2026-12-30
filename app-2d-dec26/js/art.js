// Hand-drawn vector art for the characters, snowballs, walls and power-ups.
// Every character is drawn facing right with its feet at (0, 0); callers mirror and place it.
(() => {
  const SG = window.SG;
  const rr = SG.rr;
  const TAU = Math.PI * 2;

  function ellipse(ctx, x, y, rx, ry, rot = 0) {
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, rot, 0, TAU);
  }
  function circle(ctx, x, y, r) {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
  }
  function lin(ctx, x0, y0, x1, y1, stops) {
    const g = ctx.createLinearGradient(x0, y0, x1, y1);
    stops.forEach(([o, c]) => g.addColorStop(o, c));
    return g;
  }
  function rad(ctx, x, y, r0, r1, stops, ox = 0, oy = 0) {
    const g = ctx.createRadialGradient(x + ox, y + oy, r0, x, y, r1);
    stops.forEach(([o, c]) => g.addColorStop(o, c));
    return g;
  }

  // Kente-style stripes clipped into the current path.
  function kente(ctx, x, y, w, h, colors) {
    ctx.save();
    ctx.clip();
    const n = colors.length;
    const sw = 6;
    for (let i = -2; i * sw < w + h; i++) {
      ctx.fillStyle = colors[((i % n) + n) % n];
      ctx.beginPath();
      ctx.moveTo(x + i * sw, y);
      ctx.lineTo(x + i * sw + sw, y);
      ctx.lineTo(x + i * sw + sw - h * 0.5, y + h);
      ctx.lineTo(x + i * sw - h * 0.5, y + h);
      ctx.fill();
    }
    ctx.restore();
  }

  function snowball(ctx, x, y, r) {
    circle(ctx, x, y, r);
    ctx.fillStyle = rad(ctx, x, y, r * 0.1, r, [[0, '#ffffff'], [0.6, '#eef5ff'], [1, '#b9d0ee']], -r * 0.35, -r * 0.35);
    ctx.fill();
    ctx.fillStyle = 'rgba(150,180,220,.45)';
    circle(ctx, x + r * 0.3, y + r * 0.25, r * 0.18);
    ctx.fill();
    circle(ctx, x - r * 0.15, y + r * 0.45, r * 0.12);
    ctx.fill();
  }

  // An arm or flipper hinged at (x, y). Angle 0 points straight down, PI/2 points forward.
  function limb(ctx, x, y, ang, len, w, color, end, endColor, holding, ballR, ice) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(-ang);
    ctx.fillStyle = color;
    rr(ctx, -w / 2, -w / 2, w, len + w / 2, w / 2);
    ctx.fill();
    if (ice > 0.05) iceFist(ctx, 0, len, (end || 7) + 6, ice);
    if (end) {
      ctx.fillStyle = endColor;
      circle(ctx, 0, len, end);
      ctx.fill();
    }
    if (holding) snowball(ctx, 0, len + (end || 4) * 0.7, ballR || 9);
    ctx.restore();
  }

  // A glowing crystal of ice around a fist or foot that is striking.
  function iceFist(ctx, x, y, r, a) {
    ctx.save();
    ctx.globalAlpha = Math.min(1, a);
    const g = ctx.createRadialGradient(x, y, 1, x, y, r * 1.9);
    g.addColorStop(0, 'rgba(220,250,255,.95)');
    g.addColorStop(0.5, 'rgba(140,220,255,.55)');
    g.addColorStop(1, 'rgba(140,220,255,0)');
    ctx.fillStyle = g;
    circle(ctx, x, y, r * 1.9);
    ctx.fill();
    ctx.fillStyle = 'rgba(235,252,255,.9)';
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const an = (i / 6) * TAU + 0.3;
      const rr2 = i % 2 ? r * 0.75 : r * 1.25;
      ctx.lineTo(x + Math.cos(an) * rr2, y + Math.sin(an) * rr2);
    }
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function eyes(ctx, p, ex, ey, gap, r, pr) {
    if (p.hurt > 0.3) {
      ctx.strokeStyle = '#1b1b2a';
      ctx.lineWidth = 2.6;
      ctx.lineCap = 'round';
      [ex, ex + gap].forEach((x, i) => {
        ctx.beginPath();
        const s = i ? -1 : 1;
        ctx.moveTo(x - r * 0.8 * s, ey - r * 0.7);
        ctx.lineTo(x + r * 0.5 * s, ey);
        ctx.lineTo(x - r * 0.8 * s, ey + r * 0.7);
        ctx.stroke();
      });
      return;
    }
    if (p.blink) {
      ctx.strokeStyle = '#1b1b2a';
      ctx.lineWidth = 2.4;
      ctx.lineCap = 'round';
      [ex, ex + gap].forEach((x) => {
        ctx.beginPath();
        ctx.moveTo(x - r, ey + 1);
        ctx.quadraticCurveTo(x, ey + r * 0.7, x + r, ey + 1);
        ctx.stroke();
      });
      return;
    }
    [ex, ex + gap].forEach((x) => {
      ctx.fillStyle = '#ffffff';
      ellipse(ctx, x, ey, r, r * 1.15);
      ctx.fill();
      ctx.fillStyle = '#1b1b2a';
      circle(ctx, x + r * 0.35 + (p.look || 0), ey + (p.happy ? -1 : 0.5), pr);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      circle(ctx, x + r * 0.15, ey - pr * 0.5, pr * 0.35);
      ctx.fill();
    });
  }

  function pompom(ctx, x, y, r) {
    circle(ctx, x, y, r);
    ctx.fillStyle = rad(ctx, x, y, 1, r, [[0, '#ffffff'], [1, '#c9daf2']], -r * 0.3, -r * 0.3);
    ctx.fill();
  }

  // ---------- Kofi, a kid in a puffy jacket ----------
  function kofi(ctx, p) {
    const d = p.duck;
    const legH = 40 * (1 - 0.72 * d);
    const hip = -legH;
    const bob = Math.sin(p.t * 3.2) * 1.4 * (1 - d);
    const spread = d * 6;
    const wk = p.walk ? Math.sin(p.walk) * 7 : 0;
    const kick = p.kick || 0;
    // Boots and legs
    ctx.fillStyle = '#2b3a68';
    rr(ctx, -17 - spread - wk, hip, 14, legH + 1, 6);
    ctx.fill();
    ctx.fillStyle = '#5a3426';
    rr(ctx, -21 - spread - wk, -11, 21, 12, 5);
    ctx.fill();
    if (kick > 0.05) {
      limb(ctx, 8, hip + 4, kick * 1.55, 26 + 40 * (p.kext || 0), 15, '#2b3a68', 10, '#5a3426', false, 0, p.kext || 0);
    } else {
      ctx.fillStyle = '#2b3a68';
      rr(ctx, 4 + spread + wk, hip, 14, legH + 1, 6);
      ctx.fill();
      ctx.fillStyle = '#5a3426';
      rr(ctx, 2 + spread + wk, -11, 23, 12, 5);
      ctx.fill();
      ctx.fillStyle = '#f4f8ff';
      rr(ctx, 6 + spread + wk, -13, 16, 5, 3);
      ctx.fill();
    }
    const by = hip + 4 + bob;
    // Back arm
    limb(ctx, -12, by - 46, 0.3 + Math.sin(p.t * 3.2) * 0.06 - d * 0.5, 24, 15, '#b92c33', 8, '#1f8a5b');
    // Jacket
    rr(ctx, -28, by - 60, 56, 62, 24);
    ctx.fillStyle = lin(ctx, -28, by - 60, 28, by, [[0, '#ff6a55'], [0.55, '#e8433f'], [1, '#b8262f']]);
    ctx.fill();
    ctx.strokeStyle = 'rgba(110,10,20,.35)';
    ctx.lineWidth = 2.2;
    for (const yy of [by - 40, by - 21]) {
      ctx.beginPath();
      ctx.moveTo(-26, yy);
      ctx.quadraticCurveTo(0, yy + 6, 26, yy);
      ctx.stroke();
    }
    ctx.strokeStyle = '#a3242a';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(6, by - 56);
    ctx.lineTo(6, by - 2);
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,.2)';
    ellipse(ctx, -12, by - 46, 8, 13, -0.3);
    ctx.fill();
    // Scarf
    rr(ctx, -24, by - 66, 48, 13, 6);
    kente(ctx, -24, by - 66, 48, 13, ['#f2b632', '#1f8a5b', '#f2b632', '#d63a2f', '#1b1b2a']);
    const sway = Math.sin(p.t * 4) * 3 + (p.wind || 0) * -8;
    ctx.beginPath();
    ctx.moveTo(-6, by - 58);
    ctx.quadraticCurveTo(-14 + sway, by - 40, -18 + sway * 1.5, by - 28);
    ctx.lineTo(-7 + sway * 1.5, by - 26);
    ctx.quadraticCurveTo(-4 + sway, by - 40, 4, by - 58);
    ctx.closePath();
    kente(ctx, -24, by - 60, 40, 34, ['#1f8a5b', '#f2b632', '#d63a2f', '#f2b632']);
    // Head
    const hy = by - 86 + d * 8;
    circle(ctx, -13, hy + 3, 6);
    ctx.fillStyle = '#6e4128';
    ctx.fill();
    circle(ctx, 0, hy, 25);
    ctx.fillStyle = rad(ctx, 0, hy, 4, 26, [[0, '#9c6440'], [1, '#6a3f26']], -8, -8);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,110,110,.28)';
    circle(ctx, 19, hy + 8, 5);
    ctx.fill();
    eyes(ctx, p, 7, hy - 1, 11, 5, 3);
    // Mouth
    ctx.strokeStyle = '#3a1d12';
    ctx.fillStyle = '#3a1d12';
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    if (p.hurt > 0.3) {
      ellipse(ctx, 14, hy + 13, 4, 5);
      ctx.fill();
    } else if (p.happy) {
      ctx.beginPath();
      ctx.arc(13, hy + 9, 7, 0.1, Math.PI - 0.1);
      ctx.fill();
    } else {
      ctx.beginPath();
      ctx.arc(13, hy + 8, 5, 0.3, Math.PI - 0.6);
      ctx.stroke();
    }
    // Beanie
    ctx.beginPath();
    ctx.arc(0, hy - 5, 26, Math.PI, 0);
    ctx.closePath();
    ctx.fillStyle = lin(ctx, 0, hy - 31, 0, hy - 5, [[0, '#ffd15c'], [1, '#e9a521']]);
    ctx.fill();
    ctx.strokeStyle = 'rgba(160,100,10,.35)';
    ctx.lineWidth = 1.6;
    for (let i = -2; i <= 2; i++) {
      ctx.beginPath();
      ctx.moveTo(i * 9, hy - 7);
      ctx.quadraticCurveTo(i * 7, hy - 20, i * 3, hy - 29);
      ctx.stroke();
    }
    rr(ctx, -27, hy - 11, 54, 11, 5);
    ctx.fillStyle = '#1f8a5b';
    ctx.fill();
    pompom(ctx, sway * 0.4, hy - 33, 8);
    // Throwing arm
    limb(ctx, 15, by - 48, p.arm, 27 * (1 + 0.6 * (p.punch || 0)), 15, '#e8433f', 8.5, '#1f8a5b', p.holding, p.ballR, p.punch || 0);
  }

  // ---------- Pip, a penguin ----------
  function pip(ctx, p) {
    const d = p.duck;
    const bob = Math.sin(p.t * 4) * 1.6 * (1 - d);
    const wk = p.walk ? Math.sin(p.walk) * 5 : 0;
    ctx.fillStyle = '#f28c28';
    ellipse(ctx, -11 - wk, -3, 11, 5);
    ctx.fill();
    if ((p.kick || 0) > 0.05) limb(ctx, 10, -14, p.kick * 1.5, 18 + 40 * (p.kext || 0), 11, '#f28c28', 8, '#f28c28', false, 0, p.kext || 0);
    else {
      ellipse(ctx, 13 + wk, -3, 12, 5);
      ctx.fill();
    }
    ctx.save();
    ctx.translate(0, -4);
    ctx.scale(1 + 0.22 * d, 1 - 0.5 * d);
    ctx.translate(0, bob);
    // Back flipper
    limb(ctx, -18, -66, 0.35 + Math.sin(p.t * 4) * 0.1, 30, 13, '#1c2038');
    ellipse(ctx, 0, -50, 32, 50);
    ctx.fillStyle = lin(ctx, -32, -100, 32, 0, [[0, '#3a4170'], [1, '#141729']]);
    ctx.fill();
    ellipse(ctx, 7, -42, 21, 36);
    ctx.fillStyle = lin(ctx, 0, -78, 0, -6, [[0, '#ffffff'], [1, '#d7e4f6']]);
    ctx.fill();
    // Face
    ctx.fillStyle = 'rgba(255,120,140,.35)';
    circle(ctx, 26, -68, 4.5);
    ctx.fill();
    eyes(ctx, p, 8, -78, 13, 6.5, 4);
    ctx.beginPath();
    ctx.moveTo(21, -71);
    ctx.quadraticCurveTo(38, -68, 36, -65);
    ctx.lineTo(21, -62);
    ctx.closePath();
    ctx.fillStyle = p.hurt > 0.3 ? '#ffb15a' : '#f28c28';
    ctx.fill();
    if (p.happy) {
      ctx.strokeStyle = '#b45a12';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(22, -66);
      ctx.lineTo(34, -66);
      ctx.stroke();
    }
    // Scarf
    rr(ctx, -24, -60, 50, 9, 4.5);
    kente(ctx, -24, -60, 50, 9, ['#2fa36b', '#f2b632', '#2fa36b', '#1b1b2a']);
    const sway = Math.sin(p.t * 4.5) * 3 + (p.wind || 0) * -8;
    ctx.beginPath();
    ctx.moveTo(-14, -54);
    ctx.quadraticCurveTo(-24 + sway, -40, -28 + sway, -30);
    ctx.lineTo(-19 + sway, -28);
    ctx.quadraticCurveTo(-14 + sway, -40, -6, -54);
    ctx.closePath();
    ctx.fillStyle = '#2fa36b';
    ctx.fill();
    // Knit hat
    ctx.beginPath();
    ctx.arc(0, -90, 22, Math.PI, 0);
    ctx.closePath();
    ctx.fillStyle = lin(ctx, 0, -112, 0, -90, [[0, '#ff6a55'], [1, '#d63a2f']]);
    ctx.fill();
    rr(ctx, -23, -95, 46, 9, 4.5);
    ctx.fillStyle = '#f2b632';
    ctx.fill();
    pompom(ctx, sway * 0.4, -114, 7);
    limb(ctx, 16, -66, p.arm, 30 * (1 + 0.6 * (p.punch || 0)), 13, '#232845', 0, null, p.holding, p.ballR, p.punch || 0);
    ctx.restore();
  }

  // ---------- Nana Snow, a snowman ----------
  function snowBall3(ctx, x, y, r) {
    circle(ctx, x, y, r);
    ctx.fillStyle = rad(ctx, x, y, r * 0.15, r, [[0, '#ffffff'], [0.65, '#eaf2fd'], [1, '#aac4e8']], -r * 0.4, -r * 0.4);
    ctx.fill();
  }
  function stick(ctx, x, y, ang, len, holding, ballR, ice) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(-ang);
    ctx.strokeStyle = '#6b4a2b';
    ctx.lineCap = 'round';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, len);
    ctx.stroke();
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(0, len * 0.65);
    ctx.lineTo(7, len * 0.8);
    ctx.moveTo(0, len);
    ctx.lineTo(-6, len + 7);
    ctx.moveTo(0, len);
    ctx.lineTo(5, len + 8);
    ctx.stroke();
    if (ice > 0.05) iceFist(ctx, 0, len + 4, 12, ice);
    if (holding) snowball(ctx, 0, len + 9, ballR || 9);
    ctx.restore();
  }
  function nana(ctx, p) {
    const d = p.duck;
    const bob = Math.sin(p.t * 2.6) * 1.2 * (1 - d);
    const midY = -94 + d * 34 + bob;
    const headY = -139 + d * 58 + bob * 1.6;
    stick(ctx, -20, midY - 6, 0.6 + Math.sin(p.t * 2.6) * 0.06 - d * 0.4, 36);
    ctx.fillStyle = 'rgba(120,150,200,.25)';
    ellipse(ctx, 0, -2, 38, 6);
    ctx.fill();
    snowBall3(ctx, 0, -38, 38);
    snowBall3(ctx, 0, midY, 29);
    // Kente sash across the middle
    ctx.save();
    circle(ctx, 0, midY, 29);
    ctx.clip();
    ctx.beginPath();
    ctx.moveTo(-34, midY - 26);
    ctx.lineTo(-20, midY - 34);
    ctx.lineTo(34, midY + 20);
    ctx.lineTo(20, midY + 30);
    ctx.closePath();
    kente(ctx, -40, midY - 40, 80, 80, ['#f2b632', '#1f8a5b', '#d63a2f', '#f2b632', '#1b1b2a']);
    ctx.restore();
    ctx.fillStyle = '#26262f';
    for (const yy of [-50, -28]) {
      circle(ctx, 8, yy, 4);
      ctx.fill();
    }
    snowBall3(ctx, 0, headY, 23);
    eyes(ctx, { ...p, happy: p.happy }, 5, headY - 5, 11, 4.2, 3);
    // Nose
    ctx.beginPath();
    ctx.moveTo(14, headY - 1);
    ctx.lineTo(31, headY + 3);
    ctx.lineTo(14, headY + 5);
    ctx.closePath();
    ctx.fillStyle = '#f0802a';
    ctx.fill();
    // Coal smile
    ctx.fillStyle = '#26262f';
    const smile = p.hurt > 0.3 ? [[6, 15], [10, 13], [14, 13], [18, 15]] : p.happy ? [[3, 9], [7, 13], [12, 14], [17, 13], [21, 9]] : [[4, 11], [9, 13], [14, 13], [19, 11]];
    smile.forEach(([x, y]) => {
      circle(ctx, x, headY + y, 1.9);
      ctx.fill();
    });
    // Kufi cap
    rr(ctx, -21, headY - 33, 42, 18, 8);
    ctx.fillStyle = lin(ctx, 0, headY - 33, 0, headY - 15, [[0, '#ffffff'], [1, '#e7dfcc']]);
    ctx.fill();
    ctx.strokeStyle = '#c9962b';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    for (let i = 0; i <= 8; i++) {
      const x = -19 + i * 4.75;
      ctx.lineTo(x, headY - 22 + (i % 2 ? -4 : 0));
    }
    ctx.stroke();
    stick(ctx, 22, midY - 8, p.arm, 36 * (1 + 0.5 * (p.punch || 0)), p.holding, p.ballR, p.punch || 0);
  }

  const DRAW = { kofi, pip, nana };

  SG.art = {
    snowball,
    iceFist,
    drawChar(ctx, id, pose) {
      (DRAW[id] || kofi)(ctx, pose);
    },
    shadow(ctx, x, w, a = 0.22) {
      ctx.fillStyle = `rgba(70,90,150,${a})`;
      ellipse(ctx, x, SG.GROUND + 2, w, 7);
      ctx.fill();
    },
    // A block of ice around a frozen player.
    ice(ctx, w, h, t, grow) {
      const g = SG.ease.outBack(SG.clamp(grow, 0, 1));
      ctx.save();
      ctx.scale(g, g);
      rr(ctx, -w / 2, -h, w, h, 16);
      ctx.fillStyle = lin(ctx, -w / 2, -h, w / 2, 0, [[0, 'rgba(225,248,255,.72)'], [0.5, 'rgba(150,215,250,.55)'], [1, 'rgba(95,170,235,.7)']]);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,.9)';
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,.55)';
      ctx.lineWidth = 7;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-w / 2 + 14, -h + 24);
      ctx.lineTo(-w / 2 + 30, -h + 8);
      ctx.moveTo(-w / 2 + 14, -h + 48);
      ctx.lineTo(-w / 2 + 50, -h + 12);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,.7)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(w * 0.1, -h * 0.55);
      ctx.lineTo(w * 0.22, -h * 0.42);
      ctx.lineTo(w * 0.16, -h * 0.3);
      ctx.lineTo(w * 0.3, -h * 0.18);
      ctx.moveTo(w * 0.22, -h * 0.42);
      ctx.lineTo(w * 0.34, -h * 0.46);
      ctx.stroke();
      // Icicles along the top edge
      ctx.fillStyle = 'rgba(220,245,255,.85)';
      for (let i = 0; i < 4; i++) {
        const x = -w / 2 + 18 + i * ((w - 36) / 3);
        ctx.beginPath();
        ctx.moveTo(x - 5, -h + 2);
        ctx.lineTo(x + 5, -h + 2);
        ctx.lineTo(x, -h + 14 + (i % 2) * 6);
        ctx.fill();
      }
      const tw = 0.5 + 0.5 * Math.sin(t * 6);
      ctx.fillStyle = `rgba(255,255,255,${0.5 + tw * 0.5})`;
      star(ctx, w * 0.3, -h * 0.8, 6 + tw * 3);
      ctx.restore();
    },
    // A snow wall made of packed blocks. hp 3 is whole, 0 is rubble.
    wall(ctx, x, hp, melt, hitT) {
      const shake = hitT > 0 ? Math.sin(hitT * 60) * 3 * hitT * 4 : 0;
      ctx.save();
      ctx.translate(x + shake, SG.GROUND);
      ctx.scale(SG.WS, SG.WS);
      const k = 1 - melt * 0.85;
      ctx.scale(1 + melt * 0.25, k);
      const brick = (bx, by, bw, bh) => {
        rr(ctx, bx, by, bw, bh, 7);
        ctx.fillStyle = lin(ctx, bx, by, bx + bw, by + bh, [[0, '#ffffff'], [1, '#c3d6ef']]);
        ctx.fill();
        ctx.strokeStyle = 'rgba(110,140,190,.35)';
        ctx.lineWidth = 2;
        ctx.stroke();
      };
      if (hp <= 0) {
        ctx.beginPath();
        ctx.moveTo(-46, 2);
        ctx.quadraticCurveTo(-30, -26, -4, -18);
        ctx.quadraticCurveTo(18, -30, 44, 2);
        ctx.closePath();
        ctx.fillStyle = lin(ctx, 0, -30, 0, 2, [[0, '#ffffff'], [1, '#c3d6ef']]);
        ctx.fill();
      } else {
        brick(-38, -30, 38, 30);
        brick(0, -30, 38, 30);
        if (hp >= 2) {
          brick(-34, -58, 34, 28);
          if (hp === 3) brick(0, -58, 34, 28);
          else {
            ctx.beginPath();
            ctx.moveTo(0, -30);
            ctx.lineTo(0, -44);
            ctx.lineTo(10, -40);
            ctx.lineTo(20, -48);
            ctx.lineTo(30, -36);
            ctx.lineTo(34, -30);
            ctx.closePath();
            ctx.fillStyle = '#dbe7f7';
            ctx.fill();
          }
        }
        if (hp === 3) {
          brick(-24, -84, 48, 26);
          // Snow cap
          ctx.beginPath();
          ctx.moveTo(-30, -80);
          ctx.quadraticCurveTo(-26, -96, 0, -94);
          ctx.quadraticCurveTo(28, -96, 30, -80);
          ctx.quadraticCurveTo(0, -86, -30, -80);
          ctx.fillStyle = '#ffffff';
          ctx.fill();
        }
      }
      ctx.restore();
    },
    wallTop(hp) {
      return SG.GROUND - SG.WS * (hp >= 3 ? 90 : hp === 2 ? 58 : hp === 1 ? 30 : 16);
    },
    powerup(ctx, type, t) {
      const pulse = 1 + Math.sin(t * 5) * 0.06;
      ctx.save();
      ctx.scale(pulse, pulse);
      const glow = rad(ctx, 0, 0, 4, 44, [[0, 'rgba(255,230,150,.65)'], [1, 'rgba(255,230,150,0)']]);
      ctx.fillStyle = glow;
      circle(ctx, 0, 0, 44);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,.85)';
      ctx.lineWidth = 3;
      circle(ctx, 0, 0, 30);
      ctx.stroke();
      if (type === 'cocoa') {
        rr(ctx, -15, -12, 26, 28, 6);
        ctx.fillStyle = '#d63a2f';
        ctx.fill();
        ctx.fillStyle = '#f2b632';
        ctx.fillRect(-15, -2, 26, 6);
        ctx.strokeStyle = '#d63a2f';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(13, 2, 7, -1.3, 1.3);
        ctx.stroke();
        ctx.fillStyle = '#6b3a1f';
        ellipse(ctx, -2, -12, 12, 3.5);
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,.8)';
        ctx.lineWidth = 2.5;
        ctx.lineCap = 'round';
        for (let i = 0; i < 2; i++) {
          const o = Math.sin(t * 3 + i * 2) * 3;
          ctx.beginPath();
          ctx.moveTo(-6 + i * 8, -18);
          ctx.quadraticCurveTo(-10 + i * 8 + o, -25, -5 + i * 8, -32);
          ctx.stroke();
        }
      } else {
        snowball(ctx, -10, 6, 9);
        snowball(ctx, 10, 6, 9);
        snowball(ctx, 0, -9, 9);
        ctx.fillStyle = '#ffd15c';
        star(ctx, 16, -16, 6);
      }
      ctx.restore();
    },
  };

  function star(ctx, x, y, r) {
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU;
      const rr2 = i % 2 ? r * 0.28 : r;
      ctx.lineTo(x + Math.cos(a) * rr2, y + Math.sin(a) * rr2);
    }
    ctx.closePath();
    ctx.fill();
  }
  SG.art.star = star;

  // A round portrait of a character's head, for the score bar and menus.
  const portraitCache = {};
  SG.art.portrait = (id, size) => {
    const key = id + size;
    if (portraitCache[key]) return portraitCache[key];
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const x = c.getContext('2d');
    const s = size / 80;
    x.scale(s, s);
    x.beginPath();
    x.arc(40, 40, 38, 0, TAU);
    x.clip();
    x.fillStyle = lin(x, 0, 0, 0, 80, [[0, '#ffe2b8'], [1, '#ff9b6a']]);
    x.fillRect(0, 0, 80, 80);
    const head = { kofi: [33, 182, 1.15], pip: [30, 150, 1.2], nana: [33, 206, 1.15] }[id] || [36, 180, 1.15];
    x.translate(head[0], head[1]);
    x.scale(head[2], head[2]);
    SG.art.drawChar(x, id, { t: 0, duck: 0, arm: 0.3, hurt: 0, blink: false, happy: true });
    portraitCache[key] = c;
    return c;
  };
})();
