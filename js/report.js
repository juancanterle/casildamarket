// Denunciar una publicación y formulario de contacto.
import { $, escapeHtml as esc, toast } from './utils.js';
import { state, api } from './store.js';
import { openAuth } from './auth.js';

const REASONS = {
  estafa: 'Parece una estafa',
  prohibido: 'Es un artículo prohibido',
  enganoso: 'La descripción o la foto engañan',
  ofensivo: 'Tiene contenido ofensivo',
  otro: 'Otro motivo',
};

let reportId = null;

function showReport(item) {
  reportId = item.id;
  $('#rItem').textContent = `"${item.title}" · vende ${item.seller}`;
  $('#rErr').textContent = '';
  $('#fReport').reset();
  $('#dReport').showModal();
}

export function openReport(item) {
  state.user ? showReport(item) : openAuth('login', () => showReport(item));
}

async function sendReport(e) {
  e.preventDefault();
  const button = $('#rGo');
  const reason = new FormData(e.target).get('reason');
  if (button.disabled) return;
  if (!reason) return ($('#rErr').textContent = 'Elegí un motivo.');
  button.disabled = true;
  $('#rErr').textContent = '';
  try {
    await api(`/items/${encodeURIComponent(reportId)}/report`, {
      body: { reason, details: $('#rDetails').value.trim() },
    });
    $('#dReport').close();
    toast('Gracias por avisar. Vamos a revisar la publicación.');
  } catch (err) {
    $('#rErr').textContent = err.message;
  } finally {
    button.disabled = false;
  }
}

function openContact(topic) {
  $('#fContact').reset();
  $('#cErr').textContent = '';
  if (state.user) {
    $('#cName').value = state.user.name;
    $('#cMail').value = state.user.email;
  }
  if (topic) $('#cTopic').value = topic;
  $('#dContact').showModal();
}

async function sendContact(e) {
  e.preventDefault();
  const button = $('#cGo');
  if (button.disabled) return;
  button.disabled = true;
  $('#cErr').textContent = '';
  try {
    await api('/contact', { body: Object.fromEntries(new FormData(e.target)) });
    $('#dContact').close();
    toast('¡Mensaje enviado! Te respondemos por email.');
  } catch (err) {
    $('#cErr').textContent = err.message;
  } finally {
    button.disabled = false;
  }
}

export function initReport() {
  $('#rReasons').insertAdjacentHTML(
    'beforeend',
    Object.entries(REASONS)
      .map(([id, text]) => `<label><input type="radio" name="reason" value="${id}">${esc(text)}</label>`)
      .join(''),
  );
  $('#fReport').addEventListener('submit', sendReport);
  $('#fContact').addEventListener('submit', sendContact);
  $('#bContact').addEventListener('click', () => openContact());
  // Desde el texto de error de "olvidé mi contraseña", que menciona "Contacto".
  document.addEventListener('click', e => {
    const link = e.target.closest('[data-contact]');
    if (!link) return;
    e.preventDefault();
    link.closest('dialog')?.close();
    openContact(link.dataset.contact);
  });
}
