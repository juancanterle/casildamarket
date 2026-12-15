// Crear cuenta, ingresar, salir, "olvidé mi contraseña" y los links que llegan por email.
// También actualiza la barra de navegación.
import { $, toast } from './utils.js';
import { TERMS_VERSION } from './config.js';
import { state, api, on, emit, setSession, loadFavorites, updateUser } from './store.js';

// 'sign' = crear cuenta, 'login' = ingresar, 'forgot' = pedir link, 'reset' = elegir contraseña nueva
let mode = 'sign';
let afterLogin = null;
let resetToken = '';

const MODES = {
  sign: { title: 'Crear cuenta', button: 'Crear cuenta', fields: ['name', 'mail', 'phone', 'pass'] },
  login: { title: 'Ingresar', button: 'Ingresar', fields: ['mail', 'pass'] },
  forgot: { title: 'Recuperar contraseña', button: 'Mandarme el link', fields: ['mail'] },
  reset: { title: 'Elegí tu contraseña nueva', button: 'Guardar contraseña', fields: ['pass'] },
};

const SWAP = {
  sign: '¿Ya tenés cuenta? <a href="#" data-mode="login">Ingresá</a>',
  login: '¿Primera vez? <a href="#" data-mode="sign">Creá tu cuenta</a>',
  forgot: '<a href="#" data-mode="login">Volver a ingresar</a>',
  reset: '',
};

export function openAuth(newMode, next) {
  mode = newMode;
  if (newMode !== 'forgot') afterLogin = next || null;
  const m = MODES[mode];
  $('#aTitle').textContent = m.title;
  $('#aGo').textContent = m.button;
  for (const f of ['name', 'mail', 'phone', 'pass']) $('#l' + f[0].toUpperCase() + f.slice(1)).hidden = !m.fields.includes(f);
  $('#aPhoneNote').hidden = mode !== 'sign';
  $('#aForgotRow').hidden = mode !== 'login';
  $('#aPassLabel').textContent = mode === 'reset' ? 'Contraseña nueva (al menos 8 caracteres)' : 'Contraseña';
  $('#aPass').autocomplete = mode === 'login' ? 'current-password' : 'new-password';
  const intro = {
    forgot: 'Poné el email de tu cuenta y te mandamos un link para elegir una contraseña nueva.',
    reset: 'Al guardarla se cierra tu sesión en todos los otros dispositivos.',
  }[mode];
  $('#aIntro').hidden = !intro;
  $('#aIntro').textContent = intro || '';
  $('#aErr').textContent = '';
  $('#aSwap').innerHTML = SWAP[mode];
  if (!$('#dAuth').open) $('#dAuth').showModal();
}

// Ejecuta fn si hay sesión; si no, pide crear cuenta y la ejecuta después.
export const requireLogin = fn => () => (state.user ? fn() : openAuth('sign', fn));

async function submit(e) {
  e.preventDefault();
  const button = $('#aGo');
  if (button.disabled) return;

  const email = $('#aMail').value.trim();
  const password = $('#aPass').value;
  const request = {
    sign: () => [
      '/auth/signup',
      { email, password, name: $('#aName').value.trim(), phone: $('#aPhone').value.trim(), terms: TERMS_VERSION },
    ],
    login: () => ['/auth/login', { email, password }],
    forgot: () => ['/auth/forgot', { email }],
    reset: () => ['/auth/reset', { token: resetToken, password }],
  }[mode]();

  button.disabled = true;
  $('#aErr').textContent = '';
  try {
    const [path, body] = request;
    const res = await api(path, { body });
    if (mode === 'forgot') {
      $('#dAuth').close();
      toast('Listo. Si ese email tiene cuenta, te llega un link en unos minutos. Revisá también el spam.');
      return;
    }
    setSession(res.token, res.user);
    $('#dAuth').close();
    e.target.reset();
    toast(
      {
        sign: res.user.mail
          ? '¡Cuenta creada! Te mandamos un email para confirmar tu dirección.'
          : '¡Cuenta creada! Ya podés comprar y vender.',
        login: 'Hola de nuevo, ' + res.user.name.split(' ')[0],
        reset: 'Contraseña cambiada. Ya estás adentro.',
      }[mode],
    );
    resetToken = '';
    await loadFavorites(); // antes de afterLogin, para no pisar un favorito recién guardado
    emit('refresh');
    afterLogin?.();
  } catch (err) {
    $('#aErr').textContent = err.message;
    if (mode === 'forgot')
      $('#aErr').insertAdjacentHTML(
        'beforeend',
        ' <button type="button" class="linkish" data-contact="No puedo entrar a mi cuenta">Escribinos acá</button>',
      );
  } finally {
    button.disabled = false;
  }
}

function logout() {
  api('/auth/logout', { body: {} }).catch(() => {});
  setSession('', null);
  toast('Sesión cerrada');
}

// Links que llegan por email (o que manda el dueño): #reset=... y #verify=...
export async function handleLinks() {
  const m = /^#(reset|verify)=([0-9a-f]{64})$/.exec(location.hash);
  if (!m) return;
  history.replaceState(null, '', location.pathname + location.search); // que el link no quede en la barra
  const [, kind, token] = m;
  if (kind === 'reset') {
    resetToken = token;
    return openAuth('reset');
  }
  try {
    await api('/auth/verify', { body: { token } });
    if (state.user) updateUser({ verified: true });
    toast('¡Gracias! Tu email quedó confirmado.');
  } catch (err) {
    toast(err.message);
  }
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
  $('#dAuth').addEventListener('click', e => {
    const link = e.target.closest('[data-mode], #aForgot');
    if (!link) return;
    e.preventDefault();
    const email = $('#aMail').value;
    openAuth(link.id === 'aForgot' ? 'forgot' : link.dataset.mode, afterLogin);
    $('#aMail').value = email;
  });
  $('#bSign').addEventListener('click', () => openAuth('sign'));
  $('#bLogin').addEventListener('click', () => (state.user ? logout() : openAuth('login')));
  on('change', renderNav);
}
