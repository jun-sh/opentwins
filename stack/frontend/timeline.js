// Robot page history: PHM event frames as per-joint condition intervals (timeline), injected simulator faults on
// the same axis with the time PHM took to detect them, and the PHM history of one joint as stacked charts that
// share a time axis and a crosshair (trends).
import { $, esc, LEVEL, flux } from './data.js';
import { t, when } from './i18n.js';
import { css, ChartGroup } from './charts.js';
import { toRow, episodes } from './alerts.js';

export const RANGES = { h6: 6 * 3600e3, h24: 86400e3, d7: 7 * 86400e3 };
const WINDOW = { h6: '2m', h24: '6m', d7: '30m' };
// worker defaults (stack/phm/phm_worker.py): watch / alert limits
const CHARTS = [['healthIndex', { lo: 0, hi: 1 }], ['anomalyScore', { marks: [1, 2] }], ['rulHours', { marks: [8, 1] }],
  ['temperature', {}], ['driftSigma', { marks: [null, 10] }]];
const q = (s) => JSON.stringify(s);

// Event rows -> { joint: [{ t0, t1, cond, reason }] }. Escalation writes end(old) + start(new) at the same time.
function intervals(rows, now) {
  const by = {}, open = {};
  for (const e of [...rows].sort((a, b) => a.t - b.t || (a.phase === 'start') - (b.phase === 'start'))) {  // end before start
    if (e.phase === 'start') {
      if (open[e.joint]) open[e.joint].t1 = e.t;
      (by[e.joint] ||= []).push(open[e.joint] = { t0: e.t, t1: now, cond: e.cond, reason: e.reason });
    } else if (open[e.joint]) {
      open[e.joint].t1 = e.t;
      open[e.joint] = null;
    }
  }
  return by;
}

// Injected faults (simulator twin attributes) -> [{ joint, kind, level, t0, t1, active, detectedMin }]
export function faultSpans(sim, iv, now) {
  const a = sim?.attributes || {};
  return [...(a.faults || []).map((f) => ({ ...f, active: true })), ...(a.log || [])].filter((f) => f.since).map((f) => {
    const t0 = Date.parse(f.since), t1 = f.active ? Math.min(now, Date.parse(f.until)) : Date.parse(f.endedAt);
    const hit = (iv[f.joint] || []).find((i) => i.t0 >= t0 - 60e3);
    return { ...f, t0, t1, detectedMin: hit ? Math.max(0, (hit.t0 - t0) / 60e3) : null };
  });
}

export class History {
  constructor(onPick) {
    this.onPick = onPick;
    this.iv = {};
    this.eps = [];
    this.series = {};
    this.group = new ChartGroup();
  }

  async loadEvents(thing) {               // 30 days, so an episode that started long ago is still known as open
    const rows = (await flux(`from(bucket: "phm_agg") |> range(start: -30d)
      |> filter(fn: (r) => r._measurement == "event_frame" and r.thing_id == ${q(thing)})
      |> pivot(rowKey: ["_time", "thing_id", "feature_id"], columnKey: ["_field"], valueColumn: "_value")`)).map(toRow);
    this.iv = intervals(rows, Date.now());
    this.eps = episodes(rows);
  }

  async loadJoint(thing, joint, range) {
    const rows = await flux(`from(bucket: "phm_agg") |> range(start: -${RANGES[range] / 1000}s)
      |> filter(fn: (r) => r._measurement == "phm" and r.thing_id == ${q(thing)} and r.feature_id == ${q(joint)})
      |> filter(fn: (r) => ${CHARTS.map(([k]) => `r._field == ${q(k)}`).join(' or ')})
      |> aggregateWindow(every: ${WINDOW[range]}, fn: mean, createEmpty: false)`);
    this.series = {};
    for (const r of rows) (this.series[r._field] ||= []).push([Date.parse(r._time), Number(r._value)]);
    for (const s of Object.values(this.series)) s.sort((a, b) => a[0] - b[0]);
  }

