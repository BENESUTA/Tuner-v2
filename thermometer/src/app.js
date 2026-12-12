// ---------- page ----------
{
'use strict';
const $ = id => document.getElementById(id);
const LS = {
  get(k, d) { try { const v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
};
const fin = x => typeof x === 'number' && isFinite(x);
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

// ---------- language ----------
let LG = (() => { const h = location.hash.slice(1); if (h === 'en' || h === 'ja') return h; const v = LS.get('fth-lang', null); if (v === 'en' || v === 'ja') return v; return /^ja/i.test(navigator.language || '') ? 'ja' : 'en'; })();
const t = (k, ...a) => { const v = TX[LG][k]; return typeof v === 'function' ? v(...a) : v; };
const JA = {}, JAA = {};
document.querySelectorAll('[data-t]').forEach(el => { if (!(el.dataset.t in JA)) JA[el.dataset.t] = el.innerHTML; });
document.querySelectorAll('[data-ta]').forEach(el => { JAA[el.dataset.ta] = el.getAttribute('aria-label'); });

// ---------- writing to the DOM without layout churn ----------
const sv = (el, s) => { if (el._t === s) return; el._t = s; const n = el.firstChild; if (n && n.nodeType === 3 && !n.nextSibling) n.data = s; else el.textContent = s; };
const sh = (el, h) => { if (el._h === h) return; el._h = h; el.innerHTML = h; };
const sc = (el, c) => { if (el.className !== c) el.className = c; };
const SAID = new Set();
const say = (el, k, ...a) => { el._say = k ? [k, a] : null; SAID.add(el); sv(el, k ? t(k, ...a) : ''); };
const resay = () => SAID.forEach(el => { if (el._say) sv(el, t(el._say[0], ...el._say[1])); });
let armT = new Map(); // two-step buttons
const arm = (btn, msgEl, key, act) => {
  const restore = () => { btn.classList.remove('arm'); if (btn._orig != null) { btn.textContent = btn._orig; btn._orig = null; } };
  if (armT.has(btn)) { clearTimeout(armT.get(btn)); armT.delete(btn); restore(); if (msgEl) say(msgEl, null); act(); return; }
  btn.classList.add('arm'); if (msgEl) say(msgEl, key); else { btn._orig = btn.textContent; btn.textContent = t('again'); }
  armT.set(btn, setTimeout(() => { armT.delete(btn); restore(); if (msgEl && msgEl._say && msgEl._say[0] === key) say(msgEl, null); }, 4000));
};

// ---------- numbers ----------
const M = '−';
const fx = (x, d) => (x < 0 && Math.abs(x) >= 0.5 * Math.pow(10, -d) ? M : '') + Math.abs(x).toFixed(d);
const sg = (x, d) => (x < 0 && Math.abs(x) >= 0.5 * Math.pow(10, -d) ? M : '+') + Math.abs(x).toFixed(d);
const dig = s => clamp(Math.ceil(-Math.log10(Math.max(s, 1e-12)) + 0.15), 0, 7); // decimals that show s to ~1 significant digit
const sig = s => !fin(s) ? '-' : s >= 9.95 ? s.toFixed(0) : s.toFixed(clamp(dig(s) + 1, 0, 8)); // ~2 significant digits
const decT = sT => clamp(dig(sT), 1, 3);
const decF = sf => clamp(dig(sf) + 1, 3, 7);
const pad2 = n => String(n).padStart(2, '0');
const hms = ms => { const d = new Date(ms); return pad2(d.getHours()) + ':' + pad2(d.getMinutes()) + ':' + pad2(d.getSeconds()); };
const mdhm = ms => { const d = new Date(ms); return (d.getMonth() + 1) + '/' + d.getDate() + ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes()); };
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// ---------- forks (profiles) and their calibration ----------
const MAT = { steel: { a: -100, sa: 25, sb: 0.3 }, al: { a: -200, sa: 60, sb: 0.6 } };
const newId = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
const defProfile = (name, f) => ({ id: newId(), name, fnom: f || 440, mat: 'steel', a: -100, mode: 'auto', pts: [], base: null, rz: [] });
function cleanProfile(p) {
  if (!p || typeof p !== 'object') return null;
  const q = { id: typeof p.id === 'string' && p.id ? p.id.slice(0, 40) : newId(), name: String(p.name || 'Fork').slice(0, 40),
    fnom: fin(p.fnom) && p.fnom >= 20 && p.fnom <= 20000 ? p.fnom : 440, mat: ['steel', 'al', 'custom'].includes(p.mat) ? p.mat : 'steel',
    a: fin(p.a) && p.a !== 0 ? clamp(p.a, -5000, 5000) : -100, mode: ['auto', 'lin', 'quad'].includes(p.mode) ? p.mode : 'auto', pts: [], base: null, rz: Array.isArray(p.rz) ? p.rz.slice(-50) : [] };
  if (Array.isArray(p.pts)) for (const x of p.pts) if (x && fin(x.f) && x.f > 0 && fin(x.sf) && x.sf > 0 && fin(x.T) && fin(x.sT) && x.sT > 0) q.pts.push({ f: x.f, sf: x.sf, T: x.T, sT: x.sT, at: fin(x.at) ? x.at : 0, fs: fin(x.fs) ? x.fs : 0, n: fin(x.n) ? x.n : 1 });
  if (p.base && fin(p.base.f)) q.base = { f: p.base.f, at: fin(p.base.at) ? p.base.at : 0 };
  return q;
}
let DB = LS.get('fth-db', null);
DB = DB && Array.isArray(DB.list) ? { v: 1, cur: DB.cur, list: DB.list.map(cleanProfile).filter(Boolean) } : null;
if (!DB || !DB.list.length) DB = { v: 1, cur: null, list: [defProfile(TX[LG].fork_default, 440)] };
if (!DB.list.some(p => p.id === DB.cur)) DB.cur = DB.list[0].id;
const prof = () => DB.list.find(p => p.id === DB.cur) || DB.list[0];
let MC = null;
const saveDB = () => { MC = null; LS.set('fth-db', DB); };
const prior = p => p.mat === 'custom' ? { a: p.a, sa: Math.max(5, 0.25 * Math.abs(p.a)), sb: Math.max(0.05, 0.003 * Math.abs(p.a)) } : MAT[p.mat] || MAT.steel;
function model() {
  const p = prof(); if (MC && MC.id === p.id) return MC.m;
  let m = FT.Cal.fit(p.pts, prior(p), p.mode, { f: p.fnom, T0: 20, s0: 1000 });
  if (!m) m = FT.Cal.fit([], prior(p), p.mode, { f: p.fnom, T0: 20, s0: 1000 });
  MC = { id: p.id, m }; return m;
}
const Tof = (f, sf) => FT.Cal.T(model(), f, sf);

// ---------- readings ----------
let LOG = LS.get('fth-log', []); if (!Array.isArray(LOG)) LOG = [];
LOG = LOG.filter(e => e && fin(e.f) && fin(e.sf) && fin(e.at));
const saveLog = () => { if (LOG.length > 2000) LOG.splice(0, LOG.length - 2000); LS.set('fth-log', LOG); };
const mine = () => { const id = prof().id; return LOG.filter(e => e.pid === id); };

// ---------- settings ----------
const SET_IDS = ['s-range', 's-skip', 's-tmax', 's-fc', 's-sus', 'hist-range', 'g-T', 'g-rate', 'g-every', 'g-tau', 'g-snr', 'g-hum', 'c-sT', 'c-n', 'f-fast'];
{ const v = LS.get('fth-set', null); if (v) for (const k of SET_IDS) if (k in v) { const el = $(k); if (el.type === 'checkbox') el.checked = !!v[k]; else el.value = v[k]; } }
const remember = () => { const v = {}; for (const k of SET_IDS) { const el = $(k); v[k] = el.type === 'checkbox' ? el.checked : el.value; } LS.set('fth-set', v); };
const S = () => ({ range: $('s-range').value, skip: +$('s-skip').value, Tmax: +$('s-tmax').value, fc2: +$('s-fc').value, sustain: $('s-sus').checked });
const engOpts = () => { const s = S(), p = prof(); return { fnom: p.fnom, range: s.range === 'auto' ? 3 : +s.range, auto: s.range === 'auto', skip: s.skip, Tmax: s.Tmax, fc2: s.fc2, sustain: s.sustain }; };
const G = () => ({ fn: prof().fnom, T: fin(+$('g-T').value) ? +$('g-T').value : 23, rate: +$('g-rate').value, every: +$('g-every').value, tau: +$('g-tau').value, snr: +$('g-snr').value, hum: +$('g-hum').value });

// ---------- audio ----------
let E = null, FSr = 48000, mode = 'gen', running = false, gen = null, fileBuf = null, fileFS = 48000, filePos = 0, timer = null;
let actx = null, nextPlay = 0, t0 = 0, produced = 0, mic = null, wall0 = 0, runId = 0, wl = null;
function audio() { if (!actx) { try { actx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { return null; } } if (actx.state === 'suspended') actx.resume().catch(() => {}); return actx; }
function play(buf) {
  const mon = mode === 'gen' ? $('g-mon').checked : mode === 'file' ? $('f-mon').checked && !$('f-fast').checked : false;
  if (!mon || !actx || actx.state !== 'running') return;
  const b = actx.createBuffer(1, buf.length, FSr); b.copyToChannel(buf, 0);
  const s = actx.createBufferSource(); s.buffer = b; const g = actx.createGain(); g.gain.value = 0.8; s.connect(g).connect(actx.destination);
  const tt = Math.max(nextPlay, actx.currentTime + 0.06); s.start(tt); nextPlay = tt + buf.length / FSr;
}
async function wake(on) {
  try {
    if (on && 'wakeLock' in navigator && !wl) { wl = await navigator.wakeLock.request('screen'); wl.addEventListener('release', () => { wl = null; }); }
    else if (!on && wl) { const w = wl; wl = null; await w.release(); }
  } catch (e) { wl = null; }
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && running) wake(true); });

function newEngine(fs) { FSr = fs; E = new FT.Engine(fs, engOpts()); wall0 = Date.now(); runId++; liveSeries = null; }
function fileChunk(buf) { const d = fileBuf, n = Math.min(buf.length, d.length - filePos); buf.set(d.subarray(filePos, filePos + n)); filePos += n; return n; }
function tick() {
  const want = Math.floor((performance.now() - t0) / 1000 * FSr); let need = want - produced;
  if (need > FSr * 0.3) { produced = want - Math.floor(FSr * 0.3); need = Math.floor(FSr * 0.3); }
  while (need >= 1024) {
    const n = Math.min(need, 4096), buf = new Float32Array(n);
    if (mode === 'gen') gen.fill(buf);
    else { const k = fileChunk(buf); if (k < n) { E.push(buf.subarray(0, k)); play(buf.subarray(0, k)); fileEnd(); return; } }
    E.push(buf); play(buf); produced += n; need -= n;
  }
}
function fastFile() {
  const tEnd = performance.now() + 30, buf = new Float32Array(8192);
  while (performance.now() < tEnd) { const k = fileChunk(buf); E.push(buf.subarray(0, k)); if (k < buf.length) { fileEnd(); return; } }
  timer = setTimeout(fastFile, 0);
}
function fileEnd() { if (timer) { clearInterval(timer); clearTimeout(timer); } timer = null; E.flush(); pull(); running = false; setGo(); say($('st'), 'st_file_end'); wake(false); }
function feedStart() { t0 = performance.now(); produced = 0; nextPlay = 0; timer = setInterval(tick, 20); }
async function start() {
  stop(true);
  if (mode === 'gen') { gen = new FT.ForkGen(48000, G()); newEngine(48000); if ($('g-mon').checked) audio(); feedStart(); }
  else if (mode === 'file') {
    if (!fileBuf) { say($('st'), 'hint_file'); $('d-src').open = true; $('fi').focus(); return; }
    filePos = 0; newEngine(fileFS);
    if ($('f-fast').checked) timer = setTimeout(fastFile, 0); else { if ($('f-mon').checked) audio(); feedStart(); }
  } else {
    say($('mic-msg'), null); sc($('mic-msg'), 'msg');
    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw new Error(t('mic_api'));
      const want = $('m-dev').value, base = { echoCancellation: false, noiseSuppression: false, autoGainControl: false };
      let stream;
      try { stream = await navigator.mediaDevices.getUserMedia({ audio: want ? Object.assign({ deviceId: { exact: want } }, base) : base }); }
      catch (e) { if (!want || !/Overconstrained|NotFound/.test(e && e.name || '')) throw e; stream = await navigator.mediaDevices.getUserMedia({ audio: base }); $('m-dev').value = ''; }
      let ctx; try { ctx = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'interactive' }); } catch (e) { ctx = new (window.AudioContext || window.webkitAudioContext)(); }
      await ctx.resume();
      const src = ctx.createMediaStreamSource(stream), mute = ctx.createGain(); mute.gain.value = 0; mute.connect(ctx.destination);
      newEngine(ctx.sampleRate); let node;
      try {
        const code = "registerProcessor('cap',class extends AudioWorkletProcessor{constructor(){super();this.b=new Float32Array(2048);this.n=0}process(i){const a=i[0][0];if(a){for(let j=0;j<a.length;j++){this.b[this.n++]=a[j];if(this.n===2048){this.port.postMessage(this.b);this.b=new Float32Array(2048);this.n=0}}}return true}})";
        await ctx.audioWorklet.addModule(URL.createObjectURL(new Blob([code], { type: 'text/javascript' })));
        node = new AudioWorkletNode(ctx, 'cap'); node.port.onmessage = e => { if (E) E.push(e.data); };
      } catch (e) {
        node = ctx.createScriptProcessor(2048, 1, 1);
        node.onaudioprocess = ev => { if (E) E.push(new Float32Array(ev.inputBuffer.getChannelData(0))); };
      }
      src.connect(node); node.connect(mute);
      mic = { stream, ctx, node };
      const track = stream.getAudioTracks()[0];
      say($('mic-msg'), 'mic_on', track && track.label || t('mic_default'), Math.round(ctx.sampleRate));
      listMics();
    } catch (err) {
      $('d-src').open = true; sc($('mic-msg'), 'msg warn'); say($('mic-msg'), 'mic_err', err && err.message || err);
      say($('st'), 'st_mic_ng'); running = false; setGo(); return;
    }
  }
  running = true; setGo(); wake(true); renderCal();
}
function stop(quiet) {
  if (timer) { clearInterval(timer); clearTimeout(timer); } timer = null;
  if (mic) { mic.stream.getTracks().forEach(x => x.stop()); if (mic.node.port) mic.node.port.onmessage = null; else mic.node.onaudioprocess = null; mic.ctx.close(); mic = null; }
  if (E && running) { E.flush(); pull(); }
  running = false; setGo(); wake(false); if (!quiet) say($('st'), 'st_stopped');
}
let micPref = LS.get('fth-mic', '');
async function listMics() {
  const sel = $('m-dev'), cur = sel.options.length ? sel.value : micPref;
  let all = []; try { if (navigator.mediaDevices && navigator.mediaDevices.enumerateDevices) all = await navigator.mediaDevices.enumerateDevices(); } catch (e) {}
  const devs = all.filter(d => d.kind === 'audioinput' && d.deviceId && d.deviceId !== 'default');
  sel.textContent = ''; sel.add(new Option(t('mic_default'), ''));
  devs.forEach((d, i) => sel.add(new Option(d.label || t('mic_n', i + 1), d.deviceId)));
  if (cur && !devs.some(d => d.deviceId === cur)) sel.add(new Option(t('mic_saved'), cur));
  sel.value = cur;
}
$('m-dev').addEventListener('change', () => { LS.set('fth-mic', $('m-dev').value); if (mode === 'mic' && running) start(); });
if (navigator.mediaDevices && navigator.mediaDevices.addEventListener) navigator.mediaDevices.addEventListener('devicechange', listMics);
async function loadFile(f) {
  if (!f) return; say($('file-msg'), 'file_loading');
  try {
    const ab = await f.arrayBuffer(), c = audio() || new (window.OfflineAudioContext || window.webkitOfflineAudioContext)(1, 1, 48000);
    const b = await c.decodeAudioData(ab);
    const d = new Float32Array(b.length); for (let ch = 0; ch < b.numberOfChannels; ch++) { const x = b.getChannelData(ch); for (let i = 0; i < d.length; i++) d[i] += x[i] / b.numberOfChannels; }
    fileBuf = d; fileFS = b.sampleRate; say($('file-msg'), 'file_ok', f.name, (d.length / fileFS).toFixed(1), fileFS);
    if (mode !== 'file') { $('src-file').checked = true; $('src-file').dispatchEvent(new Event('change')); }
    start();
  } catch (e) { say($('file-msg'), 'file_ng', e && e.message || e); }
}
$('fi').addEventListener('change', () => loadFile($('fi').files[0]));
{ const dz = $('drop');
  dz.addEventListener('dragover', e => { e.preventDefault(); dz.classList.add('on'); });
  dz.addEventListener('dragleave', () => dz.classList.remove('on'));
  dz.addEventListener('drop', e => { e.preventDefault(); dz.classList.remove('on'); loadFile(e.dataTransfer.files[0]); }); }

