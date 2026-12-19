// Data access for the dashboard: Ditto HTTP API (/api/2) and Flux history (/history/query, bucket phm_agg).
// Both sit behind the Ditto basic-auth login, asked for in the page and kept in sessionStorage for this tab.
import { t } from './i18n.js';

export const $ = (id) => document.getElementById(id);
export const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
export const fmt = (v, d = 2) => (typeof v === 'number' && Number.isFinite(v) ? v.toFixed(d) : '–');
export const LEVEL = { none: -1, stale: -1, normal: 0, watch: 1, alert: 2, fault: 3 };
export const isJoint = (f, feat) => feat?.properties?.status?.position !== undefined || /(_joint|joint\d+)$/.test(f);
export const byName = (a, b) => a.localeCompare(b, 'en', { numeric: true });
// Shared UI state: the global time range (h6 | h24 | d7) used by every history view.
export const ui = { range: localStorage.getItem('phm-range') || 'h24' };

let auth = sessionStorage.getItem('phm-auth');
let onLogin = () => {};
const AUTH = 'sign in required';

function headers(extra) {
  return { ...extra, ...(auth && { Authorization: auth }) };
}

function check(r, what) {
  if (r.status === 401) { $('login').hidden = false; throw new Error(AUTH); }
  if (!r.ok) throw new Error(`${what}: HTTP ${r.status}`);
  return r;
}

export async function api(path, init = {}) {
  const r = check(await fetch(`/api/2/${path}`, { credentials: 'omit', ...init,
    headers: headers({ Accept: 'application/json', ...(init.body && { 'Content-Type': 'application/json' }) }) }), path);
  return r.status === 202 || r.status === 204 ? null : r.json();
}

// Annotated CSV from InfluxDB -> array of row objects (all tables of the result concatenated).
export async function flux(query) {
  const r = check(await fetch('/history/query', { method: 'POST', credentials: 'omit', body: query,
    headers: headers({ 'Content-Type': 'application/vnd.flux', Accept: 'application/csv' }) }), 'history');
  const rows = [];
  let head = null;
  for (const line of (await r.text()).split(/\r?\n/)) {
    if (!line) { head = null; continue; }
    const cells = [];
    line.replace(/("([^"]|"")*"|[^,]*)(,|$)/g, (_, v, __, end) => {
      cells.push(v.startsWith('"') ? v.slice(1, -1).replace(/""/g, '"') : v);
      return end;
    });
    if (!head) head = cells;
    else rows.push(Object.fromEntries(head.map((h, i) => [h, cells[i]])));
  }
  return rows;
}

export const isAuthError = (e) => e?.message === AUTH;

export function setupLogin(cb) {
  onLogin = cb;
  $('login').onsubmit = (e) => {
    e.preventDefault();
    auth = `Basic ${btoa(unescape(encodeURIComponent(`${$('user').value}:${$('pass').value}`)))}`;
    api('things?ids=lab.robots:none').then(() => {     // any authenticated call; 401 re-opens the form
      sessionStorage.setItem('phm-auth', auth);
      $('login').hidden = true;
      $('pass').value = '';
      $('lerr').textContent = '';
      onLogin();
    }).catch((err) => { $('lerr').textContent = isAuthError(err) ? t('wrong') : err.message; });
  };
}

// Robot twins (lab.robots) with features, and the simulator twins (lab.sims) that feed some of them.
export async function loadFleet() {
  const q = (ns, fields) => api(`search/things?filter=like(thingId,"${ns}:*")&fields=${fields}&option=size(100),sort(%2BthingId)`);
  const [robots, sims] = await Promise.all([q('lab.robots', 'thingId,definition,attributes,features'), q('lab.sims', 'thingId,attributes')]);
  const simOf = Object.fromEntries(sims.items.map((s) => [s.attributes?.twinOf, s]));
  return robots.items.map((r) => ({ ...r, sim: simOf[r.thingId] || null }));
}

// Where the data of a twin comes from, for labels: a simulator twin, the model attribute, else the real robot.
export function source(thing) {
  const m = thing.attributes?.model || '';
  if (/isaac/i.test(m)) return 'srcIsaac';
  if (thing.sim && Date.now() - Date.parse(thing.sim.attributes?.updatedAt || 0) < 60000) return 'srcSim';
  if (/simulation/i.test(m)) return 'srcSim';
  return 'srcReal';
}

// Per-joint freshness: a joint is stale when its measured values have not changed for STALE_S. The Thing's
// _modified is no use (a robot whose joints stopped reporting may still update its battery).
export const STALE_S = 10;
export class Freshness {
  constructor() { this.seen = {}; }
  update(thingId, features) {
    for (const [f, feat] of Object.entries(features || {})) {
      if (!isJoint(f, feat)) continue;
      const s = feat.properties?.status || {}, key = `${s.position}|${s.velocity}|${s.torque}`, id = `${thingId}/${f}`;
      const seen = this.seen[id] || (this.seen[id] = { key, t: 0 });
      if (seen.key !== key) Object.assign(seen, { key, t: Date.now() });
    }
  }
  fresh(thingId, f) { return Date.now() - (this.seen[`${thingId}/${f}`]?.t || 0) < STALE_S * 1000; }
  cond(thingId, f, features) {
    return this.fresh(thingId, f) ? features?.[f]?.properties?.phm?.condition || 'none' : 'stale';
  }
}
