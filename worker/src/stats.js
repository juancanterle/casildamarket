// Actividad pública y estadísticas del dueño.
import { fail } from './http.js';
import { requireUser, isAdmin } from './auth.js';

export async function activity(env) {
  const { results } = await env.DB.prepare(
    `SELECT * FROM (
       SELECT 'pub' AS kind, title, loc, created_at AS ts FROM items WHERE status <> 'deleted'
       UNION ALL
       SELECT 'sold', i.title, i.loc, o.created_at FROM orders o JOIN items i ON i.id = o.item_id WHERE o.status <> 'cancelada'
     ) ORDER BY ts DESC LIMIT 10`,
  ).all();
  return results;
}

export async function stats(req, env) {
  const u = await requireUser(req, env);
  if (!isAdmin(u, env)) fail('Solo para el administrador.', 403);
  const [o, i, us] = await env.DB.batch([
    env.DB.prepare(
      "SELECT COUNT(*) AS n, COALESCE(SUM(price),0) AS vol, COALESCE(SUM(fee),0) AS fee FROM orders WHERE status <> 'cancelada'",
    ),
    env.DB.prepare("SELECT COUNT(*) AS n FROM items WHERE status = 'active'"),
    env.DB.prepare('SELECT COUNT(*) AS n FROM users'),
  ]);
  return {
    sales: o.results[0].n,
    volume: o.results[0].vol,
    fee: o.results[0].fee,
    items: i.results[0].n,
    users: us.results[0].n,
  };
}
