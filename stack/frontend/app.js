// Robot twin PHM dashboard. Reads only the Ditto HTTP API on the same origin (the /api login, asked for
// in the page and kept in sessionStorage): twin state is polled, the 3D model follows `status.position`, links are coloured by
// `phm.condition`. History stays in Grafana; the short trends here are a rolling in-browser buffer.
import { Robot3D } from './robot3d.js';

const POLL_MS = 250, STALE_S = 10, WINDOW_S = 60;
const MODELS = [['humanoid-unitree-g1', 'g1'], ['arm-franka-panda', 'panda'], ['arm-agilex-piperx', 'piperx']];
const TRENDS = [['position', 'Position', 'rad'], ['torque', 'Torque', 'N·m'], ['windingTemperature', 'Winding temp', '°C']];
const LEVEL = { normal: 0, watch: 1, alert: 2, fault: 3 };
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const fmt = (v, d = 2) => (typeof v === 'number' && Number.isFinite(v) ? v.toFixed(d) : '–');

const state = { thing: null, joint: null, features: {}, buf: {}, seen: {}, lastList: 0 };
let view;
try {
  view = new Robot3D($('view'), (j) => select(j));
} catch (e) {   // no WebGL (remote desktop, software rendering): lists, states and trends still work
  view = { load: async () => { throw new Error('this browser has no WebGL'); }, setPose() {}, setConditions() {}, select() {} };
}

let auth = sessionStorage.getItem('phm-auth');   // "Basic ..." for this tab only

async function api(path) {
  const r = await fetch(`/api/2/${path}`, { credentials: 'omit', headers: { Accept: 'application/json', ...(auth && { Authorization: auth }) } });
  if (r.status === 401) { $('login').hidden = false; throw new Error('sign in required'); }
  if (!r.ok) throw new Error(`${path}: HTTP ${r.status}`);
  return r.json();
}

$('login').onsubmit = (e) => {
  e.preventDefault();
  auth = `Basic ${btoa(unescape(encodeURIComponent(`${$('user').value}:${$('pass').value}`)))}`;
  api('things?ids=lab.robots:none').then(() => {     // any authenticated call; 401 re-opens the form
    sessionStorage.setItem('phm-auth', auth);
    $('login').hidden = true;
    $('pass').value = '';
    loadThings();
  }).catch((err) => { $('lerr').textContent = err.message === 'sign in required' ? 'Wrong user name or password.' : err.message; });
};

const jointNames = () => Object.keys(state.features).filter((f) => state.features[f].properties?.status?.position !== undefined
  || /(_joint|joint\d+)$/.test(f)).sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
// A joint is stale when its measured values have not changed for STALE_S (the Thing's _modified is no use:
// a robot whose joints stopped reporting may still update its battery).
const fresh = (f) => Date.now() - (state.seen[f]?.t || 0) < STALE_S * 1000;
const cond = (f) => (!fresh(f) ? 'stale' : state.features[f]?.properties?.phm?.condition || 'none');

async function loadThings() {
  const res = await api('search/things?filter=like(thingId,"lab.robots:*")&fields=thingId,definition,attributes&option=size(50),sort(%2BthingId)');
  const sel = $('thing');
  sel.innerHTML = res.items.map((t) => `<option value="${esc(t.thingId)}" data-def="${esc(t.definition || '')}">${esc(t.thingId)} · ${esc(t.attributes?.model || '')}</option>`).join('');
  const want = decodeURIComponent(location.hash.slice(1));
  if (res.items.some((t) => t.thingId === want)) sel.value = want;
  sel.onchange = () => openThing();
  await openThing();
}

async function openThing() {
  const opt = $('thing').selectedOptions[0];
  if (!opt) { $('msg').textContent = 'No twins found in namespace lab.robots.'; return; }
  Object.assign(state, { thing: opt.value, joint: null, features: {}, buf: {}, seen: {} });
  location.hash = encodeURIComponent(opt.value);
  const model = (MODELS.find(([k]) => opt.dataset.def.includes(k)) || [])[1];
  $('msg').textContent = 'Loading 3D model…';
  try {
    if (!model) throw new Error(`no 3D model mapped for ${opt.dataset.def}`);
    await view.load(model);
    $('msg').textContent = '';
  } catch (e) {
    $('msg').textContent = `3D view unavailable: ${e.message}. Model files come from scripts/export-robot-model.py (stack/README.md).`;
  }
  renderList(true);
  renderDetail();
}

