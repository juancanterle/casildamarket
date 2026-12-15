// Grilla de artículos: búsqueda, categorías, orden y acciones de cada tarjeta.
import { $, $$, money, escapeHtml as esc, toast } from './utils.js';
import { ICONS, HEART, CATEGORIES, categoryOf } from './catalog.js';
import { state, on, api, imageUrl, loadItems, refresh } from './store.js';
import { toggleFavorite } from './favorites.js';
import { openBuy } from './buy.js';

let filter = 'all'; // 'all', un id de categoría o 'fav'
let highlightId = null;

export function highlight(id) {
  highlightId = id;
}

export function showAll() {
  filter = 'all';
  $$('.chip').forEach(chip => chip.setAttribute('aria-pressed', chip.dataset.c === 'all'));
}

function card(item) {
  const cat = categoryOf(item.cat);
  const mine = state.user && item.sellerId === state.user.id;
  const fav = state.favorites.includes(item.id);
  const id = esc(item.id);

  const picture = item.img ? `<img src="${esc(imageUrl(item.img))}" alt="" loading="lazy">` : ICONS[cat.id];
  const action = item.sold
    ? '<button class="btn ghost" disabled>Vendido</button>'
    : mine
      ? `<button class="btn ghost" data-del="${id}">Quitar publicación</button>`
      : `<button class="btn" data-buy="${id}">Comprar</button>`;

  return `<article class="item${item.id === highlightId ? ' new' : ''}">
    <div class="thumb" style="background:${cat.color}">
      <button class="fav" data-fav="${id}" aria-pressed="${fav}" aria-label="Guardar en favoritos">${HEART}</button>
      ${picture}
      ${item.sold ? '<span class="sold">Vendido</span>' : ''}
    </div>
    <div class="body">
      <span class="pr">${money(item.price)}</span>
      <strong>${esc(item.title)}</strong>
      <span class="meta">${esc(item.loc || 'Sin ubicación')} · ${esc(item.seller)}${mine ? ' · tu publicación' : ''}</span>
      ${item.desc ? `<span class="meta">${esc(item.desc)}</span>` : ''}
      ${action}
    </div>
  </article>`;
}

function emptyMessage() {
  if (state.loading) return 'Cargando artículos…';
  if (state.loadError) return `${esc(state.loadError)} <button class="btn ghost" id="retry">Reintentar</button>`;
  if (filter === 'fav') return 'Todavía no guardaste favoritos. Tocá el corazón de un artículo.';
  if (state.items.length) return 'No hay artículos con ese filtro. Probá otra categoría.';
  return 'Todavía no hay artículos publicados. ¡Publicá el primero!';
}

function render() {
  const query = $('#q').value.trim().toLowerCase();
  const list = state.items.filter(item => {
    const inFilter = filter === 'all' || item.cat === filter || (filter === 'fav' && state.favorites.includes(item.id));
    return inFilter && (!query || item.title.toLowerCase().includes(query));
  });

  const sort = $('#sort').value;
  if (sort === 'lo') list.sort((a, b) => a.price - b.price);
  if (sort === 'hi') list.sort((a, b) => b.price - a.price);

  const ready = !state.loading && !state.loadError && list.length;
  $('#grid').innerHTML = ready ? list.map(card).join('') : `<div class="empty">${emptyMessage()}</div>`;
  highlightId = null;
}

async function removeItem(id) {
  if (!confirm('¿Quitar esta publicación?')) return;
  try {
    await api('/items/' + encodeURIComponent(id), { method: 'DELETE' });
    toast('Publicación quitada');
    refresh();
  } catch (err) {
    toast(err.message);
  }
}

function onGridClick(e) {
  const t = e.target;
  if (t.id === 'retry') {
    state.loading = true;
    render();
    loadItems();
    return;
  }
  const fav = t.closest('[data-fav]');
  if (fav) return toggleFavorite(fav.dataset.fav);
  const del = t.closest('[data-del]');
  if (del) return removeItem(del.dataset.del);
  const buy = t.closest('[data-buy]');
  if (buy) return openBuy(buy.dataset.buy);
}

export function initListing() {
  const chips = [{ id: 'all', name: 'Todo', icon: '' }, ...CATEGORIES.map(c => ({ ...c, icon: ICONS[c.id] }))];
  $('#chips').innerHTML =
    chips
      .map(c => `<button class="chip" data-c="${c.id}" aria-pressed="${c.id === 'all'}">${c.icon}${c.name}</button>`)
      .join('') +
    `<button class="chip" data-c="fav" aria-pressed="false">${HEART.replace('#151515', 'currentColor')}Favoritos</button>`;

  $('#chips').addEventListener('click', e => {
    const chip = e.target.closest('.chip');
    if (!chip) return;
    filter = chip.dataset.c;
    $$('.chip').forEach(x => x.setAttribute('aria-pressed', x === chip));
    render();
  });
  $('#q').addEventListener('input', render);
  $('#sort').addEventListener('change', render);
  $('#grid').addEventListener('click', onGridClick);
  on('change', render);
  render();
}
