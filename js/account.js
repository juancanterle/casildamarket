// "Mi cuenta": mis datos, compras, ventas, publicaciones y (para el dueño) el panel.
import { $, money, escapeHtml as esc, toast } from './utils.js';
import { FEE } from './config.js';
import { state, api, refresh, setSession, updateUser } from './store.js';

const STATUS = { pendiente: 'Pendiente de entrega', entregada: 'Entregada', cancelada: 'Cancelada' };

const TABS = [
  { id: 'datos', name: 'Mis datos' },
  { id: 'compras', name: 'Mis compras' },
  { id: 'ventas', name: 'Mis ventas' },
  { id: 'publicaciones', name: 'Mis publicaciones' },
  { id: 'panel', name: 'Panel del dueño', admin: true },
];

let tab = 'datos';
let data = null; // { bought, sold, items }
let stats = null;

const date = ts => new Date(ts).toLocaleDateString('es-AR', { day: 'numeric', month: 'long', year: 'numeric' });
const shortDate = ts => new Date(ts).toLocaleDateString('es-AR', { day: 'numeric', month: 'short' });
const empty = text => `<p class="empty">${text}</p>`;
const stat = (label, value, accent) =>
  `<div class="kpi"><span>${label}</span><b${accent ? ' class="accent"' : ''}>${value}</b></div>`;

const contact = o =>
  `<span>${esc(o.name)} · <a href="tel:${esc(o.phone.replace(/[^\d+]/g, ''))}">${esc(o.phone)}</a> · <a href="mailto:${esc(o.email)}">${esc(o.email)}</a></span>`;

/* ---------- secciones ---------- */

function datosView() {
  const u = state.user;
  return `
    <form class="acc-form" id="fProfile" novalidate>
      <h4>Tus datos</h4>
      <label>Nombre y apellido<input name="name" value="${esc(u.name)}" autocomplete="name" maxlength="60"></label>
      <label>Email<input value="${esc(u.email)}" disabled></label>
      <label>Teléfono o WhatsApp<input name="phone" type="tel" value="${esc(u.phone)}" autocomplete="tel" maxlength="30"></label>
      <p class="note">Tu teléfono y email solo los ve la persona con la que concretás una compra o venta.${u.since ? ` Cuenta creada el ${date(u.since)}.` : ''}</p>
      <p class="err" data-err></p>
      <div class="row"><button class="btn">Guardar cambios</button></div>
    </form>
    <form class="acc-form" id="fPassword" novalidate>
      <h4>Cambiar contraseña</h4>
      <label>Contraseña actual<input name="current" type="password" autocomplete="current-password"></label>
      <label>Contraseña nueva<input name="next" type="password" autocomplete="new-password" placeholder="Al menos 8 caracteres"></label>
      <p class="err" data-err></p>
      <div class="row"><button class="btn ghost">Cambiar contraseña</button></div>
    </form>
    <div class="row"><button type="button" class="btn ghost" id="accLogout">Cerrar sesión</button></div>`;
}

function order(o, side) {
  const buying = side === 'buy';
  const actions =
    o.status !== 'pendiente'
      ? ''
      : `<div class="acts">
          ${buying ? `<button type="button" class="btn" data-received="${o.id}">Ya lo recibí</button>` : ''}
          <button type="button" class="btn ghost" data-cancel="${o.id}">${buying ? 'Cancelar compra' : 'Cancelar venta'}</button>
        </div>`;
  return `<div class="ord">
    <div class="ord-top"><strong>${esc(o.title)}</strong><span class="when">${shortDate(o.created_at)}</span></div>
    <span>${money(o.price)}${buying ? '' : ` · recibís ${money(o.price - o.fee)}`} · <b class="s-${o.status}">${STATUS[o.status]}</b></span>
    <span class="note">${buying ? 'Vendedor' : 'Comprador'}:</span>
    ${contact(o)}
    ${actions}
  </div>`;
}

