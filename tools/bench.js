// Reproduces the in-page accuracy test of Tuner-v2 (same trial() as index.html) and records
// extra per-trial data: reported 1-sigma, model choice, harmonics used, and the Cramer-Rao bound.
// usage: node bench.js <index.html | engine.js> <seedFrom> <seedTo> <out.json>
'use strict';
const [, , enginePath, s0Arg, s1Arg, outPath] = process.argv;
// Loads the HB engine straight from index.html (the <script> that defines `const HB`), or from a .js module.
function loadEngine(p) {
  if (!/\.html?$/i.test(p)) return require(p);
  const html = require('fs').readFileSync(p, 'utf8');
  const code = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]).find(b => b.includes('const HB ='));
  if (!code) throw new Error('engine script not found in ' + p);
  const mod = { exports: {} }; new Function('module', code)(mod); return mod.exports;
}
const HB = loadEngine(enginePath);
const fs = require('fs');

const BENCH = [{ snr: 20 }, { snr: 0 }, { snr: -10 }, { snr: -20 }, { snr: -10, noise: 'pink' }, { snr: 0, fund: -Infinity },
  { snr: 10, intf: 'semitone', ilev: -6 }, { snr: 5, intf: 'tones', ilev: 0 }, { snr: 10, pluck: 4, tau: 1, B: 1e-4 }];
const NAMES = ['12harm SNR20', 'SNR0', 'SNR-10', 'SNR-20', 'pink SNR-10', 'nofund SNR0', 'semitone -6dB', '6 sines SNR5', 'pluck'];

// CRLB for the fundamental of a real harmonic signal in white noise (unknown amplitudes/phases, B = 0):
// var(w0) >= 12 / (N (N^2-1) sum_k k^2 eta_k),  eta_k = A_k^2 / (2 sigma^2)
function crlbCents(g, fsr, T) {
  const N = Math.round(T * fsr), sig2 = g.nrms * g.nrms; if (!sig2) return 0;
  let S = 0; for (const q of g.parts) if (q.vib) { const k = Math.round(q.f / g.p.f); S += k * k * q.a * q.a / (2 * sig2); }
  const varw = 12 / (N * (N * N - 1) * S), sf = Math.sqrt(varw) * fsr / (2 * Math.PI);
  return 1200 / Math.LN2 * sf / g.truth();
}

function trial(gp, seed) {
  const fsr = 48000, R = HB.rng(seed * 97 + 5), f = 220 * Math.pow(2, R() * 2);
  const g = new HB.Gen(fsr, Object.assign({ f, seed }, gp)), En = new HB.Engine(fsr, {}), tr = g.truth(), m = Math.round(69 + 12 * Math.log2(tr / 440));
  En.classicFixed = true; En.classic.setTarget(440 * Math.pow(2, (m - 69) / 12)); const b = new Float32Array(4800);
  for (let n = 0; n < 3 * fsr; n += b.length) { g.fill(b); En.push(b); }
  const c = x => x ? 1200 * Math.log2(x / tr) : NaN;
  const r = En.res;
  return {
    f: tr, err: c(r && r.f0), sig: r ? 1200 / Math.LN2 * r.s0 / r.f0 : NaN, errC: c(En.classic.result()),
    model: r ? r.model : null, nUsed: r ? r.nUsed : 0, B: r ? r.B : NaN, T: r ? r.T : NaN,
    crlb: (gp.noise === 'pink' || gp.pluck) ? null : crlbCents(g, fsr, 2)
  };
}

const out = [];
const t0 = Date.now();
for (let i = 0; i < BENCH.length; i++) {
  for (let s = +s0Arg; s <= +s1Arg; s++) out.push(Object.assign({ cond: i, name: NAMES[i], seed: s }, trial(BENCH[i], s)));
}
fs.writeFileSync(outPath, JSON.stringify(out));
console.log('trials', out.length, 'seconds', ((Date.now() - t0) / 1000).toFixed(1));
