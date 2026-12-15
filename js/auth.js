// Crear cuenta, ingresar y salir. También actualiza la barra de navegación.
import { $, toast } from './utils.js';
import { state, api, on, emit, setSession, loadFavorites } from './store.js';

let mode = 'sign'; // 'sign' = crear cuenta, 'login' = ingresar
let afterLogin = null;

export function openAuth(newMode, next) {
  mode = newMode;
  afterLogin = next || null;
  const signing = mode === 'sign';
  $('#aTitle').textContent = signing ? 'Crear cuenta' : 'Ingresar';
  $('#aGo').textContent = signing ? 'Crear cuenta' : 'Ingresar';
  $('#lName').hidden = !signing;
  $('#lPhone').hidden = !signing;
  $('#aPhoneNote').hidden = !signing;
  $('#aPass').autocomplete = signing ? 'new-password' : 'current-password';
  $('#aErr').textContent = '';
  $('#aSwap').innerHTML = signing
    ? '¿Ya tenés cuenta? <a href="#" id="sw">Ingresá</a>'
    : '¿Primera vez? <a href="#" id="sw">Creá tu cuenta</a>';
  $('#dAuth').showModal();
}

// Ejecuta fn si hay sesión; si no, pide crear cuenta y la ejecuta después.
export const requireLogin = fn => () => (state.user ? fn() : openAuth('sign', fn));

async function submit(e) {
  e.preventDefault();
  const button = $('#aGo');
  if (button.disabled) return;

  const body = { email: $('#aMail').value.trim(), password: $('#aPass').value };
  if (mode === 'sign') {
    body.name = $('#aName').value.trim();
    body.phone = $('#aPhone').value.trim();
  }

  button.disabled = true;
  $('#aErr').textContent = '';
  try {
    const res = await api(mode === 'sign' ? '/auth/signup' : '/auth/login', { body });
    setSession(res.token, res.user);
    $('#dAuth').close();
    e.target.reset();
    toast(
      mode === 'sign' ? '¡Cuenta creada! Ya podés comprar y vender.' : 'Hola de nuevo, ' + res.user.name.split(' ')[0],
    );
    await loadFavorites(); // antes de afterLogin, para no pisar un favorito recién guardado
    emit('refresh');
    afterLogin?.();
  } catch (err) {
    $('#aErr').textContent = err.message;
  } finally {
    button.disabled = false;
  }
}

function logout() {
  api('/auth/logout', { body: {} }).catch(() => {});
  setSession('', null);
  toast('Sesión cerrada');
}

function renderNav() {
  const { user } = state;
  $('#who').textContent = user ? 'Hola, ' + user.name.split(' ')[0] : '';
  $('#bLogin').textContent = user ? 'Salir' : 'Ingresar';
  $('#bSign').hidden = !!user;
  $('#bMine').hidden = !user;
  $('#bAdmin').hidden = !user?.admin; // solo el dueño ve el acceso al panel
}

export function initAuth() {
  $('#fAuth').addEventListener('submit', submit);
  $('#aSwap').addEventListener('click', e => {
    if (e.target.id !== 'sw') return;
    e.preventDefault();
    openAuth(mode === 'sign' ? 'login' : 'sign', afterLogin);
  });
  $('#bSign').addEventListener('click', () => openAuth('sign'));
  $('#bLogin').addEventListener('click', () => (state.user ? logout() : openAuth('login')));
  on('change', renderNav);
}
