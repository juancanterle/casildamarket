// Las secciones del panel: Resumen, Denuncias, Usuarios, Publicaciones, Operaciones e Informes.
import { money, escapeHtml as esc, toast } from '../../js/utils.js';
import { FEE } from '../../js/config.js';
import { ICONS, categoryOf } from '../../js/catalog.js';
import { api, imageUrl } from '../../js/store.js';
import { dataTable, downloadCsv } from './table.js';
import { columnChart, hbars } from './chart.js';

/* ---------- formatos ---------- */
const compact = new Intl.NumberFormat('es-AR', { notation: 'compact', maximumFractionDigits: 1 });
const moneyShort = n => '$' + compact.format(n);
const int = n => Math.round(n).toLocaleString('es-AR');
const pct = n => (n * 100).toLocaleString('es-AR', { maximumFractionDigits: 1 }) + '%';
const date = ts => new Date(ts).toLocaleDateString('es-AR', { day: 'numeric', month: 'short', year: 'numeric' });
const dateTime = ts =>
  new Date(ts).toLocaleString('es-AR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const isoDate = ts => new Date(ts).toISOString().slice(0, 10);
const monthName = m => {
  const [y, mo] = m.split('-').map(Number);
  const s = new Date(y, mo - 1, 1).toLocaleDateString('es-AR', { month: 'long', year: 'numeric' });
  return s[0].toUpperCase() + s.slice(1);
};
// Día en hora argentina (UTC-3), igual que lo agrupa la API.
const arDay = ts => new Date(ts - 3 * 3600e3).toISOString().slice(0, 10);

const ORDER_STATUS = {
  pendiente: ['Pendiente', 'pend'],
  entregada: ['Entregada', 'ok'],
  cancelada: ['Cancelada', ''],
};
const ITEM_STATUS = {
  active: ['Publicada', 'pend'],
  sold: ['Vendida', 'ok'],
  deleted: ['Dada de baja', ''],
};
const badge = ([label, cls]) => `<span class="badge ${cls}">${label}</span>`;

const kpi = (label, value, note = '', hero = false) =>
  `<div class="kpi${hero ? ' hero' : ''}"><span>${label}</span><b>${value}</b>${note ? `<small>${note}</small>` : ''}</div>`;

const csvButton = name => `<button type="button" class="btn ghost small" data-csv="${name}">Descargar CSV</button>`;

function seg(name, options, current) {
  return `<div class="seg" role="group" data-seg="${name}">${options
    .map(
      o =>
        `<button type="button" data-v="${o.v}" aria-pressed="${o.v === current}">${o.label}${o.n !== undefined ? `<span class="n">${o.n}</span>` : ''}</button>`,
    )
    .join('')}</div>`;
}
function onSeg(root, name, fn) {
  root.querySelector(`[data-seg="${name}"]`).addEventListener('click', e => {
    const b = e.target.closest('[data-v]');
    if (!b) return;
    b.parentElement.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x === b));
    fn(b.dataset.v);
  });
}
const matches = (q, ...fields) =>
  !q ||
  fields.some(f =>
    String(f ?? '')
      .toLowerCase()
      .includes(q),
  );

/* ================= Resumen ================= */

