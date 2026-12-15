// Aviso de Términos y condiciones al entrar al sitio.
// Se acepta una vez por navegador y, si hay sesión, también queda registrado en la cuenta.
import { $ } from './utils.js';
import { TERMS_VERSION } from './config.js';
import { state, api, on, updateUser } from './store.js';

const KEY = 'cm-terms';

const acceptedHere = () => {
  try {
    return localStorage.getItem(KEY) === TERMS_VERSION;
  } catch {
    return false;
  }
};

// Si la cuenta todavía no tiene registrada la versión vigente, la registra.
async function syncAccount() {
  const u = state.user;
  if (!u || u.terms === TERMS_VERSION || !acceptedHere() || syncAccount.busy) return;
  syncAccount.busy = true;
  try {
    updateUser(await api('/me/terms', { body: { version: TERMS_VERSION } }));
  } catch {
  } finally {
    syncAccount.busy = false;
  }
}

function accept(e) {
  e.preventDefault();
  try {
    localStorage.setItem(KEY, TERMS_VERSION);
  } catch {}
  $('#dTerms').close();
  syncAccount();
}

// Devuelve una promesa que se cumple cuando los términos están aceptados.
export function initTerms() {
  const dialog = $('#dTerms');
  // No se puede cerrar con Escape: hay que aceptar.
  dialog.addEventListener('cancel', e => e.preventDefault());
  $('#fTerms').addEventListener('submit', accept);
  on('change', syncAccount);
  // Las páginas de términos y privacidad se pueden leer sin aceptar.
  if (acceptedHere()) return Promise.resolve();
  dialog.showModal();
  return new Promise(resolve => dialog.addEventListener('close', resolve, { once: true }));
}