const setGo = () => sv($('go'), t(running ? 'stop' : 'start'));
const srcHead = () => sv($('src-h'), t('h_' + mode));
$('go').addEventListener('click', () => { running ? stop() : start(); });
document.querySelectorAll('input[name=src]').forEach(r => r.addEventListener('change', () => {
  mode = r.value; stop(true); for (const m of ['gen', 'mic', 'file']) $('p-' + m).classList.toggle('hide', m !== mode);
  srcHead(); $('d-src').open = true; $('truth').classList.toggle('hide', mode !== 'gen'); $('c-true').classList.toggle('hide', mode !== 'gen');
  say($('st'), 'hint_' + mode); if (mode === 'mic') listMics();
}));

// ---------- results ----------
let liveSeries = null;
function pull() {
  if (!E) return 0; const rs = E.take(); if (!rs.length) return 0;
  const p = prof();
  for (const r of rs) {
    LOG.push({ at: Math.round(wall0 + r.t * 1000), f: r.f, sf: r.sf, sfs: r.sfs, len: +r.len.toFixed(2), snr: +r.snr.toFixed(1), dr: r.drift, sdr: fin(r.sdrift) ? r.sdrift : null,
      sys: !!r.sys, step: !!r.step, k: r.k, src: mode, pid: p.id, run: runId, fs: FSr, tT: mode === 'gen' && gen ? +gen.T(r.t).toFixed(4) : null });
  }
  saveLog(); logDirty = histDirty = true; return rs.length;
}
const runEntries = () => { const id = prof().id; return LOG.filter(e => e.pid === id && e.run === runId); };

