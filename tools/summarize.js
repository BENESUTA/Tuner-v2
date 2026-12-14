// Summarise bench.js output files: RMS error, failures, calibration of the reported sigma, ratio to the CRLB.
// usage: node summarize.js <out1.json> [out2.json ...]
'use strict';
const fs = require('fs');
// JSON turns NaN into null; turn it back so a missing reading counts as a failure, not as zero error
const rows = process.argv.slice(2).flatMap(p => JSON.parse(fs.readFileSync(p, 'utf8'), (k, v) => (v === null && ['err', 'errC', 'sig', 'B', 'T'].includes(k)) ? NaN : v));
const by = new Map(); for (const r of rows) { if (!by.has(r.cond)) by.set(r.cond, []); by.get(r.cond).push(r); }
const rms = a => a.length ? Math.sqrt(a.reduce((s, x) => s + x * x, 0) / a.length) : NaN;
const med = a => { const b = a.slice().sort((x, y) => x - y); return b.length ? b[Math.floor(b.length / 2)] : NaN; };
const f = (x, d = 5) => x == null || !isFinite(x) ? '—' : x < 1e-3 ? x.toExponential(2) : x.toFixed(d);
console.log(['cond', 'n', 'new RMS c', 'fail', 'z RMS', '|z|>3', 'CRLB c', 'RMS/CRLB', 'model i', 'classic RMS c', 'fail'].join('\t'));
for (const [c, a] of [...by.entries()].sort((x, y) => x[0] - y[0])) {
  const okN = a.filter(r => Math.abs(r.err) < 50), okC = a.filter(r => Math.abs(r.errC) < 50);
  const z = okN.filter(r => r.sig > 0).map(r => r.err / r.sig);
  const cr = okN.filter(r => r.crlb).map(r => r.crlb);
  const ratio = cr.length ? rms(okN.filter(r => r.crlb).map(r => r.err)) / rms(cr) : null;
  console.log([a[0].name, a.length, f(rms(okN.map(r => r.err))), a.length - okN.length, f(rms(z), 2), z.filter(x => Math.abs(x) > 3).length,
    cr.length ? f(rms(cr)) : '—', ratio ? ratio.toFixed(2) : '—', a.filter(r => r.model === 'i').length,
    f(rms(okC.map(r => r.errC)), 4), a.length - okC.length].join('\t'));
}
