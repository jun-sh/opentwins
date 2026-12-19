// Fleet overview: one card per robot twin (condition, health, RUL, 24 h trend), fleet KPIs, recent PHM events.
import { $, esc, fmt, LEVEL, isJoint, byName, flux, loadFleet, source, Freshness } from './data.js';
import { t, dur, when } from './i18n.js';
import { line } from './charts.js';

const fr = new Freshness();
const CONDS = ['fault', 'alert', 'watch', 'normal', 'stale', 'none'];
let things = [], trend = {}, events = [], lastHist = 0, lastTick = 0;

export const EVENTS_7D = `from(bucket: "phm_agg") |> range(start: -7d)
  |> filter(fn: (r) => r._measurement == "event_frame")
  |> pivot(rowKey: ["_time", "thing_id", "feature_id"], columnKey: ["_field"], valueColumn: "_value")
  |> group() |> sort(columns: ["_time"], desc: true) |> limit(n: 300)`;

export const toEvent = (r) => ({ t: Date.parse(r._time), thing: r.thing_id, joint: r.feature_id, phase: r.phase,
  cond: r.condition, reason: r.reason || '', durS: Number(r.durationS) });

async function loadHistory() {
  const [tr, ev] = await Promise.all([
    flux(`from(bucket: "phm_agg") |> range(start: -24h)
      |> filter(fn: (r) => r._measurement == "phm" and r._field == "healthIndex")
      |> group(columns: ["thing_id"]) |> aggregateWindow(every: 30m, fn: min, createEmpty: false)`),
    flux(EVENTS_7D)]);
  trend = {};
  for (const r of tr) (trend[r.thing_id] ||= []).push([Date.parse(r._time), Number(r._value)]);
  events = ev.map(toEvent);
}

export async function tickFleet() {
  if (Date.now() - lastTick < 1000) return;
  lastTick = Date.now();
  things = await loadFleet();
  for (const th of things) fr.update(th.thingId, th.features);
  if (Date.now() - lastHist > 60000) {
    lastHist = Date.now();
    loadHistory().then(render).catch((e) => console.warn('history', e.message));
  }
  render();
}

export function resetFleet() { lastHist = lastTick = 0; }

function summary(th) {
  const joints = Object.keys(th.features || {}).filter((f) => isJoint(f, th.features[f])).sort(byName);
  const n = {}, worst = [];
  let minHi = Infinity, minRul = Infinity, up = false;
  for (const f of joints) {
    const c = fr.cond(th.thingId, f, th.features), p = th.features[f].properties?.phm || {};
    n[c] = (n[c] || 0) + 1;
    if (c !== 'stale') up = true;
    if (LEVEL[c] > 0) worst.push([f, c]);
    if (c !== 'stale' && Number.isFinite(p.healthIndex)) minHi = Math.min(minHi, p.healthIndex);
    if (c !== 'stale' && p.rulHours >= 0) minRul = Math.min(minRul, p.rulHours);
  }
  worst.sort((a, b) => LEVEL[b[1]] - LEVEL[a[1]]);
  const top = up ? CONDS.find((c) => n[c] && c !== 'stale') || 'none' : 'stale';
  return { joints, n, worst, minHi, minRul, up, top };
}

function pills(n) {
  return CONDS.filter((c) => n[c]).map((c) => `<span class="pill ${c}">${n[c]} ${t(c)}</span>`).join('');
}

function render() {
  if ($('fleet').hidden) return;
  const sums = things.map((th) => [th, summary(th)]), all = {};
  sums.sort((a, b) => b[1].up - a[1].up || (LEVEL[b[1].top] ?? -1) - (LEVEL[a[1].top] ?? -1));   // online, worst first
  for (const [, s] of sums) for (const [c, k] of Object.entries(s.n)) all[c] = (all[c] || 0) + k;
  const open = sums.reduce((k, [, s]) => k + s.worst.length, 0);
  const since = Date.now() - 86400e3, new24 = events.filter((e) => e.phase === 'start' && e.t > since).length;
  $('kpis').innerHTML = [
    [t('robots'), t('ofN', sums.filter(([, s]) => s.up).length, sums.length)],
    [t('jointsKpi'), `<span class="pills">${pills(all)}</span>`],
    [t('openEvents'), open], [t('events24'), new24],
  ].map(([k, v]) => `<div class="kpi"><span>${k}</span><b>${v}</b></div>`).join('');

  $('cards').innerHTML = sums.map(([th, s]) => {
    const id = th.thingId, name = id.split(':')[1], b = th.features?.battery?.properties?.status;
    const stats = [[t('minHealth'), fmt(s.minHi)], [t('minRul'), Number.isFinite(s.minRul) ? `${fmt(s.minRul, 1)} h` : t('notEst')]];
    if (b?.voltage > 0) stats.push([t('battery'), `${fmt(b.soc, 0)} %`]);
    const worst = s.worst.slice(0, 3).map(([f, c]) => `<span class="pill ${c}">${t(c)}</span> ${esc(f)}`).join('<br>');
    return `<a class="card ${s.top}" href="#/${encodeURIComponent(id)}">
      <div class="ch"><b>${esc(name)}</b><span class="pill ${s.top}">${t(s.up ? s.top : 'offline')}</span></div>
      <div class="sub">${esc(th.attributes?.model || '')} · <span class="tag">${t(source(th))}</span>${th.sim ? ` · <span class="tag sim">${t('simAvail')}</span>` : ''}</div>
      <dl>${stats.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>
      <div class="pills">${pills(s.n)}</div>
      <div class="tr"><span>${t('trend24')}</span><canvas data-trend="${esc(id)}"></canvas></div>
      <div class="worst">${worst || `<span class="mute">${t(s.up ? 'allNormal' : 'nodata')}</span>`}</div></a>`;
  }).join('');
  const now = Date.now();
  for (const cv of $('cards').querySelectorAll('canvas[data-trend]')) {
    line(cv, trend[cv.dataset.trend] || [], { t0: now - 86400e3, t1: now, lo: 0, hi: 1 });
  }

  $('evlist').innerHTML = events.length ? events.slice(0, 80).map((e) => {
    const c = e.phase === 'start' ? e.cond : 'normal', what = e.phase === 'start' ? `${t('evStart')} · ${esc(e.reason)}` : t('evEnd', dur(e.durS));
    return `<a class="ev" href="#/${encodeURIComponent(e.thing)}/${encodeURIComponent(e.joint)}">
      <span class="mute">${when(e.t)}</span><span class="pill ${c}">${t(c)}</span>
      <span><b>${esc(e.thing.split(':')[1])}</b> · ${esc(e.joint)}<br><span class="mute">${what}</span></span></a>`;
  }).join('') : `<p class="mute">${t('noEvents')}</p>`;
}