// ---------- readout ----------
let logDirty = true, histDirty = true;
function current() {
  const L = E && E.live, live = !!(L && L.ok && !L.done && E.seg);
  if (live) return { f: L.f, sf: L.sf, dr: L.drift, sdr: L.sdrift, live: true, at: wall0 + L.t * 1000, t: L.t };
  const r = runEntries(), e = r[r.length - 1];
  return e ? { f: e.f, sf: e.sf, dr: e.dr, sdr: e.sdr, live: false, at: e.at, e } : null;
}
function readout() {
  const m = model(), cur = current(), st = E ? E.state() : null, p = prof();
  sv($('cal-badge'), m.nominal ? t('cal_none') : t('cal_n', m.n)); sc($('cal-badge'), m.nominal ? 'badge' : 'badge on');
  if (!cur) {
    sv($('tv'), '--'); sv($('mini'), '--'); say($('tsig'), running ? 'r_wait' : 'r_stopped'); sv($('tsig2'), ''); sv($('live-tag'), ''); sv($('fv'), '--'); sv($('fsig'), '');
    say($('dT'), p.base ? 'dT_none' : 'dT_nobase'); sv($('k-drift'), '-'); sv($('k-sens'), '-'); $('base-set').disabled = true;
  } else {
    const r = Tof(cur.f, cur.sf), d = decT(r.sT);
    sv($('tv'), fx(r.T, d)); sv($('mini'), fx(r.T, d));
    $('tsig')._say = null; sv($('tsig'), t('r_pm', sig(r.sT))); sv($('tsig2'), t('r_pm2', sig(r.sTm), sig(r.sTc))); sv($('live-tag'), cur.live ? t('r_live') : '');
    sv($('fv'), cur.f.toFixed(decF(cur.sf))); sv($('fsig'), '± ' + sig(cur.sf));
    if (p.base) { const b = Tof(p.base.f, 0), dd = r.T - b.T; $('dT')._say = null; sv($('dT'), t('dT', sg(dd, clamp(dig(r.sTm), 1, 4)))); } else say($('dT'), 'dT_nobase');
    const kmin = fin(cur.dr) && r.slope ? cur.dr / r.slope * 60 : NaN, skmin = fin(cur.sdr) && r.slope ? Math.abs(cur.sdr / r.slope * 60) : NaN;
    if (fin(kmin) && fin(skmin) && Math.abs(cur.dr) > 2 * cur.sdr) sv($('k-drift'), t('kd', sg(kmin, clamp(dig(skmin), 1, 4)), sig(skmin))); else sv($('k-drift'), t('kd_none'));
    sv($('k-sens'), t('sens', fx(r.slope, 5), fx(r.ppmK, 1)));
    $('base-set').disabled = false;
  }
  if (!st || !running) sv($('k-strike'), '-');
  else if (!st.locked) sv($('k-strike'), t('ks_search'));
  else if (!st.seg) sv($('k-strike'), t('ks_idle'));
  else if (st.seg.skipLeft > 0) sv($('k-strike'), t('ks_settle', st.seg.skipLeft.toFixed(1)));
  else sv($('k-strike'), t('ks_meas', st.seg.el.toFixed(1), st.seg.inBlock.toFixed(1)));
  sv($('k-snr'), st && running && st.locked && st.snr != null ? Math.round(st.snr) + ' dB' : '-');
  // mean of the latest readings in this run
  const rr = runEntries().slice(-5), mm = FT.Cal.mean(rr);
  if (mm) { const r = Tof(mm.f, mm.sf); sv($('av'), fx(r.T, decT(r.sTm)) + ' °C'); sv($('avs'), t('avs', mm.n, sig(r.sTm))); } else { sv($('av'), '--'); sv($('avs'), ''); }
  // truth of the test signal
  if (mode === 'gen' && gen && E) {
    sv($('trv'), gen.T(E.t).toFixed(3) + ' °C');
    if (cur) { const tt = cur.live ? gen.T(cur.t) : cur.e && fin(cur.e.tT) ? cur.e.tT : null, r = Tof(cur.f, cur.sf); sv($('tre'), tt == null ? '' : t('tre', sg(r.T - tt, 3))); } else sv($('tre'), '');
  } else { sv($('trv'), '--'); sv($('tre'), ''); }
  // top bar
  if (running && E) {
    if (!st.locked) { const [lo, hi] = E.range(); say($('st'), E.o.auto ? 'st_search_auto' : 'st_search', lo.toFixed(0), hi.toFixed(0)); }
    else if (!st.seg) say($('st'), 'st_idle', st.f.toFixed(2));
    else if (st.seg.skipLeft > 0) say($('st'), 'st_settle');
    else say($('st'), 'st_meas', st.seg.inBlock.toFixed(1));
  }
}
$('base-set').addEventListener('click', () => { const cur = current(); if (!cur) return; prof().base = { f: cur.f, at: Date.now() }; saveDB(); readout(); });

