// "Mi cuenta": compras, ventas y publicaciones del usuario.
import { $, money, escapeHtml as esc, toast } from './utils.js';
import { api, refresh } from './store.js';

const STATUS = { pendiente: 'Pendiente de entrega', entregada: 'Entregada', cancelada: 'Cancelada' };

const contact = o =>
  `<span>${esc(o.name)} · <a href="tel:${esc(o.phone.replace(/[^\d+]/g, ''))}">${esc(o.phone)}</a> · <a href="mailto:${esc(o.email)}">${esc(o.email)}</a></span>`;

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
    <strong>${esc(o.title)}</strong>
    <span>${money(o.price)} · <b class="s-${o.status}">${STATUS[o.status]}</b></span>
    <span class="note">${buying ? 'Vendedor' : 'Comprador'}:</span>
    ${contact(o)}
    ${actions}
  </div>`;
}

const listing = i =>
  `<div class="ord"><strong>${esc(i.title)}</strong><span>${money(i.price)} · ${i.status === 'sold' ? 'Vendido' : 'Publicado'}</span></div>`;

const section = (title, rows, empty) =>
  `<h4>${title}</h4>${rows.length ? rows.join('') : `<p class="note">${empty}</p>`}`;

export async function openAccount() {
  const box = $('#mineBody');
  box.innerHTML = '<p class="note">Cargando…</p>';
  if (!$('#dMine').open) $('#dMine').showModal();
  try {
    const r = await api('/me/orders');
    box.innerHTML =
      section(
        'Mis compras',
        r.bought.map(o => order(o, 'buy')),
        'Todavía no compraste nada.',
      ) +
      section(
        'Mis ventas',
        r.sold.map(o => order(o, 'sell')),
        'Todavía no vendiste nada.',
      ) +
      section('Mis publicaciones', r.items.map(listing), 'No tenés publicaciones.');
  } catch (err) {
    box.innerHTML = `<p class="err">${esc(err.message)}</p>`;
  }
}

async function onClick(e) {
  const received = e.target.closest('[data-received]');
  const cancel = e.target.closest('[data-cancel]');
  if (!received && !cancel) return;
  if (cancel && !confirm('¿Cancelar esta operación? El artículo vuelve a quedar publicado.')) return;
  const id = received ? received.dataset.received : cancel.dataset.cancel;
  try {
    await api(`/orders/${id}/${received ? 'received' : 'cancel'}`, { body: {} });
    toast(received ? '¡Gracias por confirmar!' : 'Operación cancelada');
    openAccount();
    refresh();
  } catch (err) {
    toast(err.message);
  }
}

export function initAccount() {
  $('#bMine').addEventListener('click', openAccount);
  $('#mineBody').addEventListener('click', onClick);
}
