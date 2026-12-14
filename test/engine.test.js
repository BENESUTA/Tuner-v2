// Regression tests for the measuring engine built into index.html. No dependencies:
//   node test/engine.test.js            (about 20 s)
// Each check prints PASS/FAIL with the measured value; the exit code is 1 if any check fails.
'use strict';
const fs = require('fs'), path = require('path');

// the engine is the <script> in index.html that defines `const HB`
const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const code = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]).find(b => b.includes('const HB ='));
if (!code) { console.error('engine script not found in index.html'); process.exit(1); }
const mod = { exports: {} }; new Function('module', code)(mod); const HB = mod.exports;

const FS = 48000, LN2C = 1200 / Math.LN2, cents = (a, b) => 1200 * Math.log2(a / b);
let failed = 0;
const check = (name, ok, detail) => { console.log((ok ? 'PASS ' : 'FAIL ') + name + (detail ? '  (' + detail + ')' : '')); if (!ok) failed++; };

// harmonic tone with any pitch curve f(t), level envelope and white noise (12 harmonics, -6 dB/octave)
function tone(o) {
  const R = HB.rng(o.seed || 1), N = HB.rng((o.seed || 1) * 7919 + 13), nh = o.nh || 12, lvl = 0.1;
  const amps = []; for (let k = 1; k <= nh; k++) amps.push(Math.pow(10, -6 * Math.log2(k) / 20) * (k === 1 && o.nofund ? 0 : 1));
  const pw = amps.reduce((s, a) => s + a * a / 2, 0); for (let i = 0; i < nh; i++) amps[i] *= lvl / Math.sqrt(pw);
  const ph = amps.map(() => R()), sig = o.snr == null ? 0 : lvl * Math.pow(10, -o.snr / 20); let n = 0, spare = null;
  const g = () => { if (spare !== null) { const v = spare; spare = null; return v; } let u = 0; while (u === 0) u = N(); const v = N(), m = Math.sqrt(-2 * Math.log(u)); spare = m * Math.sin(2 * Math.PI * v); return m * Math.cos(2 * Math.PI * v); };
  return { fill(b) { for (let i = 0; i < b.length; i++, n++) { const t = n / FS, f = o.f(t), e = o.env ? o.env(t) : 1; let s = 0;
    for (let k = 1; k <= nh; k++) { if (k * f > 0.45 * FS) break; s += amps[k - 1] * Math.sin(2 * Math.PI * ph[k - 1]); ph[k - 1] += k * f / FS; if (ph[k - 1] >= 1) ph[k - 1] -= 1; }
    b[i] = e * s + (sig ? sig * g() : 0); } } };
}
// push one update (hop) at a time and call back after each
function run(src, seconds, opt, each) {
  const E = new HB.Engine(FS, opt || {}), b = new Float32Array(E.hop);
  for (let n = 0; n + E.hop <= seconds * FS; n += E.hop) { src.fill(b); E.push(b); if (each) each(E); }
  return E;
}