// ---------- calibration panel ----------
function renderProfiles() {
  const sel = $('p-sel'), p = prof();
  sel.textContent = ''; for (const q of DB.list) sel.add(new Option(q.name + ' · ' + q.fnom + ' Hz', q.id)); sel.value = p.id;
  if (document.activeElement !== $('p-name')) $('p-name').value = p.name;
  if (document.activeElement !== $('p-f')) $('p-f').value = p.fnom;
  $('p-mat').value = p.mat; $('p-mode').value = p.mode;
  $('p-a').disabled = p.mat !== 'custom'; if (document.activeElement !== $('p-a')) $('p-a').value = p.mat === 'custom' ? p.a : MAT[p.mat].a;
  renderCal();
}
function renderCal() {
  const p = prof(), m = model(), tb = $('c-tab').tBodies[0];
  let h;
  if (m.nominal) h = t('cs_none', p.fnom, prior(p).a);
  else if (m.n === 1) h = t('cs_one', p.pts[0].T.toFixed(2), prior(p).a);
  else {
    const Ts = p.pts.map(x => x.T), lo = Math.min(...Ts).toFixed(1), hi = Math.max(...Ts).toFixed(1), rms = Math.sqrt(m.res.reduce((a, b) => a + b * b, 0) / m.res.length);
    const sa = Math.sqrt(m.C[1][1]), d = clamp(dig(sa), 0, 3);
    h = m.order === 2 ? t('cs_many', m.n, lo, hi, fx(m.c[1], d), sig(sa), fx(m.c[2], clamp(dig(Math.sqrt(m.C[2][2])), 2, 4)), sig(Math.sqrt(m.C[2][2])), sig(rms)) : t('cs_lin', m.n, lo, hi, fx(m.c[1], d), sig(sa), sig(rms));
    if (m.n === 2 && p.mode !== 'lin') h += t('cs_two');
    if (m.birge > 1.5) h += t('cs_birge', m.birge.toFixed(1));
  }
  const fss = p.pts.map(x => x.fs).filter(x => x > 0);
  if (fss.length && E && running && fss.every(x => Math.abs(x - FSr) > 0.5)) h += t('cs_fs', fss[fss.length - 1], FSr);
  sh($('cal-stat'), h);
  sv($('cal-sub'), t('sub_cal', p.name, m.nominal ? t('cal_none') : t('cal_n', m.n)));
  // table
  const rows = p.pts.map((x, i) => ({ x, i })).sort((a, b) => a.x.T - b.x.T);
  tb.innerHTML = rows.map(({ x, i }) => `<tr><td>${i + 1}</td><td>${x.at ? mdhm(x.at) : '-'}</td><td>${x.T.toFixed(2)}</td><td>${x.f.toFixed(decF(x.sf))}</td><td>${sig(x.sf)}</td><td>${m.res && fin(m.res[i]) ? sg(m.res[i], 3) : '-'}</td><td><button type="button" data-del="${i}">${esc(t('del'))}</button></td></tr>`).join('');
}
$('c-tab').addEventListener('click', e => {
  const b = e.target.closest('button[data-del]'); if (!b) return;
  arm(b, null, null, () => { const p = prof(), i = +b.dataset.del; if (i >= 0 && i < p.pts.length) { p.pts.splice(i, 1); saveDB(); renderCal(); logDirty = histDirty = true; } });
});
const nRecent = () => { const n = +$('c-n').value, r = mine(); return r.slice(-n); };
$('c-add').addEventListener('click', () => {
  const T = parseFloat($('c-T').value), sT = Math.max(0.001, parseFloat($('c-sT').value) || 0.1), rs = nRecent();
  sc($('c-msg'), 'msg warn');
  if (!rs.length) { say($('c-msg'), 'c_need'); return; }
  if (!fin(T)) { say($('c-msg'), 'c_needT'); $('c-T').focus(); return; }
  const mm = FT.Cal.mean(rs), p = prof();
  p.pts.push({ f: mm.f, sf: mm.sf, T, sT, at: Date.now(), fs: rs[rs.length - 1].fs || FSr, n: mm.n });
  saveDB(); renderCal(); logDirty = histDirty = true;
  const age = (Date.now() - rs[0].at) / 60000, sl = Math.abs(Tof(mm.f, 0).slope) || 1e-9, fsArr = rs.map(e => e.f), spread = (Math.max(...fsArr) - Math.min(...fsArr)) / sl;
  const extra = [];
  if (rs.length > 1 && spread > Math.max(0.05, sT)) extra.push(t('c_spread', rs.length, spread.toFixed(2)));
  if (age > 10) extra.push(t('c_old', Math.round(age)));
  sc($('c-msg'), extra.length ? 'msg warn' : 'msg okm'); const m0 = $('c-msg'); m0._say = null; SAID.add(m0);
  sv(m0, [t('c_added', T.toFixed(2), mm.f.toFixed(decF(mm.sf)), mm.n)].concat(extra).join(' '));
});
$('c-rezero').addEventListener('click', () => {
  const p = prof(), rs = nRecent(), T = parseFloat($('c-T').value);
  sc($('c-msg'), 'msg warn');
  if (!p.pts.length) { say($('c-msg'), 'c_rez_need'); return; }
  if (!rs.length) { say($('c-msg'), 'c_need'); return; }
  if (!fin(T)) { say($('c-msg'), 'c_needT'); $('c-T').focus(); return; }
  arm($('c-rezero'), $('c-msg'), 'c_rez_arm', () => {
    const mm = FT.Cal.mean(rs), k = mm.f / FT.Cal.f(model(), T);
    for (const x of p.pts) { x.f *= k; x.sf *= k; x.fs = rs[rs.length - 1].fs || x.fs; }
    p.rz.push({ at: Date.now(), k, T }); saveDB(); renderCal(); logDirty = histDirty = true;
    sc($('c-msg'), 'msg okm'); say($('c-msg'), 'c_rez_done', sg((k - 1) * 1e6, 2));
  });
});
$('c-true').addEventListener('click', () => { if (gen && E) $('c-T').value = gen.T(E.t).toFixed(3); else $('c-T').value = (+$('g-T').value).toFixed(2); });
const profChanged = (fnomChanged) => {
  saveDB(); renderProfiles(); logDirty = histDirty = true;
  if (E) { pull(); E.set(engOpts()); }
  if (fnomChanged && gen) gen.set({ fn: prof().fnom });
};
$('p-sel').addEventListener('change', () => { if (E) pull(); DB.cur = $('p-sel').value; say($('c-msg'), null); profChanged(true); });
$('p-name').addEventListener('input', () => { const p = prof(); p.name = $('p-name').value.slice(0, 40) || '-'; saveDB(); const o = $('p-sel').selectedOptions[0]; if (o) o.text = p.name + ' · ' + p.fnom + ' Hz'; sv($('cal-sub'), t('sub_cal', p.name, model().nominal ? t('cal_none') : t('cal_n', model().n))); });
$('p-f').addEventListener('change', () => { const v = parseFloat($('p-f').value), p = prof(); if (fin(v) && v >= 40 && v <= 5000) { if (E) pull(); p.fnom = v; profChanged(true); } else $('p-f').value = p.fnom; });
$('p-mat').addEventListener('change', () => { const p = prof(), v = $('p-mat').value; if (v === 'custom' && p.mat !== 'custom') p.a = MAT[p.mat] ? MAT[p.mat].a : p.a; p.mat = v; profChanged(false); });
$('p-a').addEventListener('change', () => { const p = prof(), v = parseFloat($('p-a').value); if (p.mat === 'custom' && fin(v) && v !== 0) { p.a = clamp(v, -5000, 5000); profChanged(false); } else $('p-a').value = p.mat === 'custom' ? p.a : MAT[p.mat].a; });
$('p-mode').addEventListener('change', () => { prof().mode = $('p-mode').value; profChanged(false); });
$('p-new').addEventListener('click', () => { if (E) pull(); const p = defProfile(t('fork_name', DB.list.length + 1), 440); DB.list.push(p); DB.cur = p.id; profChanged(true); $('p-name').focus(); $('p-name').select(); });
$('p-del').addEventListener('click', () => {
  sc($('p-msg'), 'msg warn');
  if (DB.list.length <= 1) { say($('p-msg'), 'p_last'); return; }
  arm($('p-del'), $('p-msg'), 'p_del_arm', () => {
    const id = prof().id; DB.list = DB.list.filter(p => p.id !== id); DB.cur = DB.list[0].id; LOG = LOG.filter(e => e.pid !== id); saveLog();
    profChanged(true); sc($('p-msg'), 'msg okm'); say($('p-msg'), 'p_deleted');
  });
});
function download(name, mime, text) {
  const a = document.createElement('a'), url = URL.createObjectURL(new Blob([text], { type: mime }));
  a.href = url; a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(url); a.remove(); }, 1000);
}
const stamp = () => { const d = new Date(); return d.getFullYear() + pad2(d.getMonth() + 1) + pad2(d.getDate()) + '-' + pad2(d.getHours()) + pad2(d.getMinutes()); };
const fileSafe = s => String(s).replace(/[^\p{L}\p{N} ._-]+/gu, '').trim().replace(/\s+/g, '-') || 'fork';
$('p-export').addEventListener('click', () => { download('tuning-fork-thermometer-' + stamp() + '.json', 'application/json', JSON.stringify({ app: 'tuning-fork-thermometer', v: 1, list: DB.list }, null, 1)); sc($('p-msg'), 'msg okm'); say($('p-msg'), 'p_exported'); });
$('p-import').addEventListener('click', () => $('p-file').click());
$('p-file').addEventListener('change', async () => {
  const f = $('p-file').files[0]; if (!f) return; sc($('p-msg'), 'msg warn');
  try {
    const j = JSON.parse(await f.text()), arr = Array.isArray(j) ? j : j && Array.isArray(j.list) ? j.list : null;
    if (!arr) throw new Error('format'); const ok = arr.map(cleanProfile).filter(Boolean); if (!ok.length) throw new Error('empty');
    for (const q of ok) { const i = DB.list.findIndex(p => p.id === q.id); if (i >= 0) DB.list[i] = q; else DB.list.push(q); }
    DB.cur = ok[0].id; profChanged(true); sc($('p-msg'), 'msg okm'); say($('p-msg'), 'p_imported', ok.length);
  } catch (e) { say($('p-msg'), 'p_import_ng', e && e.message || e); }
  $('p-file').value = '';
});

