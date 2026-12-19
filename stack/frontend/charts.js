// Canvas time-series charts: one line per chart, optional threshold lines and shaded time bands, and a crosshair
// shared by a group of charts (hover one, all show the same instant and their value at it).
export const css = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

const nearest = (pts, t) => {
  let lo = 0, hi = pts.length - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (pts[m][0] < t) lo = m; else hi = m; }
  return pts.length ? (Math.abs(pts[lo][0] - t) < Math.abs(pts[hi][0] - t) ? pts[lo] : pts[hi]) : null;
};

// pts: [[ms, value], ...] sorted by time. Options: t0/t1 (x range, ms), lo/hi (fixed y range), marks: [{ v, color }]
// horizontal thresholds, env: { mid, lo, hi } expected value and band, bands: [{ t0, t1, color }] background spans, cursor (ms), digits. Returns the point at cursor.
export function line(cv, pts, { t0, t1, lo, hi, marks = [], bands = [], cursor, digits = 2, fill = true, env } = {}) {
  const w = cv.clientWidth, h = cv.clientHeight, k = Math.min(devicePixelRatio, 2);
  if (!w || !h) return null;
  if (cv.width !== w * k || cv.height !== h * k) { cv.width = w * k; cv.height = h * k; }
  const g = cv.getContext('2d'), ink = css('--accent') || getComputedStyle(cv).color, grid = css('--line');
  g.setTransform(k, 0, 0, k, 0, 0);
  g.clearRect(0, 0, w, h);
  t1 ??= pts.at(-1)?.[0];
  t0 ??= pts[0]?.[0];
  if (t0 === undefined || t1 <= t0) return null;
  const x = (t) => ((t - t0) / (t1 - t0)) * w;
  for (const b of bands) {
    g.globalAlpha = 0.18;
    g.fillStyle = b.color;
    g.fillRect(x(Math.max(b.t0, t0)), 0, Math.max(2, x(Math.min(b.t1, t1)) - x(Math.max(b.t0, t0))), h);
  }
  g.globalAlpha = 1;
  g.strokeStyle = grid;
  g.lineWidth = 1;
  for (const f of [0.25, 0.5, 0.75]) { g.beginPath(); g.moveTo(0, Math.round(h * f) + 0.5); g.lineTo(w, Math.round(h * f) + 0.5); g.stroke(); }
  if (pts.length < 2) return null;
  let a = lo ?? Infinity, b = hi ?? -Infinity;
  for (const [, v] of pts) { if (lo === undefined) a = Math.min(a, v); if (hi === undefined) b = Math.max(b, v); }
  for (const m of marks) { if (lo === undefined) a = Math.min(a, m.v); if (hi === undefined) b = Math.max(b, m.v); }
  if (env) { a = Math.min(a, env.lo); b = Math.max(b, env.hi); }
  if (b - a < 1e-6) { b += 0.5; a -= 0.5; }
  const y = (v) => 5 + (1 - (v - a) / (b - a)) * (h - 10);
  if (env) {                                          // expected value: band and dashed centre line
    g.fillStyle = css('--expect');
    g.globalAlpha = 0.16;
    g.fillRect(0, y(env.hi), w, y(env.lo) - y(env.hi));
    g.globalAlpha = 1;
    g.setLineDash([6, 4]);
    g.strokeStyle = css('--expect');
    g.beginPath(); g.moveTo(0, y(env.mid)); g.lineTo(w, y(env.mid)); g.stroke();
  }
  g.setLineDash([4, 3]);
  for (const m of marks) { g.strokeStyle = m.color; g.beginPath(); g.moveTo(0, y(m.v)); g.lineTo(w, y(m.v)); g.stroke(); }
  g.setLineDash([]);
  const path = new Path2D(), gap = (t1 - t0) / 20;   // break the line over gaps (no data, not a slope)
  let prev = null, first = null;
  for (const [t, v] of pts) {
    if (prev !== null && t - prev < gap) path.lineTo(x(t), y(v)); else path.moveTo(x(t), y(v));
    first ??= t;
    prev = t;
  }
  if (fill) {                                         // soft area under the line
    const area = new Path2D(path);
    area.lineTo(x(prev), h); area.lineTo(x(first), h); area.closePath();
    const grad = g.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, `${ink}40`); grad.addColorStop(1, `${ink}00`);
    g.fillStyle = grad;
    g.fill(area);
  }
  g.strokeStyle = ink;
  g.lineWidth = 1.5;
  g.stroke(path);
  g.fillStyle = css('--mute');
  g.font = '10px system-ui';
  g.fillText(b.toFixed(digits), 4, 12);
  g.fillText(a.toFixed(digits), 4, h - 4);
  if (cursor === undefined || cursor < t0 || cursor > t1) return null;
  const p = nearest(pts, cursor);
  g.strokeStyle = css('--ink');
  g.globalAlpha = 0.5;
  g.beginPath(); g.moveTo(Math.round(x(cursor)) + 0.5, 0); g.lineTo(Math.round(x(cursor)) + 0.5, h); g.stroke();
  g.globalAlpha = 1;
  if (p && Math.abs(p[0] - cursor) < gap) {
    g.fillStyle = ink;
    g.beginPath(); g.arc(x(p[0]), y(p[1]), 3.5, 0, 7); g.fill();
    return p;
  }
  return null;
}

// Charts that share a time axis and a crosshair. defs: [{ canvas, pts, opts, out(point|null) }]
export class ChartGroup {
  constructor() { this.defs = []; this.cursor = undefined; }
  set(defs, t0, t1) {
    this.defs = defs;
    this.t0 = t0;
    this.t1 = t1;
    for (const d of defs) {
      d.canvas.onpointermove = (e) => {
        const b = d.canvas.getBoundingClientRect();
        this.cursor = t0 + ((e.clientX - b.left) / b.width) * (t1 - t0);
        this.draw();
      };
      d.canvas.onpointerleave = () => { this.cursor = undefined; this.draw(); };
    }
    this.draw();
  }
  draw() {
    for (const d of this.defs) d.out(line(d.canvas, d.pts, { ...d.opts, t0: this.t0, t1: this.t1, cursor: this.cursor }), this.cursor);
  }
}
