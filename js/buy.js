// Confirmar la compra de un artículo.
import { $, money, toast } from './utils.js';
import { state, api, refresh } from './store.js';
import { openAuth } from './auth.js';
import { openAccount } from './account.js';
import { confetti } from './effects.js';
import { openReport } from './report.js';

let current = null;

function show(id) {
  current = state.items.find(x => x.id === id);
  if (!current || current.sold) return;
  if (current.sellerId === state.user.id) return toast('Es tu propia publicación.');
  $('#bTitle').textContent = current.title;
  $('#bMeta').textContent = `Vende ${current.seller}${current.loc ? ' en ' + current.loc : ''}`;
  $('#bErr').textContent = '';
  $('#bRows').innerHTML = `<div class="big"><span>Precio</span><b>${money(current.price)}</b></div>`;
  $('#dBuy').showModal();
}

export function openBuy(id) {
  state.user ? show(id) : openAuth('sign', () => show(id));
}

async function submit(e) {
  e.preventDefault();
  const button = $('#bGo');
  if (!current || button.disabled) return;
  button.disabled = true;
  $('#bErr').textContent = '';
  try {
    await api(`/items/${encodeURIComponent(current.id)}/buy`, { body: {} });
    $('#dBuy').close();
    confetti();
    toast('¡Reservado! Ya podés ver el contacto del vendedor para coordinar.');
    refresh();
    openAccount('compras');
  } catch (err) {
    $('#bErr').textContent = err.message;
    refresh();
  } finally {
    button.disabled = false;
  }
}

export function initBuy() {
  $('#fBuy').addEventListener('submit', submit);
  $('#bReport').addEventListener('click', () => {
    $('#dBuy').close();
    if (current) openReport(current);
  });
}
