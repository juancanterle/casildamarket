// Panel del dueño: controla el acceso, la navegación entre secciones y la carga de datos.
import { $, escapeHtml as esc } from '../../js/utils.js';
import { state, api, restoreSession, setSession } from '../../js/store.js';
import * as views from './views.js';

const icon = d =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;

// Cada sección: qué datos necesita y cómo se dibuja.
const SECTIONS = [
  {
    id: 'resumen',
    name: 'Resumen',
    needs: ['overview'],
    icon: icon(
      '<rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/>',
    ),
    sub: 'Cómo viene CasildaMarket de un vistazo.',
  },
  {
    id: 'denuncias',
    name: 'Denuncias',
    needs: ['reports'],
    count: d => (d.overview?.inbox ? d.overview.inbox.reports + d.overview.inbox.messages : 0),
    icon: icon('<path d="M5 21V4M5 4h11l-2 4 2 4H5"/>'),
    sub: 'Publicaciones denunciadas y mensajes del formulario de contacto.',
  },
  {
    id: 'usuarios',
    name: 'Usuarios',
    needs: ['users'],
    count: d => d.overview?.users.total,
    icon: icon(
      '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.8-3.8 3.4-6 6.5-6s5.7 2.2 6.5 6"/><circle cx="17.5" cy="9" r="2.5"/><path d="M17 14c2.4.3 4 2 4.5 5"/>',
    ),
    sub: 'Todas las cuentas registradas y lo que hizo cada una.',
  },
  {
    id: 'publicaciones',
    name: 'Publicaciones',
    needs: ['items'],
    count: d => d.overview?.items.active,
    icon: icon('<path d="M3 7l9-4 9 4v10l-9 4-9-4z"/><path d="M3 7l9 4 9-4M12 11v10"/>'),
    sub: 'Todos los artículos: publicados, vendidos y dados de baja.',
  },
  {
    id: 'operaciones',
    name: 'Operaciones',
    needs: ['orders'],
    count: d => d.overview?.orders.pending,
    icon: icon('<path d="M4 7h13l-3-3M20 17H7l3 3"/>'),
    sub: 'Cada compra, con vendedor, comprador y comisión.',
  },
  {
    id: 'informes',
    name: 'Informes',
    needs: ['overview'],
    icon: icon('<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>'),
    sub: 'Números por mes y por categoría, listos para descargar.',
  },
];
const ENDPOINTS = {
  overview: '/admin/overview',
  users: '/admin/users',
  items: '/admin/items',
  orders: '/admin/orders',
  reports: '/admin/reports',
};

let data = {};
let current = null;

const sectionFromHash = () => SECTIONS.find(s => '#' + s.id === location.hash) || SECTIONS[0];

function renderNav() {
  $('#nav').innerHTML = SECTIONS.map(s => {
    const n = s.count?.(data);
    return `<a href="#${s.id}"${s === current ? ' aria-current="page"' : ''}>${s.icon}<span>${s.name}</span>${n ? `<span class="count">${n.toLocaleString('es-AR')}</span>` : ''}</a>`;
  }).join('');
}

async function show(section = sectionFromHash()) {
  current = section;
  document.title = `${section.name} · Panel del dueño · CasildaMarket`;
  $('#title').textContent = section.name;
  $('#subtitle').textContent = section.sub;
  renderNav();
  const view = $('#view');
  const missing = [...new Set(['overview', ...section.needs])].filter(k => !data[k]);
  if (missing.length) {
    view.innerHTML = '<p class="note">Cargando…</p>';
    try {
      const loaded = await Promise.all(missing.map(k => api(ENDPOINTS[k])));
      missing.forEach((k, i) => (data[k] = loaded[i]));
    } catch (err) {
      view.innerHTML = `<div class="card"><p class="err">${esc(err.message)}</p><button type="button" class="btn ghost" id="retry">Reintentar</button></div>`;
      $('#retry').onclick = () => show(section);
      if (!state.user) gate();
      return;
    }
    $('#updated').textContent =
      'Actualizado ' + new Date().toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' });
    renderNav();
  }
  if (current !== section) return; // el usuario cambió de sección mientras cargaba
  views[section.id](view, data, reload);
}

function reload() {
  data = {};
  show(current);
}

/* ---------- acceso ---------- */

function gate() {
  $('#app').hidden = true;
  $('#gate').hidden = false;
  const body = $('#gateBody');
  if (state.user && !state.user.admin) {
    body.innerHTML = `<h1>Panel del dueño</h1>
      <p>Esta página es solo para el administrador de CasildaMarket. Ingresaste como <strong>${esc(state.user.email)}</strong>.</p>
      <a class="btn" href="/">Volver al sitio</a>
      <button type="button" class="btn ghost" id="switch">Ingresar con otra cuenta</button>`;
    $('#switch').onclick = () => {
      api('/auth/logout', { body: {} }).catch(() => {});
      setSession('', null);
      gate();
    };
    return;
  }
  body.innerHTML = `<h1>Panel del dueño</h1>
    <form id="login" novalidate>
      <label>Email<input id="lMail" type="email" autocomplete="email" required></label>
      <label>Contraseña<input id="lPass" type="password" autocomplete="current-password" required></label>
      <p class="err" id="lErr"></p>
      <button class="btn">Ingresar</button>
      <p class="note">Usá la misma cuenta con la que entrás al sitio.</p>
    </form>`;
  $('#login').onsubmit = async e => {
    e.preventDefault();
    const btn = e.target.querySelector('button');
    btn.disabled = true;
    $('#lErr').textContent = '';
    try {
      const r = await api('/auth/login', { body: { email: $('#lMail').value.trim(), password: $('#lPass').value } });
      setSession(r.token, r.user);
      start();
    } catch (err) {
      $('#lErr').textContent = err.message;
    } finally {
      btn.disabled = false;
    }
  };
  $('#lMail').focus();
}

function start() {
  if (!state.user?.admin) return gate();
  $('#gate').hidden = true;
  $('#app').hidden = false;
  $('#adminName').textContent = state.user.name;
  data = {};
  show();
}

window.addEventListener('hashchange', () => state.user?.admin && show());
$('#reload').addEventListener('click', reload);
$('#logout').addEventListener('click', () => {
  api('/auth/logout', { body: {} }).catch(() => {});
  setSession('', null);
  location.href = '/';
});

await restoreSession();
start();