export function resumen(root, { overview: o }) {
  const avg = o.orders.sales ? o.orders.volume / o.orders.sales : 0;
  const open = (o.inbox?.reports || 0) + (o.inbox?.messages || 0);
  root.innerHTML = `
    ${
      open
        ? `<a class="alert" href="#denuncias"><b>Tenés ${int(open)} ${open === 1 ? 'aviso abierto' : 'avisos abiertos'}</b><span>${int(o.inbox.reports)} ${o.inbox.reports === 1 ? 'denuncia' : 'denuncias'} · ${int(o.inbox.messages)} ${o.inbox.messages === 1 ? 'consulta' : 'consultas'} · Revisar →</span></a>`
        : ''
    }
    <div class="kpis">
      ${kpi(`Tu ganancia (${FEE * 100}%)`, money(o.orders.fee), `${money(o.orders.fee30)} en los últimos 30 días`, true)}
      ${kpi('Volumen vendido', money(o.orders.volume), `Ticket promedio ${money(avg)}`)}
      ${kpi('Ventas', int(o.orders.sales), `${int(o.orders.pending)} pendientes de entrega · ${int(o.orders.cancelled)} canceladas`)}
      ${kpi('Usuarios', int(o.users.total), `+${int(o.users.last7)} en los últimos 7 días`)}
      ${kpi('Publicaciones activas', int(o.items.active), `${int(o.items.sold)} vendidas · +${int(o.items.last7)} nuevas esta semana`)}
    </div>
    <p class="note">La comisión es la que correspondería con el 5%: hoy no se cobra, porque el pago se arregla entre las personas. Se va a cobrar cuando se conecte Mercado Pago. Los montos no incluyen operaciones canceladas.</p>

    <div class="grid-chart">
      <section class="card">
        <div class="card-head">
          <div><h2 id="dailyTitle">Volumen vendido por día</h2><p>Últimos 30 días, hora de Argentina</p></div>
          ${seg(
            'metric',
            [
              { v: 'volume', label: 'Volumen' },
              { v: 'fee', label: 'Comisión' },
              { v: 'sales', label: 'Ventas' },
            ],
            'volume',
          )}
        </div>
        <div class="chart" id="daily"></div>
        <details class="data"><summary>Ver los datos en una tabla</summary><div id="dailyTable"></div></details>
      </section>
      <section class="card">
        <div class="card-head"><div><h2>Volumen por categoría</h2><p>Desde el inicio</p></div></div>
        <div id="cats"></div>
      </section>
    </div>

    <div class="grid-2">
      <section class="card">
        <div class="card-head"><h2>Últimas operaciones</h2><a href="#operaciones" class="note">Ver todas</a></div>
        <div class="list">${
          o.recentOrders.length
            ? o.recentOrders
                .map(
                  r => `<div class="list-row"><div><strong>${esc(r.title)}</strong><small>${esc(r.seller)} → ${esc(r.buyer)} · ${dateTime(r.created_at)}</small></div>
                  <div class="num"><b>${money(r.price)}</b><small>${badge(ORDER_STATUS[r.status])}</small></div></div>`,
                )
                .join('')
            : '<p class="empty">Todavía no hubo operaciones.</p>'
        }</div>
      </section>
      <section class="card">
        <div class="card-head"><h2>Usuarios nuevos</h2><a href="#usuarios" class="note">Ver todos</a></div>
        <div class="list">${
          o.recentUsers.length
            ? o.recentUsers
                .map(
                  u =>
                    `<div class="list-row"><div><strong>${esc(u.name)}</strong><small>${esc(u.email)}</small></div><span class="muted">${date(u.created_at)}</span></div>`,
                )
                .join('')
            : '<p class="empty">Todavía no hay usuarios.</p>'
        }</div>
      </section>
    </div>`;

  // Serie diaria completa (los días sin ventas van en cero).
  const byDay = Object.fromEntries(o.daily.map(d => [d.day, d]));
  const days = Array.from({ length: 30 }, (_, i) => {
    const day = arDay(Date.now() - (29 - i) * 864e5);
    return { day, ...{ sales: 0, volume: 0, fee: 0 }, ...byDay[day] };
  });
  const dayLabel = d => new Date(d + 'T12:00').toLocaleDateString('es-AR', { day: 'numeric', month: 'short' });
  const METRICS = {
    volume: { title: 'Volumen vendido por día', fmt: money, axis: moneyShort },
    fee: { title: 'Comisión por día', fmt: money, axis: moneyShort },
    sales: { title: 'Ventas por día', fmt: int, axis: int },
  };
  const drawDaily = metric => {
    const m = METRICS[metric];
    root.querySelector('#dailyTitle').textContent = m.title;
    columnChart(root.querySelector('#daily'), {
      format: m.axis,
      points: days.map(d => ({
        label: dayLabel(d.day),
        value: d[metric],
        aria: `${dayLabel(d.day)}: ${m.fmt(d[metric])}`,
        tip: `${dayLabel(d.day)}<br><b>${money(d.volume)}</b> vendido · ${int(d.sales)} ${d.sales === 1 ? 'venta' : 'ventas'}<br>Comisión ${money(d.fee)}`,
      })),
    });
  };
  drawDaily('volume');
  onSeg(root, 'metric', drawDaily);

  dataTable(root.querySelector('#dailyTable'), {
    rows: days,
    sortKey: 'day',
    columns: [
      { key: 'day', label: 'Día', render: d => dayLabel(d.day) },
      { key: 'sales', label: 'Ventas', num: true, render: d => int(d.sales) },
      { key: 'volume', label: 'Volumen', num: true, render: d => money(d.volume) },
      { key: 'fee', label: 'Comisión', num: true, render: d => money(d.fee) },
    ],
  });

  const cats = root.querySelector('#cats');
  if (o.byCategory.length)
    hbars(
      cats,
      o.byCategory.map(c => ({ label: categoryOf(c.cat).name, value: c.volume, display: moneyShort(c.volume) })),
    );
  else cats.innerHTML = '<p class="empty">Sin ventas todavía.</p>';
}

