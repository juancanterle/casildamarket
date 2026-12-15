// Validación de datos que llegan del usuario.
import { fail } from './http.js';

export function publicName(name) {
  const p = String(name).trim().split(/\s+/);
  return p.length > 1 ? `${p[0]} ${p[p.length - 1][0].toUpperCase()}.` : p[0];
}

export function str(v, field, min, max) {
  const s = typeof v === 'string' ? v.trim() : '';
  if (s.length < min) fail(`Completá ${field}.`);
  if (s.length > max) fail(`${field[0].toUpperCase() + field.slice(1)} es demasiado largo.`);
  return s;
}
