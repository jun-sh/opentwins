// Fault-injection panel for twins fed by a simulator. Sends the simulator twin's WoT actions injectFault /
// clearFaults as Ditto live messages (MQTT phm/cmd/<sim twin> -> stack/adapters/mujoco_sim.py serve_faults);
// the simulator reports active faults back as that twin's attributes. Real robots have no simulator twin.
import { $, esc, api } from './data.js';
import { t } from './i18n.js';
import { faultSpans } from './timeline.js';

const KINDS = { friction: { min: 1, max: 20, step: 1, def: 10, unit: 'N·m·s/rad' }, overheat: { min: 5, max: 60, step: 5, def: 30, unit: '°C' } };
const MINUTES = [5, 15, 30, 60];

export class SimPanel {
  constructor(el) {
    this.el = el;
    this.sim = null;
    this.key = '';
  }

  // sim: the lab.sims twin from search (or null); joints of the robot; the selected joint
  set(sim, joints, selected) {
    this.sim = sim;
    this.el.hidden = !sim;
    if (!sim) { this.key = ''; return; }
    const key = `${sim.thingId}|${joints.join()}`;
    if (key !== this.key) { this.key = key; this.build(joints); }
    if (selected && joints.includes(selected) && document.activeElement !== $('fj')) $('fj').value = selected;
  }

  build(joints) {
    this.el.innerHTML = `<details><summary><b>${t('simTitle')}</b> <span id="fsum" class="pill inj" hidden></span></summary>
      <p class="mute">${t('simHelp')}</p>
      <form id="fform" class="fform">
        <label>${t('simJoint')}<select id="fj">${joints.map((j) => `<option>${esc(j)}</option>`).join('')}</select></label>
        <label>${t('simKind')}<select id="fk">${Object.keys(KINDS).map((k) => `<option value="${k}">${t(k)}</option>`).join('')}</select></label>
        <label>${t('simLevel')} <b id="flv"></b><input id="fl" type="range"></label>
        <label>${t('simMin')}<select id="fm">${MINUTES.map((m) => `<option value="${m}"${m === 15 ? ' selected' : ''}>${m} ${t('min')}</option>`).join('')}</select></label>
        <div class="btns"><button type="submit" class="primary">${t('inject')}</button><button type="button" id="fclear">${t('clearAll')}</button></div>
      </form>
      <p id="fmsg" class="mute" role="status"></p><div id="factive"></div><p class="mute">${t('phmNote')}</p></details>`;
    const kind = () => {
      const k = KINDS[$('fk').value];
      Object.assign($('fl'), { min: k.min, max: k.max, step: k.step, value: k.def });
      level();
    };
    const level = () => { $('flv').textContent = `${$('fl').value} ${KINDS[$('fk').value].unit}`; };
    $('fk').onchange = kind;
    $('fl').oninput = level;
    kind();
    $('fform').onsubmit = (e) => {
      e.preventDefault();
      this.send('injectFault', { joint: $('fj').value, kind: $('fk').value, level: Number($('fl').value), minutes: Number($('fm').value) });
    };
    $('fclear').onclick = () => this.send('clearFaults');
  }

  async send(action, body) {
    $('fmsg').textContent = '…';
    try {
      await api(`things/${encodeURIComponent(this.sim.thingId)}/inbox/messages/${action}?timeout=0`,
        { method: 'POST', ...(body && { body: JSON.stringify(body) }) });
      $('fmsg').textContent = t('sent');
    } catch (e) {
      $('fmsg').textContent = e.message;
    }
  }

  // Active faults with time left and whether PHM has raised a condition on that joint since the fault started.
  render(iv) {
    if (!this.sim || !$('factive')) return;
    const now = Date.now(), a = this.sim.attributes || {};
    const offline = now - Date.parse(a.updatedAt || 0) > 30000;
    const active = faultSpans(this.sim, iv, now).filter((f) => f.active);
    $('fsum').hidden = !active.length;
    $('fsum').textContent = t('nActive', active.length);
    $('factive').innerHTML = (offline ? `<p class="warn">${t('simOffline')}</p>` : '')
      + (active.length ? active.map((f) => `<div class="fitem"><span class="pill inj">${t(f.kind)}</span>
        <span><b>${esc(f.joint)}</b> · ${f.level} ${KINDS[f.kind]?.unit || ''}<br>
        <span class="mute">${t('remaining', Math.max(0, Math.ceil((Date.parse(f.until) - now) / 60e3)))} ·
        ${f.detectedMin === null ? t('notDetected') : t('detectedAfter', f.detectedMin.toFixed(0))}</span></span></div>`).join('')
        : `<p class="mute">${t('noFaults')}</p>`);
  }
}
