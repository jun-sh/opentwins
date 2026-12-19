// Asset page (one robot twin): tabs Overview (3D twin following `status.position`, links coloured by
// `phm.condition`, the selected joint's card and the joint health indicators), Analysis (selected joint: actual vs
// expected signals, residuals and PHM indicators with one crosshair), Alerts, Timeline (per-joint condition
// intervals and injected faults) and Simulation (fault injection, only when a simulator twin feeds the robot).
import { $, esc, fmt, LEVEL, isJoint, byName, api, loadFleet, Freshness, ui } from './data.js';
import { t } from './i18n.js';
import { Robot3D } from './robot3d.js';
import { line } from './charts.js';
import { History } from './timeline.js';
import { SimPanel } from './sim.js';
import { Analysis } from './analysis.js';
import { alertRow, bindAlertList } from './alerts.js';

const MODELS = [['humanoid-unitree-g1', 'g1'], ['arm-franka-panda', 'panda'], ['arm-agilex-piperx', 'piperx']];
const LIVE = [['position', 'rad'], ['torque', 'N·m'], ['windingTemperature', '°C']];
const WINDOW_S = 60;
const fr = new Freshness();
const st = { thing: null, joint: null, features: {}, buf: {}, sim: null, tab: 'overview', last: {}, model: '' };
const PANES = { overview: 'povw', analysis: 'pana', alerts: 'palerts', timeline: 'ptl', sim: 'psim' };
const ana = new Analysis();
const hist = new History((j) => select(j, true));
let view, simp;

const tabs = (nav, attr, cb) => {
  $(nav).onclick = (e) => {
    const b = e.target.closest(`[${attr}]`);
    if (!b) return;
    for (const x of $(nav).querySelectorAll(`[${attr}]`)) x.classList.toggle('on', x === b);
    cb(b.getAttribute(attr));
  };
};

export function initRobot() {
  view = new Robot3D($('view'), $('labels'), (j) => select(j));
  simp = new SimPanel($('psim'));
  $('reset').onclick = () => view.reset();
  tabs('atabs', 'data-tab', (k) => {
    st.tab = k;
    for (const [n, id] of Object.entries(PANES)) $(id).hidden = n !== k;
    if (k === 'analysis' && !st.joint) select(jointNames().sort((a, b) => (LEVEL[cond(b)] || 0) - (LEVEL[cond(a)] || 0))[0], true);
    st.last.j = 0;
    renderSide();
    renderDock();
  });
  return view;
}

export function rangeChanged() {
  st.last.j = 0;
  hist.series = null;
  ana.data = null;
  renderDock();
}

const jointNames = () => Object.keys(st.features).filter((f) => isJoint(f, st.features[f])).sort(byName);
const cond = (f) => fr.cond(st.thing, f, st.features);
const due = (k, ms) => { if (Date.now() - (st.last[k] || 0) < ms) return false; st.last[k] = Date.now(); return true; };

export async function openRobot(id, joint) {
  if (id === st.thing) { if (joint && joint !== st.joint) select(joint, true); return; }
  const things = await loadFleet(), th = things.find((x) => x.thingId === id) || things[0];
  if (!th) { $('msg').textContent = t('noTwins'); return; }
  Object.assign(st, { thing: th.thingId, joint: null, features: th.features || {}, buf: {}, sim: th.sim, last: {}, model: th.attributes?.model || '' });
  ana.data = null;
  Object.assign(hist, { iv: {}, eps: [], series: null });
  $('tab-sim').hidden = !st.sim;
  if (!st.sim && st.tab === 'sim') $('atabs').querySelector('[data-tab=overview]').click();
  simp.key = '';
  const model = (MODELS.find(([k]) => (th.definition || '').includes(k)) || [])[1];
  $('msg').textContent = t('loading');
  try {
    if (!model) throw new Error(t('noModel', th.definition));
    await view.load(model);
    $('msg').textContent = '';
  } catch (e) {
    $('msg').textContent = t('no3d', e.message);
  }
  relabelRobot();
  if (joint) select(joint, true);
}

