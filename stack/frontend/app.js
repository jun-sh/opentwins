// Robot twin PHM dashboard: router and polling. Pages: #/ fleet overview, #/<thingId>[/<joint>] robot page.
// Reads the Ditto HTTP API and the /history/ Flux proxy (bucket phm_agg); writes only simulator fault messages.
import { $, setupLogin, isAuthError } from './data.js';
import { t, lang, setLang } from './i18n.js';
import { tickFleet, resetFleet } from './fleet.js';
import { initRobot, openRobot, tickRobot, relabelRobot } from './robot.js';

const view = initRobot();
let page = null, busy = false;

function route() {
  const h = decodeURIComponent(location.hash.replace(/^#\/?/, ''));
  const [id, joint] = h.split('/');
  page = id.startsWith('lab.') ? 'robot' : 'fleet';  // also the old #lab.robots:<name> links
  document.body.dataset.page = page;
  $('fleet').hidden = page !== 'fleet';
  $('robot').hidden = page !== 'robot';
  if (page === 'robot') openRobot(id, joint).catch(fail);
  else resetFleet();
  tick();
}

function fail(e) {
  if (isAuthError(e)) return;
  $('live').textContent = e.message.slice(0, 60);
  $('live').className = 'pill fault';
  console.warn(e);
}

async function tick() {
  if (busy || !$('login').hidden) return;
  busy = true;
  try {
    await (page === 'robot' ? tickRobot() : tickFleet());
  } catch (e) {
    fail(e);
  } finally {
    busy = false;
  }
}

function relabel() {          // everything the modules render themselves; data-t elements are handled by setLang
  $('hint').textContent = t(view.flat ? 'hint2d' : 'hint');
  if (page === 'robot') relabelRobot();
  else { resetFleet(); tick(); }
}

$('lang').value = lang;
$('lang').onchange = (e) => { setLang(e.target.value); relabel(); };
setLang(lang);
$('hint').textContent = t(view.flat ? 'hint2d' : 'hint');
setupLogin(route);
window.addEventListener('hashchange', route);
route();
setInterval(() => tick(), 250);