async function poll() {
  const id = state.thing;
  if (!id) return;
  try {
    const t = await api(`things/${encodeURIComponent(id)}?fields=features`);
    if (id !== state.thing) return;
    state.features = t.features || {};
    const now = Date.now() / 1000, pose = {}, conds = {};
    for (const f of jointNames()) {
      const s = state.features[f].properties?.status || {};
      const key = `${s.position}|${s.velocity}|${s.torque}`, seen = state.seen[f] || (state.seen[f] = { key, t: 0 });
      if (seen.key !== key) Object.assign(seen, { key, t: Date.now() });
      pose[f] = s.position;
      conds[f] = cond(f);
      if (fresh(f)) {                                  // rolling window for the selected-joint trends
        const b = state.buf[f] || (state.buf[f] = []);
        b.push([now, s.position, s.torque, s.windingTemperature]);
        while (b.length && now - b[0][0] > WINDOW_S) b.shift();
      }
    }
    view.setPose(pose);
    view.setConditions(conds);
    const live = $('live');
    const up = jointNames().some(fresh);
    live.textContent = up ? 'live' : 'no joint data';
    live.className = `pill ${up ? 'normal' : 'stale'}`;
    renderHeader();
    if (Date.now() - state.lastList > 1000) renderList(false);
    renderDetail();
  } catch (e) {
    $('live').textContent = e.message.slice(0, 60);
    $('live').className = 'pill fault';
  }
}

function renderHeader() {
  const n = {};
  for (const f of jointNames()) n[cond(f)] = (n[cond(f)] || 0) + 1;
  $('counts').innerHTML = ['fault', 'alert', 'watch', 'normal', 'stale', 'none'].filter((c) => n[c])
    .map((c) => `<span class="pill ${c}">${n[c]} ${c === 'none' ? 'not assessed' : c}</span>`).join('');
  const b = state.features.battery?.properties?.status, c = state.features.controller?.properties?.status;
  $('meta').textContent = [b?.voltage > 0 && `Battery ${fmt(b.soc, 0)} % · ${fmt(b.voltage, 1)} V`, c?.mode && `Mode ${c.mode}`].filter(Boolean).join('   ');
}

function renderList(force) {
  state.lastList = Date.now();
  const names = jointNames(), list = $('list');
  names.sort((a, b) => (LEVEL[cond(b)] || 0) - (LEVEL[cond(a)] || 0));   // worst first, stable within a level
  if (force || list.dataset.key !== names.join()) {
    list.dataset.key = names.join();
    list.innerHTML = '<div class="row head"><span>Joint</span><span>Health</span><span class="num">°C</span><span>State</span></div>'
      + names.map((f) => `<button class="row" data-j="${esc(f)}"><span class="n"></span><span class="hb"><i></i></span><span class="num"></span><span class="pill"></span></button>`).join('');
    list.onclick = (e) => { const r = e.target.closest('[data-j]'); if (r) select(r.dataset.j); };
  }
  for (const row of list.querySelectorAll('[data-j]')) {
    const f = row.dataset.j, p = state.features[f]?.properties || {}, c = cond(f);
    row.classList.toggle('sel', f === state.joint);
    row.children[0].textContent = f;
    row.children[1].firstChild.style.width = `${Math.max(0, Math.min(1, p.phm?.healthIndex ?? 0)) * 100}%`;
    row.children[2].textContent = fmt(p.status?.windingTemperature, 1);
    row.children[3].textContent = c === 'none' ? 'n/a' : c;
    row.children[3].className = `pill ${c}`;
  }
}

