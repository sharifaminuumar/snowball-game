// The snowy Accra street at dusk. The still parts are painted once into a
// backdrop canvas whenever the screen size changes; only snow, lights and glow move.
(() => {
  const SG = window.SG;
  const { W, GROUND, rr } = SG;
  const TAU = Math.PI * 2;

  const SIGNS = [
    { t: 'Gye Nyame Provisions', c: '#2e7fc1', b: '#f2b632', ink: '#1b1b2a' },
    { t: 'Blessed Hands Barbering', c: '#e45a5a', b: '#ffffff', ink: '#b8262f' },
    { t: 'Auntie Esi Waakye', c: '#f2b632', b: '#1f8a5b', ink: '#ffffff' },
    { t: 'Fast Fingers Phone Repairs', c: '#1f8a5b', b: '#ffffff', ink: '#1f6a45' },
    { t: 'Sweet Mother Bakery', c: '#8f5ad6', b: '#ffd15c', ink: '#4a2a80' },
    { t: 'Chale Cool Spot', c: '#ff8a3d', b: '#ffffff', ink: '#b8501a' },
  ];

  function skyGrad(ctx) {
    const g = ctx.createLinearGradient(0, -420, 0, GROUND);
    g.addColorStop(0, '#0d1336');
    g.addColorStop(0.42, '#2c3478');
    g.addColorStop(0.7, '#8c5a93');
    g.addColorStop(0.86, '#ee8f6c');
    g.addColorStop(1, '#ffc58a');
    return g;
  }

  function palm(ctx, x, base, h, lean) {
    ctx.strokeStyle = '#3b3266';
    ctx.lineWidth = 7;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x, base);
    ctx.quadraticCurveTo(x + lean * 0.4, base - h * 0.6, x + lean, base - h);
    ctx.stroke();
    const tx = x + lean, ty = base - h;
    for (let i = 0; i < 7; i++) {
      const a = -Math.PI * 0.95 + (i / 6) * Math.PI * 0.9;
      const len = 46 + (i % 2) * 10;
      const ex = tx + Math.cos(a) * len, ey = ty + Math.sin(a) * len * 0.5 + 18;
      ctx.strokeStyle = '#3b3266';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(tx, ty);
      ctx.quadraticCurveTo((tx + ex) / 2, ty - 16, ex, ey);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,.75)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(tx, ty - 2);
      ctx.quadraticCurveTo((tx + ex) / 2, ty - 18, (tx + ex * 2) / 3, ey - 6);
      ctx.stroke();
    }
  }

  function farSkyline(ctx, rnd, x0, x1) {
    let x = x0;
    while (x < x1) {
      const w = 46 + rnd() * 80;
      const h = 60 + rnd() * 150;
      const top = GROUND - 70 - h;
      ctx.fillStyle = rnd() < 0.5 ? '#4f4688' : '#5a4f93';
      ctx.fillRect(x, top, w, h + 60);
      // Windows
      ctx.fillStyle = 'rgba(255,205,120,.55)';
      for (let wy = top + 14; wy < GROUND - 80; wy += 18) {
        for (let wx = x + 8; wx < x + w - 10; wx += 14) {
          if (rnd() < 0.28) ctx.fillRect(wx, wy, 6, 8);
        }
      }
      // Roof snow
      ctx.fillStyle = 'rgba(245,248,255,.85)';
      rr(ctx, x - 3, top - 4, w + 6, 8, 4);
      ctx.fill();
      // A water tank on some roofs
      if (rnd() < 0.55) {
        const tw = 16 + rnd() * 8, tx = x + 8 + rnd() * (w - tw - 16);
        ctx.fillStyle = '#2f2a5a';
        rr(ctx, tx, top - 22, tw, 20, 5);
        ctx.fill();
        ctx.fillStyle = 'rgba(245,248,255,.85)';
        rr(ctx, tx - 1, top - 25, tw + 2, 5, 2.5);
        ctx.fill();
      }
      x += w + rnd() * 20;
      if (rnd() < 0.25) {
        palm(ctx, x + 10, GROUND - 60, 110 + rnd() * 50, -20 + rnd() * 40);
        x += 30;
      }
    }
  }

  function kiosk(ctx, x, w, h, sign, rnd) {
    const base = GROUND - 26;
    const top = base - h;
    // Body
    ctx.fillStyle = sign.c;
    ctx.fillRect(x, top, w, h);
    ctx.fillStyle = 'rgba(20,20,60,.32)';
    ctx.fillRect(x, top, w, h);
    // Corrugated lines
    ctx.strokeStyle = 'rgba(0,0,0,.12)';
    ctx.lineWidth = 2;
    for (let i = x + 8; i < x + w; i += 10) {
      ctx.beginPath();
      ctx.moveTo(i, top + 30);
      ctx.lineTo(i, base);
      ctx.stroke();
    }
    // Lit hatch window
    const ww = w * 0.55, wx = x + (w - ww) / 2, wy = top + 40;
    const glow = ctx.createLinearGradient(0, wy, 0, wy + 44);
    glow.addColorStop(0, '#ffe2a0');
    glow.addColorStop(1, '#ffb35c');
    ctx.fillStyle = glow;
    ctx.fillRect(wx, wy, ww, 44);
    ctx.fillStyle = 'rgba(120,60,20,.35)';
    for (let i = 0; i < 4; i++) ctx.fillRect(wx + 6 + i * (ww / 4), wy + 26, ww / 6, 16);
    ctx.fillStyle = '#3a2a4a';
    ctx.fillRect(wx - 6, wy + 44, ww + 12, 6);
    // Sign board
    const sh = 26;
    rr(ctx, x + 6, top + 6, w - 12, sh, 5);
    ctx.fillStyle = sign.b;
    ctx.fill();
    ctx.fillStyle = sign.ink;
    let fs = 15;
    ctx.font = `${fs}px "Lilita One", system-ui, sans-serif`;
    while (ctx.measureText(sign.t).width > w - 22 && fs > 8) {
      fs -= 1;
      ctx.font = `${fs}px "Lilita One", system-ui, sans-serif`;
    }
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(sign.t, x + w / 2, top + 6 + sh / 2 + 1);
    // Roof with heavy snow
    ctx.fillStyle = '#3d3552';
    ctx.fillRect(x - 10, top - 8, w + 20, 9);
    ctx.beginPath();
    ctx.moveTo(x - 16, top - 4);
    ctx.quadraticCurveTo(x - 14, top - 26, x + w * 0.3, top - 24);
    ctx.quadraticCurveTo(x + w * 0.6, top - 32, x + w + 14, top - 18);
    ctx.quadraticCurveTo(x + w + 22, top - 4, x + w + 10, top + 2);
    ctx.lineTo(x - 12, top + 2);
    ctx.closePath();
    ctx.fillStyle = '#f6f9ff';
    ctx.fill();
    // Icicles
    ctx.fillStyle = 'rgba(230,245,255,.95)';
    for (let i = x - 6; i < x + w + 6; i += 9 + rnd() * 8) {
      const len = 5 + rnd() * 13;
      ctx.beginPath();
      ctx.moveTo(i - 3, top + 1);
      ctx.lineTo(i + 3, top + 1);
      ctx.lineTo(i, top + 1 + len);
      ctx.fill();
    }
  }

  function lampPost(ctx, x) {
    const base = GROUND - 24;
    ctx.strokeStyle = '#2b2546';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(x, base);
    ctx.lineTo(x, base - 190);
    ctx.quadraticCurveTo(x, base - 206, x + 22, base - 206);
    ctx.stroke();
    ctx.fillStyle = '#2b2546';
    rr(ctx, x + 14, base - 210, 26, 10, 4);
    ctx.fill();
    ctx.fillStyle = '#f6f9ff';
    rr(ctx, x + 12, base - 216, 30, 7, 3.5);
    ctx.fill();
  }

  function car(ctx, x) {
    const b = GROUND - 26;
    ctx.fillStyle = '#e9a521';
    rr(ctx, x, b - 46, 150, 34, 12);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(x + 28, b - 44);
    ctx.quadraticCurveTo(x + 44, b - 76, x + 78, b - 76);
    ctx.quadraticCurveTo(x + 112, b - 76, x + 124, b - 44);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = 'rgba(30,30,70,.3)';
    rr(ctx, x, b - 46, 150, 34, 12);
    ctx.fill();
    ctx.fillStyle = '#9fc1e6';
    ctx.beginPath();
    ctx.moveTo(x + 40, b - 46);
    ctx.quadraticCurveTo(x + 50, b - 70, x + 74, b - 70);
    ctx.lineTo(x + 74, b - 46);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(x + 82, b - 46);
    ctx.lineTo(x + 82, b - 70);
    ctx.quadraticCurveTo(x + 106, b - 70, x + 116, b - 46);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#1e1a33';
    for (const wx of [x + 32, x + 118]) {
      ctx.beginPath();
      ctx.arc(wx, b - 12, 14, 0, TAU);
      ctx.fill();
    }
    ctx.fillStyle = '#f6f9ff';
    ctx.beginPath();
    ctx.moveTo(x + 30, b - 74);
    ctx.quadraticCurveTo(x + 76, b - 92, x + 124, b - 74);
    ctx.quadraticCurveTo(x + 76, b - 80, x + 30, b - 74);
    ctx.fill();
    rr(ctx, x - 2, b - 50, 34, 8, 4);
    ctx.fill();
    rr(ctx, x + 118, b - 50, 34, 8, 4);
    ctx.fill();
    ctx.fillStyle = '#ffe9a8';
    rr(ctx, x + 142, b - 38, 8, 8, 3);
    ctx.fill();
  }

  function ground(ctx, x0, x1, bottom) {
    // Back snow bank in front of the shops
    ctx.beginPath();
    ctx.moveTo(x0, GROUND - 22);
    for (let x = x0; x <= x1; x += 60) {
      ctx.quadraticCurveTo(x + 30, GROUND - 40 - Math.sin(x * 0.013) * 8, x + 60, GROUND - 22);
    }
    ctx.lineTo(x1, bottom);
    ctx.lineTo(x0, bottom);
    ctx.closePath();
    ctx.fillStyle = '#dfe9f8';
    ctx.fill();
    // Main snow field
    ctx.beginPath();
    ctx.moveTo(x0, GROUND - 6);
    for (let x = x0; x <= x1; x += 140) {
      ctx.quadraticCurveTo(x + 70, GROUND - 18 - Math.sin(x * 0.007) * 6, x + 140, GROUND - 6);
    }
    ctx.lineTo(x1, bottom);
    ctx.lineTo(x0, bottom);
    ctx.closePath();
    const g = ctx.createLinearGradient(0, GROUND - 20, 0, GROUND + 140);
    g.addColorStop(0, '#fbfdff');
    g.addColorStop(0.5, '#e6eefb');
    g.addColorStop(1, '#bccfee');
    ctx.fillStyle = g;
    ctx.fill();
    // Warm sunset rim light on the snow
    const rim = ctx.createLinearGradient(0, GROUND - 18, 0, GROUND + 30);
    rim.addColorStop(0, 'rgba(255,190,140,.35)');
    rim.addColorStop(1, 'rgba(255,190,140,0)');
    ctx.fillStyle = rim;
    ctx.fillRect(x0, GROUND - 18, x1 - x0, 48);
    // Soft blue drifts
    ctx.fillStyle = 'rgba(140,170,220,.18)';
    for (let x = x0 + 40; x < x1; x += 230) {
      ctx.beginPath();
      ctx.ellipse(x, GROUND + 70 + Math.sin(x) * 14, 120, 16, 0, 0, TAU);
      ctx.fill();
    }
    // Footprints across the street
    ctx.fillStyle = 'rgba(130,160,210,.28)';
    for (let x = x0 + 20, i = 0; x < x1; x += 34, i++) {
      ctx.beginPath();
      ctx.ellipse(x, GROUND + 40 + (i % 2) * 12, 7, 3.5, 0.2, 0, TAU);
      ctx.fill();
    }
  }

  SG.scene = {
    canvas: null,
    // Paint the still backdrop into an offscreen canvas at screen size.
    build(scw, sch, view, F = 1) {
      const c = this.canvas || document.createElement('canvas');
      const cw = Math.round(scw * F), ch = Math.round(sch * F);
      c.width = cw;
      c.height = ch;
      const ctx = c.getContext('2d');
      const s = view.s * F, ox = view.ox * F, oy = view.oy * F;
      const wl = -ox / s - 40, wr = (cw - ox) / s + 40;
      const wt = -oy / s - 40, wb = (ch - oy) / s + 40;
      ctx.setTransform(s, 0, 0, s, ox, oy);
      const rnd = SG.seeded(7);
      ctx.fillStyle = skyGrad(ctx);
      ctx.fillRect(wl, wt, wr - wl, GROUND - wt + 10);
      // Stars
      for (let i = 0; i < 90; i++) {
        const x = wl + rnd() * (wr - wl), y = wt + rnd() * (260 - wt);
        ctx.fillStyle = `rgba(255,255,255,${0.2 + rnd() * 0.6})`;
        ctx.fillRect(x, y, 1.6 + rnd() * 1.4, 1.6 + rnd() * 1.4);
      }
      // Low harmattan sun
      const sx = W * 0.5, sy = GROUND - 210;
      const halo = ctx.createRadialGradient(sx, sy, 20, sx, sy, 320);
      halo.addColorStop(0, 'rgba(255,200,140,.55)');
      halo.addColorStop(1, 'rgba(255,200,140,0)');
      ctx.fillStyle = halo;
      ctx.fillRect(sx - 320, sy - 320, 640, 640);
      const disc = ctx.createLinearGradient(0, sy - 64, 0, sy + 64);
      disc.addColorStop(0, '#fff0c8');
      disc.addColorStop(1, '#ffaa6a');
      ctx.fillStyle = disc;
      ctx.beginPath();
      ctx.arc(sx, sy, 64, 0, TAU);
      ctx.fill();
      ctx.fillStyle = 'rgba(214,120,130,.35)';
      for (let i = 0; i < 4; i++) ctx.fillRect(sx - 90, sy + 6 + i * 14, 180, 4 + i);
      // Far city
      farSkyline(ctx, rnd, wl - 40, wr + 40);
      // Mast
      ctx.strokeStyle = '#3b3266';
      ctx.lineWidth = 3;
      const mx = 1010, mb = GROUND - 70, mt = GROUND - 330;
      ctx.beginPath();
      ctx.moveTo(mx - 18, mb);
      ctx.lineTo(mx, mt);
      ctx.lineTo(mx + 18, mb);
      for (let y = mb; y > mt + 20; y -= 26) {
        const k = (y - mt) / (mb - mt);
        ctx.moveTo(mx - 18 * k, y);
        ctx.lineTo(mx + 18 * k, y - 26);
      }
      ctx.stroke();
      // Haze over the city
      const haze = ctx.createLinearGradient(0, GROUND - 260, 0, GROUND - 40);
      haze.addColorStop(0, 'rgba(240,150,150,0)');
      haze.addColorStop(1, 'rgba(250,170,150,.4)');
      ctx.fillStyle = haze;
      ctx.fillRect(wl, GROUND - 260, wr - wl, 230);
      // Street of kiosks
      let x = wl - 60, i = 0;
      const lamps = [];
      while (x < wr + 60) {
        const w = 150 + rnd() * 50, h = 104 + rnd() * 36;
        if (i === 3) {
          car(ctx, x + 6);
          x += 175;
        }
        kiosk(ctx, x, w, h, SIGNS[i % SIGNS.length], rnd);
        x += w + 26 + rnd() * 30;
        if (i % 2 === 1) {
          lampPost(ctx, x - 14);
          lamps.push(x + 13);
        }
        i++;
      }
      this.lamps = lamps;
      ground(ctx, wl - 40, wr + 40, wb + 40);
      // Vignette in screen space, kept apart so it stays put while the camera moves.
      const v = this.vignette || document.createElement('canvas');
      v.width = scw;
      v.height = sch;
      const vx = v.getContext('2d');
      const vg = vx.createRadialGradient(scw / 2, sch * 0.45, Math.min(scw, sch) * 0.35, scw / 2, sch * 0.5, Math.max(scw, sch) * 0.75);
      vg.addColorStop(0, 'rgba(10,10,40,0)');
      vg.addColorStop(1, 'rgba(10,10,40,.38)');
      vx.fillStyle = vg;
      vx.fillRect(0, 0, scw, sch);
      this.vignette = v;
      this.canvas = c;
      this.view = { ...view };
    },

    flakes: [],
    initFlakes(n) {
      this.flakes = [];
      for (let k = 0; k < n; k++) this.flakes.push(this.newFlake(true));
    },
    newFlake(anyY) {
      const depth = Math.random();
      return {
        x: SG.rand(-300, W + 300),
        y: anyY ? SG.rand(-400, GROUND + 100) : SG.rand(-460, -380),
        r: 1.2 + depth * 3.2,
        vy: 28 + depth * 70,
        ph: Math.random() * TAU,
        d: depth,
      };
    },
    updateFlakes(dt, wind, rate) {
      for (const f of this.flakes) {
        f.ph += dt * 1.4;
        f.y += f.vy * dt * rate;
        f.x += (Math.sin(f.ph) * 14 + wind * 0.22 * (0.4 + f.d)) * dt;
        if (f.y > GROUND + 120 || f.x < -420 || f.x > W + 420) Object.assign(f, this.newFlake(false), { x: wind > 0 ? SG.rand(-420, W) : SG.rand(0, W + 420) });
      }
    },
    drawFlakes(ctx, front) {
      // Back flakes before the players, front flakes after, each layer filled in one go.
      ctx.fillStyle = front ? 'rgba(255,255,255,.92)' : 'rgba(255,255,255,.6)';
      ctx.beginPath();
      for (const f of this.flakes) {
        if (front !== f.d > 0.72) continue;
        ctx.moveTo(f.x + f.r, f.y);
        ctx.arc(f.x, f.y, f.r, 0, TAU);
      }
      ctx.fill();
    },
    // Lights that glow and blink each frame.
    drawLights(ctx, t, thaw) {
      const blink = (Math.sin(t * 3) + 1) / 2;
      ctx.fillStyle = `rgba(255,70,70,${0.4 + blink * 0.6})`;
      ctx.beginPath();
      ctx.arc(1010, GROUND - 332, 4 + blink * 2, 0, TAU);
      ctx.fill();
      ctx.globalCompositeOperation = 'lighter';
      for (const lx of this.lamps || []) {
        const fl = 0.85 + Math.sin(t * 7 + lx) * 0.05;
        const g = ctx.createRadialGradient(lx, GROUND - 205, 4, lx, GROUND - 190, 120);
        g.addColorStop(0, `rgba(255,200,120,${0.55 * fl})`);
        g.addColorStop(1, 'rgba(255,200,120,0)');
        ctx.fillStyle = g;
        ctx.fillRect(lx - 120, GROUND - 320, 240, 260);
      }
      if (thaw > 0) {
        const g = ctx.createLinearGradient(0, -300, 0, GROUND);
        g.addColorStop(0, `rgba(255,170,90,${0.05 * thaw})`);
        g.addColorStop(1, `rgba(255,200,120,${0.32 * thaw})`);
        ctx.fillStyle = g;
        ctx.fillRect(-500, -500, W + 1000, GROUND + 500);
      }
      ctx.globalCompositeOperation = 'source-over';
    },
  };
})();
