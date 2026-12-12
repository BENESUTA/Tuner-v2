// Node tests for the fork thermometer engine and temperature model.
//   node thermometer/test/run.js            (all)
//   node thermometer/test/run.js quick      (fewer Monte Carlo runs)
'use strict';
const FT = require('../src/dsp.js');
const QUICK = process.argv.includes('quick');
let failed = 0;
const check = (ok, msg) => { console.log((ok ? '  ok   ' : '  FAIL ') + msg); if (!ok) failed++; };
const fmt = (x, d = 3) => (x >= 0 ? ' ' : '') + x.toExponential(d);

// run a generator through an engine; returns { results, gen, eng }
function simulate(gp, ep, seconds, fs = 48000, block = 2048) {
  const gen = new FT.ForkGen(fs, gp), eng = new FT.Engine(fs, ep), buf = new Float32Array(block), res = [];
  const total = Math.round(seconds * fs);
  for (let n = 0; n < total; n += block) { gen.fill(buf); eng.push(buf); for (const r of eng.take()) res.push(r); }
  return { results: res, gen, eng };
}
// the tone frequency the engine should see at time t (generator time = engine time, both from sample 0)
const truthAt = (gen, t) => gen.fseen(t);

function stats(xs) { const n = xs.length, m = xs.reduce((a, b) => a + b, 0) / n; const v = xs.reduce((a, b) => a + (b - m) * (b - m), 0) / Math.max(1, n - 1); return { n, m, s: Math.sqrt(v) }; }

// ---------- 1. bias and calibrated uncertainty across SNR ----------
function mcSNR(snr, tau, every, runs, extra = {}, ep = {}, fs = 48000) {
  const z = [], err = [], sig = [], blocks = [];
  for (let r = 0; r < runs; r++) {
    const { results, gen } = simulate(Object.assign({ snr, tau, every, seed: 100 + r, T: 20 + 3 * Math.sin(r) }, extra), ep, every * 3 + 1, fs);
    for (const x of results) { if (x.k !== 0) continue; const tr = truthAt(gen, x.t); z.push((x.f - tr) / x.sf); err.push(x.f - tr); sig.push(x.sf); blocks.push(x); }
  }
  const sz = stats(z), se = stats(err), ms = stats(sig);
  return { sz, se, ms, n: z.length, blocks };
}
console.log('\n1. Bias and σ calibration (440 Hz fork, τ = 8 s, struck every 12 s, block 0 of each strike)');
console.log('   SNR(full band)  blocks  mean err (Hz)   rms err (Hz)   mean σ (Hz)   z-mean   z-std');
for (const snr of [40, 10, -10, -18]) {
  const R = mcSNR(snr, 8, 12, QUICK ? 6 : 16);
  console.log(`   ${String(snr).padStart(5)} dB      ${String(R.n).padStart(4)}    ${fmt(R.se.m)}    ${fmt(Math.hypot(R.se.m, R.se.s))}    ${fmt(R.ms.m)}   ${R.sz.m.toFixed(2).padStart(6)}  ${R.sz.s.toFixed(2).padStart(6)}`);
  check(R.n >= (snr > -15 ? (QUICK ? 12 : 40) : (QUICK ? 6 : 20)), `SNR ${snr}: enough blocks (${R.n})`);
  check(Math.abs(R.sz.m) < 4 / Math.sqrt(R.n) + 0.25, `SNR ${snr}: no bias beyond the error bars (z-mean ${R.sz.m.toFixed(2)})`);
  check(R.sz.s > 0.6 && R.sz.s < 1.5, `SNR ${snr}: reported σ matches the scatter (z-std ${R.sz.s.toFixed(2)})`);
}

