// Small canvas time-series chart: one line, optional threshold lines and shaded time bands, min/max labels.
export const css = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

// pts: [[ms, value], ...] sorted by time. Options: t0/t1 (x range, ms), lo/hi (fixed y range),
// marks: [{ v, color }] horizontal thresholds, bands: [{ t0, t1, color }] background spans, digits.
export function line(cv, pts, { t0, t1, lo, hi, marks = [], bands = [], digits = 2 } = {}) {
  const w = cv.clientWidth, h = cv.clientHeight, k = Math.min(devicePixelRatio, 2);
  if (!w || !h) return;
  if (cv.width !== w * k || cv.height !== h * k) { cv.width = w * k; cv.height = h * k; }
  const g = cv.getContext('2d'), ink = getComputedStyle(cv).color;
  g.setTransform(k, 0, 0, k, 0, 0);
  g.clearRect(0, 0, w, h);
  t1 ??= pts.at(-1)?.[0];
  t0 ??= pts[0]?.[0];
  if (t0 === undefined || t1 <= t0) return;
  const x = (t) => ((t - t0) / (t1 - t0)) * w;
  for (const b of bands) {
    g.globalAlpha = 0.22;
    g.fillStyle = b.color;
    g.fillRect(x(Math.max(b.t0, t0)), 0, Math.max(2, x(Math.min(b.t1, t1)) - x(Math.max(b.t0, t0))), h);
  }
  g.globalAlpha = 1;
  if (pts.length < 2) return;
  let a = lo ?? Infinity, b = hi ?? -Infinity;
  if (lo === undefined || hi === undefined) {
    for (const [, v] of pts) { if (lo === undefined) a = Math.min(a, v); if (hi === undefined) b = Math.max(b, v); }
    for (const m of marks) { if (lo === undefined) a = Math.min(a, m.v); if (hi === undefined) b = Math.max(b, m.v); }
  }
  if (b - a < 1e-6) { b += 0.5; a -= 0.5; }
  const y = (v) => 4 + (1 - (v - a) / (b - a)) * (h - 8);
  g.setLineDash([4, 3]);
  g.lineWidth = 1;
  for (const m of marks) {
    g.strokeStyle = m.color;
    g.beginPath(); g.moveTo(0, y(m.v)); g.lineTo(w, y(m.v)); g.stroke();
  }
  g.setLineDash([]);
  g.beginPath();
  let prev = null;
  for (const [t, v] of pts) {   // break the line over gaps longer than 1/20 of the range (no data, not a slope)
    if (prev !== null && t - prev < (t1 - t0) / 20) g.lineTo(x(t), y(v)); else g.moveTo(x(t), y(v));
    prev = t;
  }
  g.strokeStyle = ink;
  g.lineWidth = 1.5;
  g.stroke();
  g.fillStyle = ink;
  g.font = '10px system-ui';
  g.fillText(b.toFixed(digits), 3, 11);
  g.fillText(a.toFixed(digits), 3, h - 3);
}
