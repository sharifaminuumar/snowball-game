// All sound is made live with the Web Audio API, so there are no sound files to load.
(() => {
  const SG = window.SG;
  let ctx = null, master = null, sfxBus = null, musicBus = null, noiseBuf = null;
  let musicOn = SG.store.get('music', true);
  let sfxOn = SG.store.get('sfx', true);
  let musicTimer = null, nextNote = 0, step = 0;

  function init() {
    if (ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try {
      ctx = new AC();
    } catch (e) {
      return;
    }
    master = ctx.createGain();
    master.gain.value = 0.9;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.ratio.value = 4;
    master.connect(comp).connect(ctx.destination);
    sfxBus = ctx.createGain();
    sfxBus.gain.value = sfxOn ? 0.8 : 0;
    sfxBus.connect(master);
    musicBus = ctx.createGain();
    musicBus.gain.value = musicOn ? 0.16 : 0;
    // Soft echo for the music, so the bells ring out.
    const delay = ctx.createDelay();
    delay.delayTime.value = 0.32;
    const fb = ctx.createGain();
    fb.gain.value = 0.28;
    const wet = ctx.createGain();
    wet.gain.value = 0.35;
    musicBus.connect(master);
    musicBus.connect(delay);
    delay.connect(fb).connect(delay);
    delay.connect(wet).connect(master);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 1.5, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }

  function unlock() {
    init();
    if (ctx && ctx.state === 'suspended') ctx.resume().catch(() => {});
  }

  function noise(t, dur, { type = 'bandpass', f0 = 800, f1 = 800, q = 1, gain = 0.5, attack = 0.005 } = {}) {
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    const filt = ctx.createBiquadFilter();
    filt.type = type;
    filt.Q.value = q;
    filt.frequency.setValueAtTime(f0, t);
    filt.frequency.exponentialRampToValueAtTime(Math.max(40, f1), t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(filt).connect(g).connect(sfxBus);
    src.start(t, Math.random() * 0.5, dur + 0.05);
  }

  function tone(t, dur, { type = 'sine', f0 = 440, f1 = null, gain = 0.3, attack = 0.005, bus = null } = {}) {
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    if (f1) o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(bus || sfxBus);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  const S = {
    throw(big) {
      const t = ctx.currentTime;
      noise(t, big ? 0.32 : 0.2, { f0: 500, f1: big ? 1800 : 2600, q: 1.2, gain: big ? 0.5 : 0.35, attack: 0.02 });
    },
    hit(big) {
      const t = ctx.currentTime;
      tone(t, 0.22, { f0: big ? 150 : 190, f1: 50, gain: big ? 0.9 : 0.65 });
      noise(t, big ? 0.28 : 0.18, { type: 'lowpass', f0: 3200, f1: 500, gain: big ? 0.7 : 0.5 });
      noise(t + 0.01, 0.12, { type: 'highpass', f0: 3000, f1: 2000, gain: 0.18 });
    },
    wall() {
      const t = ctx.currentTime;
      noise(t, 0.22, { type: 'lowpass', f0: 1800, f1: 300, gain: 0.55 });
      tone(t, 0.12, { f0: 120, f1: 60, gain: 0.35 });
    },
    splat() {
      const t = ctx.currentTime;
      noise(t, 0.16, { type: 'lowpass', f0: 1400, f1: 300, gain: 0.25 });
    },
    clash() {
      const t = ctx.currentTime;
      noise(t, 0.2, { f0: 2400, f1: 900, q: 2, gain: 0.45 });
      tone(t, 0.25, { type: 'triangle', f0: 1320, f1: 1980, gain: 0.12 });
    },
    scoop() {
      const t = ctx.currentTime;
      for (let i = 0; i < 3; i++) noise(t + i * 0.045, 0.05, { f0: 1600 + i * 300, f1: 900, q: 2.5, gain: 0.22 });
    },
    freeze() {
      const t = ctx.currentTime;
      noise(t, 0.5, { type: 'highpass', f0: 5000, f1: 2500, gain: 0.35 });
      const notes = [1568, 1976, 2349, 3136];
      notes.forEach((f, i) => tone(t + i * 0.06, 0.9, { type: 'triangle', f0: f, gain: 0.14 }));
      tone(t, 0.5, { f0: 90, f1: 40, gain: 0.6 });
    },
    gust() {
      const t = ctx.currentTime;
      const src = ctx.createBufferSource();
      src.buffer = noiseBuf;
      src.loop = true;
      const f = ctx.createBiquadFilter();
      f.type = 'bandpass';
      f.Q.value = 0.8;
      f.frequency.setValueAtTime(300, t);
      f.frequency.linearRampToValueAtTime(900, t + 2);
      f.frequency.linearRampToValueAtTime(350, t + 5);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.32, t + 1);
      g.gain.linearRampToValueAtTime(0.25, t + 4);
      g.gain.linearRampToValueAtTime(0.0001, t + 5.2);
      src.connect(f).connect(g).connect(sfxBus);
      src.start(t);
      src.stop(t + 5.3);
    },
    power() {
      const t = ctx.currentTime;
      [880, 1175, 1568].forEach((f, i) => tone(t + i * 0.07, 0.25, { type: 'square', f0: f, gain: 0.08 }));
      tone(t, 0.3, { f0: 440, f1: 1760, gain: 0.15 });
    },
    swing(type) {
      const t = ctx.currentTime;
      const big = type === 'kick' || type === 'hook' || type === 'upper' || type === 'slide';
      noise(t, big ? 0.16 : 0.1, { f0: big ? 700 : 1100, f1: big ? 2400 : 3200, q: 1.4, gain: big ? 0.3 : 0.2, attack: 0.01 });
    },
    jump() {
      const t = ctx.currentTime;
      tone(t, 0.16, { type: 'triangle', f0: 330, f1: 660, gain: 0.12 });
      noise(t, 0.1, { type: 'lowpass', f0: 1200, f1: 400, gain: 0.15 });
    },
    block() {
      const t = ctx.currentTime;
      tone(t, 0.18, { type: 'triangle', f0: 1760, f1: 1320, gain: 0.14 });
      noise(t, 0.08, { type: 'highpass', f0: 4000, f1: 3000, gain: 0.2 });
    },
    deny() {
      const t = ctx.currentTime;
      tone(t, 0.12, { type: 'square', f0: 220, f1: 160, gain: 0.08 });
      tone(t + 0.13, 0.16, { type: 'square', f0: 180, f1: 120, gain: 0.08 });
    },
    tick() {
      const t = ctx.currentTime;
      tone(t, 0.06, { type: 'triangle', f0: 1400, gain: 0.12 });
    },
    bell(hi) {
      const t = ctx.currentTime;
      tone(t, 0.6, { type: 'sine', f0: hi ? 1568 : 1046, gain: 0.25 });
      tone(t, 0.4, { type: 'triangle', f0: hi ? 3136 : 2093, gain: 0.06 });
    },
    thaw() {
      const t = ctx.currentTime;
      [523, 659, 784, 1046].forEach((f, i) => tone(t + i * 0.09, 0.5, { type: 'sawtooth', f0: f, gain: 0.05 }));
    },
    win() {
      const t = ctx.currentTime;
      const mel = [784, 988, 1175, 1568, 1175, 1568];
      mel.forEach((f, i) => tone(t + i * 0.11, i === mel.length - 1 ? 0.9 : 0.25, { type: 'triangle', f0: f, gain: 0.2 }));
    },
    lose() {
      const t = ctx.currentTime;
      [659, 587, 523, 392].forEach((f, i) => tone(t + i * 0.16, 0.4, { type: 'triangle', f0: f, gain: 0.16 }));
    },
  };

  // A light, original highlife-style loop on bells and a soft bass.
  const BPM = 112;
  const lead = [72, 0, 76, 79, 0, 76, 74, 0, 72, 0, 69, 72, 0, 74, 76, 0, 77, 0, 76, 74, 0, 72, 74, 0, 76, 0, 74, 72, 0, 69, 67, 0];
  const bass = [48, 0, 0, 55, 0, 0, 52, 0, 53, 0, 0, 57, 0, 0, 55, 0, 48, 0, 0, 55, 0, 0, 52, 0, 50, 0, 0, 55, 0, 0, 43, 0];
  const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);

  function schedule() {
    if (!ctx) return;
    const spb = 60 / BPM / 2;
    while (nextNote < ctx.currentTime + 0.15) {
      const i = step % lead.length;
      if (lead[i]) tone(nextNote, 0.35, { type: 'sine', f0: mtof(lead[i]), gain: 0.5, attack: 0.004, bus: musicBus });
      if (lead[i] && i % 4 === 0) tone(nextNote, 0.2, { type: 'triangle', f0: mtof(lead[i] + 12), gain: 0.12, bus: musicBus });
      if (bass[i]) tone(nextNote, 0.4, { type: 'triangle', f0: mtof(bass[i]), gain: 0.55, attack: 0.01, bus: musicBus });
      // Shaker on the off-beats.
      if (i % 2 === 1) {
        const src = ctx.createBufferSource();
        src.buffer = noiseBuf;
        const f = ctx.createBiquadFilter();
        f.type = 'highpass';
        f.frequency.value = 6000;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, nextNote);
        g.gain.exponentialRampToValueAtTime(0.12, nextNote + 0.005);
        g.gain.exponentialRampToValueAtTime(0.0001, nextNote + 0.06);
        src.connect(f).connect(g).connect(musicBus);
        src.start(nextNote, Math.random(), 0.08);
      }
      nextNote += spb;
      step++;
    }
  }

  SG.audio = {
    unlock,
    play(name, arg) {
      if (!ctx || !sfxOn || !S[name]) return;
      try {
        S[name](arg);
      } catch (e) {}
    },
    startMusic() {
      if (!ctx || musicTimer) return;
      nextNote = ctx.currentTime + 0.1;
      musicTimer = setInterval(schedule, 50);
    },
    stopMusic() {
      clearInterval(musicTimer);
      musicTimer = null;
    },
    get musicOn() { return musicOn; },
    get sfxOn() { return sfxOn; },
    setMusic(on) {
      musicOn = on;
      SG.store.set('music', on);
      if (musicBus) musicBus.gain.setTargetAtTime(on ? 0.16 : 0, ctx.currentTime, 0.1);
    },
    setSfx(on) {
      sfxOn = on;
      SG.store.set('sfx', on);
      if (sfxBus) sfxBus.gain.setTargetAtTime(on ? 0.8 : 0, ctx.currentTime, 0.05);
    },
  };
})();
