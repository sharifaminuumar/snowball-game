// Screen sizing, the frame loop, menus and how match events turn into sound and banners.
(() => {
  const SG = window.SG;
  const { W, H, GROUND } = SG;
  const $ = (id) => document.getElementById(id);
  const canvas = $('c');
  const ctx = canvas.getContext('2d', { alpha: false });

  const settings = Object.assign({ char: 'kofi', diff: 'medium' }, SG.store.get('settings', {}), window.claude?.hot?.data?.settings || {});
  window.claude?.hot?.snapshot?.(() => ({ settings }));

  let quality = 2;
  let dpr = 1, cw = 0, ch = 0;
  const view = { s: 1, ox: 0, oy: 0, vl: 0, vr: W, vt: 0, vb: H };
  const cam = { z: 1, x: W / 2, y: H / 2 };
  let bgF = 1;
  let screen = 'title';
  let paused = false;
  let match = null, attract = null, human = null;
  let hints = 0, hintsOn = true;
  const isTouch = matchMedia('(pointer: coarse)').matches;
  let touchSeen = false;
  const flashes = {};

  // ---------- Sizing ----------
  function resize() {
    const maxDpr = quality >= 2 ? 2 : quality === 1 ? 1.5 : 1;
    dpr = Math.min(window.devicePixelRatio || 1, maxDpr);
    cw = Math.round(innerWidth * dpr);
    ch = Math.round(innerHeight * dpr);
    canvas.width = cw;
    canvas.height = ch;
    canvas.style.width = innerWidth + 'px';
    canvas.style.height = innerHeight + 'px';
    const s = Math.min(cw / W, ch / H);
    view.s = s;
    view.ox = (cw - W * s) / 2;
    view.oy = (ch - H * s) / 2;
    view.vl = -view.ox / s;
    view.vr = (cw - view.ox) / s;
    view.vt = -view.oy / s;
    view.vb = (ch - view.oy) / s;
    // The backdrop is painted larger than the screen so it stays sharp when the camera moves in.
    let F = quality >= 2 ? 1.5 : quality === 1 ? 1.25 : 1;
    while (F > 1 && cw * ch * F * F > 6.5e6) F -= 0.05;
    bgF = F;
    SG.scene.build(cw, ch, view, F);
    checkRotate();
  }
  let rT = null;
  addEventListener('resize', () => {
    clearTimeout(rT);
    rT = setTimeout(resize, 120);
  });

  function setQuality(q) {
    quality = q;
    SG.fx.setQuality(q);
    SG.scene.initFlakes(q >= 2 ? 170 : q === 1 ? 110 : 60);
    resize();
  }

  // ---------- Matches ----------
  const names = () => [SG.CHARS[settings.char].name, 'Computer'];
  function otherChar(id) {
    const rest = SG.CHAR_ORDER.filter((c) => c !== id);
    return SG.pick(rest);
  }
  function newAttract() {
    const a = SG.pick(SG.CHAR_ORDER);
    attract = new SG.Fight({ p0: a, p1: otherChar(a), c0: new SG.FightAI('medium'), c1: new SG.FightAI('hard'), attract: true, on: onAttract });
  }
  function onAttract(e) {
    if (e === 'end') setTimeout(() => screen !== 'game' && newAttract(), 2500);
  }
  function startMatch() {
    human = new SG.HumanCtrl();
    SG.fx.clear();
    match = new SG.Fight({ p0: settings.char, p1: otherChar(settings.char), c0: human, c1: new SG.FightAI(settings.diff), on: onEvent });
    SG.store.set('plays', SG.store.get('plays', 0) + 1);
    hintsOn = true;
    hints = 1;
    show(null);
    screen = 'game';
    paused = false;
    SG.audio.startMusic();
    checkRotate();
  }

  const A = (n, x) => SG.audio.play(n, x);
  function onEvent(e, d, m) {
    switch (e) {
      case 'round':
        banner(m.round === 3 ? 'Final round' : `Round ${m.round}`, m.round === 1 ? 'First to win 2 rounds' : '');
        A('bell', false);
        break;
      case 'go':
        banner('Fight!', '', 700);
        A('bell', true);
        break;
      case 'throw': A('throw', d.big); break;
      case 'swing': if (d.type !== 'toss' && d.type !== 'lob' && d.type !== 'boulder') A('swing', d.type); break;
      case 'hit': A('hit', d.big); break;
      case 'block': A('block'); break;
      case 'jump': A('jump'); break;
      case 'land': A('splat'); break;
      case 'boulder': A('wall'); break;
      case 'special':
        SG.fx.text(d.p.x, SG.GROUND - d.p.y - d.p.c.h - 60, d.name + '!', '#bfefff', 38);
        SG.fx.sparkle(d.p.x, SG.GROUND - d.p.c.h * 0.6, 18, '#bfefff');
        A('power');
        break;
      case 'splat': A('splat'); break;
      case 'clash':
        A('clash');
        break;
      case 'scoop':
        A('scoop');
        SG.fx.scoopBits(d.p.x + d.p.facing * 16);
        break;
      case 'power': A('power'); break;
      case 'deny': {
        if (d.p !== m.players[0] || m.clock - (m.deniedAt || -9) < 1.2) break;
        m.deniedAt = m.clock;
        const mode = hintMode();
        const ps = SG.pad.state.ps;
        let top, how;
        if (d.why === 'special') {
          top = 'Special not ready';
          how = 'Land hits to fill the blue bar';
        } else {
          top = 'Out of snowballs!';
          how = mode === 'touch' ? 'Drag down to duck and scoop' : mode === 'pad' ? 'Hold down to duck and scoop' : 'Hold S to duck and scoop';
        }
        SG.fx.text(d.p.x, SG.GROUND - d.p.y - d.p.c.h - 40, top, '#ffd15c', 30);
        SG.fx.text(d.p.x + 10, SG.GROUND - d.p.y - d.p.c.h - 6, how, '#ffffff', 22);
        A('deny');
        break;
      }
      case 'gustWarn': banner('Harmattan wind!', 'Snowballs will drift', 1200, true); break;
      case 'gust': A('gust'); break;
      case 'stormWarn': banner('Blizzard coming!', 'Snowballs slow down and it gets hard to see', 1500); A('gust'); break;
      case 'storm': A('gust'); break;
      case 'stormEnd': banner('Skies clearing', 'Back to full speed', 1000); break;
      case 'finish': {
        const you = d.att === m.players[0];
        banner(d.name + '!', you ? 'Finisher!' : 'The computer finished you off', 1600);
        A('power');
        A('swing', 'hook');
        break;
      }
      case 'finishThud': A('wall'); A('hit', true); break;
      case 'ko':
        if (!d.fin) A('freeze');
        setTimeout(() => {
          if (match !== m) return;
          const you = d.winner === m.players[0];
          const score = `${m.players[0].rounds} : ${m.players[1].rounds}`;
          banner(you ? 'You win the round' : 'Computer wins the round', d.fin ? `Snowed in!  ${score}` : score, 1500);
        }, d.fin ? 200 : 700);
        break;
      case 'draw': banner('Draw round', 'Time ran out with health level', 1500); break;
      case 'end': {
        const you = d.winner === m.players[0];
        if (you) SG.fx.confetti(m.players[0].x, SG.GROUND - 100);
        A(you ? 'win' : 'lose');
        setTimeout(() => match === m && endScreen(you, m), 1300);
        break;
      }
    }
  }

  function endScreen(you, m) {
    const p = m.players[0];
    $('endTitle').textContent = you ? 'You win!' : 'The computer wins';
    $('endSub').textContent = you ? `${p.c.name} froze the computer, ${p.rounds} rounds to ${m.players[1].rounds}.` : `It won ${m.players[1].rounds} rounds to ${p.rounds}. Rematch?`;
    $('endStats').innerHTML = [
      ['Hits landed', p.stats.hits],
      ['Best combo', p.stats.best],
      ['Snowballs', p.stats.throws],
      ...(p.stats.fin ? [['Finishers', p.stats.fin]] : []),
    ].map(([k, v]) => `<div><b>${v}</b><span>${k}</span></div>`).join('');
    show('end');
  }

  // ---------- Banners and screens ----------
  let bannerT = null;
  function banner(big, sub, ms = 1100, warm = false) {
    const b = $('banner');
    b.querySelector('.big').textContent = big;
    b.querySelector('.sub').textContent = sub || '';
    b.classList.toggle('warm', warm);
    b.classList.remove('on');
    void b.offsetWidth;
    b.classList.add('on');
    clearTimeout(bannerT);
    bannerT = setTimeout(() => b.classList.remove('on'), ms);
  }
  function show(id) {
    document.querySelectorAll('.screen').forEach((el) => el.classList.toggle('show', el.id === id));
    document.body.classList.toggle('menu', id === 'title' || id === 'select');
    if (id) setTimeout(focusFirst, 0);
    else if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
  }
  function pause(on) {
    if (screen !== 'game') return;
    if (match && match.state === 'end') return;
    paused = on;
    human?.reset();
    show(on ? 'pause' : null);
  }
  function goTitle() {
    screen = 'title';
    paused = false;
    match = null;
    SG.fx.clear();
    if (!attract) newAttract();
    show('title');
    checkRotate();
  }

  // Character cards with live, moving previews.
  const previews = [];
  function buildCards() {
    const wrap = $('cards');
    wrap.innerHTML = SG.CHAR_ORDER.map((id) => {
      const c = SG.CHARS[id];
      return `<button class="card" data-id="${id}" role="radio" aria-checked="false"><canvas width="220" height="200" aria-hidden="true"></canvas><b>${c.name}</b><i>${c.tag}</i><span>${c.blurb}</span></button>`;
    }).join('');
    wrap.querySelectorAll('.card').forEach((el) => {
      previews.push({ id: el.dataset.id, cv: el.querySelector('canvas') });
      el.addEventListener('click', () => {
        settings.char = el.dataset.id;
        saveSettings();
        markCards();
        SG.audio.unlock();
        A('tick');
      });
    });
    markCards();
  }
  function markCards() {
    document.querySelectorAll('.card').forEach((el) => {
      const on = el.dataset.id === settings.char;
      el.classList.toggle('on', on);
      el.setAttribute('aria-checked', on);
    });
    document.querySelectorAll('#diff button').forEach((el) => {
      const on = el.dataset.d === settings.diff;
      el.classList.toggle('on', on);
      el.setAttribute('aria-checked', on);
    });
  }
  function drawPreviews(t) {
    for (const pv of previews) {
      const x = pv.cv.getContext('2d');
      x.setTransform(1, 0, 0, 1, 0, 0);
      x.clearRect(0, 0, 220, 200);
      const sel = pv.id === settings.char;
      x.fillStyle = 'rgba(70,90,150,.25)';
      x.beginPath();
      x.ellipse(110, 186, 46, 8, 0, 0, Math.PI * 2);
      x.fill();
      const sc = pv.id === 'nana' ? 1.05 : 1.25;
      x.setTransform(sc, 0, 0, sc, 110, 186 - (sel ? Math.abs(Math.sin(t * 5)) * 8 : 0));
      SG.art.drawChar(x, pv.id, { t: t + pv.id.length, duck: 0, arm: sel ? 2.8 + Math.sin(t * 9) * 0.3 : 0.3 + Math.sin(t * 2) * 0.08, hurt: 0, blink: Math.sin(t * 1.3 + pv.id.length) > 0.985, happy: sel, holding: !sel });
    }
  }
  function saveSettings() {
    SG.store.set('settings', settings);
  }

  // Ask phones to turn sideways during a match.
  function checkRotate() {
    const portrait = innerHeight > innerWidth;
    const need = isTouch && portrait && screen === 'game';
    $('rotate').classList.toggle('show', need);
    if (need && !paused && match && match.state !== 'end') pause(true);
  }

  function tryFullscreen() {
    const el = document.documentElement;
    try {
      const r = el.requestFullscreen?.({ navigationUI: 'hide' });
      if (r && r.then) r.then(() => window.screen?.orientation?.lock?.('landscape').catch(() => {})).catch(() => {});
    } catch (e) {}
  }

  // ---------- Buttons ----------
  const click = (id, fn) => $(id).addEventListener('click', () => {
    SG.audio.unlock();
    A('tick');
    fn();
  });
  click('bPlay', () => show('select'));
  click('bBack', () => show('title'));
  click('bStart', () => {
    if (isTouch) tryFullscreen();
    startMatch();
  });
  click('bResume', () => pause(false));
  click('bRestart', () => startMatch());
  click('bQuit', () => goTitle());
  click('bRematch', () => startMatch());
  click('bChange', () => {
    goTitle();
    show('select');
  });
  click('bMenu', () => goTitle());
  click('bHow', () => show('how'));
  click('bHowBack', () => show('title'));
  click('bInstallBack', () => show('title'));
  document.querySelectorAll('#diff button').forEach((b) => b.addEventListener('click', () => {
    settings.diff = b.dataset.d;
    saveSettings();
    markCards();
    A('tick');
  }));
  function syncSound() {
    document.querySelectorAll('[data-sfx]').forEach((b) => (b.textContent = SG.audio.sfxOn ? 'Sound on' : 'Sound off'));
    document.querySelectorAll('[data-music]').forEach((b) => (b.textContent = SG.audio.musicOn ? 'Music on' : 'Music off'));
  }
  document.querySelectorAll('[data-sfx]').forEach((b) => b.addEventListener('click', () => {
    SG.audio.unlock();
    SG.audio.setSfx(!SG.audio.sfxOn);
    syncSound();
  }));
  document.querySelectorAll('[data-music]').forEach((b) => b.addEventListener('click', () => {
    SG.audio.unlock();
    SG.audio.setMusic(!SG.audio.musicOn);
    SG.audio.startMusic();
    syncSound();
  }));
  $('bRotateGo').addEventListener('click', () => {
    $('rotate').classList.remove('show');
    pause(false);
  });

  // Home Screen install: Chrome offers a prompt; iPhone needs Safari's Share button.
  const topLevel = (() => {
    try {
      return window.self === window.top;
    } catch (e) {
      return false;
    }
  })();
  let deferred = null;
  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferred = e;
    if (topLevel && !standalone) $('bInstall').hidden = false;
  });
  if (topLevel && !standalone && /iphone|ipad|ipod/i.test(navigator.userAgent)) $('bInstall').hidden = false;
  $('bInstall').addEventListener('click', () => {
    if (deferred) {
      deferred.prompt();
      deferred = null;
    } else show('installHelp');
  });
  if (topLevel && 'serviceWorker' in navigator && location.protocol === 'https:') {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }

  // ---------- Input ----------
  SG.bindInput(canvas, () => (screen === 'game' && !paused ? human : null), {
    active: () => screen === 'game' && !paused && !!match,
    touched: () => (touchSeen = true),
    flash: (b) => (flashes[b] = 1),
    pause: () => pause(!paused),
    hud: (cx, cy) => {
      const pb = SG.view.pauseBtn;
      if (!pb) return false;
      const wx = (cx * dpr - view.ox) / view.s, wy = (cy * dpr - view.oy) / view.s;
      if ((wx - pb.x) ** 2 + (wy - pb.y) ** 2 < (pb.r + 18) ** 2) {
        pause(true);
        return true;
      }
      return false;
    },
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) pause(true);
  });

  function hintMode() {
    if (human && human.mode) return human.mode;
    if (SG.pad.state.connected) return 'pad';
    return isTouch ? 'touch' : 'keys';
  }

  // ---------- Controller in menus ----------
  function menuButtons() {
    return Array.from(document.querySelectorAll('.screen.show button, #rotate.show button')).filter((b) => !b.disabled && !b.hidden && b.offsetParent !== null);
  }
  function focusFirst() {
    if (!SG.pad.state.used) return;
    const list = menuButtons();
    const first = list.find((b) => b.classList.contains('primary')) || list[0];
    if (first) first.focus({ preventScroll: true });
  }
  function padMenus(g) {
    const pr = g.pressed;
    if (screen === 'game' && !paused && !document.querySelector('.screen.show')) {
      if (pr.START || pr.BACK) pause(true);
      return;
    }
    if (Object.keys(pr).length) document.body.classList.add('padfocus');
    const list = menuButtons();
    if (!list.length) return;
    let i = list.indexOf(document.activeElement);
    const move = (d) => {
      i = i < 0 ? 0 : (i + d + list.length) % list.length;
      list[i].focus({ preventScroll: true });
      A('tick');
    };
    if (pr.DOWN || pr.RIGHT || pr.SDOWN || pr.SRIGHT) move(1);
    else if (pr.UP || pr.LEFT || pr.SUP || pr.SLEFT) move(-1);
    if (pr.A) {
      if (i < 0) move(0);
      else list[i].click();
    }
    if (pr.B || pr.START) {
      const open = document.querySelector('.screen.show');
      const id = open && open.id;
      if (id === 'pause') pause(false);
      else if (id === 'select' || id === 'how' || id === 'installHelp') show('title');
      else if (pr.START && id === 'title') $('bPlay').click();
    }
  }
  SG.pad.onConnect = () => {
    banner('Controller connected', SG.pad.state.ps ? 'Square punch, Triangle kick, Cross snowball, Circle special' : 'X punch, Y kick, A snowball, B special', 1800);
  };
  addEventListener('pointerdown', () => document.body.classList.remove('padfocus'), true);

  // ---------- Frame loop ----------
  let last = performance.now();
  let slow = 0, frames = 0;
  function frame(now) {
    requestAnimationFrame(frame);
    let dt = (now - last) / 1000;
    last = now;
    if (dt > 0.1) dt = 0.1;
    // Lower the detail if the phone cannot keep up.
    frames++;
    if (dt > 1 / 42) slow++;
    if (frames >= 120) {
      if (slow > 50 && quality > 0) setQuality(quality - 1);
      frames = slow = 0;
    }
    const g = SG.pad.poll(dt);
    if (g.connected) {
      if (Object.keys(g.pressed).length) SG.audio.unlock();
      padMenus(g);
    }
    const m = screen === 'game' ? match : attract;
    let d = dt;
    if (m && !paused) d = m.update(dt);
    if (paused) d = 0;
    SG.fx.update(d);
    SG.scene.updateFlakes(paused ? 0 : dt, m ? m.wind * (1 + m.storm * 4) : 0, (m && m.thawOn ? 0.4 : 1) * (1 + (m ? m.storm : 0) * 2.2));
    if (screen === 'game' && human) {
      const done = human.used.move && human.used.attack && match.time > 6;
      hints = SG.approach(hints, hintsOn && !done && match.round === 1 && match.time < 16 ? 1 : 0, dt * 2);
      for (const k in flashes) flashes[k] = Math.max(0, flashes[k] - dt * 5);
      if (done) hintsOn = false;
    }
    if (screen === 'select') drawPreviews(now / 1000);
    draw(m, dt);
  }

  function draw(m, dt) {
    // Camera: moves in when the fighters are close and out when they are far apart,
    // and leans in on a knockout or a finisher.
    const s = view.s;
    let tz = 1, txw = W / 2, tyw = H / 2;
    if (m && screen === 'game') {
      const [a, b] = m.players;
      const dist = Math.abs(a.x - b.x);
      tz = SG.clamp(SG.lerp(1.5, 1, (dist - 130) / 560), 1, bgF >= 1.45 ? 1.5 : 1 + (bgF - 1) * 1.1 + 0.2);
      txw = (a.x + b.x) / 2;
      tyw = GROUND - 175 - Math.max(a.y, b.y) * 0.45;
      const f = m.focus && (m.state === 'ko' || m.state === 'finish') && (m.state === 'finish' || m.stateT < 2.2) ? m.focus : null;
      if (f) {
        tz = Math.min(1.55, tz + 0.12);
        txw = SG.lerp(txw, f.x, 0.5);
        tyw = GROUND - 200;
      }
      tz += (m.punchCam || 0) * 0.025;
    }
    const k = Math.min(1, dt * 3.2);
    cam.z = SG.lerp(cam.z, tz, Math.min(1, dt * 2.4));
    cam.x = SG.lerp(cam.x, txw, k);
    cam.y = SG.lerp(cam.y, tyw, k);
    // Keep the view inside the painted backdrop.
    const hw = cw / s / (2 * cam.z), hh = ch / s / (2 * cam.z);
    const cx = SG.clamp(cam.x, view.vl + hw, view.vr - hw), cy = SG.clamp(cam.y, view.vt + hh, view.vb - hh);
    const sh = SG.fx.shake * SG.fx.shake * 18 * view.s;
    const t = performance.now() / 1000;
    const shx = sh ? (Math.sin(t * 91) + Math.sin(t * 57)) * 0.5 * sh : 0;
    const shy = sh ? (Math.sin(t * 77) + Math.sin(t * 43)) * 0.5 * sh : 0;
    const z = cam.z;
    const tx = cw / 2 - cw / 2 * z + (W / 2 - cx) * s * z + shx;
    const ty = ch / 2 - ch / 2 * z + (H / 2 - cy) * s * z + shy;
    ctx.setTransform(z / bgF, 0, 0, z / bgF, tx, ty);
    ctx.drawImage(SG.scene.canvas, 0, 0);
    ctx.setTransform(s * z, 0, 0, s * z, tx + view.ox * z, ty + view.oy * z);
    SG.scene.drawLights(ctx, t, m ? m.thaw : 0);
    SG.scene.drawFlakes(ctx, false);
    if (m) SG.view.drawWorld(ctx, m, s * z);
    SG.fx.draw(ctx);
    SG.scene.drawFlakes(ctx, true);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (SG.scene.vignette) ctx.drawImage(SG.scene.vignette, 0, 0);
    // Frost creeping in from the edges as your own meter fills.
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (screen === 'game' && m) {
      const p = m.players[0];
      const fr = p.frozen ? 0.9 : (1 - p.hp / p.max) * 0.45;
      if (fr > 0.05) {
        const g = ctx.createRadialGradient(cw / 2, ch / 2, Math.min(cw, ch) * 0.42, cw / 2, ch / 2, Math.max(cw, ch) * 0.7);
        g.addColorStop(0, 'rgba(200,240,255,0)');
        g.addColorStop(1, `rgba(200,240,255,${fr * 0.75})`);
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, cw, ch);
      }
      ctx.setTransform(s, 0, 0, s, view.ox, view.oy);
      SG.view.drawHUD(ctx, m, view, { names: names(), hints, mode: hintMode(), ps: SG.pad.state.ps });
      if ((isTouch || touchSeen) && hintMode() === 'touch') {
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        SG.view.drawTouch(ctx, dpr, human, m, flashes);
      }
    }
  }

  // ---------- Boot ----------
  function boot() {
    buildCards();
    syncSound();
    setQuality(SG.store.get('quality', 2) ?? 2);
    newAttract();
    show('title');
    requestAnimationFrame((t) => {
      last = t;
      frame(t);
    });
  }
  const fontsReady = document.fonts ? Promise.race([document.fonts.load('40px "Lilita One"'), new Promise((r) => setTimeout(r, 1500))]) : Promise.resolve();
  fontsReady.then(boot, boot);
})();