/* ================= Usuarios ================= */

const USER_COLUMNS = [
  { key: 'name', label: 'Nombre', render: u => `<strong>${esc(u.name)}</strong>` },
  { key: 'email', label: 'Email', render: u => `<a href="mailto:${esc(u.email)}">${esc(u.email)}</a>` },
  {
    key: 'email_verified_at',
    label: 'Email',
    value: u => (u.email_verified_at ? 'Confirmado' : 'Sin confirmar'),
    render: u => badge(u.email_verified_at ? ['Confirmado', 'ok'] : ['Sin confirmar', '']),
  },
  { key: 'phone', label: 'Teléfono' },
  { key: 'created_at', label: 'Alta', render: u => date(u.created_at), csv: u => isoDate(u.created_at) },
  { key: 'items', label: 'Publicaciones', num: true },
  { key: 'sales', label: 'Ventas', num: true },
  { key: 'sold', label: 'Vendido', num: true, render: u => money(u.sold) },
  { key: 'purchases', label: 'Compras', num: true },
  { key: 'spent', label: 'Gastado', num: true, render: u => money(u.spent) },
  {
    key: 'action',
    label: '',
    sortable: false,
    csv: false,
    render: u =>
      `<button type="button" class="btn ghost small" data-reset="${esc(u.id)}" title="Para alguien que no puede entrar">Link de contraseña</button>`,
  },
];

// Genera un link para elegir contraseña nueva y lo copia, para mandarlo por WhatsApp.
async function resetLinkFor(user, button) {
  if (!confirm(`¿Generar un link para que ${user.name} elija una contraseña nueva?\n\nMandáselo solo a esa persona, por WhatsApp al ${user.phone}. Antes, asegurate de que sea ella quien te lo pide.`))
    return;
  button.disabled = true;
  try {
    const { link, hours } = await api(`/admin/users/${encodeURIComponent(user.id)}/reset-link`, { body: {} });
    const text = `Hola ${user.name.split(' ')[0]}, entrá a este link para elegir tu contraseña nueva de CasildaMarket (vence en ${hours} horas): ${link}`;
    const phone = user.phone.replace(/\D/g, '').replace(/^0/, '');
    let copied = false;
    try {
      await navigator.clipboard.writeText(link);
      copied = true;
    } catch {}
    const go = confirm(
      `${copied ? 'Link copiado.' : 'Link: ' + link}\nVence en ${hours} horas y sirve una sola vez.\n\n¿Abrir WhatsApp para mandárselo?`,
    );
    if (go) window.open(`https://wa.me/${phone.startsWith('54') ? phone : '54' + phone}?text=${encodeURIComponent(text)}`, '_blank', 'noopener');
  } catch (err) {
    toast(err.message);
  } finally {
    button.disabled = false;
  }
}