export async function tickRobot() {
  const id = st.thing;
  if (!id) return;
  const th = await api(`things/${encodeURIComponent(id)}?fields=features`);
  if (id !== st.thing) return;
  st.features = th.features || {};
  fr.update(id, st.features);
  const now = Date.now(), pose = {}, conds = {}, info = {};
  for (const f of jointNames()) {
    const p = st.features[f].properties || {}, s = p.status || {}, c = cond(f);
    pose[f] = s.position;
    conds[f] = c;
    info[f] = `${f} · ${t(c)} · ${t('hi')} ${fmt(p.phm?.healthIndex)} · ${fmt(s.windingTemperature, 1)} °C`;
    if (fr.fresh(id, f)) {                             // rolling window for the live trends
      const b = st.buf[f] || (st.buf[f] = []);
      b.push([now, s.position, s.torque, s.windingTemperature]);
      while (b.length && now - b[0][0] > WINDOW_S * 1000) b.shift();
    }
  }
  view.setPose(pose);
  view.setConditions(conds, info);
  const up = jointNames().some((f) => fr.fresh(id, f));
  $('live').textContent = t(up ? 'live' : 'nodata');
  $('live').className = `live robotonly${up ? ' on' : ''}`;
  if (st.sim && due('sim', 2000)) st.sim = await api(`things/${encodeURIComponent(st.sim.thingId)}?fields=thingId,attributes`);
  if (due('ev', 30000)) await hist.loadEvents(id);
  if (st.tab === 'analysis' && st.joint && due('j', 60000)) await Promise.all([hist.loadJoint(id, st.joint, ui.range), ana.load(id, st.joint, ui.range)]);
  if (id !== st.thing) return;
  renderHeader();
  renderCard(false);
  if (due('slow', 1000)) { renderList(false); renderSide(); renderDock(); }
}

export function relabelRobot() {
  simp.key = '';
  renderHeader();
  renderList(true);
  renderCard(true);
  renderSide();
  $('dtrends').dataset.k = $('asig').dataset.k = '';
  renderDock();
}

function renderHeader() {
  const n = {};
  for (const f of jointNames()) n[cond(f)] = (n[cond(f)] || 0) + 1;
  const top = ['fault', 'alert', 'watch', 'normal'].find((c) => n[c]) || (n.none ? 'none' : 'stale'), hi = Math.min(...jointNames().map((f) => st.features[f].properties?.phm?.healthIndex ?? Infinity));
  $('aname').textContent = st.thing.split(':')[1];
  $('amodel').textContent = st.model;
  $('astate').textContent = t(top);
  $('astate').className = `pill ${top}`;
  $('ahealth').textContent = Number.isFinite(hi) ? fmt(hi) : '–';
  $('counts').innerHTML = ['fault', 'alert', 'watch', 'normal', 'stale', 'none'].filter((c) => n[c])
    .map((c) => `<span class="pill ${c}">${n[c]} ${t(c)}</span>`).join('');
  const b = st.features.battery?.properties?.status, c = st.features.controller?.properties?.status;
  $('meta').textContent = [b?.voltage > 0 && `${t('battery')} ${fmt(b.soc, 0)} % · ${fmt(b.voltage, 1)} V`, c?.mode && `${t('mode')} ${c.mode}`].filter(Boolean).join('  ·  ');
}

function renderSide() {
  const open = hist.eps.filter((e) => e.open);
  $('nb-alerts').textContent = open.length || '';
  if (st.tab === 'alerts') {
    const since = Date.now() - 7 * 86400e3, shown = hist.eps.filter((e) => e.open || e.t0 > since);
    $('ralist').innerHTML = shown.length ? shown.slice(0, 60).map((e) => alertRow(e, { robot: false })).join('') : `<p class="empty">${t('noAlerts')}</p>`;
    bindAlertList($('ralist'), () => { st.last.ev = 0; });
  }
  simp.set(st.sim, jointNames(), st.joint);
  simp.render(hist.iv);
  $('nb-sim').textContent = simp.active || '';
}

function renderDock() {
  if (!st.thing) return;
  if (st.tab === 'analysis') {
    const extra = st.joint ? ana.defs($('asig'), `${st.thing}|${st.joint}|${ui.range}`) : [];
    if (!st.joint) $('asig').innerHTML = '';
    hist.drawTrends($('dtrends'), { range: ui.range, sim: st.sim, joint: st.joint, extra });
  } else if (st.tab === 'timeline') hist.drawTimeline($('dtimeline'), { range: ui.range, sim: st.sim, selected: st.joint });
}

