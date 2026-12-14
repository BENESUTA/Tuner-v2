// Extra scenarios for the Tuner-v2 engine, beyond the README's test set.
// usage: node scen.js <index.html | engine.js> <scenario>
// scenarios: range fsr win band step am vib bias noise octave perf
'use strict';
const [, , enginePath, which] = process.argv;
// Loads the HB engine straight from index.html (the <script> that defines `const HB`), or from a .js module.
function loadEngine(p) {
  if (!/\.html?$/i.test(p)) return require(p);
  const html = require('fs').readFileSync(p, 'utf8');
  const code = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]).find(b => b.includes('const HB ='));
  if (!code) throw new Error('engine script not found in ' + p);
  const mod = { exports: {} }; new Function('module', code)(mod); return mod.exports;
}
const HB = loadEngine(enginePath);
const LN2C = 1200 / Math.LN2;
const cents = (a, b) => 1200 * Math.log2(a / b);
const rms = a => a.length ? Math.sqrt(a.reduce((s, x) => s + x * x, 0) / a.length) : NaN;
const fx = (x, d = 4) => x == null || !isFinite(x) ? '—' : Math.abs(x) < 1e-3 && x !== 0 ? x.toExponential(2) : x.toFixed(d);

// ---- own synthesiser: arbitrary f(t), amplitude envelope, independent Gaussian noise ----
function synth(fsr, o) {
  const R = HB.rng(o.seed || 1), N = HB.rng((o.seed || 1) * 7919 + 13);
  const nh = o.nh || 12, tilt = o.tilt == null ? 6 : o.tilt, B = o.B || 0, lvl = Math.pow(10, (o.level || -20) / 20);
  const amps = []; for (let k = 1; k <= nh; k++) amps.push(Math.pow(10, -tilt * Math.log2(k) / 20) * (k === 1 && o.nofund ? 0 : 1) * (k > 1 && k % 2 === 0 && o.even != null ? Math.pow(10, o.even / 20) : 1));
  const p = amps.reduce((s, a) => s + a * a / 2, 0), sc = lvl / Math.sqrt(p); for (let i = 0; i < amps.length; i++) amps[i] *= sc;
  const ph = amps.map(() => R()), sig = o.snr == null || !isFinite(o.snr) ? 0 : lvl * Math.pow(10, -o.snr / 20);
  let n = 0, spare = null;
  const g = () => { if (spare !== null) { const v = spare; spare = null; return v; } let u = 0; while (u === 0) u = N(); const v = N(), m = Math.sqrt(-2 * Math.log(u)); spare = m * Math.sin(2 * Math.PI * v); return m * Math.cos(2 * Math.PI * v); };
  return {
    fill(buf) {
      for (let i = 0; i < buf.length; i++, n++) {
        const t = n / fsr, f = o.f(t), env = o.env ? o.env(t) : 1; let s = 0;
        for (let k = 1; k <= amps.length; k++) { const fk = k * f * Math.sqrt(1 + B * k * k); if (fk > 0.45 * fsr) break; s += amps[k - 1] * Math.sin(2 * Math.PI * ph[k - 1]); ph[k - 1] += fk / fsr; if (ph[k - 1] >= 1) ph[k - 1] -= 1; }
        buf[i] = env * s + (sig ? sig * g() : 0);
      }
      return buf;
    },
    sig2: sig * sig, amps
  };
}
// CRLB (cents) for a harmonic tone in white noise observed for T seconds
function crlb(fsr, amps, sig2, f, T) {
  if (!sig2) return 0; const N = Math.round(T * fsr); let S = 0;
  amps.forEach((a, i) => { const k = i + 1; if (k * f < 0.45 * fsr) S += k * k * a * a / (2 * sig2); });
  return LN2C * Math.sqrt(12 / (N * (N * N - 1) * S)) * fsr / (2 * Math.PI) / f;
}
// run: push one hop at a time so every push gives exactly one update; returns the time series
function run(fsr, src, dur, opt, onStep) {
  const E = new HB.Engine(fsr, opt || {}), hop = E.hop, buf = new Float32Array(hop), out = [];
  let onsets = 0;
  for (let n = 0; n + hop <= dur * fsr; n += hop) {
    src.fill(buf); if (onStep) onStep(n / fsr, E);
    E.push(buf); if (E.onset) onsets++;
    const r = E.res; out.push({ t: E.t, f0: r ? r.f0 : NaN, s0: r ? r.s0 : NaN, T: r ? r.T : NaN, n: r ? r.nUsed : 0, model: r ? r.model : null, locked: E.locked });
  }
  return { E, out, onsets };
}
const first = out => { const r = out.find(x => isFinite(x.f0)); return r ? r.t : NaN; };
const RNGF = seed => { const R = HB.rng(seed * 131 + 7); return 220 * Math.pow(2, R() * 2); };

