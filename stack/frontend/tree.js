// Asset hierarchy (left panel): Lab > data source (real robot, MuJoCo sim, Isaac sim) > robot > joints. Every node
// shows its worst current condition; a node links to its page (health summary of a level, or the asset page).
import { $, esc, LEVEL, byName, loadFleet, source, Freshness } from './data.js';
import { t } from './i18n.js';
import { summary } from './fleet.js';

const fr = new Freshness();
const GROUPS = ['srcReal', 'srcSim', 'srcIsaac'];
const shut = new Set(JSON.parse(localStorage.getItem('phm-tree-shut') || '[]'));   // nodes toggled from their default
let things = [], cur = {}, filter = '';

const worst = (list) => list.reduce((w, c) => ((LEVEL[c] ?? -1) > (LEVEL[w] ?? -1) ? c : w), list.length ? 'normal' : 'stale');

export async function tickTree() {
  things = await loadFleet();
  for (const th of things) fr.update(th.thingId, th.features);
  render();
}

// cur: { group } for a level page, { thing, joint } for an asset page, {} for the root
export function setCurrent(c) { cur = c; render(); }
export const groupOf = (id) => { const th = things.find((x) => x.thingId === id); return th ? source(th) : null; };

function node(lvl, href, cond, label, extra = '', key = '', open = !shut.has(key)) {
  const sel = decodeURIComponent(href) === decodeURIComponent(location.hash) || (href === '#/' && ['', '#', '#/'].includes(location.hash));
  return `<a class="tn l${lvl}${sel ? ' sel' : ''}" href="${href}">${key ? `<button class="tog" data-k="${esc(key)}">${open ? '▾' : '▸'}</button>` : '<span class="tog"></span>'}
    <span class="dot ${cond}"></span><span class="tl">${label}</span>${extra}</a>`;
}

function render() {
  const el = $('tree');
  if (!el) return;
  const rows = things.map((th) => ({ th, s: summary(th, fr), g: source(th) }))
    .filter((r) => !filter || r.th.thingId.toLowerCase().includes(filter) || r.s.joints.some((j) => j.includes(filter)));
  const cond = (r) => (r.s.up ? r.s.top : 'stale');
  let h = node(0, '#/', worst(rows.filter((r) => r.s.up).map(cond)), esc(t('lab')), `<span class="cnt">${rows.length}</span>`, 'lab');
  if (!shut.has('lab')) {
    for (const g of GROUPS) {
      const mine = rows.filter((r) => r.g === g);
      if (!mine.length) continue;
      h += node(1, `#/group/${g}`, worst(mine.filter((r) => r.s.up).map(cond)), esc(t(g)), `<span class="cnt">${mine.length}</span>`, g);
      if (shut.has(g)) continue;
      for (const r of mine) {
        const id = r.th.thingId, k = `r:${id}`, open = (cur.thing === id) !== shut.has(k);   // default: only the current one
        const hi = Number.isFinite(r.s.minHi) ? `<span class="cnt">${r.s.minHi.toFixed(2)}</span>` : '';
        h += node(2, `#/${encodeURIComponent(id)}`, cond(r), esc(id.split(':')[1]), hi, k, open);
        if (!open) continue;
        for (const j of [...r.s.joints].sort(byName)) {
          if (filter && !id.toLowerCase().includes(filter) && !j.includes(filter)) continue;
          h += node(3, `#/${encodeURIComponent(id)}/${encodeURIComponent(j)}`, fr.cond(id, j, r.th.features), esc(j));
        }
      }
    }
  }
  if (el.dataset.h === h) return;
  el.dataset.h = h;
  el.innerHTML = h;
}

export function initTree() {
  $('tree').onclick = (e) => {
    const b = e.target.closest('.tog[data-k]');
    if (!b) return;
    e.preventDefault();
    const k = b.dataset.k;
    if (shut.has(k)) shut.delete(k); else shut.add(k);
    localStorage.setItem('phm-tree-shut', JSON.stringify([...shut]));
    render();
  };
  $('tsearch').oninput = (e) => { filter = e.target.value.trim().toLowerCase(); render(); };
}
