// Alerts: PHM event frames (InfluxDB phm_agg `event_frame`) grouped into episodes per joint, with a priority
// (P1 fault, P2 alert, P3 watch), a status (active / recovered) and an acknowledgement. Acknowledgements are kept
// in this browser's localStorage only: there is no alarm store in the stack yet (see stack/README.md).
import { $, esc, flux } from './data.js';
import { t, dur, when } from './i18n.js';

export const PRIO = { fault: 1, alert: 2, watch: 3 };
const ACK_KEY = 'phm-ack';
const acks = () => JSON.parse(localStorage.getItem(ACK_KEY) || '{}');

export const toRow = (r) => ({ t: Date.parse(r._time), thing: r.thing_id, joint: r.feature_id, phase: r.phase,
  cond: r.condition, reason: r.reason || '' });

// rows -> episodes, newest first. An escalation (end + start at the same instant) stays one episode.
export function episodes(rows) {
  const cur = {}, out = [], ack = acks();
  for (const e of [...rows].sort((a, b) => a.t - b.t || (a.phase === 'start') - (b.phase === 'start'))) {
    const k = `${e.thing}|${e.joint}`, c = cur[k];
    if (e.phase === 'start') {
      if (c && c.t1 === e.t) { c.t1 = null; c.prio = Math.min(c.prio, PRIO[e.cond] || 3); c.cond = e.cond; c.reason = e.reason; continue; }
      if (c && c.t1 === null) c.t1 = e.t;
      out.push(cur[k] = { thing: e.thing, joint: e.joint, t0: e.t, t1: null, cond: e.cond, prio: PRIO[e.cond] || 3, reason: e.reason });
    } else if (c && c.t1 === null) {
      c.t1 = e.t;
    }
  }
  for (const ep of out) { ep.id = `${ep.thing}|${ep.joint}|${ep.t0}`; ep.open = ep.t1 === null; ep.ack = ack[ep.id] || null; }
  return out.reverse();
}

export function acknowledge(id) {
  const a = acks();
  a[id] = Date.now();
  for (const [k, v] of Object.entries(a)) if (Date.now() - v > 30 * 86400e3) delete a[k];   // keep it small
  localStorage.setItem(ACK_KEY, JSON.stringify(a));
}

export async function loadEpisodes(thing) {
  const rows = await flux(`from(bucket: "phm_agg") |> range(start: -30d)
    |> filter(fn: (r) => r._measurement == "event_frame"${thing ? ` and r.thing_id == ${JSON.stringify(thing)}` : ''})
    |> pivot(rowKey: ["_time", "thing_id", "feature_id"], columnKey: ["_field"], valueColumn: "_value")
    |> group()`);
  return rows.map(toRow);
}

// One alert row: priority, status, what and where, when, acknowledgement. Used on the alerts page and the robot page.
export function alertRow(ep, { robot = true } = {}) {
  const now = Date.now(), status = ep.open ? 'active' : 'recovered';
  const ack = ep.ack ? `<span class="mute" title="${when(ep.ack)}">${t('acked')}</span>`
    : `<button class="small ghost" data-ack="${esc(ep.id)}">${t('ack')}</button>`;
  return `<div class="arow p${ep.prio}${ep.open ? ' open' : ''}" data-href="#/${encodeURIComponent(ep.thing)}/${encodeURIComponent(ep.joint)}">
    <span class="prio">P${ep.prio}</span>
    <span class="what"><b>${robot ? `${esc(ep.thing.split(':')[1])} · ` : ''}${esc(ep.joint)}</b><span class="mute">${t(ep.cond)} · ${esc(ep.reason)}</span></span>
    <span class="st ${status}">${t(status)}</span>
    <span class="mute when">${when(ep.t0)}<br>${t('for', dur(((ep.t1 ?? now) - ep.t0) / 1000))}</span>
    <span class="ackc">${ack}</span></div>`;
}

export function bindAlertList(el, onChange) {
  el.onclick = (e) => {
    const b = e.target.closest('[data-ack]');
    if (b) { e.stopPropagation(); acknowledge(b.dataset.ack); onChange(); return; }
    const r = e.target.closest('[data-href]');
    if (r) location.hash = r.dataset.href;
  };
}

// ---- alerts page (#/alerts) ----
let eps = [], filter = 'open', prio = 0, last = 0;

export function resetAlerts() { last = 0; }

export async function tickAlerts() {
  if (Date.now() - last > 30000) {
    last = Date.now();
    const ack = acks();
    eps = episodes(await loadEpisodes()).map((e) => ({ ...e, ack: ack[e.id] || null }));
  }
  renderAlerts();
}

export function renderAlerts() {
  if ($('alerts').hidden) return;
  const since = Date.now() - 7 * 86400e3;
  const shown = eps.filter((e) => (e.open || e.t0 > since) && (!prio || e.prio === prio)
    && (filter === 'all' || (filter === 'open' ? e.open : !e.ack)));
  const n = (f) => eps.filter((e) => (e.open || e.t0 > since) && f(e)).length;
  $('afilters').innerHTML = [['open', n((e) => e.open)], ['unacked', n((e) => !e.ack)], ['all', n(() => true)]]
    .map(([k, c]) => `<button class="chip${filter === k ? ' on' : ''}" data-f="${k}">${t(k)} <b>${c}</b></button>`).join('')
    + '<span class="sep"></span>' + [1, 2, 3].map((p) => `<button class="chip p${p}${prio === p ? ' on' : ''}" data-p="${p}">P${p} · ${t(['', 'fault', 'alert', 'watch'][p])}</button>`).join('');
  $('afilters').onclick = (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.f) filter = b.dataset.f;
    if (b.dataset.p) prio = prio === Number(b.dataset.p) ? 0 : Number(b.dataset.p);
    renderAlerts();
  };
  $('alist').innerHTML = `<div class="ahead"><span>${t('prio')}</span><span>${t('alarm')}</span><span>${t('status')}</span><span>${t('started')}</span><span>${t('ackCol')}</span></div>`
    + (shown.length ? shown.slice(0, 300).map((e) => alertRow(e)).join('') : `<p class="empty">${t('noAlerts')}</p>`);
  bindAlertList($('alist'), () => { last = 0; tickAlerts(); });
  $('anote').textContent = t('ackNote');
}

export const openUnacked = () => eps.filter((e) => e.open && !e.ack).length;
