// Tabla ordenable y exportación a CSV (para abrir en Excel o Google Sheets).
//
// Cada columna: { key, label, num, render(row) -> html, value(row) -> valor para ordenar y exportar }
import { escapeHtml as esc } from '../../js/utils.js';

const valueOf = (col, row) => (col.value ? col.value(row) : row[col.key]);

export function dataTable(
  container,
  { columns, rows = [], sortKey, sortDir = 'desc', empty = 'No hay datos.', footer },
) {
  let sort = { key: sortKey, dir: sortDir };
  let current = rows;

  function sorted() {
    const col = columns.find(c => c.key === sort.key);
    if (!col) return current;
    const k = sort.dir === 'asc' ? 1 : -1;
    return [...current].sort((a, b) => {
      const x = valueOf(col, a);
      const y = valueOf(col, b);
      if (typeof x === 'number' && typeof y === 'number') return (x - y) * k;
      return String(x ?? '').localeCompare(String(y ?? ''), 'es') * k;
    });
  }

  function draw() {
    const head = columns
      .map(c => {
        const active = c.key === sort.key;
        const aria = active ? ` aria-sort="${sort.dir === 'asc' ? 'ascending' : 'descending'}"` : '';
        const arrow = active ? (sort.dir === 'asc' ? '↑' : '↓') : '↕';
        const label =
          c.sortable === false
            ? esc(c.label)
            : `<button type="button" data-sort="${c.key}">${esc(c.label)}<span class="arrow" aria-hidden="true">${arrow}</span></button>`;
        return `<th${c.num ? ' class="num"' : ''}${aria} scope="col">${label}</th>`;
      })
      .join('');
    const list = sorted();
    const body = list.length
      ? list
          .map(
            r =>
              `<tr>${columns
                .map(
                  c =>
                    `<td class="${[c.num && 'num', c.wrap && 'wrap'].filter(Boolean).join(' ')}">${c.render ? c.render(r) : esc(valueOf(c, r) ?? '')}</td>`,
                )
                .join('')}</tr>`,
          )
          .join('')
      : `<tr><td colspan="${columns.length}" class="empty">${empty}</td></tr>`;
    const foot = footer && list.length ? `<tfoot><tr>${footer(list)}</tr></tfoot>` : '';
    container.innerHTML = `<div class="table-wrap"><table><thead><tr>${head}</tr></thead><tbody>${body}</tbody>${foot}</table></div>`;
  }

  container.addEventListener('click', e => {
    const b = e.target.closest('[data-sort]');
    if (!b) return;
    sort =
      b.dataset.sort === sort.key
        ? { key: sort.key, dir: sort.dir === 'asc' ? 'desc' : 'asc' }
        : { key: b.dataset.sort, dir: 'desc' };
    draw();
    container.querySelector(`[data-sort="${sort.key}"]`)?.focus();
  });

  draw();
  return {
    update(newRows) {
      current = newRows;
      draw();
    },
    rows: () => sorted(),
  };
}

// Descarga filas como CSV. Usa ";" y BOM para que Excel en español lo abra bien.
export function downloadCsv(name, columns, rows) {
  const cell = v => {
    const s = String(v ?? '');
    return /[";\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const cols = columns.filter(c => c.csv !== false);
  const lines = [
    cols.map(c => cell(c.label)).join(';'),
    ...rows.map(r => cols.map(c => cell(c.csv ? c.csv(r) : valueOf(c, r))).join(';')),
  ];
  const blob = new Blob(['﻿' + lines.join('\n')], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `casildamarket-${name}-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
