// Fleet overview: KPI strip, one table row per robot twin (status, source, lowest health, shortest RUL, active
// alerts by priority, health trend over the global range) and the active alerts of the whole fleet.
import { $, esc, fmt, LEVEL, isJoint, flux, loadFleet, source, Freshness, ui } from './data.js';
import { t } from './i18n.js';
import { line } from './charts.js';
import { RANGES } from './timeline.js';
import { episodes, loadEpisodes, alertRow, bindAlertList } from './alerts.js';

const fr = new Freshness();
const CONDS = ['fault', 'alert', 'watch', 'normal', 'stale', 'none'];
let things = [], trend = {}, eps = [], lastHist = 0, lastTick = 0;

async function loadHistory() {
  const r = RANGES[ui.range] / 1000;
  const [tr, rows] = await Promise.all([
    flux(`from(bucket: "phm_agg") |> range(start: -${r}s)
      |> filter(fn: (r) => r._measurement == "phm" and r._field == "healthIndex")
      |> group(columns: ["thing_id"]) |> aggregateWindow(every: ${Math.round(r / 60)}s, fn: min, createEmpty: false)`),
    loadEpisodes()]);
  trend = {};
  for (const x of tr) (trend[x.thing_id] ||= []).push([Date.parse(x._time), Number(x._value)]);
  eps = episodes(rows);
}

export async function tickFleet() {
  if (Date.now() - lastTick < 1000) return;
  lastTick = Date.now();
  things = await loadFleet();
  for (const th of things) fr.update(th.thingId, th.features);
  if (Date.now() - lastHist > 60000) {
    lastHist = Date.now();
    await loadHistory().catch((e) => console.warn('history', e.message));
  }
  render();
}

export function resetFleet() { lastHist = lastTick = 0; }

function summary(th) {
  const joints = Object.keys(th.features || {}).filter((f) => isJoint(f, th.features[f]));
  const n = {};
  let minHi = Infinity, minRul = Infinity, up = false;
  for (const f of joints) {
    const c = fr.cond(th.thingId, f, th.features), p = th.features[f].properties?.phm || {};
    n[c] = (n[c] || 0) + 1;
    if (c === 'stale') continue;
    up = true;
    if (Number.isFinite(p.healthIndex)) minHi = Math.min(minHi, p.healthIndex);
    if (p.rulHours >= 0) minRul = Math.min(minRul, p.rulHours);
  }
  const top = up ? CONDS.find((c) => n[c] && c !== 'stale') || 'none' : 'stale';
  return { joints, n, minHi, minRul, up, top };
}

const pills = (n) => CONDS.filter((c) => n[c]).map((c) => `<span class="pill ${c}">${n[c]} ${t(c)}</span>`).join('');

function render() {
  if ($('fleet').hidden) return;
  const sums = things.map((th) => [th, summary(th)]), all = {};
  sums.sort((a, b) => b[1].up - a[1].up || (LEVEL[b[1].top] ?? -1) - (LEVEL[a[1].top] ?? -1));
  for (const [, s] of sums) for (const [c, k] of Object.entries(s.n)) all[c] = (all[c] || 0) + k;
  const open = eps.filter((e) => e.open), since = Date.now() - 86400e3;
  const byPrio = (list) => [1, 2, 3].map((p) => [p, list.filter((e) => e.prio === p).length]);
  $('kpis').innerHTML = [
    [t('robots'), t('ofN', sums.filter(([, s]) => s.up).length, sums.length), ''],
    [t('openEvents'), open.length, byPrio(open).map(([p, k]) => `<span class="prio-chip p${p}">P${p} ${k}</span>`).join('')],
    [t('events24'), eps.filter((e) => e.t0 > since).length, ''],
    [t('jointsKpi'), sums.reduce((k, [, s]) => k + s.joints.length, 0), `<span class="pills">${pills(all)}</span>`],
  ].map(([k, v, sub]) => `<div class="kpi"><span class="k">${k}</span><b>${v}</b><div class="sub">${sub}</div></div>`).join('');

  $('ftable').innerHTML = `<div class="frow head"><span>${t('colState')}</span><span>${t('colRobot')}</span><span>${t('colSource')}</span>
    <span>${t('colHealth')}</span><span>${t('colRul')}</span><span>${t('colAlerts')}</span><span>${t('colTrend')} · ${t(ui.range)}</span></div>`
    + sums.map(([th, s]) => {
      const id = th.thingId, mine = open.filter((e) => e.thing === id), b = th.features?.battery?.properties?.status;
      const hi = Number.isFinite(s.minHi) ? s.minHi : null;
      return `<a class="frow" href="#/${encodeURIComponent(id)}">
        <span><span class="dot ${s.up ? s.top : 'stale'}"></span>${t(s.up ? s.top : 'offline')}</span>
        <span class="name"><b>${esc(id.split(':')[1])}</b><span class="mute">${esc(th.attributes?.model || '')}${b?.voltage > 0 ? ` · ${t('battery')} ${fmt(b.soc, 0)} %` : ''}</span></span>
        <span><span class="tag">${t(source(th))}</span>${th.sim ? `<span class="tag sim">${t('simAvail')}</span>` : ''}</span>
        <span class="hcell"><span class="hb"><i style="width:${(hi ?? 0) * 100}%"></i></span>${hi === null ? '–' : fmt(hi)}</span>
        <span>${Number.isFinite(s.minRul) ? `${fmt(s.minRul, 1)} h` : `<span class="mute">${t('notEst')}</span>`}</span>
        <span class="pc">${byPrio(mine).filter(([, k]) => k).map(([p, k]) => `<span class="prio-chip p${p}">P${p} ${k}</span>`).join('') || '<span class="mute">–</span>'}</span>
        <span><canvas data-trend="${esc(id)}"></canvas></span></a>`;
    }).join('');
  const now = Date.now();
  for (const cv of $('ftable').querySelectorAll('canvas[data-trend]')) {
    line(cv, trend[cv.dataset.trend] || [], { t0: now - RANGES[ui.range], t1: now, lo: 0, hi: 1 });
  }
  const top = open.sort((a, b) => a.prio - b.prio || b.t0 - a.t0);
  $('factive').innerHTML = top.length ? top.slice(0, 12).map((e) => alertRow(e)).join('') : `<p class="empty">${t('noActive')}</p>`;
  bindAlertList($('factive'), () => { lastHist = 0; lastTick = 0; tickFleet(); });
}