  // Timeline: one row per joint with an interval or a fault in the range (worst first), plus the selection.
  drawTimeline(el, { range, sim, selected }) {
    const now = Date.now(), t0 = now - RANGES[range], span = now - t0;
    const faults = faultSpans(sim, this.iv, now).filter((f) => f.t1 > t0);
    const rows = {};
    for (const [j, list] of Object.entries(this.iv)) {
      const vis = list.filter((i) => i.t1 > t0);
      if (vis.length) rows[j] = { iv: vis, f: [] };
    }
    for (const f of faults) (rows[f.joint] ||= { iv: [], f: [] }).f.push(f);
    if (selected && !rows[selected]) rows[selected] = { iv: [], f: [] };
    const worst = (r) => Math.max(-1, ...r.iv.map((i) => LEVEL[i.cond] ?? 0)) + (r.f.length ? 0.5 : 0);
    const names = Object.keys(rows).sort((a, b) => worst(rows[b]) - worst(rows[a]) || a.localeCompare(b));
    const pos = (a, b) => `left:${((Math.max(a, t0) - t0) / span) * 100}%;width:${Math.max(0.4, ((Math.min(b, now) - Math.max(a, t0)) / span) * 100)}%`;
    const ticks = [0, 0.25, 0.5, 0.75, 1].map((k) => `<span style="left:${k * 100}%">${when(t0 + k * span)}</span>`).join('');
    const body = names.map((j) => {
      const r = rows[j];
      const bars = r.iv.map((i) => `<i class="${i.cond}" style="${pos(i.t0, i.t1)}"
        title="${esc(`${t(i.cond)} · ${when(i.t0)} – ${i.t1 >= now - 1000 ? '…' : when(i.t1)} · ${i.reason}`)}"></i>`).join('')
        + r.f.map((f) => `<i class="inj" style="${pos(f.t0, f.t1)}" title="${esc(`${t('injected', t(f.kind))} ${f.level} · ${when(f.t0)}`)}"></i>`).join('');
      const note = r.f.map((f) => (f.detectedMin === null ? t('notDetected') : t('detectedAfter', f.detectedMin.toFixed(0)))).join(' · ');
      return `<button class="tlrow${j === selected ? ' sel' : ''}" data-j="${esc(j)}"><span class="n">${esc(j)}</span>
        <span class="bar">${bars}</span><span class="note">${esc(note)}</span></button>`;
    }).join('');
    el.innerHTML = names.length ? `<div class="tlrow axis"><span></span><span class="bar ticks">${ticks}</span><span></span></div>${body}`
      : `<p class="empty">${t('tlEmpty')}</p>`;
    el.onclick = (e) => { const r = e.target.closest('[data-j]'); if (r) this.onPick(r.dataset.j); };
  }

  // Trends: stacked PHM charts of one joint over the range, its condition intervals and injected faults as bands,
  // limits as dashed lines, one crosshair for all charts.
  drawTrends(el, { range, sim, joint }) {
    if (!joint) { el.dataset.k = ''; el.innerHTML = `<p class="empty">${t('pickTrend')}</p>`; return; }
    if (!this.series || !Object.keys(this.series).length) {
      el.dataset.k = '';
      el.innerHTML = `<p class="empty">${this.series ? t('noHist') : '…'}</p>`;
      return;
    }
    const now = Date.now(), t0 = now - RANGES[range], col = (c) => css(`--${c}`);
    const bands = [...(this.iv[joint] || []).map((i) => ({ t0: i.t0, t1: i.t1, color: col(i.cond) })),
      ...faultSpans(sim, this.iv, now).filter((f) => f.joint === joint).map((f) => ({ t0: f.t0, t1: f.t1, color: col('accent') }))];
    if (el.dataset.k !== `${joint}|${range}`) {
      el.dataset.k = `${joint}|${range}`;
      el.innerHTML = `<div class="trhead"><b>${esc(t('trendsFor', joint))}</b><span id="trcur" class="mute"></span></div>`
        + CHARTS.map(([k]) => `<div class="trrow"><span>${t(k)}<b id="hv-${k}"></b></span><canvas id="hc-${k}"></canvas></div>`).join('');
    }
    this.group.set(CHARTS.map(([k, o]) => ({
      canvas: $(`hc-${k}`), pts: this.series[k] || [],
      opts: { lo: o.lo, hi: o.hi, bands, marks: (o.marks || []).map((v, i) => v !== null && { v, color: col(i ? 'alert' : 'watch') }).filter(Boolean) },
      out: (p, cur) => {
        const pts = this.series[k] || [];
        $(`hv-${k}`).textContent = p ? p[1].toFixed(2) : pts.length ? pts.at(-1)[1].toFixed(2) : '–';
        $('trcur').textContent = cur === undefined ? '' : when(cur);
      },
    })), t0, now);
  }
}
