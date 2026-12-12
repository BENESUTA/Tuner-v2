// Tuning-fork thermometer: measurement engine, test-signal generator and temperature model.
// Pure JS, no DOM: the same file runs in the page and in Node (tests).
//
// Signal path
//   input ──× e^{-j2π·ref·t}──4× one-pole LP (200 Hz)──decimate to ≈2 kHz        (stage 1, "wide beat")
//     └─ five narrow channels at offsets dc, dc±Δ1, dc±Δ2 from ref:
//          × e^{-j2π·off·t} ── 4th-order Butterworth LP (fc2) ── decimate to ≈50 Hz   (stage 2, "narrow beat")
//        channel 0 holds the fork; channels 1–4 hold only noise and give the noise floor beside the fork.
//   channel 0 → strike detection (sudden change of the complex beat) → segments → blocks of at most Tmax s
//   each block → amplitude-weighted frequency estimate (maximum of the weighted periodogram, refined),
//                uncertainty = Cramér–Rao bound from the measured noise floor, plus a split-half drift check.
const FT = (() => {
'use strict';
const TAU = 2 * Math.PI;
const np2 = n => { let p = 1; while (p < n) p <<= 1; return p; };

// ---------------- FFT (radix-2, in place, forward e^{-j}) ----------------
const plans = new Map();
function plan(n) {
  let p = plans.get(n); if (p) return p;
  const rev = new Uint32Array(n), bits = Math.round(Math.log2(n));
  for (let i = 0; i < n; i++) { let r = 0, x = i; for (let b = 0; b < bits; b++) { r = (r << 1) | (x & 1); x >>= 1; } rev[i] = r; }
  const cs = new Float64Array(n >> 1), sn = new Float64Array(n >> 1);
  for (let i = 0; i < n >> 1; i++) { cs[i] = Math.cos(TAU * i / n); sn[i] = -Math.sin(TAU * i / n); }
  p = { rev, cs, sn }; plans.set(n, p); return p;
}
function fft(re, im) {
  const n = re.length, p = plan(n), rev = p.rev, cs = p.cs, sn = p.sn;
  for (let i = 0; i < n; i++) { const j = rev[i]; if (j > i) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
  for (let size = 2; size <= n; size <<= 1) {
    const half = size >> 1, step = n / size;
    for (let i = 0; i < n; i += size) for (let j = 0, k = 0; j < half; j++, k += step) {
      const a = i + j, b = a + half, wr = cs[k], wi = sn[k];
      const xr = re[b] * wr - im[b] * wi, xi = re[b] * wi + im[b] * wr;
      re[b] = re[a] - xr; im[b] = im[a] - xi; re[a] += xr; im[a] += xi;
    }
  }
}

// ---------------- helpers ----------------
function rng(seed) { let s = (seed >>> 0) || 1; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function bqLP(f, fs, Q) { // RBJ low-pass biquad -> [b0,b1,b2,a1,a2]
  const w = TAU * f / fs, c = Math.cos(w), al = Math.sin(w) / (2 * Q), a0 = 1 + al;
  return [(1 - c) / 2 / a0, (1 - c) / a0, (1 - c) / 2 / a0, -2 * c / a0, (1 - al) / a0];
}
function bqPow(b, f, fs) { // |H|² of a biquad at f
  const w = TAU * f / fs, c1 = Math.cos(w), c2 = Math.cos(2 * w), s1 = Math.sin(w), s2 = Math.sin(2 * w);
  const nr = b[0] + b[1] * c1 + b[2] * c2, ni = -(b[1] * s1 + b[2] * s2), dr = 1 + b[3] * c1 + b[4] * c2, di = -(b[3] * s1 + b[4] * s2);
  return (nr * nr + ni * ni) / (dr * dr + di * di);
}
const onePolePow = (a, f, fs) => { const b = 1 - a; return a * a / (1 - 2 * b * Math.cos(TAU * f / fs) + b * b); };
const mid4 = v => { const s = v.slice().sort((a, b) => a - b); return s.length >= 4 ? (s[1] + s[2]) / 2 : s.reduce((a, b) => a + b, 0) / s.length; };

class Ring {
  constructor(cap) { this.cap = cap; this.buf = new Float32Array(cap); this.n = 0; }
  push(x) { const cap = this.cap, b = this.buf; let i = this.n % cap; for (let j = 0; j < x.length; j++) { b[i] = x[j]; if (++i === cap) i = 0; } this.n += x.length; }
  get(a, len, dst) { const cap = this.cap, b = this.buf; let i = a % cap; for (let j = 0; j < len; j++) { dst[j] = b[i]; if (++i === cap) i = 0; } return dst; }
  oldest() { return Math.max(0, this.n - this.cap); }
}

// ---------------- stage 1: mix with the lock frequency, 4× one-pole low-pass, decimate to ≈2 kHz ----------------
const FC1 = 200;
class Stage1 {
  constructor(fs, ref, capSec, n0) {
    this.fs = fs; this.ref = ref; this.n0 = n0;
    this.D = Math.max(1, Math.round(fs / 2000)); this.Fd = fs / this.D;
    this.a = 1 - Math.exp(-TAU * FC1 / fs);
    const w = TAU * ref / fs; this.cw = Math.cos(w); this.sw = Math.sin(w); this.c = 1; this.s = 0; // phasor e^{-jθ} = c + j·s
    this.p = new Float64Array(8); this.k = 0;
    this.cap = Math.ceil(this.Fd * capSec); this.zr = new Float32Array(this.cap); this.zi = new Float32Array(this.cap); this.m = 0;
  }
  run(x, o, len) {
    let c = this.c, s = this.s, k = this.k, m = this.m;
    const cw = this.cw, sw = this.sw, a = this.a, p = this.p, D = this.D, cap = this.cap, zr = this.zr, zi = this.zi;
    let p0 = p[0], p1 = p[1], p2 = p[2], p3 = p[3], q0 = p[4], q1 = p[5], q2 = p[6], q3 = p[7];
    for (let i = o, e = o + len; i < e; i++) {
      const v = x[i];
      p0 += a * (v * c - p0); p1 += a * (p0 - p1); p2 += a * (p1 - p2); p3 += a * (p2 - p3);
      q0 += a * (v * s - q0); q1 += a * (q0 - q1); q2 += a * (q1 - q2); q3 += a * (q2 - q3);
      const t = c * cw + s * sw; s = s * cw - c * sw; c = t;
      if (++k === D) { k = 0; const j = m % cap; zr[j] = 2 * p3; zi[j] = 2 * q3; m++; }
    }
    const nm = 1 / Math.hypot(c, s); this.c = c * nm; this.s = s * nm; this.k = k; this.m = m;
    p[0] = p0; p[1] = p1; p[2] = p2; p[3] = p3; p[4] = q0; p[5] = q1; p[6] = q2; p[7] = q3;
  }
  oldest() { return Math.max(0, this.m - this.cap + 1); }
  // raw sample index after which stage-1 output m was produced
  rawOf(m) { return this.n0 + (m + 1) * this.D - 1; }
}

// ---------------- stage 2: narrow channels (fork + noise probes), 4th-order Butterworth, decimate to ≈50 Hz ----------------
// Output j is taken at stage-1 index (j+1)·D − 1 on a grid fixed from stage-1 index 0, so a rebuilt bank keeps the same j.
class Stage2 {
  constructor(s1, offs, fc2, j0) {
    const Fd1 = s1.Fd; this.s1 = s1; this.Fd1 = Fd1; this.fc = fc2;
    this.D = Math.max(1, Math.round(Fd1 / 50)); this.Fd = Fd1 / this.D;
    this.b1 = bqLP(fc2, Fd1, 0.5411961); this.b2 = bqLP(fc2, Fd1, 1.3065630);
    this.K = offs.length; this.offs = offs.slice();
    this.rc = offs.map(o => Math.cos(-TAU * o / Fd1)); this.rs = offs.map(o => Math.sin(-TAU * o / Fd1));
    this.st = new Float64Array(8 * this.K);
    this.cap = Math.ceil(this.Fd * 130);
    this.yr = offs.map(() => new Float64Array(this.cap)); this.yi = offs.map(() => new Float64Array(this.cap));
    this.j0 = j0; this.j = j0; this.i = j0 * this.D; this.k = 0;
    // phasors start at stage-1 index i; any start phase is fine (frequency, not phase, is measured)
    this.pc = offs.map(() => 1); this.ps = offs.map(() => 0);
    this.g1 = offs.map(o => Math.pow(onePolePow(s1.a, o, s1.fs), 4)); // stage-1 power gain at each offset
    // two-sided noise-equivalent bandwidth of the narrow filter (Hz)
    let B = 0; const df = fc2 / 400; for (let f = df / 2; f < 60 * fc2; f += df) B += bqPow(this.b1, f, Fd1) * bqPow(this.b2, f, Fd1);
    this.B2 = 2 * B * df;
    // group delay at DC (s) of both stages, subtracted from reported times
    this.gd = (1 / 0.5411961 + 1 / 1.3065630) / (TAU * fc2) + 4 * (1 - s1.a) / (s1.a * s1.fs);
  }
  mOf(j) { return (j + 1) * this.D - 1; }
  run(upto) {
    const s1 = this.s1, cap1 = s1.cap, zr = s1.zr, zi = s1.zi, K = this.K, D = this.D, cap = this.cap, st = this.st;
    const b1 = this.b1, b2 = this.b2, pc = this.pc, ps = this.ps, rc = this.rc, rs = this.rs;
    let i = this.i, k = this.k, j = this.j;
    for (; i < upto; i++) {
      const xr = zr[i % cap1], xi = zi[i % cap1];
      const dec = ++k === D; if (dec) k = 0;
      for (let c = 0; c < K; c++) {
        const cr = pc[c], ci = ps[c];
        const ur = xr * cr - xi * ci, ui = xr * ci + xi * cr;
        pc[c] = cr * rc[c] - ci * rs[c]; ps[c] = cr * rs[c] + ci * rc[c];
        const o = 8 * c;
        // section 1 (DF-II transposed) on I and Q
        let yI = b1[0] * ur + st[o]; st[o] = b1[1] * ur - b1[3] * yI + st[o + 1]; st[o + 1] = b1[2] * ur - b1[4] * yI;
        let yQ = b1[0] * ui + st[o + 2]; st[o + 2] = b1[1] * ui - b1[3] * yQ + st[o + 3]; st[o + 3] = b1[2] * ui - b1[4] * yQ;
        // section 2
        const vI = yI, vQ = yQ;
        yI = b2[0] * vI + st[o + 4]; st[o + 4] = b2[1] * vI - b2[3] * yI + st[o + 5]; st[o + 5] = b2[2] * vI - b2[4] * yI;
        yQ = b2[0] * vQ + st[o + 6]; st[o + 6] = b2[1] * vQ - b2[3] * yQ + st[o + 7]; st[o + 7] = b2[2] * vQ - b2[4] * yQ;
        if (dec) { const q = j % cap; this.yr[c][q] = yI; this.yi[c][q] = yQ; }
      }
      if (dec) j++;
    }
    for (let c = 0; c < K; c++) { const nm = 1 / Math.hypot(pc[c], ps[c]); pc[c] *= nm; ps[c] *= nm; }
    this.i = i; this.k = k; this.j = j;
  }
  oldest() { return Math.max(this.j0, this.j - this.cap + 1); }
}

// ---------------- frequency estimate on one window of the fork channel ----------------
// y: complex samples at Fd (relative to the channel centre); A2: noise-free power envelope (weights²); Nw: noise power per sample.
// Returns the offset nu (Hz) maximising |Σ a_i y_i e^{-j2π nu t_i}|, and var(nu) from the Cramér–Rao bound for an
// amplitude-weighted phase slope: var(ω) = N0 / (2 ∫ a²(t)(t−t̄)² dt), N0 = Nw / B2 (noise PSD), ∫ ≈ Σ/Fd.
function peakNu(yr, yi, w, i0, i1, Fd, lo, hi, grid) {
  const dtft = nu => { const ph = -TAU * nu / Fd, cw = Math.cos(ph), sw = Math.sin(ph); let pr = 1, pi = 0, sr = 0, si = 0;
    for (let i = i0; i < i1; i++) { const a = w[i], r = yr[i] * a, q = yi[i] * a; sr += r * pr - q * pi; si += r * pi + q * pr; const t = pr * cw - pi * sw; pi = pr * sw + pi * cw; pr = t; }
    return sr * sr + si * si; };
  let best = lo, bv = -1; const st = (hi - lo) / grid;
  for (let g = 0; g <= grid; g++) { const nu = lo + g * st, v = dtft(nu); if (v > bv) { bv = v; best = nu; } }
  const gr = 0.381966; let a = best - st, b = best + st, x1 = a + gr * (b - a), x2 = b - gr * (b - a), y1 = dtft(x1), y2 = dtft(x2);
  for (let it = 0; it < 48; it++) { if (y1 > y2) { b = x2; x2 = x1; y2 = y1; x1 = a + gr * (b - a); y1 = dtft(x1); } else { a = x1; x1 = x2; y1 = y2; x2 = b - gr * (b - a); y2 = dtft(x2); } }
  return (a + b) / 2;
}
// The estimate equals the instantaneous frequency at te = t̄ + m3/(2·m2) when the frequency drifts linearly
// (m2, m3: a²-weighted central moments). For a decaying tone te lies after the weighted centre t̄. (Exact for the
// weighted phase slope; the periodogram maximum departs from it only when the drift bends the phase by ≳0.5 rad
// over the window, by a few tens of ms — far below anything that matters for a temperature.)
function crlb(A2, i0, i1, Fd, N0) { // returns { v: var(nu) Hz², tc, te (samples), sa }
  let sa = 0, st = 0; for (let i = i0; i < i1; i++) { sa += A2[i]; st += A2[i] * i; }
  if (!(sa > 0)) return { v: Infinity, tc: (i0 + i1) / 2, te: (i0 + i1) / 2, sa: 0 };
  const tc = st / sa; let m2 = 0, m3 = 0; for (let i = i0; i < i1; i++) { const d = i - tc; m2 += A2[i] * d * d; m3 += A2[i] * d * d * d; }
  const S = m2 / (Fd * Fd), vw = N0 * Fd / (2 * S); // var(ω) in (rad/s)²
  return { v: vw / (TAU * TAU), tc, te: tc + m3 / (2 * m2), sa };
}

const DEF = { fnom: 440, range: 3, auto: false, fmin: 40, fmax: 5000, skip: 1, Tmax: 30, fc2: 4, sustain: false };

class Engine {
  constructor(fs, opt) {
    this.fs = fs; this.o = Object.assign({}, DEF, opt || {});
    this.raw = new Ring(Math.ceil(fs * 10));
    this.Nc = np2(Math.round(0.6 * fs));
    const N = this.Nc, w = new Float64Array(N);
    for (let i = 0; i < N; i++) { const x = TAU * i / N; w[i] = 0.35875 - 0.48829 * Math.cos(x) + 0.14128 * Math.cos(2 * x) - 0.01168 * Math.cos(3 * x); }
    this.win = w; this.hop = Math.round(0.1 * fs); this.acc = 0; this.upd = 0; this.ver = 0; this.segId = 0;
    this.out = [];
    this.reset();
  }
  reset() {
    this.s1 = null; this.s2 = null; this.locked = false; this.confirmed = false; this.ref = 0; this.dc = 0;
    this.pend = null; this.pendN = 0; this.alt = null; this.altN = 0; this.co = null; this.live = null;
    this.resetSeg(); this.ver++;
  }
  resetSeg() { this.seg = null; this.lastEv = -1e9; this.nAv = null; this.Ps = 0; this.Pq = 0; this.Qr = 0; this.Qi = 0; this.quiet = 0; this.loud = 0; this.hist = new Float64Array(64); }
  get t() { return this.raw.n / this.fs; }
  set(opt) {
    const o = this.o, n = Object.assign({}, o, opt); this.o = n;
    if (n.fnom !== o.fnom || n.range !== o.range || n.auto !== o.auto || n.fmin !== o.fmin || n.fmax !== o.fmax) { this.reset(); return; }
    if (this.locked && n.fc2 !== o.fc2) this.rebuild(this.dc);
    if (this.seg && this.seg.k === 0 && n.skip !== o.skip) this.seg.a = this.seg.j0 + this.skipN();
  }
  // sample counts at the stage-2 rate
  get Fd2() { return this.s2 ? this.s2.Fd : 50; }
  skipN() { return Math.round(Math.max(this.o.skip, 1 / this.o.fc2) * this.Fd2); }
  settleN() { return Math.round(1 / this.o.fc2 * this.Fd2); }
  noiseOffs() { const d1 = 15 * this.o.fc2 + 15, d2 = Math.round(1.45 * d1); return [d1, -d1, d2, -d2]; }
  tOf(j) { const s2 = this.s2; return s2 ? this.s1.rawOf(s2.mOf(j)) / this.fs : 0; } // engine time (s) of stage-2 sample j
  get fcur() { return this.ref + this.dc + (this.live && this.live.ok ? this.live.nu : 0); }

  push(x) {
    this.raw.push(x);
    if (this.s1) { this.s1.run(x, 0, x.length); this.runS2(true); }
    this.acc += x.length;
    while (this.acc >= this.hop) { this.acc -= this.hop; this.update(); }
  }
  runS2(detect) { const s2 = this.s2, a = s2.j; s2.run(this.s1.m); if (detect) for (let j = a; j < s2.j; j++) this.onS2(j); }

  // ---- lock: start the beat chain at frequency f, replaying the last 8 s of raw input
  lock(f) {
    this.locked = true; this.confirmed = false; this.ref = f; this.dc = 0; this.live = null; this.alt = null; this.altN = 0;
    const n0 = Math.max(this.raw.oldest(), this.raw.n - Math.round(8 * this.fs));
    this.s1 = new Stage1(this.fs, f, 95, n0);
    const buf = new Float32Array(8192);
    for (let a = n0; a < this.raw.n; a += 8192) { const L = Math.min(8192, this.raw.n - a); this.raw.get(a, L, buf); this.s1.run(buf, 0, L); }
    this.resetSeg(); this.jStart = 0;
    this.s2 = new Stage2(this.s1, [0].concat(this.noiseOffs()), this.o.fc2, 0);
    this.runS2(true); this.ver++;
  }
  // ---- rebuild the narrow channels around a new centre dc (keeps segments; replays from the oldest useful sample)
  rebuild(dc) {
    if (Math.abs(dc) > 60) { this.lock(this.ref + dc); return; }
    this.dc = dc; const old = this.s2, D2 = Math.max(1, Math.round(this.s1.Fd / 50));
    const want = (this.seg ? this.seg.j0 : old.j) - this.settleN() - Math.round(2 * old.Fd);
    let j0 = Math.max(Math.ceil(this.s1.oldest() / D2), want, 0);
    const offs = [dc].concat(this.noiseOffs().map(o => o + dc));
    this.s2 = new Stage2(this.s1, offs, this.o.fc2, j0);
    this.runS2(false);
    this.jStart = j0; this.Qr = this.Qi = 0;
    if (this.seg) this.seg.a = Math.max(this.seg.a, j0 + this.settleN());
    if (this.live) this.live = null;
    this.ver++;
  }

  // ---- per stage-2 sample: noise floor, strike detection, segment and block bookkeeping
  onS2(j) {
    const s2 = this.s2, cap = s2.cap, q = j % cap, Fd = s2.Fd, o = this.o;
    const yr = s2.yr[0][q], yi = s2.yi[0][q], p = yr * yr + yi * yi;
    const al = 1 / Fd; // 1 s averaging
    if (!this.nAv) this.nAv = new Float64Array(s2.K - 1).fill(-1);
    for (let k = 1; k < s2.K; k++) { const a = s2.yr[k][q], b = s2.yi[k][q], v = (a * a + b * b) / s2.g1[k]; const m = this.nAv[k - 1]; this.nAv[k - 1] = m < 0 ? v : m + (v - m) * al; }
    const Nav = mid4(Array.from(this.nAv)) * s2.g1[0] + 1e-30; this.Nav = Nav;
    this.Ps += (p - this.Ps) * Math.min(1, 10 / Fd); // 0.1 s
    this.Pq += (p - this.Pq) * Math.min(1, 3.3 / Fd); // 0.3 s
    const H = this.hist, R = Math.max(2, Math.round(0.25 * Fd)), Ppast = H[(j - R) % H.length]; H[j % H.length] = this.Ps;
    const warm = j - this.jStart < Math.round(0.4 * Fd);
    // strike / disturbance:
    //  (a) the complex beat changes by more than ~10° or ~17 % in 0.1 s, well above the noise, or
    //  (b) the level rises 6 dB within 0.25 s (a ringing fork only decays)
    // the beat's own rotation per sample, from a 0.3 s average of y_j·conj(y_{j−1}) (amplitude-weighted), predicts it 0.1 s ahead
    if (j - 1 >= this.jStart) { const q1 = (j - 1) % cap, br = s2.yr[0][q1], bi = s2.yi[0][q1], aq = Math.min(1, 3.3 / Fd);
      this.Qr += (yr * br + yi * bi - this.Qr) * aq; this.Qi += (yi * br - yr * bi - this.Qi) * aq; }
    const L = Math.max(2, Math.round(0.1 * Fd));
    if (!warm && j - R >= this.jStart) {
      const q2 = (j - L) % cap, ar = s2.yr[0][q2], ai = s2.yi[0][q2];
      const ph = Math.atan2(this.Qi, this.Qr) * L, c = Math.cos(ph), s = Math.sin(ph);
      const pr = ar * c - ai * s, pi = ar * s + ai * c, dr = yr - pr, di = yi - pi, d2 = dr * dr + di * di;
      if ((d2 > 0.03 * Math.max(p, ar * ar + ai * ai) && d2 > 20 * Nav) || (this.Ps > 4 * Ppast && this.Ps > 10 * Nav)) this.event(j);
    }
    if (warm) return;
    const snr = this.Ps / Nav;
    if (this.seg) {
      if (this.Pq < 10 * Nav) { if (++this.quiet >= Math.round(0.5 * Fd)) this.close(j); } else this.quiet = 0;
      const seg = this.seg, TN = Math.round(o.Tmax * Fd);
      if (seg && j + 1 - seg.a >= TN) { this.block(seg.a, seg.a + TN, seg.k); seg.a += TN; seg.k++; }
    } else if (o.sustain) {
      // a steady tone with no strike: start measuring after 1 s of good signal
      if (snr >= 100) { if (++this.loud >= Math.round(1.0 * Fd)) { this.seg = { j0: j - this.loud, a: j - this.loud + this.settleN(), k: 0, id: ++this.segId }; this.loud = 0; } } else this.loud = 0;
    }
  }
  event(j) {
    const Fd = this.s2.Fd;
    if (this.seg && j - this.lastEv <= Math.round(0.3 * Fd)) { this.seg.j0 = j; this.seg.a = j + this.skipN(); this.seg.k = 0; }
    else {
      if (this.seg) this.block(this.seg.a, j - this.settleN() - Math.round(0.1 * Fd), this.seg.k);
      this.seg = { j0: j, a: j + this.skipN(), k: 0, id: ++this.segId };
    }
    this.lastEv = j; this.quiet = 0; this.loud = 0;
  }
  close(j) { const s = this.seg; if (!s) return; this.block(s.a, j + 1 - Math.round(0.5 * this.s2.Fd), s.k); this.seg = null; }
  block(a, b, k) {
    const Fd = this.s2.Fd, need = k === 0 ? Math.round(1 * Fd) : Math.round(Math.max(1, 0.25 * this.o.Tmax) * Fd);
    if (b - a < need) return;
    const r = this.est(a, b, false);
    if (r && r.ok) { r.seg = this.seg ? this.seg.id : this.segId; r.k = k; r.final = true; this.out.push(r); this.confirmed = true; }
  }
  take() { const o = this.out; this.out = []; return o; }
  // end of input (stop pressed, end of a file): record the strike in progress
  flush() { if (this.seg && this.s2) { this.block(this.seg.a, this.s2.j, this.seg.k); this.seg = null; } if (this.live) this.live.done = true; }

  // ---- estimate on stage-2 samples [a, b)
  est(a, b, series) {
    const s2 = this.s2; if (!s2) return null;
    a = Math.max(a, s2.oldest()); b = Math.min(b, s2.j);
    const N = b - a, Fd = s2.Fd, cap = s2.cap; if (N < Math.round(0.8 * Fd)) return null;
    const yr = new Float64Array(N), yi = new Float64Array(N), p = new Float64Array(N);
    for (let i = 0; i < N; i++) { const q = (a + i) % cap; yr[i] = s2.yr[0][q]; yi[i] = s2.yi[0][q]; p[i] = yr[i] * yr[i] + yi[i] * yi[i]; }
    // noise per sample in the fork channel, from the four probes (robust: mean of the middle two)
    const P = []; for (let k = 1; k < s2.K; k++) { let m = 0; for (let i = 0; i < N; i++) { const q = (a + i) % cap, u = s2.yr[k][q], v = s2.yi[k][q]; m += u * u + v * v; } P.push(m / N / s2.g1[k]); }
    const Nw = mid4(P) * s2.g1[0] + 1e-30, N0 = Nw / s2.B2;
    // power envelope (0.3 s moving average, noise removed) → weights
    const W = Math.max(1, Math.round(0.15 * Fd)), cs = new Float64Array(N + 1); for (let i = 0; i < N; i++) cs[i + 1] = cs[i] + p[i];
    const A2 = new Float64Array(N), w = new Float64Array(N); let pk = 0;
    for (let i = 0; i < N; i++) { const lo = Math.max(0, i - W), hi = Math.min(N, i + W + 1), m = (cs[hi] - cs[lo]) / (hi - lo) - Nw; A2[i] = m > 0 ? m : 0; w[i] = Math.sqrt(A2[i]); if (A2[i] > pk) pk = A2[i]; }
    if (!(pk > 3 * Nw)) return { ok: false, why: 'weak', snr: 10 * Math.log10(pk / Nw + 1e-12) };
    // coarse peak of the weighted spectrum, then refine on the exact DTFT
    const M = Math.max(1024, np2(8 * N)), re = new Float64Array(M), im = new Float64Array(M);
    for (let i = 0; i < N; i++) { re[i] = yr[i] * w[i]; im[i] = yi[i] * w[i]; }
    fft(re, im);
    const lim = 0.9 * s2.fc, bin = Fd / M; let bi = 0, bv = -1;
    for (let i = 0; i < M; i++) { const f = i < M / 2 ? i * bin : (i - M) * bin; if (f > lim || f < -lim) continue; const v = re[i] * re[i] + im[i] * im[i]; if (v > bv) { bv = v; bi = i; } }
    const nu0 = bi < M / 2 ? bi * bin : (bi - M) * bin;
    const nu = peakNu(yr, yi, w, 0, N, Fd, nu0 - bin, nu0 + bin, 4);
    const C = crlb(A2, 0, N, Fd, N0);
    // split-half check: weighted halves (equal signal energy)
    let h = 0, acc = 0; for (let i = 0; i < N; i++) { acc += A2[i]; if (acc >= C.sa / 2) { h = i + 1; break; } }
    let drift = 0, sdrift = Infinity, sys = 0, d12 = 0, sd = Infinity, step = false;
    if (h >= Math.round(0.3 * Fd) && N - h >= Math.round(0.3 * Fd)) {
      const g = (i0, i1) => { const T = (i1 - i0) / Fd, r = 1.5 / T; return peakNu(yr, yi, w, i0, i1, Fd, nu - r, nu + r, 24); };
      const n1 = g(0, h), n2 = g(h, N), c1 = crlb(A2, 0, h, Fd, N0), c2 = crlb(A2, h, N, Fd, N0);
      d12 = n2 - n1; sd = Math.sqrt(c1.v + c2.v); const dt = (c2.te - c1.te) / Fd;
      if (dt > 0) { drift = d12 / dt; sdrift = sd / dt; }
      if (Math.abs(d12) > 2 * sd) sys = (d12 * d12 - sd * sd) / 4;
      // phase-step check: a phase jump near the split leaves both halves unbiased but biases the whole-window fit
      // by ≈1.5·δ/(2πT). Compare the fit with the mean of the halves (Hausman: var = var(halves) − var(fit)).
      const v12 = 1 / (1 / c1.v + 1 / c2.v), m12 = (n1 / c1.v + n2 / c2.v) * v12, vd = Math.max(v12 - C.v, 0.25 * v12), dd = nu - m12;
      if (Math.abs(dd) > 3 * Math.sqrt(vd)) { sys = Math.max(sys, dd * dd - vd); step = true; }
    }
    const sfs = Math.sqrt(C.v), sf = Math.sqrt(C.v + sys);
    const r = { ok: isFinite(sf), nu, f: this.ref + this.dc + nu, sf, sfs, sys: sys > 0, step, drift, sdrift, d12, sd,
      t: this.tOf(a) + C.te / Fd - s2.gd, ta: this.tOf(a) - s2.gd, tb: this.tOf(b - 1) - s2.gd, len: N / Fd, snr: 10 * Math.log10(pk / Nw), noise: Nw, a, b };
    if (series) {
      // level (per-sample SNR, dB) and phase residual (degrees) after removing the fitted frequency
      const step = Math.max(1, Math.ceil(N / 400)), ph = -TAU * nu / Fd, cw = Math.cos(ph), sw = Math.sin(ph);
      let pr = 1, pi = 0; const zr = new Float64Array(N), zi = new Float64Array(N);
      for (let i = 0; i < N; i++) { zr[i] = yr[i] * pr - yi[i] * pi; zi[i] = yr[i] * pi + yi[i] * pr; const t = pr * cw - pi * sw; pi = pr * sw + pi * cw; pr = t; }
      const phs = new Float64Array(N); let prev = 0, un = 0, mw = 0, ms = 0;
      for (let i = 0; i < N; i++) { const lo = Math.max(0, i - 1), hi = Math.min(N - 1, i + 1); let sr = 0, si = 0; for (let m = lo; m <= hi; m++) { sr += zr[m]; si += zi[m]; }
        const v = Math.atan2(si, sr); if (i) { let d = v - prev; d -= TAU * Math.round(d / TAU); un += d; } else un = v; prev = v; phs[i] = un; mw += A2[i]; ms += A2[i] * un; }
      const mean = mw > 0 ? ms / mw : 0, lev = [], res = [], tt = [];
      for (let i = 0; i < N; i += step) { tt.push(i / Fd); lev.push(10 * Math.log10(Math.max(1e-12, (cs[Math.min(N, i + W + 1)] - cs[Math.max(0, i - W)]) / (Math.min(N, i + W + 1) - Math.max(0, i - W)) / Nw))); res.push((phs[i] - mean) * 180 / Math.PI); }
      r.series = { t: tt, lev, res, sdeg: 180 / Math.PI * Math.sqrt(Nw / (2 * Math.max(pk, 1e-30))) };
    }
    return r;
  }

  // ---- coarse spectrum (display + acquisition)
  coarse() {
    const Nc = this.Nc, fs = this.fs;
    if (this.raw.n < Nc) return { valid: false };
    const re = new Float64Array(Nc), im = new Float64Array(Nc);
    this.raw.get(this.raw.n - Nc, Nc, re);
    let ms = 0; for (let i = 0; i < Nc; i++) { ms += re[i] * re[i]; re[i] *= this.win[i]; }
    const rms = Math.sqrt(ms / Nc), db = 20 * Math.log10(rms + 1e-12);
    fft(re, im);
    const df = fs / Nc, n = Math.min((Nc >> 1) - 1, Math.floor(Math.min(0.45 * fs, 12000) / df));
    const L = new Float64Array(n), F = new Float64Array(n), T1 = new Float64Array(n), cs = new Float64Array(n + 1);
    for (let i = 0; i < n; i++) L[i] = 10 * Math.log10(re[i] * re[i] + im[i] * im[i] + 1e-30);
    const W = Math.max(8, Math.round(30 / df));
    const mav = (src, dst) => { for (let i = 0; i < n; i++) cs[i + 1] = cs[i] + src[i]; for (let i = 0; i < n; i++) { const a = Math.max(0, i - W), b = Math.min(n, i + W + 1); dst[i] = (cs[b] - cs[a]) / (b - a); } };
    mav(L, F); for (let pass = 0; pass < 3; pass++) { for (let i = 0; i < n; i++) T1[i] = Math.min(L[i], F[i] + 3); mav(T1, F); }
    const out = { valid: false, db, L, F, df, n };
    if (rms < 1e-6) return out;
    const o = this.o, [lo, hi] = this.range();
    let bi = -1, bp = 0;
    for (let i = Math.max(2, Math.ceil(lo / df)); i <= Math.min(n - 2, Math.floor(hi / df)); i++) {
      if (L[i] < L[i - 1] || L[i] <= L[i + 1]) continue; const s = L[i] - F[i]; if (s > bp) { bp = s; bi = i; }
    }
    out.prom = bp;
    if (bi < 0 || bp < 15) return out;
    const a = L[bi - 1], b = L[bi], c = L[bi + 1], dn = a - 2 * b + c, d = dn < 0 ? 0.5 * (a - c) / dn : 0;
    Object.assign(out, { valid: true, f: (bi + d) * df, i: bi, lev: b });
    return out;
  }
  range() { const o = this.o; return !o.auto && o.fnom > 0 ? [o.fnom * (1 - o.range / 100), o.fnom * (1 + o.range / 100)] : [o.fmin, Math.min(o.fmax, 0.45 * this.fs)]; }
  levelAt(c, f) { if (!c || !c.L) return -Infinity; const i = Math.round(f / c.df); let m = -Infinity; for (let k = i - 2; k <= i + 2; k++) if (k >= 0 && k < c.n) m = Math.max(m, c.L[k] - c.F[k]); return m; }

  update() {
    this.upd++;
    const locked = this.locked, doCoarse = !locked || this.upd % 2 === 0;
    const c = doCoarse ? this.coarse() : this.co; if (doCoarse) this.co = c;
    if (!locked) {
      if (c.valid) {
        if (this.pend && Math.abs(c.f - this.pend.f) < Math.max(2 * c.df, 0.002 * c.f)) this.pendN++; else { this.pend = c; this.pendN = 1; }
        if (this.pendN >= 2) this.lock(c.f);
      } else { this.pend = null; this.pendN = 0; }
      return;
    }
    // live estimate of the current block
    const s2 = this.s2, Fd = s2.Fd;
    if (this.seg && s2.j - this.seg.a >= Math.round(1 * Fd) && this.upd % 2 === 1) {
      const r = this.est(this.seg.a, s2.j, true);
      if (r) { r.seg = this.seg.id; r.k = this.seg.k; this.live = r; }
    } else if (!this.seg && this.live) this.live.done = true;
    // keep the fork near the channel centre
    if (this.live && this.live.ok && !this.live.done && Math.abs(this.live.nu) > 0.35 * this.o.fc2) this.rebuild(this.dc + this.live.nu);
    // an unconfirmed lock (no result yet) gives way to a clearly different, persistent peak
    if (doCoarse && !this.confirmed && c.valid && c.prom >= 20) {
      const fc = this.fcur, far = Math.abs(c.f - fc) > Math.max(4 * c.df, 0.004 * fc);
      if (far && (this.Ps / this.Nav < 100 || c.prom - 10 > this.levelAt(c, fc))) {
        if (this.alt && Math.abs(c.f - this.alt) < Math.max(2 * c.df, 0.002 * c.f)) this.altN++; else { this.alt = c.f; this.altN = 1; }
        if (this.altN >= 3) this.lock(c.f);
      } else { this.alt = null; this.altN = 0; }
    }
  }
  state() {
    const s2 = this.s2, Fd = this.Fd2;
    return { locked: this.locked, confirmed: this.confirmed, f: this.locked ? this.fcur : 0, snr: s2 && this.Nav ? 10 * Math.log10(Math.max(1e-12, this.Ps / this.Nav)) : null,
      seg: this.seg ? { el: (s2.j - this.seg.j0) / Fd, inBlock: Math.max(0, (s2.j - this.seg.a) / Fd), k: this.seg.k, skipLeft: Math.max(0, (this.seg.a - s2.j) / Fd) } : null };
  }
}

// ---------------- test signal: a struck fork whose frequency follows a temperature ----------------
// The virtual fork: f(T) = fn·(1 + dev)·(1 + a·x + b·x²), x = T − 20 °C (a, b, dev in ppm). The sound card clock runs
// fast by `clock` ppm, so the recorded tone appears at f/(1 + clock).
class ForkGen {
  constructor(fs, p) { this.fs = fs; this.n = 0; this.set(p || {}); }
  // A new temperature takes effect at the next strike (a ringing fork cannot jump in temperature);
  // a new rate of change continues smoothly from the present temperature.
  set(p) {
    const old = this.p, now = this.n / this.fs, Tnow = old ? this.T(now) : null;
    this.p = Object.assign({ fn: 440, dev: 150, a: -100, b: -0.2, T: 23, rate: 0, clock: 25, every: 12, tau: 8, snr: 30, hum: 0, level: -20, clang: true, seed: 1, vary: 0.35 }, old || {}, p);
    if (!this.r) { this.r = rng(this.p.seed); this.rn = rng(this.p.seed * 7919 + 13); this.spare = null; this.ph = 0; this.cph = 0; this.A = 0; this.C = 0; this.segs = [{ t0: 0, T0: this.p.T, rate: this.p.rate }]; this.pendT = null; }
    else {
      if (old.rate !== this.p.rate) this.seg(now, Tnow, this.p.rate);
      if (old.T !== this.p.T) this.pendT = this.p.T;
    }
    const P = this.p; this.A0 = Math.SQRT2 * Math.pow(10, P.level / 20); // amplitude of a sine at `level` dBFS rms
    this.nrms = isFinite(P.snr) ? Math.pow(10, (P.level - P.snr) / 20) : 0;
  }
  // temperature history: piecewise linear segments, so readings finished later still get the temperature of their own time
  seg(t0, T0, rate) { this.segs.push({ t0, T0, rate }); if (this.segs.length > 200) this.segs.splice(0, this.segs.length - 200); }
  T(t) { const S = this.segs; let s = S[0]; for (let i = S.length - 1; i >= 0; i--) if (S[i].t0 <= t) { s = S[i]; break; } return s.T0 + s.rate / 60 * (t - s.t0); }
  fAt(T) { const P = this.p, x = T - 20; return P.fn * (1 + P.dev * 1e-6) * (1 + P.a * 1e-6 * x + P.b * 1e-6 * x * x) / (1 + P.clock * 1e-6); } // as recorded
  fseen(t) { return this.fAt(this.T(t)); }
  g() { if (this.spare !== null) { const v = this.spare; this.spare = null; return v; } let u = 0; while (u === 0) u = this.rn(); const v = this.rn(), m = Math.sqrt(-2 * Math.log(u)); this.spare = m * Math.sin(TAU * v); return m * Math.cos(TAU * v); }
  strike() { const P = this.p; if (this.pendT != null) { this.seg(this.n / this.fs, this.pendT, P.rate); this.pendT = null; } this.A = this.A0 * (1 + P.vary * (2 * this.r() - 1)); this.ph = this.r(); this.C = P.clang ? 0.6 * this.A : 0; this.cph = this.r(); this.tS = this.n / this.fs; this.strikes = (this.strikes || 0) + 1; }
  fill(out) {
    const fs = this.fs, P = this.p, every = Math.round(P.every * fs), dA = Math.exp(-1 / (P.tau * fs)), dC = Math.exp(-1 / (0.12 * fs)), nr = this.nrms;
    let f = this.fseen(this.n / fs);
    for (let i = 0; i < out.length; i++) {
      if (this.n % every === Math.round(0.5 * fs) % every) this.strike();
      if ((this.n & 63) === 0) f = this.fseen(this.n / fs);
      const inc = f / fs;
      let s = this.A * (Math.sin(TAU * this.ph) + 0.03 * Math.sin(2 * TAU * this.ph));
      if (this.C > 1e-9) { s += this.C * Math.sin(TAU * this.cph); this.cph += 6.27 * inc; if (this.cph >= 1) this.cph -= Math.floor(this.cph); this.C *= dC; }
      this.ph += inc; if (this.ph >= 1) this.ph -= 1; this.A *= dA;
      if (P.hum) { const th = TAU * P.hum * this.n / fs; s += this.A0 * 0.03 * (Math.sin(th) + 0.5 * Math.sin(3 * th + 1) + 0.25 * Math.sin(5 * th + 2) + 0.12 * Math.sin(9 * th + 0.5)); }
      if (nr) s += nr * this.g();
      out[i] = s; this.n++;
    }
    return out;
  }
}

// ---------------- temperature model ----------------
// f(T) = F0·(1 + 1e-6·(c0 + c1·x + c2·x²)), x = T − Tm. c in ppm, ppm/K, ppm/K². Points: {f, sf, T, sT}.
// The slope has a weak prior (the material's coefficient ± 25 %) and, in the default mode, the curvature too
// (0 ± sb, about 0.3 ppm/K² for steel). So one point is enough to start, the uncertainty honestly includes the
// curvature that two points cannot see, and the data take over as soon as the points span a temperature range.
function solve(A, y) { // Gauss-Jordan with partial pivoting; returns { x, inv }
  const n = A.length, M = A.map((r, i) => r.concat(Array.from({ length: n }, (_, j) => +(i === j)), [y[i]]));
  for (let c = 0; c < n; c++) {
    let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    if (!(Math.abs(M[p][c]) > 1e-300)) return null; [M[c], M[p]] = [M[p], M[c]];
    const d = M[c][c]; for (let k = 0; k <= 2 * n; k++) M[c][k] /= d;
    for (let r = 0; r < n; r++) if (r !== c) { const m = M[r][c]; if (m) for (let k = 0; k <= 2 * n; k++) M[r][k] -= m * M[c][k]; }
  }
  return { x: M.map(r => r[2 * n]), inv: M.map(r => r.slice(n, 2 * n)) };
}
const Cal = {
  // prior: { a: ppm/K, sa: ppm/K }; nom: { f, T0, s0 (ppm) } for an uncalibrated fork; mode 'auto' | 'lin' | 'quad'
  // prior: { a, sa, sb } (ppm/K, ppm/K, ppm/K²); nom: { f, T0, s0 (ppm) } for an uncalibrated fork;
  // mode 'auto' (curvature with its prior) | 'lin' (straight line) | 'quad' (free curvature, needs 3 points)
  fit(pts, prior, mode, nom) {
    const n = pts.length, sb = mode === 'lin' ? 0 : mode === 'quad' && n >= 3 ? Infinity : prior.sb;
    if (!n) return { n: 0, F0: nom.f, Tm: nom.T0 == null ? 20 : nom.T0, c: [0, prior.a, 0], C: [[nom.s0 * nom.s0, 0, 0], [0, prior.sa * prior.sa, 0], [0, 0, sb > 0 && isFinite(sb) ? sb * sb : 0]], order: sb > 0 ? 2 : 1, chi2: 0, dof: 0, birge: 1, res: [], nominal: true };
    const F0 = pts.reduce((s, p) => s + p.f, 0) / n, Tm = pts.reduce((s, p) => s + p.T, 0) / n;
    const P = sb > 0 ? 3 : 2; let c = [0, prior.a, 0], out = null;
    for (let it = 0; it < 4; it++) {
      const A = Array.from({ length: P }, () => new Array(P).fill(0)), b = new Array(P).fill(0), rows = [];
      for (const p of pts) {
        const x = p.T - Tm, y = (p.f / F0 - 1) * 1e6, sl = c[1] + 2 * c[2] * x, s2 = Math.pow(p.sf / F0 * 1e6, 2) + Math.pow(sl * p.sT, 2);
        rows.push({ r: [1, x, x * x].slice(0, P), y, w: 1 / Math.max(s2, 1e-12), x });
      }
      const pri = [{ r: [0, 1, 0].slice(0, P), y: prior.a, w: 1 / (prior.sa * prior.sa) }];
      if (P === 3 && isFinite(sb)) pri.push({ r: [0, 0, 1], y: 0, w: 1 / (sb * sb) });
      for (const q of rows.concat(pri)) for (let i = 0; i < P; i++) { b[i] += q.w * q.r[i] * q.y; for (let k = 0; k < P; k++) A[i][k] += q.w * q.r[i] * q.r[k]; }
      const s = solve(A, b); if (!s) return out;
      c = [s.x[0], s.x[1], P > 2 ? s.x[2] : 0];
      // chi² of the data and its degrees of freedom: n minus the effective number of parameters (trace of the hat matrix)
      let chi2 = 0, peff = 0;
      for (const q of rows) { const m = c[0] + c[1] * q.x + c[2] * q.x * q.x; chi2 += q.w * (q.y - m) * (q.y - m);
        for (let i = 0; i < P; i++) for (let k = 0; k < P; k++) peff += q.w * q.r[i] * s.inv[i][k] * q.r[k]; }
      const dof = n - peff, birge = dof >= 1 ? Math.sqrt(Math.max(1, chi2 / dof)) : 1, C = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
      for (let i = 0; i < P; i++) for (let k = 0; k < P; k++) C[i][k] = s.inv[i][k] * birge * birge;
      const res = rows.map(q => { const sl = c[1] + 2 * c[2] * q.x, m = c[0] + c[1] * q.x + c[2] * q.x * q.x; return (q.y - m) / sl; });
      out = { n, F0, Tm, c, C, order: P - 1, chi2, dof, birge, res };
    }
    return out;
  },
  ppm(m, f) { return (f / m.F0 - 1) * 1e6; },
  f(m, T) { const x = T - m.Tm; return m.F0 * (1 + 1e-6 * (m.c[0] + m.c[1] * x + m.c[2] * x * x)); },
  // temperature from frequency, with the measurement part and the calibration part of the uncertainty
  T(m, f, sf) {
    const y = Cal.ppm(m, f), [c0, c1, c2] = m.c; let x;
    if (Math.abs(c2) > 0) { const d = c1 * c1 - 4 * c2 * (c0 - y); x = d >= 0 ? 2 * (y - c0) / (c1 + Math.sign(c1) * Math.sqrt(d)) : (y - c0) / c1; } else x = (y - c0) / c1;
    const sl = c1 + 2 * c2 * x, J = [-1 / sl, -x / sl, -x * x / sl];
    let vc = 0; for (let i = 0; i < 3; i++) for (let k = 0; k < 3; k++) vc += J[i] * m.C[i][k] * J[k];
    const sm = (sf || 0) / m.F0 * 1e6 / Math.abs(sl), sc = Math.sqrt(Math.max(0, vc));
    return { T: m.Tm + x, sT: Math.hypot(sm, sc), sTm: sm, sTc: sc, slope: sl * 1e-6 * m.F0, ppmK: sl };
  },
  // weighted mean of several readings (Birge-scaled when they scatter more than their error bars)
  mean(rs) {
    if (!rs.length) return null;
    let sw = 0, sf = 0; for (const r of rs) { const w = 1 / (r.sf * r.sf); sw += w; sf += w * r.f; }
    const f = sf / sw; let chi = 0; for (const r of rs) chi += Math.pow((r.f - f) / r.sf, 2);
    const birge = rs.length > 1 ? Math.sqrt(Math.max(1, chi / (rs.length - 1))) : 1;
    return { f, sf: birge / Math.sqrt(sw), n: rs.length, birge };
  }
};

return { Engine, ForkGen, Cal, Stage1, Stage2, fft, rng, DEF, _peakNu: peakNu, _crlb: crlb };
})();
if (typeof module !== 'undefined') module.exports = FT;