export function usuarios(root, { users }) {
  root.innerHTML = `
    <div class="toolbar">
      <input type="search" id="q" placeholder="Buscar por nombre, email o teléfono" aria-label="Buscar usuarios">
      ${seg(
        'who',
        [
          { v: 'all', label: 'Todos', n: users.length },
          { v: 'sellers', label: 'Vendieron', n: users.filter(u => u.sales).length },
          { v: 'buyers', label: 'Compraron', n: users.filter(u => u.purchases).length },
        ],
        'all',
      )}
      ${csvButton('usuarios')}
    </div>
    <div id="table"></div>
    <p class="table-foot" id="foot"></p>`;
  let who = 'all';
  const table = dataTable(root.querySelector('#table'), {
    columns: USER_COLUMNS,
    sortKey: 'created_at',
    empty: 'No hay usuarios con ese filtro.',
  });
  const update = () => {
    const q = root.querySelector('#q').value.trim().toLowerCase();
    const rows = users.filter(
      u => (who === 'all' || (who === 'sellers' ? u.sales : u.purchases)) && matches(q, u.name, u.email, u.phone),
    );
    table.update(rows);
    root.querySelector('#foot').textContent = `${int(rows.length)} de ${int(users.length)} usuarios`;
  };
  root.querySelector('#q').addEventListener('input', update);
  onSeg(root, 'who', v => ((who = v), update()));
  root.querySelector('[data-csv]').addEventListener('click', () => downloadCsv('usuarios', USER_COLUMNS, table.rows()));
  root.querySelector('#table').addEventListener('click', e => {
    const b = e.target.closest('[data-reset]');
    if (b) resetLinkFor(users.find(u => u.id === b.dataset.reset), b);
  });
  update();
}

/* ================= Publicaciones ================= */

const thumb = i => {
  const c = categoryOf(i.cat);
  return `<span class="thumb" style="background:${c.color}">${i.image_id ? `<img src="${esc(imageUrl('/img/' + i.image_id))}" alt="" loading="lazy">` : ICONS[c.id]}</span>`;
};

export function publicaciones(root, { items }, reload) {
  const columns = [
    {
      key: 'title',
      label: 'Artículo',
      wrap: true,
      render: i =>
        `<div class="cell-item">${thumb(i)}<div><strong>${esc(i.title)}</strong><small>${esc(i.loc || 'Sin ubicación')}</small></div></div>`,
    },
    { key: 'cat', label: 'Categoría', value: i => categoryOf(i.cat).name },
    { key: 'price', label: 'Precio', num: true, render: i => money(i.price) },
    {
      key: 'seller',
      label: 'Vendedor',
      render: i => `${esc(i.seller)}<small class="muted" style="display:block">${esc(i.seller_email)}</small>`,
      csv: i => `${i.seller} <${i.seller_email}>`,
    },
    { key: 'created_at', label: 'Publicada', render: i => date(i.created_at), csv: i => isoDate(i.created_at) },
    { key: 'status', label: 'Estado', value: i => ITEM_STATUS[i.status][0], render: i => badge(ITEM_STATUS[i.status]) },
    {
      key: 'action',
      label: '',
      sortable: false,
      csv: false,
      render: i =>
        i.status === 'active'
          ? `<button type="button" class="btn danger small" data-remove="${esc(i.id)}">Dar de baja</button>`
          : '',
    },
  ];
  const count = s => items.filter(i => i.status === s).length;
  root.innerHTML = `
    <div class="toolbar">
      <input type="search" id="q" placeholder="Buscar por artículo, vendedor o ubicación" aria-label="Buscar publicaciones">
      ${seg(
        'status',
        [
          { v: 'all', label: 'Todas', n: items.length },
          { v: 'active', label: 'Publicadas', n: count('active') },
          { v: 'sold', label: 'Vendidas', n: count('sold') },
          { v: 'deleted', label: 'Dadas de baja', n: count('deleted') },
        ],
        'all',
      )}
      ${csvButton('publicaciones')}
    </div>
    <div id="table"></div>
    <p class="table-foot" id="foot"></p>`;
  let status = 'all';
  const table = dataTable(root.querySelector('#table'), {
    columns,
    sortKey: 'created_at',
    empty: 'No hay publicaciones con ese filtro.',
  });
  const update = () => {
    const q = root.querySelector('#q').value.trim().toLowerCase();
    const rows = items.filter(
      i => (status === 'all' || i.status === status) && matches(q, i.title, i.seller, i.seller_email, i.loc),
    );
    table.update(rows);
    const value = rows.filter(i => i.status === 'active').reduce((a, i) => a + i.price, 0);
    root.querySelector('#foot').textContent =
      `${int(rows.length)} publicaciones · ${money(value)} en artículos publicados`;
  };
  root.querySelector('#q').addEventListener('input', update);
  onSeg(root, 'status', v => ((status = v), update()));
  root.querySelector('[data-csv]').addEventListener('click', () => downloadCsv('publicaciones', columns, table.rows()));
  root.querySelector('#table').addEventListener('click', async e => {
    const b = e.target.closest('[data-remove]');
    if (!b) return;
    const item = items.find(i => i.id === b.dataset.remove);
    if (!confirm(`¿Dar de baja "${item.title}"? Deja de verse en el sitio.`)) return;
    b.disabled = true;
    try {
      await api(`/admin/items/${encodeURIComponent(item.id)}/remove`, { body: {} });
      toast('Publicación dada de baja');
      reload();
    } catch (err) {
      toast(err.message);
      b.disabled = false;
    }
  });
  update();
}