const S = {
  // 1. pitch range, harmonic tone and pure sine
  range() {
    console.log('f\ttype\tfirst(s)\tRMS err c\tmean sig c\tz RMS\tRMS/CRLB\tnUsed\tfails');
    for (const f of [41.2, 55, 82.41, 110, 220, 440, 880, 1318.5, 1760, 1975.5]) for (const nh of [12, 1]) {
      const e = [], z = [], cr = [], nu = []; let fails = 0, ft = [];
      for (let seed = 1; seed <= 6; seed++) {
        const s = synth(48000, { f: () => f, nh, snr: 20, seed }), { out } = run(48000, s, 6);
        const last = out[out.length - 1]; ft.push(first(out));
        const err = cents(last.f0, f); if (!(Math.abs(err) < 50)) { fails++; continue; }
        e.push(err); z.push(err / (LN2C * last.s0 / last.f0)); cr.push(crlb(48000, s.amps, s.sig2, f, last.T)); nu.push(last.n);
      }
      console.log([f, nh === 1 ? 'sine' : '12 harm', fx(Math.max(...ft.filter(isFinite)), 1), fx(rms(e), 6), fx(rms(z.map((x, i) => e[i] / x)), 6), fx(rms(z), 2), fx(rms(e) / rms(cr), 2), nu.join(','), fails].join('\t'));
    }
  },
  // 2. sample rates
  fsr() {
    console.log('fs\tRMS err c\tz RMS\tRMS/CRLB\tfails');
    for (const fsr of [16000, 22050, 44100, 48000, 96000]) {
      const e = [], z = [], cr = []; let fails = 0;
      for (let seed = 1; seed <= 16; seed++) {
        const f = RNGF(seed), s = synth(fsr, { f: () => f, snr: 0, seed }), { out } = run(fsr, s, 4), last = out[out.length - 1];
        const err = cents(last.f0, f); if (!(Math.abs(err) < 50)) { fails++; continue; }
        e.push(err); z.push(err / (LN2C * last.s0 / last.f0)); cr.push(crlb(fsr, s.amps, s.sig2, f, last.T));
      }
      console.log([fsr, fx(rms(e), 6), fx(rms(z), 2), fx(rms(e) / rms(cr), 2), fails].join('\t'));
    }
  },
  // 3. window length: error should fall as T^-1.5
  win() {
    console.log('T\tRMS err c\tz RMS\tCRLB c\tRMS/CRLB\tratio to T=2');
    const res = {};
    for (const T of [0.5, 1, 2, 4]) {
      const e = [], z = [], cr = [];
      for (let seed = 1; seed <= 30; seed++) {
        const f = RNGF(seed), s = synth(48000, { f: () => f, snr: 0, seed }), { out } = run(48000, s, 6, { T }), last = out[out.length - 1];
        const err = cents(last.f0, f); if (!(Math.abs(err) < 50)) continue;
        e.push(err); z.push(err / (LN2C * last.s0 / last.f0)); cr.push(crlb(48000, s.amps, s.sig2, f, last.T));
      }
      res[T] = rms(e); console.log([T, fx(rms(e), 6), fx(rms(z), 2), fx(rms(cr), 6), fx(rms(e) / rms(cr), 2), ''].join('\t'));
    }
    console.log('measured ratio T=1/T=2:', fx(res[1] / res[2], 2), ' (theory 2.83);  T=2/T=4:', fx(res[2] / res[4], 2));
  },
  // 4. beat bandwidth: in white noise the bound depends on the noise density, not on the band
  band() {
    console.log('SNR\tfc\tRMS err c\tz RMS\tRMS/CRLB\tfails');
    for (const snr of [-10, -20]) for (const fc of [3, 8, 20]) {
      const e = [], z = [], cr = []; let fails = 0;
      for (let seed = 1; seed <= 30; seed++) {
        const f = RNGF(seed), s = synth(48000, { f: () => f, snr, seed }), { out } = run(48000, s, 4, { fc }), last = out[out.length - 1];
        const err = cents(last.f0, f); if (!(Math.abs(err) < 50)) { fails++; continue; }
        e.push(err); z.push(err / (LN2C * last.s0 / last.f0)); cr.push(crlb(48000, s.amps, s.sig2, f, last.T));
      }
      console.log([snr, fc, fx(rms(e), 6), fx(rms(z), 2), fx(rms(e) / rms(cr), 2), fails].join('\t'));
    }
  },
  // 5. responsiveness: +5 cent step, and a peg-turning glide
  step() {
    console.log('-- +5 cent step at t=6 s (SNR 30 dB, 12 harmonics, 440 Hz). time until the reading is within 0.2 c / 0.05 c of the new pitch');
    for (const T of [0.5, 1, 2, 4]) {
      const f0 = 440, f1 = 440 * Math.pow(2, 5 / 1200), s = synth(48000, { f: t => t < 6 ? f0 : f1, snr: 30, seed: 2 }), { out } = run(48000, s, 14, { T });
      const after = out.filter(x => x.t > 6);
      const settle = tol => { let last = null; for (const x of after) if (!(Math.abs(cents(x.f0, f1)) < tol)) last = x.t; return last == null ? 0 : last - 6 + 0.1; };
      const at = dt => { const x = after.find(y => y.t >= 6 + dt - 1e-9); return x ? fx(cents(x.f0, f0), 2) : '—'; };
      console.log(`T=${T}s  settle(0.2c)=${fx(settle(0.2), 1)}s settle(0.05c)=${fx(settle(0.05), 1)}s  reading after +0.3s=${at(0.3)}c +1s=${at(1)}c +2s=${at(2)}c +3s=${at(3)}c (target +5)`);
    }
    console.log('-- glide: pitch rises 20 cents over 4 s (5 c/s, like turning a peg), then holds. lag = reading behind the true pitch at the end of the glide');
    for (const T of [0.5, 1, 2, 4]) {
      const fA = 440, fpt = t => fA * Math.pow(2, Math.min(20, Math.max(0, (t - 5) * 5)) / 1200);
      const s = synth(48000, { f: fpt, snr: 30, seed: 3 }), { out } = run(48000, s, 13, { T });
      const x = out.find(y => y.t >= 9 - 1e-9), hold = out.filter(y => y.t > 9);
      let settled = null; for (const y of hold) if (!(Math.abs(cents(y.f0, fpt(9))) < 0.2)) settled = y.t;
      console.log(`T=${T}s  at t=9 true=+20.00c reading=${fx(cents(x.f0, fA), 2)}c (sigma shown ${fx(LN2C * x.s0 / x.f0, 3)}c)  within 0.2c of final after ${fx(settled == null ? 0 : settled - 9 + 0.1, 1)}s`);
    }
  },
  // 6. level changes: tremolo / moving the instrument triggers the 6 dB onset rule and shortens the window
  am() {
    console.log('envelope\tonsets/10s\tfinal window T(s)\tRMS err c\tz RMS (SNR 10 dB, 440 Hz, 12 harm, 8 seeds)');
    const cases = [['steady', null], ['tremolo 5 Hz 30%', t => 1 + 0.3 * Math.sin(2 * Math.PI * 5 * t)], ['tremolo 5 Hz 60%', t => 1 + 0.6 * Math.sin(2 * Math.PI * 5 * t)],
      ['slow swell 0.5 Hz ±6 dB', t => Math.pow(10, 6 / 20 * Math.sin(2 * Math.PI * 0.5 * t))], ['moving source: -12 dB dips every 2 s', t => (t % 2) < 0.3 ? 0.25 : 1],
      ['unison beat 1 Hz (two strings, equal level)', 'beat']];
    for (const [name, env] of cases) {
      const e = [], z = [], Ts = []; let on = 0;
      for (let seed = 1; seed <= 8; seed++) {
        let s;
        if (env === 'beat') { // two equal tones 440 and 441 Hz, measure against their mean
          const a = synth(48000, { f: () => 440, snr: 13, seed }), b = synth(48000, { f: () => 441, seed: seed + 100 });
          s = { fill(buf) { a.fill(buf); const t2 = new Float32Array(buf.length); b.fill(t2); for (let i = 0; i < buf.length; i++) buf[i] += t2[i]; return buf; } };
        } else s = synth(48000, { f: () => 440, snr: 10, seed, env: env || undefined });
        const r = run(48000, s, 10), last = r.out[r.out.length - 1]; on += r.onsets; Ts.push(last.T);
        const truth = env === 'beat' ? 440.5 : 440, err = cents(last.f0, truth); if (!(Math.abs(err) < 50)) continue;
        e.push(err); z.push(err / (LN2C * last.s0 / last.f0));
      }
      console.log([name, fx(on / 8, 1), Ts.map(x => fx(x, 2)).join(','), fx(rms(e), 5), fx(rms(z), 2)].join('\t'));
    }
  },
  // 7. vibrato (Gen) – mean value and sigma
  vib() {
    console.log('vibrato (5.5 Hz)\tfc\tT\treadings\tRMS err c\t90th pct |err| c\tmax |err| c\tmedian shown sigma c');
    for (const [vib, fc, T] of [[10, 8, 2], [25, 8, 2], [25, 20, 2], [25, 20, 0.5], [25, 8, 0.5]]) {
      const errs = [], sg = [];
      for (let seed = 1; seed <= 10; seed++) {
        const f = RNGF(seed), g = new HB.Gen(48000, { f, snr: 20, vib, seed }), E = new HB.Engine(48000, { fc, T }), b = new Float32Array(4800);
        for (let n = 0; n < 8 * 48000; n += 4800) { g.fill(b); E.push(b); if (E.t > 4 && E.res) { errs.push(cents(E.res.f0, g.truth())); sg.push(LN2C * E.res.s0 / E.res.f0); } }
      }
      const a = errs.map(Math.abs).sort((x, y) => x - y); sg.sort((x, y) => x - y);
      console.log([vib, fc, T, errs.length, fx(rms(errs), 3), fx(a[Math.floor(a.length * 0.9)], 3), fx(a[a.length - 1], 2), fx(sg[Math.floor(sg.length / 2)], 4)].join('\t'));
    }
  },
  // 7b. noise-free systematic error (aliasing at the 1 kHz decimation, filter transients, model)
  bias() {
    for (const base of [250, 333.3333, 500, 520, 700]) {
      const e = [];
      for (let d = -0.3; d <= 0.3001; d += 0.05) { const g = new HB.Gen(48000, { f: base + d, snr: Infinity, seed: 2 }), E = new HB.Engine(48000, {}), b = new Float32Array(4800);
        for (let n = 0; n < 5 * 48000; n += 4800) { g.fill(b); E.push(b); } e.push(Math.abs(cents(E.res.f0, g.truth()))); }
      e.sort((x, y) => x - y); console.log(`around ${base} Hz: max |bias| ${e[e.length - 1].toExponential(2)} c, median ${e[Math.floor(e.length / 2)].toExponential(2)} c`);
    }
  },
  // 8. no tone: does noise or hum alone produce readings?
  noise() {
    for (const [name, mk] of [['white noise only (-20 dBFS)', seed => { const N = HB.rng(seed); return { fill(b) { for (let i = 0; i < b.length; i++) b[i] = 0.1 * (N() - 0.5) * Math.sqrt(12); return b; } }; }],
      ['pink noise only', seed => new HB.Gen(48000, { f: 440, nh: 1, level: -200, snr: -180, noise: 'pink', seed })],
      ['50 Hz hum only (30 harmonics)', seed => new HB.Gen(48000, { f: 50, nh: 30, snr: 30, seed })],
      ['silence', () => ({ fill(b) { b.fill(0); return b; } })]]) {
      let readings = 0, total = 0; const fs = new Set(), why = new Set();
      for (let seed = 1; seed <= 3; seed++) { const { out } = run(48000, mk(seed), 20); for (const x of out) { total++; if (isFinite(x.f0)) { readings++; fs.add(x.f0.toFixed(1)); why.add('T=' + x.T.toFixed(2) + 's/' + x.n + ' harm'); } } }
      console.log(`${name}: readings in ${readings}/${total} updates; values: ${[...fs].slice(0, 8).join(', ')}${fs.size > 8 ? ' …' : ''}; from ${[...why].slice(0, 6).join(', ')}`);
    }
  },
  // 9. octave / timbre
  octave() {
    console.log('timbre\tf\tmeasured/true\tfails');
    for (const [name, o] of [['clarinet-like (even -40 dB)', { even: -40 }], ['missing fundamental', { nofund: true }], ['3 harmonics only', { nh: 3, tilt: 0 }], ['flat spectrum, 8 harmonics', { tilt: 0, nh: 8 }]])
      for (const f of [82.41, 196, 440, 987.8]) {
        const ratios = []; let fails = 0;
        for (let seed = 1; seed <= 4; seed++) { const s = synth(48000, Object.assign({ f: () => f, snr: 20, seed }, o)), { out } = run(48000, s, 4), last = out[out.length - 1]; if (!isFinite(last.f0)) { fails++; continue; } ratios.push(last.f0 / f); }
        console.log([name, f, [...new Set(ratios.map(r => r.toFixed(3)))].join(','), fails].join('\t'));
      }
  },
  // 10. cost per update on the main thread
  perf() {
    console.log('K\tT\tmean ms/update\tp99 ms\tmax ms\tCPU % of real time');
    for (const [K, T] of [[16, 2], [24, 2], [16, 4], [24, 4]]) {
      const s = synth(48000, { f: () => 220, nh: 24, snr: 20, seed: 1 }), E = new HB.Engine(48000, { K, T }), b = new Float32Array(2048), ts = [];
      const { performance } = require('perf_hooks'); let total = 0; const dur = 20;
      for (let n = 0; n < dur * 48000; n += 2048) { s.fill(b); const a = performance.now(); E.push(b); const d = performance.now() - a; total += d; ts.push(d); }
      ts.sort((x, y) => x - y);
      const upd = ts.filter(x => x > 0.5); // pushes that ran an update
      console.log([K, T, fx(upd.reduce((a, b) => a + b, 0) / upd.length, 1), fx(ts[Math.floor(ts.length * 0.99)], 1), fx(ts[ts.length - 1], 1), fx(100 * total / 1000 / dur, 1)].join('\t'));
    }
  }
};
if (!S[which]) { console.error('scenarios: ' + Object.keys(S).join(' ')); process.exit(1); }
S[which]();
