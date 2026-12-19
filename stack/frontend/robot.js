// Robot page: 3D twin following `status.position`, links coloured by `phm.condition`, joint list (worst first),
// joint detail with live (rolling 60 s in the browser) or long-term (InfluxDB phm_agg) trends, event timeline,
// and the fault-injection panel when a simulator feeds the twin.
import { $, esc, fmt, LEVEL, isJoint, byName, api, loadFleet, Freshness } from './data.js';
import { t } from './i18n.js';
import { Robot3D } from './robot3d.js';
import { line } from './charts.js';
import { History } from './timeline.js';
import { SimPanel } from './sim.js';

const MODELS = [['humanoid-unitree-g1', 'g1'], ['arm-franka-panda', 'panda'], ['arm-agilex-piperx', 'piperx']];
const TRENDS = [['position', 'rad'], ['torque', 'N·m'], ['windingTemperature', '°C']];
const WINDOW_S = 60;
const fr = new Freshness();
const st = { thing: null, joint: null, features: {}, buf: {}, sim: null, range: 'h24', tab: 'live', last: {} };
const hist = new History((j) => select(j));
let view, simp;

export function initRobot() {
  view = new Robot3D($('view'), $('labels'), (j) => select(j));
  simp = new SimPanel($('sim'));
  $('reset').onclick = () => view.reset();
  $('thing').onchange = () => { location.hash = `#/${encodeURIComponent($('thing').value)}`; };
  $('ranges').onclick = (e) => {
    const b = e.target.closest('[data-r]');
    if (!b) return;
    st.range = b.dataset.r;
    for (const x of $('ranges').children) x.classList.toggle('on', x === b);
    st.last.ev = st.last.j = 0;
    hist.series = null;
    renderDetail(true);
  };
  return view;
}

const jointNames = () => Object.keys(st.features).filter((f) => isJoint(f, st.features[f])).sort(byName);
const cond = (f) => fr.cond(st.thing, f, st.features);
const due = (k, ms) => { if (Date.now() - (st.last[k] || 0) < ms) return false; st.last[k] = Date.now(); return true; };

export async function openRobot(id, joint) {
  if (id === st.thing) { if (joint && joint !== st.joint) select(joint); return; }
  const things = await loadFleet(), th = things.find((x) => x.thingId === id) || things[0];
  $('thing').innerHTML = things.map((x) => `<option value="${esc(x.thingId)}">${esc(x.thingId)} · ${esc(x.attributes?.model || '')}</option>`).join('');
  if (!th) { $('msg').textContent = t('noTwins'); return; }
  $('thing').value = th.thingId;
  Object.assign(st, { thing: th.thingId, joint: null, features: th.features || {}, buf: {}, sim: th.sim, last: {} });
  hist.iv = {};
  hist.series = {};
  simp.set(st.sim, jointNames(), null);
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
  if (joint) select(joint);
}

export async function tickRobot() {
  const id = st.thing;
  if (!id) return;
  const th = await api(`things/${encodeURIComponent(id)}?fields=features`);
  if (id !== st.thing) return;
  st.features = th.features || {};
  fr.update(id, st.features);
  const now = Date.now() / 1000, pose = {}, conds = {}, info = {};
  for (const f of jointNames()) {
    const p = st.features[f].properties || {}, s = p.status || {}, c = cond(f);
    pose[f] = s.position;
    conds[f] = c;
    info[f] = `${f} · ${t(c)} · ${t('hi')} ${fmt(p.phm?.healthIndex)} · ${fmt(s.windingTemperature, 1)} °C`;
    if (fr.fresh(id, f)) {                             // rolling window for the live trends
      const b = st.buf[f] || (st.buf[f] = []);
      b.push([now * 1000, s.position, s.torque, s.windingTemperature]);
      while (b.length && now * 1000 - b[0][0] > WINDOW_S * 1000) b.shift();
    }
  }
  view.setPose(pose);
  view.setConditions(conds, info);
  const up = jointNames().some((f) => fr.fresh(id, f));
  $('live').textContent = t(up ? 'live' : 'nodata');
  $('live').className = `pill ${up ? 'normal' : 'stale'}`;
  if (st.sim && due('sim', 2000)) st.sim = await api(`things/${encodeURIComponent(st.sim.thingId)}?fields=thingId,attributes`);
  if (due('ev', 60000)) await hist.loadEvents(id, st.range);
  if (st.tab === 'hist' && st.joint && due('j', 60000)) await hist.loadJoint(id, st.joint, st.range);
  if (id !== st.thing) return;
  renderHeader();
  if (due('list', 1000)) {
    renderList(false);
    hist.drawTimeline($('tlbody'), { range: st.range, sim: st.sim, selected: st.joint });
    simp.set(st.sim, jointNames(), st.joint);
    simp.render(hist.iv);
  }
  renderDetail(false);
}

