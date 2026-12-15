// Favoritos de cada usuario.
import { fail } from './http.js';
import { requireUser } from './auth.js';

export async function favorites(req, env) {
  const u = await requireUser(req, env);
  const { results } = await env.DB.prepare('SELECT item_id FROM favorites WHERE user_id = ?').bind(u.id).all();
  return results.map(r => r.item_id);
}

export async function toggleFavorite(req, env, itemId) {
  const u = await requireUser(req, env);
  const del = await env.DB.prepare('DELETE FROM favorites WHERE user_id = ? AND item_id = ?').bind(u.id, itemId).run();
  if (del.meta.changes) return { on: false };
  if (!(await env.DB.prepare('SELECT 1 FROM items WHERE id = ?').bind(itemId).first()))
    fail('Ese artículo no existe.', 404);
  await env.DB.prepare('INSERT INTO favorites (user_id, item_id) VALUES (?, ?)').bind(u.id, itemId).run();
  return { on: true };
}
