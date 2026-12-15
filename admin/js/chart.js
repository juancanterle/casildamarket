// Gráficos del panel: columnas por día y barras horizontales. Una sola serie por gráfico,
// así que no llevan leyenda: el título dice qué se muestra.
import { escapeHtml as esc } from '../../js/utils.js';

const tip = () => document.getElementById('tip');

export function showTip(x, y, html) {
  const t = tip();
  t.innerHTML = html;
  t.hidden = false;
  const w = t.offsetWidth / 2 + 8;
  t.style.left = Math.min(Math.max(x, w), innerWidth - w) + 'px';
  t.style.top = Math.max(y, t.offsetHeight + 16) + 'px';
}
export const hideTip = () => (tip().hidden = true);

// Escala "linda": 0, 50 mil, 100 mil, 150 mil…
function niceTicks(max, count = 4) {
  if (max <= 0) return [0, 1];
  const raw = max / count;
  const pow = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map(m => m * pow).find(s => s >= raw);
  const ticks = [];
  for (let v = 0; v <= max + step * 0.001; v += step) ticks.push(v);
  if (ticks.at(-1) < max) ticks.push(ticks.at(-1) + step);
  return ticks;
}

/**
 * Gráfico de columnas.
 * points: [{ label, value, tip }] en orden. format: formatea los ticks del eje.
 */
export function columnChart(container, { points, format, labelEvery = 5, height = 240 }) {
  const draw = () => {
    const width = container.clientWidth || 600;
    const pad = { top: 12, right: 8, bottom: 26, left: 56 };
    const plotW = width - pad.left - pad.right;
    const plotH = height - pad.top - pad.bottom;
    const ticks = niceTicks(Math.max(...points.map(p => p.value), 0));
    const top = ticks.at(-1) || 1;
    const slot = plotW / points.length;
    const barW = Math.max(2, Math.min(24, slot - 4)); // máx. 24px y 2px de aire como mínimo
    const y = v => pad.top + plotH - (v / top) * plotH;

    const grid = ticks
      .map(t => {
        const yy = Math.round(y(t)) + 0.5;
        return `<line class="${t === 0 ? 'baseline' : 'gridline'}" x1="${pad.left}" x2="${width - pad.right}" y1="${yy}" y2="${yy}"/>
          <text class="tick" x="${pad.left - 10}" y="${yy + 4}" text-anchor="end">${esc(format(t))}</text>`;
      })
      .join('');

    const bars = points
      .map((p, i) => {
        const cx = pad.left + slot * i + slot / 2;
        const x = cx - barW / 2;
        const h = Math.max(0, y(0) - y(p.value));
        const r = Math.min(4, barW / 2, h);
        // Esquinas redondeadas arriba, rectas sobre la línea base.
        const shape = h
          ? `<path class="bar" d="M${x},${y(0)} V${y(0) - h + r} Q${x},${y(0) - h} ${x + r},${y(0) - h} H${x + barW - r} Q${x + barW},${y(0) - h} ${x + barW},${y(0) - h + r} V${y(0)} Z"/>`
          : '';
        const label =
          i % labelEvery === 0 || i === points.length - 1
            ? `<text class="tick" x="${cx}" y="${height - 6}" text-anchor="middle">${esc(p.label)}</text>`
            : '';
        // La zona sensible ocupa toda la franja, no solo la barra.
        return `<rect class="hit" data-i="${i}" tabindex="0" aria-label="${esc(p.aria)}" x="${pad.left + slot * i}" y="${pad.top}" width="${slot}" height="${plotH}"/>${shape}${label}`;
      })
      .join('');

    container.innerHTML = `<svg viewBox="0 0 ${width} ${height}" height="${height}" role="img">${grid}${bars}</svg>`;
  };

  const point = e => {
    const el = e.target.closest('.hit');
    if (!el) return;
    const p = points[+el.dataset.i];
    const box = el.getBoundingClientRect();
    showTip(box.left + box.width / 2, box.top + 8, p.tip);
  };
  container.onpointermove = point;
  container.onpointerleave = hideTip;
  container.onfocusin = point;
  container.onfocusout = hideTip;

  draw();
  new ResizeObserver(() => draw()).observe(container);
}

/** Barras horizontales con el valor en la punta. rows: [{ label, value, display, tip }] */
export function hbars(container, rows) {
  const max = Math.max(...rows.map(r => r.value), 1);
  container.innerHTML = `<div class="hbars">${rows
    .map(
      r => `<div class="hbar"><span>${esc(r.label)}</span>
        <span class="track"><i style="width:calc(${(r.value / max) * 100}% - 70px)"></i><b>${esc(r.display)}</b></span></div>`,
    )
    .join('')}</div>`;
}