// ---------- 2. other frequencies and sample rates ----------
console.log('\n2. Frequencies and sample rates (SNR 0 dB, τ = 5 s, every 8 s)');
for (const [fn, fs] of [[64, 48000], [128, 44100], [256, 48000], [512, 44100], [1024, 48000], [2048, 96000], [4096, 48000]]) {
  const R = mcSNR(0, 5, 8, QUICK ? 3 : 6, { fn }, { fnom: fn }, fs);
  console.log(`   ${String(fn).padStart(5)} Hz @ ${fs}: blocks ${R.n}, rms err ${fmt(Math.hypot(R.se.m, R.se.s))} Hz, mean σ ${fmt(R.ms.m)} Hz, z-mean ${R.sz.m.toFixed(2)}, z-std ${R.sz.s.toFixed(2)}`);
  check(R.n >= (QUICK ? 5 : 10) && Math.abs(R.sz.m) < 0.6 && R.sz.s > 0.6 && R.sz.s < 1.6, `${fn} Hz @ ${fs} Hz`);
}

// ---------- 3. hum, no clang, weak strikes, short decay ----------
console.log('\n3. Disturbances');
for (const [name, gp, ep] of [
  ['50 Hz hum (−30 dB)', { hum: 50, snr: 10 }, {}],
  ['60 Hz hum, 450 Hz fork', { hum: 60, snr: 10, fn: 450 }, { fnom: 450 }],
  ['no clang', { clang: false, snr: 10 }, {}],
  ['fast decay τ = 1.5 s', { tau: 1.5, snr: 20 }, {}],
  ['narrow band fc2 = 2 Hz', { snr: 0 }, { fc2: 2 }],
  ['wide band fc2 = 8 Hz', { snr: 0 }, { fc2: 8 }],
  ['auto (no nominal)', { snr: 10 }, { auto: true }],
]) {
  const R = mcSNR(gp.snr, gp.tau || 8, 12, QUICK ? 3 : 6, gp, ep);
  console.log(`   ${name.padEnd(26)} blocks ${R.n}, rms err ${fmt(Math.hypot(R.se.m, R.se.s))} Hz, mean σ ${fmt(R.ms.m)}, z-mean ${R.sz.m.toFixed(2)}, z-std ${R.sz.s.toFixed(2)}`);
  check(R.n >= (QUICK ? 5 : 10) && Math.abs(R.sz.m) < 0.7 && R.sz.s < 1.8, name);
}

// ---------- 4. segmentation: one block per strike, no spurious events ----------
console.log('\n4. Segmentation');
for (const snr of [50, 0]) {
  const { results, gen, eng } = simulate({ snr, tau: 6, every: 10, seed: 7 }, { Tmax: 30 }, 61);
  const segs = new Set(results.map(r => r.seg));
  console.log(`   SNR ${snr}: ${gen.strikes} strikes, ${segs.size} segments with results, ${results.length} blocks, segment ids ${eng.segId}`);
  check(segs.size >= gen.strikes - 1 && segs.size <= gen.strikes, `SNR ${snr}: one segment per strike`);
  check(eng.segId <= gen.strikes + 1, `SNR ${snr}: no spurious strike events (${eng.segId} events for ${gen.strikes} strikes)`);
}
{ // a long ring is split into Tmax blocks
  const { results } = simulate({ snr: 30, tau: 30, every: 60, seed: 9 }, { Tmax: 10 }, 58);
  const ks = results.map(r => r.k);
  console.log(`   long ring, Tmax 10 s: block indices ${ks.join(',')}`);
  check(ks.length >= 4 && ks[0] === 0 && ks[1] === 1, 'long ring splits into blocks');
}

// ---------- 5. drift (temperature changing during the strike) ----------
console.log('\n5. Drift');
{
  const { results, gen } = simulate({ snr: 20, tau: 10, every: 20, rate: 3, seed: 3 }, {}, 62);
  for (const r of results) {
    const tr = truthAt(gen, r.t), dTrue = (truthAt(gen, r.t + 1) - tr);
    console.log(`   t=${r.t.toFixed(1)}s err ${fmt(r.f - tr)} Hz (σ stat ${fmt(r.sfs)}, with drift ${fmt(r.sf)}), drift ${fmt(r.drift)} Hz/s (true ${fmt(dTrue)}, σ ${fmt(r.sdrift)}), sys ${r.sys}`);
  }
  // the reported time is exact for a linear drift up to a second-order term of the maximum-likelihood estimator
  // (≈0.03 s here, 0.56 rad of phase curvature); allow 0.05 s of drift on top of the statistical error
  check(results.length >= 2 && results.every(x => Math.abs(x.f - truthAt(gen, x.t)) < 4 * x.sfs + 0.05 * Math.abs(x.drift)), 'drifting fork: the value matches the truth at the reported time');
  check(results.every(x => x.sys) && results.every(x => { const d = truthAt(gen, x.t + 1) - truthAt(gen, x.t); return Math.abs(x.drift - d) < 4 * x.sdrift + 0.03 * Math.abs(d); }), 'drift detected and its rate is right');
}
{
  const { results } = simulate({ snr: 20, tau: 10, every: 20, rate: 0, seed: 4 }, {}, 62);
  check(results.filter(x => x.sys).length <= 1, `steady fork: drift flag rarely set (${results.filter(x => x.sys).length}/${results.length})`);
}

