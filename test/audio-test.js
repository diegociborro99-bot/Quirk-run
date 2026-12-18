// Checks Quirk Run's music and sound list (public/audio.js) without a browser.
// Run: node test/audio-test.js
const fs = require('fs');
const path = require('path');
const A = require('../public/audio.js');
// everything the page plays: the game, and the ticket printer
const GAME = ['game.js', 'ticket.js'].map(f => fs.readFileSync(path.join(__dirname, '../public', f), 'utf8')).join('\n');
let failed = 0;
const check = (ok, msg) => { console.log((ok ? 'PASS: ' : 'FAIL: ') + msg); if (!ok) failed++; };

// ---------- notes ----------
check(Math.abs(A.freq('A4') - 440) < 1e-9, 'A4 is 440 Hz');
check(Math.abs(A.freq('C5') - 523.2511) < 0.01, 'C5 is 523.25 Hz');
check(Math.abs(A.freq('C#5') - A.freq('Db5')) < 1e-9 && A.freq('Bb4') < A.freq('B4'), 'sharps and flats');
check(A.freq('H4') === null && A.freq('C') === null, 'nonsense is not a note');

// ---------- the score ----------
const p = A.parse('C5 - . E5 | - - G5 .');
check(p.steps === 8, 'a voice is counted in sixteenth steps, bar lines ignored');
check(JSON.stringify(p.ev.map(e => [e.step, e.len, e.tok])) === '[[0,2,"C5"],[3,3,"E5"],[6,1,"G5"]]', 'a dash holds the note before it');

const LIMIT = { start: 2.2, clear: 2, over: 3 };          // a jingle must end before its scene does (game.js READY, CELEBRATE, OVER)
for (const [name, song] of Object.entries(A.SONGS)) {
  const voices = Object.entries(song.voices).map(([v, str]) => [v, str, A.parse(str)]);
  const lengths = new Set(voices.map(([, , pv]) => pv.steps));
  check(lengths.size === 1, `${name}: every voice has the same length (${[...lengths].join(', ')} steps)`);
  const bad = [];
  for (const [v, str] of voices) for (const tok of str.split(/\s+/)) {
    if (!tok || tok === '|' || tok === '-' || tok === '.') continue;
    if (v === 'drums' ? !/^[khs]$/.test(tok) : A.freq(tok) === null) bad.push(`${v}:${tok}`);
  }
  check(!bad.length, `${name}: every note can be played${bad.length ? ' (' + bad.join(' ') + ')' : ''}`);
  const bars = voices.every(([, str]) => str.split('|').every(b => b.trim().split(/\s+/).length === 16));
  if (song.loop) check(bars, `${name}: a loop is made of whole bars of 16 steps`);
  else {
    const secs = [...lengths][0] * 60 / song.bpm / 4;
    check(secs <= LIMIT[name], `${name}: the jingle lasts ${secs.toFixed(2)} s, within its ${LIMIT[name]} s scene`);
  }
  const range = voices.filter(([v]) => v !== 'drums').flatMap(([, , pv]) => pv.ev.map(e => A.freq(e.tok)));
  check(range.every(f => f >= 60 && f <= 2100), `${name}: every note is within a pleasant range`);
}

// ---------- everything the game asks for exists ----------
// every name in quotes inside the call, so music(fresh ? 'start' : null) counts too
const asked = (fn) => [...new Set([...GAME.matchAll(new RegExp(`\\b${fn}\\(([^)]*)\\)`, 'g'))].flatMap(m => [...m[1].matchAll(/'([a-z-]+)'/g)].map(n => n[1])))];
const sfx = asked('sound'), songs = asked('music');
check(sfx.length >= 10, `the game plays ${sfx.length} different sounds`);
const noSfx = sfx.filter(n => !A.SFX.includes(n));
check(!noSfx.length, 'every sound the game plays exists' + (noSfx.length ? ': missing ' + noSfx.join(', ') : ''));
const noSong = songs.filter(n => !A.SONGS[n]);
check(songs.includes('start') && songs.length >= 6 && !noSong.length, `every tune the game plays exists (${songs.join(', ')})` + (noSong.length ? ': missing ' + noSong.join(', ') : ''));
check(['title', 'play', 'scared'].every(n => A.SONGS[n] && A.SONGS[n].loop) && ['start', 'clear', 'over'].every(n => A.SONGS[n] && !A.SONGS[n].loop),
  'title, play and scared loop; start, clear and over play once');

console.log(failed ? `${failed} FAILED` : 'ALL PASSED');
process.exit(failed ? 1 : 0);
