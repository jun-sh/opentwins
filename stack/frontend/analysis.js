// Analysis tab, in the style of model-based condition monitoring: for each signal of the selected joint the 30 s
// aggregate over the global range ("actual") against an expected value from a baseline period (median ± 3σ, the
// same statistics and sigma floor as the PHM worker's drift), and the residual in σ below it. The charts are
// returned as defs for History.drawTrends, so they share one crosshair with the PHM indicator charts.
import { $, esc, fmt, flux } from './data.js';
import { t, when } from './i18n.js';
import { css } from './charts.js';
import { RANGES } from './timeline.js';

const SIGNALS = [['windingTemperature', 'windingTemperature', '°C'], ['driverTemperature', 'drv', '°C'],
  ['torque', 'torque', 'N·m'], ['velocity', 'vel', 'rad/s']];
const EVERY = { h6: '1m', h24: '5m', d7: '30m' };
const BASELINE_S = 2 * 3600;            // PHM_BASELINE_S default (stack/phm/phm_worker.py)
const q = (s) => JSON.stringify(s);

function stats(vals) {
  if (vals.length < 10) return null;
  const v = [...vals].sort((a, b) => a - b), n = v.length;
  const med = n % 2 ? v[n >> 1] : (v[n / 2 - 1] + v[n / 2]) / 2;
  const mean = v.reduce((a, b) => a + b, 0) / n, sd = Math.sqrt(v.reduce((a, b) => a + (b - mean) ** 2, 0) / n);
  return { med, sd: Math.max(sd, 0.01 * Math.abs(med), 1e-3) };
}

export class Analysis {
  constructor() { this.data = null; }

  async load(thing, joint, range) {
    const now = Date.now(), t0 = now - RANGES[range];
    const sel = `r._measurement == "telemetry_30s" and r.thing_id == ${q(thing)} and r.feature_id == ${q(joint)}
      and (${SIGNALS.map(([k]) => `r._field == ${q(k)}`).join(' or ')})`;
    const fixed = await flux(`from(bucket: "phm_agg") |> range(start: 0)
      |> filter(fn: (r) => r._measurement == "phm_baseline" and r.thing_id == ${q(thing)}) |> group() |> sort(columns: ["_time"]) |> last()`);
    const b0 = fixed.length ? Number(fixed[0]._value) : Math.round(t0 / 1000) - 86400;
    const b1 = fixed.length ? b0 + BASELINE_S : Math.round(t0 / 1000);
    const [act, base] = await Promise.all([
      flux(`from(bucket: "phm_agg") |> range(start: -${RANGES[range] / 1000}s) |> filter(fn: (r) => ${sel})
        |> aggregateWindow(every: ${EVERY[range]}, fn: mean, createEmpty: false)`),
      flux(`from(bucket: "phm_agg") |> range(start: ${b0}, stop: ${b1}) |> filter(fn: (r) => ${sel})`)]);
    const sig = {};
    for (const [k] of SIGNALS) {
      const pts = act.filter((r) => r._field === k).map((r) => [Date.parse(r._time), Number(r._value)]).sort((a, b) => a[0] - b[0]);
      sig[k] = { pts, ref: stats(base.filter((r) => r._field === k).map((r) => Number(r._value))) };
      const ref = sig[k].ref;
      sig[k].res = ref ? pts.map(([tt, v]) => [tt, (v - ref.med) / ref.sd]) : [];
    }
    this.data = { key: `${thing}|${joint}|${range}`, fixed: fixed.length > 0, b0: b0 * 1000, b1: b1 * 1000, sig };
  }

  // Builds the signal rows in el (once per joint and range) and returns their chart defs.
  defs(el, key) {
    const d = this.data;
    if (!d || d.key !== key) { el.dataset.k = ''; el.innerHTML = '<p class="empty">…</p>'; return []; }
    if (el.dataset.k !== key) {
      el.dataset.k = key;
      el.innerHTML = `<div class="trhead"><b>${esc(t('analysisFor', key.split('|')[1]))}</b><span id="trcur" class="mute"></span></div>
        <p class="anote">${esc(t(d.fixed ? 'baseFixed' : 'baseSliding', when(d.b0), when(d.b1)))}
        <span class="key"><i class="k-act"></i>${t('actual')}<i class="k-exp"></i>${t('expected')} ± 3σ</span></p>`
        + SIGNALS.map(([k, label, u]) => `<div class="arow2"><span>${t(label)} <i>${u}</i><b id="av-${k}"></b>
          <em>${t('expected')} <span id="ae-${k}"></span></em><em>${t('residual')} <span id="ar-${k}"></span></em></span>
          <div><canvas id="ac-${k}" class="act"></canvas><canvas id="rc-${k}" class="res"></canvas></div></div>`).join('');
    }
    const out = [];
    for (const [k] of SIGNALS) {
      const { pts, ref, res } = d.sig[k];
      $(`ae-${k}`).textContent = ref ? `${fmt(ref.med)} ± ${fmt(3 * ref.sd)}` : t('noBase');
      out.push({ canvas: $(`ac-${k}`), pts, opts: { env: ref && { mid: ref.med, lo: ref.med - 3 * ref.sd, hi: ref.med + 3 * ref.sd } },
        out: (p) => { $(`av-${k}`).textContent = p ? fmt(p[1]) : pts.length ? fmt(pts.at(-1)[1]) : '–'; } });
      out.push({ canvas: $(`rc-${k}`), pts: res, opts: { fill: false, digits: 1, marks: [{ v: 3, color: css('--alert') }, { v: -3, color: css('--alert') }] },
        out: (p) => { const v = p ? p[1] : res.at(-1)?.[1]; $(`ar-${k}`).textContent = v === undefined ? '–' : `${fmt(v, 1)} σ`; $(`ar-${k}`).className = Math.abs(v) > 3 ? 'warn' : ''; } });
    }
    return out;
  }
}