function comprasView() {
  const list = data.bought;
  if (!list.length)
    return empty('Todavía no compraste nada. Cuando compres algo, acá vas a ver el contacto del vendedor.');
  const active = list.filter(o => o.status !== 'cancelada');
  return `<div class="kpis">
      ${stat('Compras', active.length)}
      ${stat('Total gastado', money(active.reduce((a, o) => a + o.price, 0)))}
      ${stat('Pendientes de recibir', list.filter(o => o.status === 'pendiente').length)}
    </div>
    ${list.map(o => order(o, 'buy')).join('')}`;
}

function ventasView() {
  const list = data.sold;
  if (!list.length) return empty('Todavía no vendiste nada. Cuando alguien te compre, acá vas a ver su contacto.');
  const active = list.filter(o => o.status !== 'cancelada');
  const total = active.reduce((a, o) => a + o.price, 0);
  const fee = active.reduce((a, o) => a + o.fee, 0);
  return `<div class="kpis">
      ${stat('Ventas', active.length)}
      ${stat('Total vendido', money(total))}
      ${stat(`Comisión (${FEE * 100}%)`, money(fee))}
      ${stat('Recibís', money(total - fee), true)}
    </div>
    ${list.map(o => order(o, 'sell')).join('')}`;
}

function publicacionesView() {
  const list = data.items;
  if (!list.length)
    return (
      empty('No tenés publicaciones.') +
      '<div class="row"><button type="button" class="btn" id="accSell">Publicar un artículo</button></div>'
    );
  const active = list.filter(i => i.status === 'active').length;
  return `<div class="kpis">${stat('Publicadas', active)}${stat('Vendidas', list.length - active)}</div>
    ${list
      .map(
        i => `<div class="ord">
          <div class="ord-top"><strong>${esc(i.title)}</strong><span class="when">${shortDate(i.created_at)}</span></div>
          <span>${money(i.price)} · <b class="${i.status === 'sold' ? 's-entregada' : 's-pendiente'}">${i.status === 'sold' ? 'Vendido' : 'Publicado'}</b></span>
          ${i.status === 'active' ? `<div class="acts"><button type="button" class="btn ghost" data-remove="${i.id}">Quitar publicación</button></div>` : ''}
        </div>`,
      )
      .join('')}`;
}

function panelView() {
  if (!stats) return '<p class="note">Cargando…</p>';
  const s = stats;
  const rows = s.recent
    .map(
      o => `<tr><td>${shortDate(o.created_at)}</td><td class="t">${esc(o.title)}</td><td>${esc(o.seller)} → ${esc(o.buyer)}</td>
        <td>${money(o.price)}</td><td class="c">${money(o.fee)}</td><td>${STATUS[o.status]}</td></tr>`,
    )
    .join('');
  return `<div class="kpis">
      ${stat('Ventas concretadas', s.sales)}
      ${stat('Volumen vendido', money(s.volume))}
      ${stat(`Tu ganancia (${FEE * 100}%)`, money(s.fee), true)}
      ${stat('Artículos publicados', s.items)}
      ${stat('Usuarios registrados', s.users)}
    </div>
    <p class="note">Operaciones: ${s.pending} pendientes de entrega · ${s.delivered} entregadas · ${s.cancelled} canceladas.
      Mientras no esté Mercado Pago, la comisión se calcula pero no se cobra sola.</p>
    <h4>Últimas operaciones</h4>
    ${
      rows
        ? `<div class="tbl"><table class="ops"><thead><tr><th>Fecha</th><th>Artículo</th><th>Vendedor → comprador</th><th>Precio</th><th>Comisión</th><th>Estado</th></tr></thead><tbody>${rows}</tbody></table></div>`
        : empty('Todavía no hubo operaciones.')
    }`;
}

const VIEWS = {
  datos: datosView,
  compras: comprasView,
  ventas: ventasView,
  publicaciones: publicacionesView,
  panel: panelView,
};

/* ---------- dibujo y carga ---------- */

function counts() {
  if (!data) return {};
  return {
    compras: data.bought.filter(o => o.status === 'pendiente').length,
    ventas: data.sold.filter(o => o.status === 'pendiente').length,
    publicaciones: data.items.filter(i => i.status === 'active').length,
  };
}

