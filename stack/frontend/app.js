// Robot twin PHM dashboard (asset-health layout): router, asset hierarchy, breadcrumb, global time range, polling.
// Pages: #/ health summary of the lab, #/group/<source> of one data-source group, #/alerts, #/<thingId>[/<joint>]
// asset page. Reads the Ditto HTTP API and the /history/ Flux proxy (bucket phm_agg); the only writes are
// fault-injection messages to simulator twins.
import { $, esc, setupLogin, isAuthError, ui } from './data.js';
import { t, lang, setLang } from './i18n.js';
import { tickFleet, resetFleet } from './fleet.js';
import { tickAlerts, resetAlerts, openUnacked } from './alerts.js';
import { initRobot, openRobot, tickRobot, relabelRobot, rangeChanged } from './robot.js';
import { initTree, tickTree, setCurrent, groupOf } from './tree.js';

const view = initRobot();
const PAGES = { fleet: tickFleet, alerts: tickAlerts, robot: tickRobot };
let page = null, busy = false, at = {};

const parse = () => {
  const [id = '', joint] = decodeURIComponent(location.hash.replace(/^#\/?/, '')).split('/');
  if (id.startsWith('lab.')) return { page: 'robot', thing: id, joint };    // also the old #lab.robots:<name> links
  if (id === 'group') return { page: 'fleet', group: joint };
  return { page: id === 'alerts' ? 'alerts' : 'fleet' };
};

function crumbs() {
  const a = (href, label) => `<a href="${href}">${esc(label)}</a>`, sep = '<span>›</span>';
  const parts = [a('#/', t('lab'))];
  const g = at.group || (at.thing && groupOf(at.thing));
  if (at.page === 'alerts') parts.push(`<b>${esc(t('alertsTitle'))}</b>`);
  if (g) parts.push(at.thing ? a(`#/group/${g}`, t(g)) : `<b>${esc(t(g))}</b>`);
  if (at.thing) parts.push(at.joint ? a(`#/${encodeURIComponent(at.thing)}`, at.thing.split(':')[1]) : `<b>${esc(at.thing.split(':')[1])}</b>`);
  if (at.joint) parts.push(`<b>${esc(at.joint)}</b>`);
  if (at.page === 'fleet' && !g) parts[0] = `<b>${esc(t('lab'))}</b>`;
  $('crumbs').innerHTML = parts.join(sep);
  $('ftitle').textContent = g ? t(g) : t('lab');
}

function route() {
  at = parse();
  page = at.page;
  ui.group = at.group || null;
  document.body.dataset.page = page;
  for (const p of Object.keys(PAGES)) $(p).hidden = p !== page;
  for (const m of document.querySelectorAll('.mods a[data-page]')) m.classList.toggle('on', m.dataset.page === page);
  if (page === 'robot') openRobot(at.thing, at.joint).catch(fail);
  setCurrent(at);
  crumbs();
  resetFleet();
  resetAlerts();
  tick();
}

function fail(e) {
  if (isAuthError(e)) return;
  $('live').textContent = e.message.slice(0, 60);
  $('live').className = 'live err';
  console.warn(e);
}

async function tick() {
  if (busy || !page || !$('login').hidden) return;
  busy = true;
  try {
    await PAGES[page]();
  } catch (e) {
    fail(e);
  } finally {
    busy = false;
  }
}

// background: hierarchy every 3 s (joint freshness needs < 10 s), alerts badge every 30 s
async function background(n) {
  if (!$('login').hidden) return;
  await tickTree().catch((e) => console.warn('tree', e.message));
  crumbs();
  if (n % 10 === 0) {
    if (page !== 'alerts') await tickAlerts().catch(() => {});
    $('nb-rail').textContent = openUnacked() || '';
  }
}

function setRange(r) {
  ui.range = r;
  localStorage.setItem('phm-range', r);
  for (const b of $('range').children) b.classList.toggle('on', b.dataset.r === r);
  resetFleet();
  rangeChanged();
  tick();
}

function relabel() {          // everything the modules render themselves; data-t elements are handled by setLang
  $('hint').textContent = t(view.flat ? 'hint2d' : 'hint');
  $('tsearch').placeholder = t('search');
  crumbs();
  if (page === 'robot') relabelRobot();
  resetFleet();
  resetAlerts();
  tickTree().catch(() => {});
  tick();
}

$('lang').value = lang;
$('lang').onchange = (e) => { setLang(e.target.value); relabel(); };
$('range').onclick = (e) => { const b = e.target.closest('[data-r]'); if (b) setRange(b.dataset.r); };
setLang(lang);
setRange(ui.range);
initTree();
$('hint').textContent = t(view.flat ? 'hint2d' : 'hint');
$('tsearch').placeholder = t('search');
window.addEventListener('phm-select', () => { at = parse(); setCurrent(at); crumbs(); });
let n = 0;
setupLogin(() => { route(); background(0); });
window.addEventListener('hashchange', route);
route();
setInterval(() => tick(), 250);
setInterval(() => background(++n), 3000);
setTimeout(() => background(0), 1500);