/* ================= Operaciones ================= */

const ORDER_COLUMNS = [
  {
    key: 'created_at',
    label: 'Fecha',
    render: o => dateTime(o.created_at),
    csv: o => new Date(o.created_at).toISOString(),
  },
  { key: 'title', label: 'Artículo', wrap: true, render: o => `<strong>${esc(o.title)}</strong>` },
  {
    key: 'seller',
    label: 'Vendedor',
    render: o => `${esc(o.seller)}<small class="muted" style="display:block">${esc(o.seller_email)}</small>`,
    csv: o => `${o.seller} <${o.seller_email}>`,
  },
  {
    key: 'buyer',
    label: 'Comprador',
    render: o => `${esc(o.buyer)}<small class="muted" style="display:block">${esc(o.buyer_email)}</small>`,
    csv: o => `${o.buyer} <${o.buyer_email}>`,
  },
  { key: 'price', label: 'Precio', num: true, render: o => money(o.price) },
  { key: 'fee', label: 'Comisión', num: true, render: o => money(o.fee) },
  { key: 'status', label: 'Estado', value: o => ORDER_STATUS[o.status][0], render: o => badge(ORDER_STATUS[o.status]) },
];

export function operaciones(root, { orders }) {
  const count = s => orders.filter(o => o.status === s).length;
  root.innerHTML = `
    <div class="toolbar">
      <input type="search" id="q" placeholder="Buscar por artículo, vendedor o comprador" aria-label="Buscar operaciones">
      ${seg(
        'status',
        [
          { v: 'all', label: 'Todas', n: orders.length },
          { v: 'pendiente', label: 'Pendientes', n: count('pendiente') },
          { v: 'entregada', label: 'Entregadas', n: count('entregada') },
          { v: 'cancelada', label: 'Canceladas', n: count('cancelada') },
        ],
        'all',
      )}
      ${csvButton('operaciones')}
    </div>
    <div id="table"></div>`;
  let status = 'all';
  const table = dataTable(root.querySelector('#table'), {
    columns: ORDER_COLUMNS,
    sortKey: 'created_at',
    empty: 'No hay operaciones con ese filtro.',
    footer: rows => {
      const valid = rows.filter(o => o.status !== 'cancelada');
      return `<td colspan="4">Total (sin canceladas): ${int(valid.length)} operaciones</td>
        <td class="num">${money(valid.reduce((a, o) => a + o.price, 0))}</td>
        <td class="num">${money(valid.reduce((a, o) => a + o.fee, 0))}</td><td></td>`;
    },
  });
  const update = () => {
    const q = root.querySelector('#q').value.trim().toLowerCase();
    table.update(
      orders.filter(
        o =>
          (status === 'all' || o.status === status) &&
          matches(q, o.title, o.seller, o.buyer, o.seller_email, o.buyer_email),
      ),
    );
  };
  root.querySelector('#q').addEventListener('input', update);
  onSeg(root, 'status', v => ((status = v), update()));
  root
    .querySelector('[data-csv]')
    .addEventListener('click', () => downloadCsv('operaciones', ORDER_COLUMNS, table.rows()));
  update();
}

/* ================= Informes ================= */