// ---------- 6. temperature model ----------
console.log('\n6. Calibration');
{
  const C = FT.Cal, gen = new FT.ForkGen(48000, { fn: 440, dev: 150, a: -100, b: -0.2, clock: 25 });
  const truthF = T => gen.fAt(T);
  const prior = { a: -100, sa: 25, sb: 0.3 };
  // uncalibrated: nominal 440 at 20 °C
  let m = C.fit([], prior, 'auto', { f: 440, T0: 20, s0: 1000 });
  let r = C.T(m, truthF(23), 1e-5);
  console.log(`   uncalibrated at 23 °C: ${r.T.toFixed(3)} ± ${r.sT.toFixed(2)} K`);
  check(Math.abs(r.T - 23) < 2 && r.sT > 5, 'uncalibrated reading is rough and says so');
  // one point at 22 °C
  const P = T => ({ f: truthF(T), sf: 2e-5, T, sT: 0.05 });
  m = C.fit([P(22)], prior, 'auto', {});
  for (const T of [22, 25, 35]) { r = C.T(m, truthF(T), 2e-5); console.log(`   1 point (22 °C) → true ${T}: ${r.T.toFixed(3)} ± ${r.sT.toFixed(3)} K`); }
  check(Math.abs(C.T(m, truthF(22), 2e-5).T - 22) < 0.01, '1 point: exact at the calibration temperature');
  check(Math.abs(C.T(m, truthF(25), 2e-5).T - 25) < 0.2, '1 point: close nearby (prior slope)');
  // two points
  m = C.fit([P(15), P(30)], prior, 'auto', {});
  for (const T of [10, 22.5, 30, 40]) { r = C.T(m, truthF(T), 2e-5); console.log(`   2 points (15, 30) → true ${T}: ${r.T.toFixed(4)} ± ${r.sT.toFixed(4)} K, slope ${m.c[1].toFixed(2)} ppm/K`); }
  { const q = C.T(m, truthF(22.5), 2e-5), e = q.T - 22.5; check(Math.abs(e) < 2 * q.sT && q.sT < 0.3, `2 points: the curvature error (${e.toFixed(3)} K) is inside the reported uncertainty (${q.sT.toFixed(3)} K)`); }
  { const q = C.T(m, truthF(30), 2e-5); check(Math.abs(q.T - 30) < 0.01 && q.sT < 0.08, '2 points: exact at a calibration point'); }
  // five points, quadratic
  m = C.fit([P(5), P(15), P(25), P(35), P(45)], prior, 'auto', {});
  console.log(`   5 points auto → order ${m.order}, c = [${m.c.map(x => x.toFixed(4)).join(', ')}], birge ${m.birge.toFixed(2)}`);
  check(m.order === 2 && Math.abs(m.c[2] + 0.2) < 0.02, `curvature found from the data (${m.c[2].toFixed(4)} ppm/K²)`);
  { const ml = C.fit([P(5), P(15), P(25), P(35), P(45)], prior, 'lin', {}); console.log(`   5 points, straight line: birge ${ml.birge.toFixed(1)}, rms residual ${Math.sqrt(ml.res.reduce((a, b) => a + b * b, 0) / 5).toFixed(3)} K`);
    check(ml.birge > 3, 'a straight line on curved data shows a large Birge ratio'); }
  { const mq = C.fit([P(10), P(20), P(30)], prior, 'quad', {}); check(mq.order === 2 && Math.abs(mq.c[2] + 0.2) < 0.02, `free quadratic through 3 points (${mq.c[2].toFixed(4)})`); }
  for (const T of [0, 20, 40, 50]) { r = C.T(m, truthF(T), 2e-5); console.log(`   true ${T}: ${r.T.toFixed(4)} ± ${r.sT.toFixed(4)} K`); }
  check([0, 20, 40, 50].every(T => Math.abs(C.T(m, truthF(T), 2e-5).T - T) < 0.02), 'quadratic model: inversion exact across the range');
  // aluminium-like fork with the steel prior: data must win
  const g2 = new FT.ForkGen(48000, { fn: 440, dev: 0, a: -230, b: 0, clock: 0 }), tf2 = T => g2.fAt(T);
  m = C.fit([15, 30].map(T => ({ f: tf2(T), sf: 2e-5, T, sT: 0.05 })), prior, 'auto', {});
  console.log(`   −230 ppm/K fork, steel prior, 2 points: slope ${m.c[1].toFixed(2)} ppm/K`);
  check(Math.abs(m.c[1] + 230) < 2, 'data override the material prior');
  // weighted mean
  const mm = C.mean([{ f: 440.001, sf: 1e-4 }, { f: 440.0012, sf: 1e-4 }, { f: 440.0011, sf: 2e-4 }]);
  check(Math.abs(mm.f - 440.00110) < 5e-5 && mm.sf > 5e-5 && mm.sf < 1.5e-4, `weighted mean ${mm.f.toFixed(6)} ± ${mm.sf.toExponential(2)}`);
}

