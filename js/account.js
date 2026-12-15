// "Mi cuenta": mis datos, compras, ventas y publicaciones. El panel del dueño está en /admin.
import { $, money, escapeHtml as esc, toast } from './utils.js';
import { FEE } from './config.js';
import { state, api, refresh, setSession, updateUser } from './store.js';

const STATUS = { pendiente: 'Pendiente de entrega', entregada: 'Entregada', cancelada: 'Cancelada' };

const TABS = [
  { id: 'datos', name: 'Mis datos' },
  { id: 'compras', name: 'Mis compras' },
  { id: 'ventas', name: 'Mis ventas' },
  { id: 'publicaciones', name: 'Mis publicaciones' },
];

let tab = 'datos';
let data = null; // { bought, sold, items }

const date = ts => new Date(ts).toLocaleDateString('es-AR', { day: 'numeric', month: 'long', year: 'numeric' });
const shortDate = ts => new Date(ts).toLocaleDateString('es-AR', { day: 'numeric', month: 'short' });
const empty = text => `<p class="empty">${text}</p>`;
const stat = (label, value, accent) =>
  `<div class="kpi"><span>${label}</span><b${accent ? ' class="accent"' : ''}>${value}</b></div>`;

const emailBadge = u =>
  u.verified
    ? '<span class="badge-ok">Confirmado</span>'
    : u.mail
      ? '<span class="badge-warn">Sin confirmar</span>'
      : '';

const contact = o =>
  !o.phone
    ? `<span>${esc(o.name)}</span>`
    : `<span>${esc(o.name)} · <a href="tel:${esc(o.phone.replace(/[^\d+]/g, ''))}">${esc(o.phone)}</a> · <a href="mailto:${esc(o.email)}">${esc(o.email)}</a></span>`;

/* ---------- secciones ---------- */

function datosView() {
  const u = state.user;
  return `
    <form class="acc-form" id="fProfile" novalidate>
      <h4>Tus datos</h4>
      <label>Nombre y apellido<input name="name" value="${esc(u.name)}" autocomplete="name" maxlength="60"></label>
      <label><span>Email ${emailBadge(u)}</span><input value="${esc(u.email)}" disabled></label>
      ${!u.verified && u.mail ? '<p class="note">Te mandamos un link para confirmar tu email. ¿No te llegó? <button type="button" class="linkish" id="accVerify">Mandarlo de nuevo</button></p>' : ''}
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
    <div class="row"><button type="button" class="btn ghost" id="accLogout">Cerrar sesión</button></div>
    <form class="acc-form danger-zone" id="fDelete" novalidate>
      <h4>Eliminar mi cuenta</h4>
      <p class="note">Borramos tu nombre, email y teléfono, y damos de baja tus publicaciones. Las compras y ventas ya hechas quedan registradas sin tus datos. No se puede deshacer. Antes tenés que cerrar las operaciones pendientes.</p>
      <label>Tu contraseña, para confirmar<input name="password" type="password" autocomplete="current-password"></label>
      <p class="err" data-err></p>
      <div class="row"><button class="btn danger">Eliminar mi cuenta</button></div>
    </form>
    <p class="note">¿Querés una copia de tus datos o corregir algo que no podés cambiar acá? <button type="button" class="linkish" data-contact="Mis datos personales">Escribinos</button>. Más información en la <a href="/privacidad/" target="_blank">Política de privacidad</a>.</p>`;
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

const VIEWS = {
  datos: datosView,
  compras: comprasView,
  ventas: ventasView,
  publicaciones: publicacionesView,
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
  $('#accTabs').innerHTML = TABS.map(
    t =>
      `<button type="button" role="tab" data-tab="${t.id}" aria-selected="${t.id === tab}">${t.name}${n[t.id] ? `<i>${n[t.id]}</i>` : ''}</button>`,
  ).join('');
  const needsData = tab !== 'datos' && !data;
  $('#mineBody').innerHTML = needsData ? '<p class="note">Cargando…</p>' : VIEWS[tab]();
}

async function load() {
  try {
    data = await api('/me/orders');
  } catch (err) {
    $('#mineBody').innerHTML = `<p class="err">${esc(err.message)}</p>`;
    return;
  }
  if ($('#dMine').open) render();
}

export function openAccount(startTab = 'datos') {
  if (!state.user) return;
  tab = startTab;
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
  if (t.id === 'accVerify') {
    t.disabled = true;
    try {
      const r = await api('/me/verify', { body: {} });
      if (r.already) updateUser({ verified: true });
      toast(r.already ? 'Tu email ya estaba confirmado.' : 'Listo, revisá tu email (y la carpeta de spam).');
    } catch (err) {
      toast(err.message);
    }
    t.disabled = false;
    return;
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
    } else if (form.id === 'fDelete') {
      if (!confirm('¿Seguro que querés eliminar tu cuenta? No se puede deshacer.')) return;
      await api('/me/delete', { body: fields });
      setSession('', null);
      $('#dMine').close();
      toast('Tu cuenta fue eliminada.');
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
  $('#dMine').addEventListener('close', () => (data = null));
}