export function informes(root, { overview: o }) {
  const monthCols = [
    { key: 'month', label: 'Mes', render: m => `<strong>${monthName(m.month)}</strong>`, csv: m => m.month },
    { key: 'users', label: 'Usuarios nuevos', num: true, render: m => int(m.users) },
    { key: 'items', label: 'Publicaciones nuevas', num: true, render: m => int(m.items) },
    { key: 'sales', label: 'Ventas', num: true, render: m => int(m.sales) },
    { key: 'volume', label: 'Volumen', num: true, render: m => money(m.volume) },
    { key: 'fee', label: `Comisión (${FEE * 100}%)`, num: true, render: m => money(m.fee) },
    { key: 'cancelled', label: 'Canceladas', num: true, render: m => int(m.cancelled) },
  ];
  const total = o.byCategory.reduce((a, c) => a + c.volume, 0) || 1;
  const catRows = o.byCategory.map(c => ({ ...c, name: categoryOf(c.cat).name, share: c.volume / total }));
  const catCols = [
    { key: 'name', label: 'Categoría', render: c => `<strong>${esc(c.name)}</strong>` },
    { key: 'sales', label: 'Ventas', num: true, render: c => int(c.sales) },
    { key: 'volume', label: 'Volumen', num: true, render: c => money(c.volume) },
    {
      key: 'fee',
      label: 'Comisión',
      num: true,
      value: c => Math.round(c.volume * FEE),
      render: c => money(c.volume * FEE),
    },
    { key: 'share', label: '% del volumen', num: true, render: c => pct(c.share), csv: c => c.share.toFixed(4) },
  ];
  const sum = (rows, k) => rows.reduce((a, r) => a + r[k], 0);

  root.innerHTML = `
    <section class="card">
      <div class="card-head"><div><h2>Resumen por mes</h2><p>Los montos no incluyen operaciones canceladas.</p></div>${csvButton('meses')}</div>
      <div id="months"></div>
    </section>
    <section class="card">
      <div class="card-head"><div><h2>Ventas por categoría</h2><p>Desde el inicio.</p></div>${csvButton('categorias')}</div>
      <div id="catsTable"></div>
    </section>`;

  const months = dataTable(root.querySelector('#months'), {
    columns: monthCols,
    rows: o.monthly,
    sortKey: 'month',
    empty: 'Todavía no hay datos.',
    footer: rows =>
      `<td>Total</td>${['users', 'items', 'sales'].map(k => `<td class="num">${int(sum(rows, k))}</td>`).join('')}
       <td class="num">${money(sum(rows, 'volume'))}</td><td class="num">${money(sum(rows, 'fee'))}</td><td class="num">${int(sum(rows, 'cancelled'))}</td>`,
  });
  const cats = dataTable(root.querySelector('#catsTable'), {
    columns: catCols,
    rows: catRows,
    sortKey: 'volume',
    empty: 'Sin ventas todavía.',
  });
  root
    .querySelector('[data-csv="meses"]')
    .addEventListener('click', () => downloadCsv('meses', monthCols, months.rows()));
  root
    .querySelector('[data-csv="categorias"]')
    .addEventListener('click', () => downloadCsv('categorias', catCols, cats.rows()));
}

/* ================= Denuncias y consultas ================= */

const REPORT_STATUS = {
  abierta: ['Abierta', 'pend'],
  resuelta: ['Resuelta', 'ok'],
  descartada: ['Descartada', ''],
};