export function relabelRobot() {
  renderHeader();
  renderList(true);
  renderDetail(true);
  simp.key = '';
  simp.set(st.sim, jointNames(), st.joint);
  simp.render(hist.iv);
  hist.drawTimeline($('tlbody'), { range: st.range, sim: st.sim, selected: st.joint });
}

function renderHeader() {
  const n = {};
  for (const f of jointNames()) n[cond(f)] = (n[cond(f)] || 0) + 1;
  $('counts').innerHTML = ['fault', 'alert', 'watch', 'normal', 'stale', 'none'].filter((c) => n[c])
    .map((c) => `<span class="pill ${c}">${n[c]} ${t(c)}</span>`).join('');
  const b = st.features.battery?.properties?.status, c = st.features.controller?.properties?.status;
  $('meta').textContent = [b?.voltage > 0 && `${t('battery')} ${fmt(b.soc, 0)} % · ${fmt(b.voltage, 1)} V`, c?.mode && `${t('mode')} ${c.mode}`].filter(Boolean).join('   ');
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

export function select(j) {
  st.joint = j === st.joint ? null : j;
  st.last.j = 0;
  hist.series = null;                                  // loading
  view.select(st.joint);
  renderList(false);
  renderDetail(true);
  hist.drawTimeline($('tlbody'), { range: st.range, sim: st.sim, selected: st.joint });
  simp.set(st.sim, jointNames(), st.joint);
  if (st.joint) $('list').querySelector(`[data-j="${CSS.escape(st.joint)}"]`)?.scrollIntoView({ block: 'nearest' });
}

function renderDetail(rebuild) {
  const d = $('detail'), f = st.joint;
  if (!f) { d.innerHTML = `<span class="mute">${t('pick')}</span>`; d.dataset.j = ''; return; }
  if (rebuild || d.dataset.j !== `${f}|${st.tab}`) {
    d.dataset.j = `${f}|${st.tab}`;
    const g = `http://${location.hostname}:13000/d/phm-g1-health?var-thing_id=${encodeURIComponent(st.thing)}`;
    d.innerHTML = `<h2><span id="dn"></span><span id="dc" class="pill"></span><button id="dfocus" class="small">${t('focus')}</button></h2><dl id="dv"></dl>
      <div class="tabs" id="dtabs"><button data-tab="live" class="${st.tab === 'live' ? 'on' : ''}">${t('liveTab')}</button><button data-tab="hist" class="${st.tab === 'hist' ? 'on' : ''}">${t('histTab')} · ${t(st.range)}</button></div>`
      + (st.tab === 'live' ? TRENDS.map(([k, u]) => `<div class="spark"><span>${t(k)}<br><b id="sv-${k}"></b> ${u}</span><canvas id="sp-${k}"></canvas></div>`).join('')
        : '<div id="hist"></div>')
      + `<p class="links"><a href="${esc(g)}" target="_blank" rel="noopener">${t('grafana')}</a></p>`;
    $('dfocus').onclick = () => view.focus(f);
    $('dtabs').onclick = (e) => {
      const b = e.target.closest('[data-tab]');
      if (b) { st.tab = b.dataset.tab; st.last.j = 0; hist.series = null; renderDetail(true); }
    };
  }
  const p = st.features[f]?.properties || {}, s = p.status || {}, h = p.phm || {}, c = cond(f);
  $('dn').textContent = f;
  $('dc').textContent = t(c);
  $('dc').className = `pill ${c}`;
  const rows = [['hi', fmt(h.healthIndex)], ['score', fmt(h.anomalyScore)],
    ['rul', h.rulHours >= 0 ? `${fmt(h.rulHours, 1)} h` : t('notEst')], ['vel', `${fmt(s.velocity, 3)} rad/s`],
    ['drv', `${fmt(s.driverTemperature, 1)} °C`], ['rated', `${fmt(p.configuration?.ratedTorque, 0)} N·m`],
    ['faultCode', s.faultCode ?? '–'], ['assessed', h.lastAssessedAt ? new Date(h.lastAssessedAt).toLocaleTimeString() : '–'], ['model', h.modelRef || '–']];
  $('dv').innerHTML = rows.map(([k, v]) => `<div><dt>${t(k)}</dt><dd>${esc(v)}</dd></div>`).join('');
  if (st.tab === 'hist') { hist.drawJoint($('hist'), { range: st.range, sim: st.sim, joint: f }); return; }
  const now = Date.now();
  TRENDS.forEach(([k], i) => {
    $(`sv-${k}`).textContent = fmt(s[k], k === 'position' ? 3 : 2);
    line($(`sp-${k}`), (st.buf[f] || []).map((r) => [r[0], r[i + 1]]).filter((r) => Number.isFinite(r[1])), { t0: now - WINDOW_S * 1000, t1: now });
  });
}
