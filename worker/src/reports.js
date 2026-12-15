// Denuncias de publicaciones y consultas del formulario de "Contacto".
import { now, newId } from './config.js';
import { fail, readJson } from './http.js';
import { requireUser, limit } from './auth.js';
import { str } from './validate.js';

export const REASONS = {
  estafa: 'Parece una estafa',
  prohibido: 'Es un artículo prohibido',
  enganoso: 'La descripción o la foto engañan',
  ofensivo: 'Tiene contenido ofensivo',
  otro: 'Otro motivo',
};

export async function reportItem(req, env, itemId) {
  await limit(req, env, 'report');
  const u = await requireUser(req, env);
  const b = await readJson(req);
  if (!REASONS[b.reason]) fail('Elegí un motivo.');
  const details = typeof b.details === 'string' ? b.details.trim().slice(0, 500) : '';
  const item = await env.DB.prepare("SELECT seller_id FROM items WHERE id = ? AND status <> 'deleted'")
    .bind(itemId)
    .first();
  if (!item) fail('Esa publicación ya no está.', 404);
  if (item.seller_id === u.id) fail('No podés denunciar tu propia publicación.');
  const r = await env.DB.prepare(
    `INSERT INTO reports (id, kind, item_id, user_id, name, email, reason, details, created_at)
     VALUES (?, 'denuncia', ?, ?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING`,
  )
    .bind(newId(), itemId, u.id, u.name, u.email, b.reason, details, now())
    .run();
  if (!r.meta.changes) fail('Ya denunciaste esta publicación. La vamos a revisar.', 409);
  return { ok: true };
}

// Formulario de contacto: se puede usar sin cuenta (por ejemplo, si alguien no puede entrar).
export async function contact(req, env) {
  await limit(req, env, 'report');
  const b = await readJson(req);
  const name = str(b.name, 'tu nombre', 2, 60);
  const email = str(b.email, 'tu email', 3, 120).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail('Revisá el email.');
  const message = str(b.message, 'tu mensaje', 5, 2000);
  const topic = str(b.topic || 'consulta', 'el tema', 1, 40);
  await env.DB.prepare(
    `INSERT INTO reports (id, kind, name, email, reason, details, created_at) VALUES (?, 'consulta', ?, ?, ?, ?, ?)`,
  )
    .bind(newId(), name, email, topic, message, now())
    .run();
  return { ok: true };
}