// ---------- settings and generator ----------
for (const id of ['s-range', 's-skip', 's-tmax', 's-fc', 's-sus']) $(id).addEventListener('change', () => { remember(); if (E) { pull(); E.set(engOpts()); } });
const snrLabel = () => sv($('g-snr-v'), $('g-snr').value + ' dB');
snrLabel();
for (const id of ['g-T', 'g-rate', 'g-every', 'g-tau', 'g-snr', 'g-hum']) $(id).addEventListener(id === 'g-snr' ? 'input' : 'change', () => { snrLabel(); remember(); if (gen) { const g = G(); gen.set({ T: g.T, rate: g.rate, every: g.every, tau: g.tau, snr: g.snr, hum: g.hum }); } });
for (const id of ['c-sT', 'c-n', 'hist-range', 'f-fast']) $(id).addEventListener('change', () => { remember(); histDirty = true; });
$('g-mon').addEventListener('change', () => { if ($('g-mon').checked) audio(); });
$('f-mon').addEventListener('change', () => { if ($('f-mon').checked) audio(); });

// ---------- readings table and CSV ----------
function renderLog() {
  const r = mine(), tb = $('log-tab').tBodies[0], m = model(), rows = [];
  sv($('log-sub'), t('log_n', r.length));
  for (let i = r.length - 1; i >= 0 && rows.length < 300; i--) {
    const e = r[i], x = FT.Cal.T(m, e.f, e.sf), notes = [];
    if (e.src === 'gen') notes.push(t('n_test')); else if (e.src === 'file') notes.push(t('n_file'));
    if (e.k) notes.push(t('n_k', e.k));
    if (e.step) notes.push(t('n_step')); else if (e.sys && fin(e.dr) && x.slope) notes.push(t('n_drift', sg(e.dr / x.slope * 60, 2)));
    if (e.snr < 20) notes.push(t('n_weak'));
    rows.push(`<tr><td>${hms(e.at)}</td><td>${fx(x.T, decT(x.sT))}</td><td>${sig(x.sT)}</td><td>${e.f.toFixed(decF(e.sf))}</td><td>${sig(e.sf)}</td><td>${e.len.toFixed(1)}</td><td>${Math.round(e.snr)}</td><td class="note">${esc(notes.join(' · '))}</td></tr>`);
  }
  tb.innerHTML = rows.join('');
}
$('log-csv').addEventListener('click', () => {
  const p = prof(), m = model(), r = mine();
  const head = ['time', 'fork', 'f_Hz', 'sf_Hz', 'sf_stat_Hz', 'T_C', 'sT_K', 'sT_meas_K', 'sT_cal_K', 'length_s', 'snr_dB', 'drift_Hz_per_s', 'drift_sigma', 'drift_flag', 'part', 'source', 'sample_rate', 'true_T_C'];
  const q = s => /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  const lines = [head.join(',')].concat(r.map(e => { const x = FT.Cal.T(m, e.f, e.sf);
    return [new Date(e.at).toISOString(), q(p.name), e.f.toFixed(9), e.sf.toExponential(4), fin(e.sfs) ? e.sfs.toExponential(4) : '', x.T.toFixed(5), x.sT.toExponential(3), x.sTm.toExponential(3), x.sTc.toExponential(3),
      e.len, e.snr, fin(e.dr) ? e.dr.toExponential(4) : '', fin(e.sdr) ? e.sdr.toExponential(3) : '', e.sys ? 1 : 0, e.k || 0, e.src, e.fs || '', fin(e.tT) ? e.tT : ''].join(','); }));
  download('fork-' + fileSafe(p.name) + '-' + stamp() + '.csv', 'text/csv', '﻿' + lines.join('\r\n') + '\r\n');
});
$('log-clear').addEventListener('click', () => {
  const b = $('log-clear');
  arm(b, $('log-msg'), 'log_clear_arm', () => { const id = prof().id; LOG = LOG.filter(e => e.pid !== id); saveLog(); logDirty = histDirty = true; });
});