export function denuncias(root, { reports }, reload) {
  const columns = [
    { key: 'created_at', label: 'Fecha', render: r => dateTime(r.created_at), csv: r => isoDate(r.created_at) },
    {
      key: 'kind',
      label: 'Tipo',
      value: r => (r.kind === 'denuncia' ? 'Denuncia' : 'Consulta'),
      render: r => `<strong>${r.kind === 'denuncia' ? 'Denuncia' : 'Consulta'}</strong><small class="muted" style="display:block">${esc(r.reason_text)}</small>`,
    },
    {
      key: 'details',
      label: 'Detalle',
      wrap: true,
      render: r =>
        r.kind === 'denuncia'
          ? `<strong>${esc(r.item_title)}</strong> <span class="muted">· vende ${esc(r.seller)}${r.item_reports > 1 ? ` · ${int(r.item_reports)} denuncias` : ''}${r.item_status === 'deleted' ? ' · ya dada de baja' : ''}</span>${r.details ? `<br>${esc(r.details)}` : ''}`
          : esc(r.details),
      csv: r => (r.kind === 'denuncia' ? `${r.item_title}: ${r.details}` : r.details),
    },
    {
      key: 'email',
      label: 'De',
      render: r => `${esc(r.name)}<small class="muted" style="display:block"><a href="mailto:${esc(r.email)}">${esc(r.email)}</a></small>`,
      csv: r => `${r.name} <${r.email}>`,
    },
    { key: 'status', label: 'Estado', value: r => REPORT_STATUS[r.status][0], render: r => badge(REPORT_STATUS[r.status]) },
    {
      key: 'action',
      label: '',
      sortable: false,
      csv: false,
      render: r => {
        if (r.status !== 'abierta') return '';
        const id = esc(r.id);
        if (r.kind === 'consulta')
          return `<div class="acts"><a class="btn ghost small" href="mailto:${esc(r.email)}?subject=${encodeURIComponent('Re: ' + r.reason + ' · CasildaMarket')}">Responder</a><button type="button" class="btn ghost small" data-report="resolve" data-id="${id}">Marcar resuelta</button></div>`;
        return `<div class="acts">${r.item_status === 'deleted' ? '' : `<button type="button" class="btn danger small" data-report="resolve" data-id="${id}">Dar de baja</button>`}<button type="button" class="btn ghost small" data-report="${r.item_status === 'deleted' ? 'resolve' : 'dismiss'}" data-id="${id}">${r.item_status === 'deleted' ? 'Cerrar' : 'Descartar'}</button></div>`;
      },
    },
  ];
  const open = reports.filter(r => r.status === 'abierta');
  root.innerHTML = `
    <div class="toolbar">
      <input type="search" id="q" placeholder="Buscar por artículo, persona o texto" aria-label="Buscar denuncias y consultas">
      ${seg(
        'kind',
        [
          { v: 'open', label: 'Abiertas', n: open.length },
          { v: 'denuncia', label: 'Denuncias', n: reports.filter(r => r.kind === 'denuncia').length },
          { v: 'consulta', label: 'Consultas', n: reports.filter(r => r.kind === 'consulta').length },
          { v: 'all', label: 'Todas', n: reports.length },
        ],
        'open',
      )}
      ${csvButton('denuncias')}
    </div>
    <div id="table"></div>
    <p class="table-foot">"Dar de baja" saca la publicación del sitio y cierra todas sus denuncias. "Descartar" la deja publicada. Las consultas se responden por email.</p>`;
  let kind = 'open';
  const table = dataTable(root.querySelector('#table'), {
    columns,
    sortKey: 'created_at',
    empty: 'Nada por acá. ¡Todo en orden!',
  });
  const update = () => {
    const q = root.querySelector('#q').value.trim().toLowerCase();
    table.update(
      reports.filter(
        r =>
          (kind === 'all' || (kind === 'open' ? r.status === 'abierta' : r.kind === kind)) &&
          matches(q, r.item_title, r.seller, r.name, r.email, r.details, r.reason_text),
      ),
    );
  };
  root.querySelector('#q').addEventListener('input', update);
  onSeg(root, 'kind', v => ((kind = v), update()));
  root.querySelector('[data-csv]').addEventListener('click', () => downloadCsv('denuncias', columns, table.rows()));
  root.querySelector('#table').addEventListener('click', async e => {
    const b = e.target.closest('[data-report]');
    if (!b) return;
    const r = reports.find(x => x.id === b.dataset.id);
    const action = b.dataset.report;
    if (r.kind === 'denuncia' && action === 'resolve' && r.item_status !== 'deleted' &&
        !confirm(`¿Dar de baja "${r.item_title}"? Deja de verse en el sitio.`)) return;
    b.disabled = true;
    try {
      await api(`/admin/reports/${encodeURIComponent(r.id)}/${action}`, { body: {} });
      toast(action === 'dismiss' ? 'Denuncia descartada' : r.kind === 'denuncia' && r.item_status !== 'deleted' ? 'Publicación dada de baja' : 'Listo, cerrada');
      reload();
    } catch (err) {
      toast(err.message);
      b.disabled = false;
    }
  });
  update();
}