// ---------- 7. end to end: calibrate with the test fork, then measure ----------
console.log('\n7. End to end');
{
  const C = FT.Cal, prior = { a: -100, sa: 25, sb: 0.3 }, pts = [];
  const measure = (T, seed) => { const { results } = simulate({ T, snr: 10, seed, every: 12, tau: 8 }, {}, 37); return C.mean(results.filter(r => r.k === 0)); };
  for (const [T, s] of [[12, 1], [28, 2]]) { const mm = measure(T, s); pts.push({ f: mm.f, sf: mm.sf, T, sT: 0.02 }); }
  const m = C.fit(pts, prior, 'auto', {});
  for (const [T, s] of [[18, 3], [24.5, 4], [33, 5]]) { const mm = measure(T, s), r = C.T(m, mm.f, mm.sf); console.log(`   true ${T} °C → ${r.T.toFixed(4)} ± ${r.sT.toFixed(4)} K (meas ${r.sTm.toFixed(5)}, cal ${r.sTc.toFixed(4)})`);
    check(Math.abs(r.T - T) < 2.5 * r.sT + 0.005, `end to end at ${T} °C: error ${(r.T - T).toFixed(3)} K within the reported ${r.sT.toFixed(3)} K`); }
  // add a third point: curvature is now measured and the error shrinks
  { const mm = measure(20, 6); pts.push({ f: mm.f, sf: mm.sf, T: 20, sT: 0.02 }); }
  const m3 = C.fit(pts, prior, 'auto', {});
  for (const [T, s] of [[17, 7], [24.5, 8]]) { const mm = measure(T, s), r = C.T(m3, mm.f, mm.sf); console.log(`   3 points: true ${T} °C → ${r.T.toFixed(4)} ± ${r.sT.toFixed(4)} K`);
    check(Math.abs(r.T - T) < Math.max(0.03, 2.5 * r.sT), `3-point calibration at ${T} °C: error ${(r.T - T).toFixed(4)} K`); }
}

