// Quirk Run, the sound: original 8-bit tunes and effects, synthesised with WebAudio (no sound files).
// The page uses window.QR_AUDIO = { unlock, sfx, music, hold, toggle, muted, state }.
// In Node it exports the score (SONGS, parse, freq, SFX) for scripts/quirk-run/audio-test.js.
(() => {
  // ---------- the score: one token per sixteenth step; a note, '-' holds it, '.' rests, '|' is a bar line ----------
  // drums: k kick, s snare, h hat
  const SONGS = {
    title: { bpm: 112, loop: true, voices: {
      lead: 'A4 - E5 - . E5 D5 E5 G5 - E5 - D5 - C5 - | D5 - A4 - . A4 C5 D5 E5 - - - . . . . | A4 - E5 - . E5 D5 E5 G5 - A5 - G5 - E5 - | D5 - C5 - B4 - G4 - A4 - - - - - . .',
      bass: 'A2 . A3 . A2 . A3 . F2 . F3 . F2 . F3 . | C3 . C4 . C3 . C4 . G2 . G3 . G2 . G3 . | A2 . A3 . A2 . A3 . F2 . F3 . F2 . F3 . | G2 . G3 . G2 . G3 . E2 . E3 . E2 . B2 .',
      drums: 'k . h . s . h . k . h k s . h . | k . h . s . h . k . h k s . h . | k . h . s . h . k . h k s . h . | k . h . s . h . k k h . s s s s' } },
    start: { bpm: 150, loop: false, voices: {
      lead: 'C5 . E5 . G5 . C6 - . A5 . F5 . G5 - B5 - C6 - -',
      bass: 'C3 - - - C3 - - - F2 - - - G2 - - - C3 - - -',
      drums: 'k . h . k . h . s . h . s . s s k . . .' } },
    play: { bpm: 132, loop: true, voices: {
      lead: 'D5 . . F5 . . A5 . G5 . F5 . E5 . F5 . | D5 . . . A4 . C5 . D5 - - - . . . . | D5 . . F5 . . A5 . C6 . A5 . G5 . A5 . | Bb5 - A5 - G5 - E5 - F5 - E5 - C5 - . .',
      bass: 'D3 . D3 . D3 . D3 . D3 . D3 . C3 . C3 . | Bb2 . Bb2 . Bb2 . Bb2 . A2 . A2 . A2 . A2 . | D3 . D3 . D3 . D3 . F3 . F3 . F3 . F3 . | G2 . G2 . G2 . G2 . A2 . A2 . A2 . C#3 .',
      drums: 'k . h . s . h . k . h k s . h h | k . h . s . h . k . h k s . h h | k . h . s . h . k . h k s . h h | k . h . s . h . k . s . s s s s' } },
    scared: { bpm: 160, loop: true, voices: {
      lead: 'E5 . F5 . E5 . F5 . G5 . G#5 . G5 . G#5 . | A5 . G#5 . G5 . F#5 . F5 . E5 . D#5 . D5 .',
      bass: 'E2 . E2 . E3 . E2 . E2 . E2 . E3 . E2 . | A2 . A2 . A3 . A2 . B2 . B2 . B3 . B2 .',
      drums: 'k . . h k . . h k . . h s . h h | k . . h k . . h k . . h s . h h' } },
    clear: { bpm: 160, loop: false, voices: {
      lead: 'C5 E5 G5 C6 . G5 C6 E6 - - . . G5 - C6 -',
      bass: 'C3 - - - . . . . C3 - - - C2 - - -',
      drums: 'k . . . s . . . k . k . s . . .' } },
    over: { bpm: 110, loop: false, voices: {
      lead: 'G5 - E5 - C5 - - . F5 - D5 - B4 - - . C5 - - -',
      bass: 'C3 - - - - - - . G2 - - - - - - . C2 - - -',
      drums: '. . . . . . . . . . . . . . . . . . . .' } },
  };
  const SFX = ['coin', 'halo', 'can', 'eat', 'bonus-show', 'bonus', 'extra', 'rise', 'charge', 'caught', 'tick', 'rip'];

  const SEMI = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  function freq(note) {
    const m = /^([A-G])([#b]?)(\d)$/.exec(note);
    if (!m) return null;
    const midi = SEMI[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0) + (+m[3] + 1) * 12;
    return 440 * 2 ** ((midi - 69) / 12);
  }
  function parse(str) {
    const toks = str.split(/\s+/).filter(t => t && t !== '|');
    const ev = [];
    let open = null;
    toks.forEach((tok, i) => {
      if (tok === '-') { if (open) open.len++; return; }
      open = null;
      if (tok === '.') return;
      open = { step: i, len: 1, tok };
      ev.push(open);
    });
    return { steps: toks.length, ev };
  }

  if (typeof window === 'undefined') { module.exports = { SONGS, SFX, freq, parse }; return; }

  // ---------- the synth ----------
  const MUTE_KEY = 'quirkrun.mute';
  const AC = window.AudioContext || window.webkitAudioContext;
  let ctx = null, master = null, musicBus = null, sfxBus = null, noise = null, pulse = {};
  let muted = readMuted(), held = false, track = null, song = null, timer = 0, last = null, haloHigh = false;
  const played = {};

  function readMuted() { try { return localStorage.getItem(MUTE_KEY) === '1'; } catch { return false; } }
  function level() { if (master) master.gain.setTargetAtTime(muted ? 0 : 0.55, ctx.currentTime, 0.02); }

  function unlock() {
    if (!AC) return;
    if (!ctx) {
      ctx = new AC();
      master = ctx.createGain(); master.gain.value = muted ? 0 : 0.55; master.connect(ctx.destination);
      musicBus = ctx.createGain(); musicBus.gain.value = 0.5; musicBus.connect(master);
      sfxBus = ctx.createGain(); sfxBus.gain.value = 0.8; sfxBus.connect(master);
      noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const d = noise.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      for (const duty of [0.125, 0.25]) {                               // pulse waves, the classic 8-bit timbres
        const n = 32, re = new Float32Array(n), im = new Float32Array(n);
        for (let k = 1; k < n; k++) re[k] = 2 / (k * Math.PI) * Math.sin(k * Math.PI * duty);
        pulse[duty] = ctx.createPeriodicWave(re, im);
      }
      if (track) begin(track);
    }
    if (ctx.state === 'suspended' && !held && !document.hidden) ctx.resume();
  }

  // one note: an oscillator through a short envelope
  function tone(t, f, dur, vol, { wave = 'square', to = null, bus = sfxBus, attack = 0.004 } = {}) {
    const o = ctx.createOscillator(), gn = ctx.createGain();
    if (pulse[wave]) o.setPeriodicWave(pulse[wave]); else o.type = wave;
    o.frequency.setValueAtTime(f, t);
    if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
    gn.gain.setValueAtTime(0.0001, t);
    gn.gain.exponentialRampToValueAtTime(vol, t + attack);
    gn.gain.setValueAtTime(vol, t + Math.max(attack, dur * 0.6));
    gn.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(gn).connect(bus);
    o.start(t); o.stop(t + dur + 0.02);
    return o;
  }
  function hiss(t, dur, vol, type, f, { bus = sfxBus, to = null } = {}) {
    const src = ctx.createBufferSource(), flt = ctx.createBiquadFilter(), gn = ctx.createGain();
    src.buffer = noise;
    flt.type = type; flt.frequency.setValueAtTime(f, t);
    if (to) flt.frequency.exponentialRampToValueAtTime(to, t + dur);
    gn.gain.setValueAtTime(vol, t);
    gn.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(flt).connect(gn).connect(bus);
    src.start(t, Math.random() * 0.5); src.stop(t + dur + 0.02);
  }
  const arp = (t, notes, step, vol, wave = 'square') => notes.forEach((f, i) => tone(t + i * step, f, step * 1.6, vol, { wave }));

  const PLAY = {
    coin: t => { tone(t, 988, 0.08, 0.16, { wave: 0.25 }); tone(t + 0.08, 1319, 0.35, 0.16, { wave: 0.25 }); },
    halo: t => { haloHigh = !haloHigh; tone(t, haloHigh ? 880 : 740, 0.06, 0.13, { wave: 'triangle', to: haloHigh ? 1100 : 925 }); },
    can: t => { tone(t, 260, 0.3, 0.13, { wave: 0.25, to: 1400 }); hiss(t, 0.35, 0.12, 'highpass', 3000, { to: 9000 }); arp(t + 0.25, [1568, 2093], 0.05, 0.07, 'triangle'); },
    eat: t => { tone(t, 1600, 0.16, 0.13, { wave: 0.125, to: 180 }); arp(t + 0.16, [1047, 1568], 0.06, 0.1, 'triangle'); },
    'bonus-show': t => arp(t, [784, 988, 1175], 0.07, 0.07, 'triangle'),
    bonus: t => arp(t, [1047, 1319, 1568, 2093], 0.05, 0.11, 0.25),
    extra: t => arp(t, [523, 659, 784, 1047, 784, 1047, 1319], 0.08, 0.12, 0.25),
    rise: t => { hiss(t, 0.6, 0.1, 'bandpass', 400, { to: 2400 }); tone(t, 200, 0.6, 0.06, { wave: 'sine', to: 640, attack: 0.2 }); },
    charge: t => {
      const o = tone(t, 92, 0.45, 0.14, { wave: 'sawtooth', to: 70 });
      const lfo = ctx.createOscillator(), depth = ctx.createGain();
      lfo.frequency.value = 18; depth.gain.value = 20;
      lfo.connect(depth).connect(o.frequency); lfo.start(t); lfo.stop(t + 0.47);
    },
    caught: t => {
      const o = tone(t, 900, 1.4, 0.14, { wave: 0.25, to: 70 });
      const lfo = ctx.createOscillator(), depth = ctx.createGain();
      lfo.frequency.value = 9; depth.gain.value = 40;
      lfo.connect(depth).connect(o.frequency); lfo.start(t); lfo.stop(t + 1.42);
      hiss(t + 1.2, 0.3, 0.12, 'lowpass', 900, { to: 120 });
    },
    tick: t => { hiss(t, 0.014, 0.09, 'highpass', 4000); tone(t, 2400, 0.012, 0.03); },     // the printer's paper feed
    rip: t => hiss(t, 0.28, 0.22, 'bandpass', 1100, { to: 4200 }),                          // tearing the ticket off
  };
  function sfx(name) {
    played[name] = (played[name] || 0) + 1; last = name;
    if (!ctx || ctx.state !== 'running' || !PLAY[name]) return;
    PLAY[name](ctx.currentTime + 0.005);
  }

  // ---------- the music: a small look-ahead sequencer ----------
  const parsed = {};
  for (const [name, s] of Object.entries(SONGS)) {
    parsed[name] = {};
    for (const [v, str] of Object.entries(s.voices)) {
      const p = parse(str), at = Array.from({ length: p.steps }, () => []);
      for (const e of p.ev) at[e.step].push(e);
      parsed[name][v] = { steps: p.steps, at };
    }
  }
  const VOICE = {
    lead: (t, e, spb, bus) => tone(t, freq(e.tok), e.len * spb * 0.92, 0.12, { wave: song.name === 'scared' ? 0.125 : 0.25, bus }),
    bass: (t, e, spb, bus) => tone(t, freq(e.tok), e.len * spb * 0.85, 0.22, { wave: 'triangle', bus }),
    drums: (t, e, spb, bus) => {
      if (e.tok === 'k') tone(t, 150, 0.14, 0.35, { wave: 'sine', to: 40, bus });
      if (e.tok === 's') { hiss(t, 0.12, 0.16, 'bandpass', 1800, { bus }); tone(t, 190, 0.06, 0.08, { wave: 'triangle', bus }); }
      if (e.tok === 'h') hiss(t, 0.04, 0.06, 'highpass', 7000, { bus });
    },
  };
  function begin(name) {
    const def = SONGS[name], voices = parsed[name];
    const bus = ctx.createGain(); bus.connect(musicBus);
    song = { name, def, voices, bus, step: 0, steps: Object.values(voices)[0].steps, time: ctx.currentTime + 0.06 };
    clearInterval(timer);
    timer = setInterval(pump, 25);
    pump();
  }
  function pump() {
    if (!song || ctx.state !== 'running') return;
    const spb = 60 / song.def.bpm / 4;
    while (song.time < ctx.currentTime + 0.12) {
      for (const [v, vc] of Object.entries(song.voices)) for (const e of vc.at[song.step]) VOICE[v](song.time, e, spb, song.bus);
      song.time += spb;
      if (++song.step >= song.steps) {
        if (song.def.loop) song.step = 0;
        else { const s = song; song = null; clearInterval(timer); setTimeout(() => { if (track === s.name) track = null; }, (s.time - ctx.currentTime) * 1000); return; }
      }
    }
  }
  function music(name) {
    if (name === track && song) return;
    track = name || null;
    if (!ctx) return;                                                   // not allowed to sound yet: unlock starts it
    if (song) {                                                         // the old tune fades out in a blink
      const b = song.bus;
      b.gain.setTargetAtTime(0, ctx.currentTime, 0.03);
      setTimeout(() => b.disconnect(), 300);
      song = null;
    }
    clearInterval(timer);
    if (track) begin(track);
  }

  // ---------- pausing, the tab, sound off ----------
  function hold(on) {
    held = !!on;
    if (!ctx) return;
    if (held) ctx.suspend(); else if (!document.hidden) ctx.resume();
  }
  document.addEventListener('visibilitychange', () => {
    if (!ctx) return;
    if (document.hidden) ctx.suspend(); else if (!held) ctx.resume();
  });
  const btn = document.createElement('button');
  btn.id = 'sound'; btn.type = 'button';
  btn.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor"/>' +
    '<path class="on" d="M16 8.5c1.3 1 1.3 6 0 7M18.5 6c2.6 2.2 2.6 9.8 0 12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>' +
    '<path class="off" d="M16 9l5 6M21 9l-5 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
  btn.setAttribute('aria-label', 'Mute (M)');                          // one name; pressed says whether it is muted
  function show() { btn.setAttribute('aria-pressed', String(muted)); }
  function toggle() {
    muted = !muted;
    try { localStorage.setItem(MUTE_KEY, muted ? '1' : '0'); } catch { /* private mode: this visit only */ }
    level(); show();
    unlock();
  }
  btn.addEventListener('click', e => { toggle(); if (e.detail) btn.blur(); });   // a mouse or finger leaves the keys to the game
  show();
  document.body.appendChild(btn);

  window.QR_AUDIO = {
    unlock, sfx, music, hold, toggle,
    muted: () => muted,
    state: () => ({ ctx: ctx ? ctx.state : 'none', track, muted, held, last, played: { ...played } }),
  };
})();
