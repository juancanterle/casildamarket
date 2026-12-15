// Funciones chicas que usa toda la página.

export const $ = (selector, root = document) => root.querySelector(selector);
export const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

export const money = n => '$' + Math.round(n).toLocaleString('es-AR');

// "250.000" -> 250000
export const toNumber = s => Number(String(s).replace(/[^\d]/g, '')) || 0;

export const escapeHtml = s =>
  String(s ?? '').replace(
    /[&<>"']/g,
    c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );

export const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

// Pone puntos de miles mientras se escribe un precio y devuelve el número.
export function formatPriceInput(input) {
  const n = toNumber(input.value);
  input.value = n ? n.toLocaleString('es-AR') : '';
  return n;
}

// Anima un número desde su valor anterior hasta "to".
export function tween(el, to, format) {
  const from = el._value ?? 0;
  el._value = to;
  if (reduceMotion || from === to) {
    el.textContent = format(to);
    return;
  }
  const start = performance.now();
  const duration = 650;
  cancelAnimationFrame(el._frame);
  const step = t => {
    const k = Math.min(1, (t - start) / duration);
    const eased = 1 - (1 - k) ** 3;
    el.textContent = format(from + (to - from) * eased);
    if (k < 1) el._frame = requestAnimationFrame(step);
  };
  el._frame = requestAnimationFrame(step);
}

let toastTimer;
export function toast(message) {
  const el = $('#toast');
  el.textContent = message;
  el.classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('on'), 3200);
}

// Reinicia una animación CSS de un elemento.
export function replayAnimation(el, className) {
  el.classList.remove(className);
  void el.offsetWidth;
  el.classList.add(className);
}
