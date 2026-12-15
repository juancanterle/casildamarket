// Actividad pública (la cinta de la página).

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