function select(j) {
  state.joint = j === state.joint ? null : j;
  view.select(state.joint);
  renderList(false);
  renderDetail(true);
  if (state.joint) $('list').querySelector(`[data-j="${CSS.escape(state.joint)}"]`)?.scrollIntoView({ block: 'nearest' });
}

function renderDetail(rebuild) {
  const d = $('detail'), f = state.joint;
  if (!f) { d.innerHTML = '<span style="color:var(--mute)">Select a joint in the list or on the model.</span>'; d.dataset.j = ''; return; }
  if (rebuild || d.dataset.j !== f) {
    d.dataset.j = f;
    const g = `http://${location.hostname}:13000/d/phm-g1-health?var-thing_id=${encodeURIComponent(state.thing)}`;
    d.innerHTML = `<h2><span id="dn"></span><span id="dc" class="pill"></span></h2><dl id="dv"></dl>`
      + TRENDS.map(([k, label, u]) => `<div class="spark"><span>${label}<br><b id="sv-${k}"></b> ${u}</span><canvas id="sp-${k}"></canvas></div>`).join('')
      + `<p style="margin:10px 0 0"><a href="${esc(g)}" target="_blank" rel="noopener">History in Grafana</a> · last ${WINDOW_S} s shown here</p>`;
  }
  const p = state.features[f]?.properties || {}, s = p.status || {}, h = p.phm || {}, c = cond(f);
  $('dn').textContent = f;
  $('dc').textContent = c === 'none' ? 'not assessed' : c;
  $('dc').className = `pill ${c}`;
  const rows = [['Health index', fmt(h.healthIndex)], ['Anomaly score', fmt(h.anomalyScore)],
    ['RUL', h.rulHours >= 0 ? `${fmt(h.rulHours, 1)} h` : 'not estimated'], ['Velocity', `${fmt(s.velocity, 3)} rad/s`],
    ['Driver temp', `${fmt(s.driverTemperature, 1)} °C`], ['Rated torque', `${fmt(p.configuration?.ratedTorque, 0)} N·m`],
    ['Fault code', s.faultCode ?? '–'], ['Assessed', h.lastAssessedAt ? new Date(h.lastAssessedAt).toLocaleTimeString() : '–'], ['Model', h.modelRef || '–']];
  $('dv').innerHTML = rows.map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join('');
  TRENDS.forEach(([k], i) => {
    $(`sv-${k}`).textContent = fmt(s[k], k === 'position' ? 3 : 2);
    spark($(`sp-${k}`), (state.buf[f] || []).map((r) => [r[0], r[i + 1]]).filter((r) => Number.isFinite(r[1])));
  });
}

function spark(cv, pts) {
  const w = cv.clientWidth, h = cv.clientHeight, k = Math.min(devicePixelRatio, 2);
  if (cv.width !== w * k) { cv.width = w * k; cv.height = h * k; }
  const g = cv.getContext('2d'), ink = getComputedStyle(cv).color;
  g.setTransform(k, 0, 0, k, 0, 0);
  g.clearRect(0, 0, w, h);
  if (pts.length < 2) return;
  let lo = Infinity, hi = -Infinity;
  for (const [, v] of pts) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
  if (hi - lo < 1e-6) { hi += 0.5; lo -= 0.5; }
  const t1 = pts[pts.length - 1][0], x = (t) => w - ((t1 - t) / WINDOW_S) * w, y = (v) => 4 + (1 - (v - lo) / (hi - lo)) * (h - 8);
  g.beginPath();
  pts.forEach(([t, v], i) => (i ? g.lineTo(x(t), y(v)) : g.moveTo(x(t), y(v))));
  g.strokeStyle = ink;
  g.lineWidth = 1.5;
  g.stroke();
  g.fillStyle = ink;
  g.font = '10px system-ui';
  g.fillText(hi.toFixed(2), 3, 11);
  g.fillText(lo.toFixed(2), 3, h - 3);
}

loadThings().catch((e) => { $('msg').textContent = e.message === 'sign in required' ? '' : `Cannot reach the Ditto API: ${e.message}`; });
setInterval(poll, POLL_MS);
