// Robot twin PHM dashboard: router, global time range and polling.
// Pages: #/ fleet, #/alerts, #/<thingId>[/<joint>] robot. Reads the Ditto HTTP API and the /history/ Flux proxy
// (bucket phm_agg); the only writes are fault-injection messages to simulator twins.
import { $, setupLogin, isAuthError, ui } from './data.js';
import { t, lang, setLang } from './i18n.js';
import { tickFleet, resetFleet } from './fleet.js';
import { tickAlerts, resetAlerts, openUnacked } from './alerts.js';
import { initRobot, openRobot, tickRobot, relabelRobot, rangeChanged } from './robot.js';

const view = initRobot();
const PAGES = { fleet: tickFleet, alerts: tickAlerts, robot: tickRobot };
let page = null, busy = false;

function route() {
  const h = decodeURIComponent(location.hash.replace(/^#\/?/, ''));
  const [id, joint] = h.split('/');
  page = id.startsWith('lab.') ? 'robot' : id === 'alerts' ? 'alerts' : 'fleet';  // also the old #lab.robots:<name> links
  document.body.dataset.page = page;
  for (const p of Object.keys(PAGES)) $(p).hidden = p !== page;
  for (const a of document.querySelectorAll('.rail a[data-page]')) a.classList.toggle('on', a.dataset.page === (page === 'robot' ? 'fleet' : page));
  if (page === 'robot') openRobot(id, joint).catch(fail);
  resetFleet();
  resetAlerts();
  tick();
}

function fail(e) {
  if (isAuthError(e)) return;
  $('live').textContent = e.message.slice(0, 60);
  $('live').className = 'live robotonly err';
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

// alerts badge on the rail: open and not acknowledged, refreshed in the background every 30 s
async function badge() {
  if (!$('login').hidden) return;
  if (page !== 'alerts') await tickAlerts().catch(() => {});
  const n = openUnacked();
  $('nb-rail').textContent = n || '';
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
  if (page === 'robot') relabelRobot();
  resetFleet();
  resetAlerts();
  tick();
}

$('lang').value = lang;
$('lang').onchange = (e) => { setLang(e.target.value); relabel(); };
$('range').onclick = (e) => { const b = e.target.closest('[data-r]'); if (b) setRange(b.dataset.r); };
setLang(lang);
setRange(ui.range);
$('hint').textContent = t(view.flat ? 'hint2d' : 'hint');
setupLogin(() => { route(); badge(); });
window.addEventListener('hashchange', route);
route();
setInterval(() => tick(), 250);
setInterval(badge, 30000);
setTimeout(badge, 3000);