function renderList(force) {
  const names = jointNames(), list = $('list');
  names.sort((a, b) => (LEVEL[cond(b)] || 0) - (LEVEL[cond(a)] || 0));   // worst first, stable within a level
  if (force || list.dataset.key !== names.join()) {
    list.dataset.key = names.join();
    list.innerHTML = `<div class="row head"><span>${t('joint')}</span><span>${t('health')}</span><span class="num">°C</span><span>${t('state')}</span></div>`
      + names.map((f) => `<button class="row" data-j="${esc(f)}"><span class="n"></span><span class="hb"><i></i></span><span class="num"></span><span class="pill"></span></button>`).join('');
    list.onclick = (e) => { const r = e.target.closest('[data-j]'); if (r) select(r.dataset.j); };
  }
  for (const row of list.querySelectorAll('[data-j]')) {
    const f = row.dataset.j, p = st.features[f]?.properties || {}, c = cond(f);
    row.classList.toggle('sel', f === st.joint);
    row.children[0].textContent = f;
    row.children[1].firstChild.style.width = `${Math.max(0, Math.min(1, p.phm?.healthIndex ?? 0)) * 100}%`;
    row.children[2].textContent = fmt(p.status?.windingTemperature, 1);
    row.children[3].textContent = t(c === 'none' ? 'na' : c);
    row.children[3].className = `pill ${c}`;
  }
}

export function select(j, keep) {
  st.joint = j === st.joint && !keep ? null : j;
  st.last.j = 0;
  hist.series = null;                                  // loading
  ana.data = null;
  history.replaceState(null, '', `#/${encodeURIComponent(st.thing)}${st.joint ? `/${encodeURIComponent(st.joint)}` : ''}`);
  window.dispatchEvent(new Event('phm-select'));     // tree and breadcrumb follow the selection
  view.select(st.joint);
  renderList(false);
  renderCard(true);
  renderSide();
  renderDock();
  if (st.joint) $('list').querySelector(`[data-j="${CSS.escape(st.joint)}"]`)?.scrollIntoView({ block: 'nearest' });
}

// Selected joint: PHM figures, live 60 s trends, focus button, link to the raw telemetry in Grafana.
function renderCard(rebuild) {
  const d = $('detail'), f = st.joint;
  if (!f) { d.innerHTML = `<p class="empty">${t('pick')}</p>`; d.dataset.j = ''; return; }
  if (rebuild || d.dataset.j !== f) {
    d.dataset.j = f;
    const g = `http://${location.hostname}:13000/d/phm-g1-health?var-thing_id=${encodeURIComponent(st.thing)}`;
    d.innerHTML = `<div class="ch"><b id="dn"></b><span id="dc" class="pill"></span><button id="dfocus" class="small ghost">${t('focus')}</button></div><dl id="dv"></dl>
      <div class="live60"><span class="mute">${t('liveTab')}</span>${LIVE.map(([k, u]) => `<div class="spark"><span>${t(k)}<b id="sv-${k}"></b><i>${u}</i></span><canvas id="sp-${k}"></canvas></div>`).join('')}</div>
      <a class="small" href="${esc(g)}" target="_blank" rel="noopener">${t('grafana')} ↗</a>`;
    $('dfocus').onclick = () => view.focus(f);
  }
  const p = st.features[f]?.properties || {}, s = p.status || {}, h = p.phm || {}, c = cond(f);
  $('dn').textContent = f;
  $('dc').textContent = t(c);
  $('dc').className = `pill ${c}`;
  const rows = [['hi', fmt(h.healthIndex)], ['score', fmt(h.anomalyScore)], ['rul', h.rulHours >= 0 ? `${fmt(h.rulHours, 1)} h` : t('notEst')],
    ['vel', `${fmt(s.velocity, 3)} rad/s`], ['drv', `${fmt(s.driverTemperature, 1)} °C`], ['rated', `${fmt(p.configuration?.ratedTorque, 0)} N·m`],
    ['faultCode', s.faultCode ?? '–'], ['assessed', h.lastAssessedAt ? new Date(h.lastAssessedAt).toLocaleTimeString() : '–'], ['model', (h.modelRef || '–').split(' ')[0]]];
  $('dv').innerHTML = rows.map(([k, v]) => `<div><dt>${t(k)}</dt><dd>${esc(v)}</dd></div>`).join('');
  const now = Date.now();
  LIVE.forEach(([k], i) => {
    $(`sv-${k}`).textContent = fmt(s[k], k === 'position' ? 3 : 2);
    line($(`sp-${k}`), (st.buf[f] || []).map((r) => [r[0], r[i + 1]]).filter((r) => Number.isFinite(r[1])), { t0: now - WINDOW_S * 1000, t1: now, fill: false });
  });
}