// ---------- charts ----------
const css = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
function colors() { return { ink: css('--ink'), bg: css('--bg'), mut: css('--mut'), ln: css('--ln'), acc: '#ff4a1c' }; }
function prep(cv) {
  const r = cv.getBoundingClientRect(), d = window.devicePixelRatio || 1, W = Math.max(1, Math.round(r.width)), H = Math.max(1, Math.round(r.height));
  if (cv.width !== Math.round(W * d) || cv.height !== Math.round(H * d)) { cv.width = Math.round(W * d); cv.height = Math.round(H * d); }
  const c = cv.getContext('2d'); c.setTransform(d, 0, 0, d, 0, 0); c.clearRect(0, 0, W, H); c.font = '12px "Instrument Sans","Noto Sans JP",system-ui,sans-serif'; c.textBaseline = 'middle';
  return { c, W, H };
}
function nice(x) { const p = Math.pow(10, Math.floor(Math.log10(x))), m = x / p; return (m < 1.5 ? 1 : m < 3.5 ? 2 : m < 7.5 ? 5 : 10) * p; }
const tickDec = st => Math.max(0, -Math.floor(Math.log10(st) + 1e-9));
function empty(c, W, H, C, s) { c.fillStyle = C.mut; c.textAlign = 'center'; c.fillText(s, W / 2, H / 2); c.textAlign = 'left'; }
function yAxis(c, C, x0, x1, y0, y1, lo, hi, n, fmt) { // grid + labels; returns y mapper
  const st = nice((hi - lo) / n), Y = v => y1 - (v - lo) / (hi - lo) * (y1 - y0);
  c.strokeStyle = C.ln; c.fillStyle = C.mut; c.lineWidth = 1; c.textAlign = 'right';
  for (let v = Math.ceil(lo / st) * st; v <= hi + 1e-12; v += st) { const y = Math.round(Y(v)) + 0.5; c.beginPath(); c.moveTo(x0, y); c.lineTo(x1, y); c.stroke(); c.fillText(fmt(v, st), x0 - 6, y); }
  c.textAlign = 'left'; return Y;
}
let lastHist = 0;
function drawHist() {
  lastHist = performance.now(); histDirty = false;
  const { c, W, H } = prep($('hist')), C = colors(), m = model(), id = prof().id;
  const span = +$('hist-range').value * 1000, all = LOG.filter(e => e.pid === id), cur = current();
  const lastAt = all.length ? all[all.length - 1].at : 0, end = Math.max(running ? Date.now() : 0, lastAt, cur && cur.live ? cur.at : 0) || Date.now();
  const pts = all.filter(e => !span || e.at >= end - span).map(e => { const r = FT.Cal.T(m, e.f, e.sf); return { at: e.at, T: r.T, s: r.sTm, tT: e.tT }; });
  const lv = cur && cur.live ? (() => { const r = FT.Cal.T(m, cur.f, cur.sf); return { at: cur.at, T: r.T, s: r.sTm }; })() : null;
  sv($('hist-v'), pts.length ? t('hist_v', pts.length) : '');
  if (!pts.length && !lv) { empty(c, W, H, C, t('hist_idle')); return; }
  const xs = pts.map(p => p.at).concat(lv ? [lv.at] : []), first = Math.min(...xs);
  let t0x = Math.max(span ? end - span : -Infinity, first - Math.max(15000, 0.05 * (end - first))), t1x = end + Math.max(5000, 0.03 * (end - t0x));
  if (t1x - t0x < 120000) t0x = t1x - 120000;
  let lo = Infinity, hi = -Infinity; const sm = [];
  for (const p of pts.concat(lv ? [lv] : [])) { lo = Math.min(lo, p.T - p.s); hi = Math.max(hi, p.T + p.s); sm.push(p.s); if (fin(p.tT)) { lo = Math.min(lo, p.tT); hi = Math.max(hi, p.tT); } }
  sm.sort((a, b) => a - b); const med = sm[sm.length >> 1] || 0.01, mid = (lo + hi) / 2, half = Math.max((hi - lo) / 2 * 1.15, 4 * med, 0.005);
  lo = mid - half; hi = mid + half;
  const L = 62, R = W - 12, T = 12, B = H - 26;
  const Y = yAxis(c, C, L, R, T, B, lo, hi, 5, (v, st) => fx(v, tickDec(st)));
  const X = a => L + (a - t0x) / (t1x - t0x) * (R - L);
  // time axis
  const dur = (t1x - t0x) / 1000, stp = [10, 30, 60, 120, 300, 600, 1200, 1800, 3600, 7200, 14400, 43200, 86400].find(s => dur / s <= 6) || 86400;
  c.fillStyle = C.mut; c.textAlign = 'center';
  for (let a = Math.ceil(t0x / 1000 / stp) * stp * 1000; a <= t1x; a += stp * 1000) { const x = X(a), d = new Date(a); c.fillText(stp < 60 ? pad2(d.getMinutes()) + ':' + pad2(d.getSeconds()) : pad2(d.getHours()) + ':' + pad2(d.getMinutes()), x, H - 10); c.strokeStyle = C.ln; c.beginPath(); c.moveTo(Math.round(x) + 0.5, T); c.lineTo(Math.round(x) + 0.5, B); c.stroke(); }
  c.textAlign = 'left'; c.fillText('°C', 6, T + 4);
  c.save(); c.beginPath(); c.rect(L, T - 2, R - L, B - T + 4); c.clip();
  // truth of the test signal
  const tr = pts.filter(p => fin(p.tT));
  if (tr.length) { c.strokeStyle = C.mut; c.setLineDash([3, 3]); c.lineWidth = 1; c.beginPath(); tr.forEach((p, i) => { const x = X(p.at), y = Y(p.tT); if (i) c.lineTo(x, y); else c.moveTo(x, y); }); c.stroke(); c.setLineDash([]); }
  for (const p of pts) { const x = X(p.at), y = Y(p.T); c.strokeStyle = C.ink; c.lineWidth = 1.2; c.beginPath(); c.moveTo(x, Y(p.T - p.s)); c.lineTo(x, Y(p.T + p.s)); c.stroke(); c.fillStyle = C.acc; c.beginPath(); c.arc(x, y, 3.5, 0, 2 * Math.PI); c.fill(); }
  if (lv) { const x = X(lv.at), y = Y(lv.T); c.strokeStyle = C.acc; c.lineWidth = 2; c.beginPath(); c.arc(x, y, 5, 0, 2 * Math.PI); c.stroke(); }
  c.restore();
}
let lastSt = 0;
function drawStrike() {
  lastSt = performance.now();
  const { c, W, H } = prep($('stc')), C = colors(), L = E && E.live, s = L && L.series;
  if (!s || !s.t.length) { sv($('st-v'), ''); empty(c, W, H, C, t('st_idle')); return; }
  sv($('st-v'), t('st_v', L.len.toFixed(1), Math.round(L.snr)));
  const l = 48, r = W - 10, n = s.t.length, tm = Math.max(1, s.t[n - 1]), X = v => l + v / tm * (r - l);
  // top: level
  const t1 = 10, b1 = Math.round(H * 0.36), lmax = Math.max(20, ...s.lev) + 3;
  const Y1 = yAxis(c, C, l, r, t1, b1, 0, lmax, 3, v => v.toFixed(0));
  c.strokeStyle = C.mut; c.setLineDash([4, 3]); c.beginPath(); c.moveTo(l, Y1(10)); c.lineTo(r, Y1(10)); c.stroke(); c.setLineDash([]);
  c.strokeStyle = C.ink; c.lineWidth = 1.5; c.beginPath(); for (let i = 0; i < n; i++) { const x = X(s.t[i]), y = Y1(clamp(s.lev[i], 0, lmax)); if (i) c.lineTo(x, y); else c.moveTo(x, y); } c.stroke();
  c.fillStyle = C.mut; c.fillText(t('ax_lev'), 6, t1 + 4);
  // bottom: phase residual with the noise band
  const t2 = b1 + 22, b2 = H - 24, sd = s.lev.map(v => 180 / Math.PI * Math.sqrt(1 / (2 * Math.pow(10, Math.max(v, 0) / 10) * 3)));
  let m = 0; for (let i = 0; i < n; i++) if (s.lev[i] > 12) m = Math.max(m, Math.abs(s.res[i]), 2 * sd[i]);
  m = Math.max(m * 1.2, 1e-3);
  const Y2 = yAxis(c, C, l, r, t2, b2, -m, m, 4, (v, st) => fx(v, tickDec(st)));
  c.fillStyle = 'rgba(128,120,114,.18)'; c.beginPath();
  for (let i = 0; i < n; i++) { const x = X(s.t[i]), y = Y2(clamp(sd[i], -m, m)); if (i) c.lineTo(x, y); else c.moveTo(x, y); }
  for (let i = n - 1; i >= 0; i--) c.lineTo(X(s.t[i]), Y2(clamp(-sd[i], -m, m)));
  c.closePath(); c.fill();
  c.save(); c.beginPath(); c.rect(l, t2, r - l, b2 - t2); c.clip();
  c.strokeStyle = C.acc; c.lineWidth = 1.6; c.beginPath(); let on = false;
  for (let i = 0; i < n; i++) { if (s.lev[i] < 6) { on = false; continue; } const x = X(s.t[i]), y = Y2(s.res[i]); if (on) c.lineTo(x, y); else { c.moveTo(x, y); on = true; } }
  c.stroke(); c.restore();
  c.fillStyle = C.mut; c.fillText(t('ax_ph'), l, t2 - 10);
  c.textAlign = 'center'; const st = nice(tm / 6);
  for (let v = 0; v <= tm + 1e-9; v += st) if (X(v) < r - 26) c.fillText(v.toFixed(tickDec(st)), X(v), H - 10);
  c.textAlign = 'right'; c.fillText(t('ax_s'), r, H - 10); c.textAlign = 'left';
}
let lastSp = 0;
function drawSpec() {
  lastSp = performance.now();
  const { c, W, H } = prep($('spc')), C = colors(), co = E && E.co;
  if (!co || !co.L) { empty(c, W, H, C, t('sp_idle')); return; }
  const fl = 40, fh = Math.min(8000, 0.45 * FSr), l = 44, r = W - 10, tp = 10, b = H - 24;
  const X = f => l + Math.log(f / fl) / Math.log(fh / fl) * (r - l);
  let top = -Infinity; for (let i = 1; i < co.n; i++) { const f = i * co.df; if (f >= fl && f <= fh) top = Math.max(top, co.L[i]); }
  top = Math.ceil((top + 5) / 10) * 10; const bot = top - 90;
  const Y = yAxis(c, C, l, r, tp, b, bot, top, 5, v => fx(v - top, 0));
  const [rlo, rhi] = E.range(); c.fillStyle = 'rgba(255,74,28,.10)'; c.fillRect(X(Math.max(fl, rlo)), tp, Math.max(2, X(Math.min(fh, rhi)) - X(Math.max(fl, rlo))), b - tp);
  c.fillStyle = C.mut; c.textAlign = 'center';
  for (const f of [50, 100, 200, 500, 1000, 2000, 5000]) if (f >= fl && f <= fh) { const x = Math.round(X(f)) + 0.5; c.strokeStyle = C.ln; c.beginPath(); c.moveTo(x, tp); c.lineTo(x, b); c.stroke(); c.fillText(f >= 1000 ? f / 1000 + 'k' : String(f), x, H - 10); }
  c.textAlign = 'left';
  const line = (A, dash, col, w) => { c.strokeStyle = col; c.lineWidth = w; c.setLineDash(dash); c.beginPath(); let on = false, lx = -1, mx = -Infinity, mn = Infinity;
    for (let i = 1; i < co.n; i++) { const f = i * co.df; if (f < fl || f > fh) continue; const x = Math.round(X(f)), v = Y(clamp(A[i], bot, top));
      if (x !== lx) { if (lx >= 0) { c.lineTo(lx, mn); c.lineTo(lx, mx); } if (!on) { c.moveTo(x, v); on = true; } else c.lineTo(x, v); lx = x; mx = mn = v; } else { mx = Math.max(mx, v); mn = Math.min(mn, v); } }
    c.stroke(); c.setLineDash([]); };
  line(co.L, [], C.ink, 1); line(co.F, [3, 3], C.mut, 1);
  if (E.locked) { const x = Math.round(X(clamp(E.fcur, fl, fh))) + 0.5; c.strokeStyle = C.acc; c.lineWidth = 2; c.beginPath(); c.moveTo(x, tp); c.lineTo(x, b); c.stroke(); }
  c.fillStyle = C.mut; c.fillText('dB', 6, tp + 4); c.textAlign = 'right'; c.fillText('Hz', r, H - 10); c.textAlign = 'left';
}