// ---------- 8. engine robustness ----------
console.log('\n8. Robustness');
{ // silence, then a pure hum only: no results, no crash
  const fs = 48000, eng = new FT.Engine(fs, { auto: true }), buf = new Float32Array(2048); let n = 0;
  for (let k = 0; k < 200; k++) { for (let i = 0; i < buf.length; i++, n++) buf[i] = k < 50 ? 0 : 0.01 * Math.sin(2 * Math.PI * 50 * n / fs); eng.push(buf); }
  check(eng.take().length === 0, 'steady hum gives no results (no strike)');
  // then a fork is struck: the unconfirmed hum lock gives way
  const gen = new FT.ForkGen(fs, { snr: 20, seed: 5, every: 12 }); const g = new Float32Array(2048), res = [];
  for (let k = 0; k < 400; k++) { gen.fill(g); for (let i = 0; i < g.length; i++, n++) g[i] += 0.01 * Math.sin(2 * Math.PI * 50 * n / fs); eng.push(g); res.push(...eng.take()); }
  check(res.length >= 1 && Math.abs(res[0].f - 440 * (1 + 150e-6) * (1 - 300e-6) / (1 + 25e-6)) < 0.01, `hum lock replaced by the fork (${res.length} results, f ${res.length ? res[0].f.toFixed(5) : '-'})`);
}
{ // sustained (driven) fork with the sustain option
  const fs = 48000, eng = new FT.Engine(fs, { sustain: true, Tmax: 5 }), buf = new Float32Array(2048); let n = 0, ph = 0; const res = [];
  const R = FT.rng(3);
  for (let k = 0; k < 600; k++) { for (let i = 0; i < buf.length; i++, n++) { buf[i] = 0.05 * Math.sin(2 * Math.PI * ph) + 0.001 * (R() - 0.5); ph += 440.0123 / fs; } eng.push(buf); res.push(...eng.take()); }
  const st = stats(res.map(r => r.f - 440.0123));
  check(res.length >= 3 && Math.abs(st.m) < 1e-5, `sustained tone measured in 5 s blocks (${res.length} blocks, mean err ${st.m.toExponential(2)})`);
}


{ // abrupt jumps of the test fork's temperature (±12 K = ∓0.53 Hz): segmentation keeps going
  const fs = 48000, gen = new FT.ForkGen(fs, { snr: 20, every: 6, T: 18, seed: 11 }), eng = new FT.Engine(fs, {}), buf = new Float32Array(2048), res = [];
  const plan = [[0, 18], [26, 30], [52, 24], [78, 12]];
  for (let n = 0, k = 0; n < 104 * fs; n += 2048) { const tt = n / fs; while (k < plan.length && tt >= plan[k][0]) { gen.set({ T: plan[k][1] }); k++; } gen.fill(buf); eng.push(buf); res.push(...eng.take()); }
  const fAt = T => gen.fAt(T);
  const per = plan.map(([t0, T], i) => res.filter(r => r.t > t0 + 1.5 && r.t < (plan[i + 1] ? plan[i + 1][0] : 1e9) && Math.abs(fAt(T) - r.f) < 1e-3).length);
  console.log(`   temperature jumps: good readings per plateau ${per.join(', ')} (strikes every 6 s, 26 s plateaus), events ${eng.segId}`);
  check(per.every(n => n >= 3), 'segmentation recovers after abrupt frequency steps');
}

{ // phase steps without an amplitude change (a light re-strike in phase, a bump): split, or flagged with an honest σ
  const fs = 48000, rows = [];
  for (const [tStep, deg] of [[5, 3], [5, 8], [8.5, 3], [8.5, 8], [8.5, 20], [11, 8], [11, 40]]) {
    const gen = new FT.ForkGen(fs, { snr: 40, every: 1000, tau: 20, seed: 21 }), eng = new FT.Engine(fs, {}), buf = new Float32Array(2048), res = []; let done = false;
    for (let n = 0; n < 16 * fs; n += 2048) { if (!done && n / fs >= tStep) { gen.ph += deg / 360; done = true; } gen.fill(buf); eng.push(buf); res.push(...eng.take()); }
    eng.flush(); res.push(...eng.take());
    const z = res.map(r => (r.f - gen.fseen(r.t)) / r.sf);
    rows.push(`${deg}° at ${tStep} s → ${res.length} reading(s), z ${z.map(x => x.toFixed(1)).join('/')}${res.some(r => r.sys) ? ' (flagged)' : ''}`);
    check(res.length >= 1 && z.every(x => Math.abs(x) < 3.5), `phase step ${deg}° at ${tStep} s: no silent bias`);
  }
  console.log('   ' + rows.join('\n   '));
}

console.log(failed ? `\n${failed} check(s) FAILED` : '\nall checks passed');
process.exit(failed ? 1 : 0);