function render() {
  const u = state.user;
  if (!u) return $('#dMine').close();
  $('#accSub').textContent = `${u.name} · ${u.email}`;
  const n = counts();
  $('#accTabs').innerHTML = TABS.filter(t => !t.admin || u.admin)
    .map(
      t =>
        `<button type="button" role="tab" data-tab="${t.id}" aria-selected="${t.id === tab}">${t.name}${n[t.id] ? `<i>${n[t.id]}</i>` : ''}</button>`,
    )
    .join('');
  const needsData = tab !== 'datos' && tab !== 'panel' && !data;
  $('#mineBody').innerHTML = needsData ? '<p class="note">Cargando…</p>' : VIEWS[tab]();
}

async function load() {
  try {
    data = await api('/me/orders');
  } catch (err) {
    $('#mineBody').innerHTML = `<p class="err">${esc(err.message)}</p>`;
    return;
  }
  if (state.user?.admin) {
    try {
      stats = await api('/stats');
    } catch {}
  }
  if ($('#dMine').open) render();
}

export function openAccount(startTab = 'datos') {
  if (!state.user) return;
  tab = startTab === 'panel' && !state.user.admin ? 'datos' : startTab;
  render();
  if (!$('#dMine').open) $('#dMine').showModal();
  load();
}

/* ---------- acciones ---------- */

async function act(path, body, message) {
  try {
    await api(path, { body });
    toast(message);
    load();
    refresh();
  } catch (err) {
    toast(err.message);
  }
}

async function onClick(e) {
  const t = e.target;
  const tabButton = t.closest('[data-tab]');
  if (tabButton) {
    tab = tabButton.dataset.tab;
    render();
    return;
  }
  if (t.id === 'accLogout') {
    api('/auth/logout', { body: {} }).catch(() => {});
    setSession('', null);
    $('#dMine').close();
    return toast('Sesión cerrada');
  }
  if (t.id === 'accSell') {
    $('#dMine').close();
    return $('#bSell').click();
  }
  const received = t.closest('[data-received]');
  if (received) return act(`/orders/${received.dataset.received}/received`, {}, '¡Gracias por confirmar!');
  const cancel = t.closest('[data-cancel]');
  if (cancel && confirm('¿Cancelar esta operación? El artículo vuelve a quedar publicado.'))
    return act(`/orders/${cancel.dataset.cancel}/cancel`, {}, 'Operación cancelada');
  const remove = t.closest('[data-remove]');
  if (remove && confirm('¿Quitar esta publicación?')) {
    try {
      await api('/items/' + encodeURIComponent(remove.dataset.remove), { method: 'DELETE' });
      toast('Publicación quitada');
      load();
      refresh();
    } catch (err) {
      toast(err.message);
    }
  }
}

async function onSubmit(e) {
  e.preventDefault();
  const form = e.target;
  const button = form.querySelector('button:not([type=button])');
  const err = form.querySelector('[data-err]');
  const fields = Object.fromEntries(new FormData(form));
  if (button.disabled) return;
  button.disabled = true;
  err.textContent = '';
  try {
    if (form.id === 'fProfile') {
      const user = await api('/me', { body: { name: fields.name, phone: fields.phone } });
      updateUser(user);
      toast('Datos guardados');
      render();
      refresh();
    } else {
      await api('/me/password', { body: fields });
      form.reset();
      toast('Contraseña cambiada. Cerramos tu sesión en los otros dispositivos.');
    }
  } catch (error) {
    err.textContent = error.message;
  } finally {
    button.disabled = false;
  }
}

export function initAccount() {
  $('#bMine').addEventListener('click', () => openAccount());
  $('#accTabs').addEventListener('click', onClick);
  $('#mineBody').addEventListener('click', onClick);
  $('#mineBody').addEventListener('submit', onSubmit);
  $('#dMine').addEventListener('close', () => {
    data = null;
    stats = null;
  });
}
