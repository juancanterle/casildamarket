// Guardar y quitar favoritos (con el corazón de cada tarjeta).
import { replayAnimation, toast } from './utils.js';
import { state, api, emit } from './store.js';
import { openAuth } from './auth.js';

function paint(id, on) {
  const button = document.querySelector(`[data-fav="${CSS.escape(id)}"]`);
  if (!button) return;
  button.setAttribute('aria-pressed', on);
  replayAnimation(button, 'bump');
}

async function toggle(id) {
  const on = !state.favorites.includes(id);
  state.favorites = on ? [...state.favorites, id] : state.favorites.filter(x => x !== id);
  paint(id, on);
  try {
    await api('/favorites/' + encodeURIComponent(id), { body: {} });
    toast(on ? 'Guardado en favoritos' : 'Quitado de favoritos');
  } catch (err) {
    state.favorites = on ? state.favorites.filter(x => x !== id) : [...state.favorites, id];
    toast(err.message);
  }
  emit('change');
}

export function toggleFavorite(id) {
  if (state.user) return toggle(id);
  // Sin sesión: crear cuenta y después guardarlo (si no lo tenía ya).
  openAuth('sign', () => {
    if (!state.favorites.includes(id)) toggle(id);
  });
}