// 1. accuracy on the page's own test conditions (a few trials each): no failures, and the shown 1σ is honest
if (!HB.benchTrial) check('accuracy test code present in the page', false);
else {
  let worst = 0, fails = 0;
  for (let i = 0; i < HB.BENCH.length; i++) for (let s = 1; s <= 3; s++) {
    const r = HB.benchTrial(i, s); if (!(Math.abs(r.err) < 50)) { fails++; continue; } worst = Math.max(worst, Math.abs(r.err / r.sig));
  }
  check('accuracy test conditions: no failures', fails === 0, fails + ' failed');
  check('accuracy test conditions: every error within 4.5 sigma', worst < 4.5, 'worst ' + worst.toFixed(2) + ' sigma');
}
// 2. a +5 cent step is followed within 0.4 s even with a 2 s window
{
  const f0 = 440, f1 = 440 * Math.pow(2, 5 / 1200); let at = null;
  run(tone({ f: t => t < 6 ? f0 : f1, snr: 30, seed: 2 }), 9, { T: 2 }, E => { if (at == null && E.t >= 6.4 - 1e-9 && E.res) at = cents(E.res.f0, f1); });
  check('+5 cent step: reading 0.4 s later is within 0.2 cent', Math.abs(at) < 0.2, 'off by ' + at.toFixed(3) + ' c');
}
// 3. a steady glide (5 cent/s): the reading lags little, and its sigma covers the lag
{
  const fp = t => 440 * Math.pow(2, Math.min(20, Math.max(0, (t - 5) * 5)) / 1200); let r = null;
  run(tone({ f: fp, snr: 30, seed: 3 }), 9.05, { T: 2 }, E => { if (r == null && E.t >= 9 - 1e-9) r = E.res; });
  const err = cents(r.f0, fp(9)), sg = LN2C * r.s0 / r.f0;
  check('glide: lag under 1.5 cent', Math.abs(err) < 1.5, 'lag ' + err.toFixed(2) + ' c');
  check('glide: sigma covers the lag', Math.abs(err) < 3 * sg, 'sigma ' + sg.toFixed(2) + ' c');
  check('glide: flagged as moving', !!r.moving);
}
// 4. deep vibrato: the centre of the swing, also when the chosen band is too narrow (it widens itself)
for (const fc of [20, 8]) {
  let worst = 0;
  for (let seed = 1; seed <= 3; seed++) {
    const f = 220 * Math.pow(2, HB.rng(seed * 131 + 7)() * 2), g = new HB.Gen(FS, { f, snr: 20, vib: 25, seed });
    run(g, 6, { T: 2, fc }, E => { if (E.t > 4 && E.res) worst = Math.max(worst, Math.abs(cents(E.res.f0, g.truth()))); });
  }
  check('vibrato ±25 cent, band ±' + fc + ' Hz: error under 0.05 cent', worst < 0.05, 'worst ' + worst.toFixed(4) + ' c');
}
// 5. tremolo does not restart the window
{
  let on = 0; const E = run(tone({ f: () => 440, snr: 10, seed: 1, env: t => 1 + 0.6 * Math.sin(2 * Math.PI * 5 * t) }), 10, {}, E => { if (E.onset) on++; });
  check('tremolo 5 Hz 60%: no onsets, full window', on === 0 && E.res && E.res.T > 1.99, on + ' onsets, window ' + (E.res ? E.res.T.toFixed(2) : '-') + ' s');
}
// 6. noise alone gives no reading
for (const [name, src] of [['white', (() => { const N = HB.rng(4); return { fill(b) { for (let i = 0; i < b.length; i++) b[i] = 0.1 * (N() - 0.5) * Math.sqrt(12); } }; })()],
  ['pink', new HB.Gen(FS, { f: 440, nh: 1, level: -200, snr: -180, noise: 'pink', seed: 2 })]]) {
  let readings = 0; run(src, 20, {}, E => { if (E.res) readings++; });
  check(name + ' noise only: no readings', readings === 0, readings + ' readings');
}
// 7. octave and range
{
  let r = run(tone({ f: () => 196, snr: 20, seed: 1, nofund: true }), 4).res;
  check('missing fundamental at 196 Hz: right octave', r && Math.abs(cents(r.f0, 196)) < 1, r ? cents(r.f0, 196).toFixed(3) + ' c' : 'no reading');
  r = run(tone({ f: () => 41.2, snr: 20, seed: 1 }), 6).res;
  check('41.2 Hz (bass E1): within 0.01 cent', r && Math.abs(cents(r.f0, 41.2)) < 0.01, r ? cents(r.f0, 41.2).toFixed(4) + ' c' : 'no reading');
}

console.log(failed ? failed + ' check(s) failed' : 'all checks passed');
process.exit(failed ? 1 : 0);