// ---------- open / close ----------
const DETAILS = ['d-hist', 'd-cal', 'd-src', 'd-strike', 'd-sp', 'd-set', 'd-log', 'd-tips', 'd-how'];
{ const v = LS.get('fth-open', null); if (v) for (const id of DETAILS) if (id in v) $(id).open = !!v[id]; }
const saveOpen = () => { const v = {}; for (const id of DETAILS) v[id] = $(id).open; LS.set('fth-open', v); };
for (const id of DETAILS) $(id).addEventListener('toggle', () => { saveOpen(); histDirty = true; });
$('open-all').addEventListener('click', () => { for (const id of DETAILS) $(id).open = true; saveOpen(); });
$('close-all').addEventListener('click', () => { for (const id of DETAILS) $(id).open = false; saveOpen(); });

// ---------- language switch ----------
function applyLang() {
  document.documentElement.lang = LG; document.title = t('title');
  document.querySelectorAll('[data-t]').forEach(el => { const k = el.dataset.t, v = LG === 'en' ? EN[k] : JA[k]; if (v != null && el.innerHTML !== v) el.innerHTML = v; });
  document.querySelectorAll('[data-ta]').forEach(el => { const k = el.dataset.ta, v = LG === 'en' ? EN[k] : JAA[k]; if (v != null) el.setAttribute('aria-label', v); });
  const lb = $('lang'); sv(lb, t('langBtn')); lb.setAttribute('lang', LG === 'ja' ? 'en' : 'ja');
  srcHead(); setGo(); resay(); renderProfiles(); logDirty = histDirty = true; if (mode === 'mic') listMics();
}
$('lang').addEventListener('click', () => { LG = LG === 'ja' ? 'en' : 'ja'; LS.set('fth-lang', LG); history.replaceState(null, '', '#' + LG); applyLang(); });
window.addEventListener('hashchange', () => { const h = location.hash.slice(1); if ((h === 'ja' || h === 'en') && h !== LG) { LG = h; LS.set('fth-lang', LG); applyLang(); } });

