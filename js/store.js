// Estado compartido de la página y conexión con la API.
//
// Eventos:
//   'change'  -> cambió el usuario, los artículos o los favoritos: hay que redibujar.
//   'refresh' -> hubo una operación: recargar actividad y estadísticas.
import { API_URL } from './config.js';

const TOKEN_KEY = 'cm-token';

export const state = {
  user: null,
  items: [],
  favorites: [],
  loading: true,
  loadError: '',
};

const listeners = {};
export function on(event, fn) {
  (listeners[event] ??= []).push(fn);
}
export function emit(event) {
  (listeners[event] || []).forEach(fn => fn());
}

let token = '';
try {
  token = localStorage.getItem(TOKEN_KEY) || '';
  localStorage.removeItem('pasamano-v1'); // datos de la demo vieja
} catch {}

export function setSession(newToken, user) {
  token = newToken;
  state.user = user;
  if (!user) state.favorites = [];
  try {
    newToken ? localStorage.setItem(TOKEN_KEY, newToken) : localStorage.removeItem(TOKEN_KEY);
  } catch {}
  emit('change');
}

// Actualiza los datos del usuario (por ejemplo, después de editar su perfil).
export function updateUser(user) {
  state.user = { ...state.user, ...user };
  emit('change');
}

// Llama a la API. Si hay body se manda como POST salvo que se indique otro método.
export async function api(path, { method, body } = {}) {
  const headers = {};
  const hasBody = body !== undefined;
  if (hasBody) headers['content-type'] = 'application/json';
  if (token) headers.authorization = 'Bearer ' + token;

  let res;
  try {
    res = await fetch(API_URL + path, {
      method: method || (hasBody ? 'POST' : 'GET'),
      headers,
      body: hasBody ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new Error('No hay conexión. Revisá internet y probá de nuevo.');
  }
  const data = await res.json().catch(() => ({}));
  // La sesión venció o se cerró en otro lado.
  if (res.status === 401 && token && !path.startsWith('/auth')) setSession('', null);
  if (!res.ok) throw new Error(data.error || 'Algo salió mal. Probá de nuevo.');
  return data;
}

export const imageUrl = path => API_URL + path;

export async function restoreSession() {
  if (!token) return;
  try {
    state.user = await api('/me');
  } catch {
    setSession('', null);
  }
}

export async function loadItems() {
  try {
    state.items = await api('/items');
    state.loadError = '';
  } catch (err) {
    state.loadError = err.message;
  }
  state.loading = false;
  emit('change');
}

export async function loadFavorites() {
  if (!state.user) return;
  try {
    state.favorites = await api('/favorites');
  } catch {}
  emit('change');
}

// Después de publicar, comprar, cancelar, etc.
export function refresh() {
  emit('refresh');
  return loadItems();
}