// ---------- loop ----------
let lastUI = 0;
function frame(now) {
  requestAnimationFrame(frame);
  if (E) pull();
  if (now - lastUI > 100) { lastUI = now; readout(); }
  if (logDirty && $('d-log').open) { logDirty = false; renderLog(); }
  if ($('d-hist').open && (histDirty || now - lastHist > (running ? 500 : 3000))) drawHist();
  if ($('d-strike').open && now - lastSt > (running ? 250 : 2000)) drawStrike();
  if ($('d-sp').open && now - lastSp > (running ? 200 : 2000)) drawSpec();
}
window.addEventListener('resize', () => { histDirty = true; lastSt = lastSp = 0; });
if (window.matchMedia) { const mq = window.matchMedia('(prefers-color-scheme: dark)'); if (mq.addEventListener) mq.addEventListener('change', () => { histDirty = true; lastSt = lastSp = 0; }); }

// ---------- start-up ----------
$('truth').classList.toggle('hide', mode !== 'gen'); $('c-true').classList.toggle('hide', mode !== 'gen');
applyLang(); say($('st'), 'hint_gen');
requestAnimationFrame(frame);
if (typeof window !== 'undefined') window.__fth = { get E() { return E; }, get gen() { return gen; }, get LOG() { return LOG; }, get DB() { return DB; }, model, start, stop };
}
