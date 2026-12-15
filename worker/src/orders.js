// Compras: reservar, confirmar entrega y cancelar.
import { FEE, now, newId } from './config.js';
import { fail } from './http.js';
import { requireUser } from './auth.js';

export async function buy(req, env, itemId) {
  const u = await requireUser(req, env);
  const item = await env.DB.prepare("SELECT * FROM items WHERE id = ? AND status = 'active'").bind(itemId).first();
  if (!item) fail('Ese artículo ya no está disponible.', 409);
  if (item.seller_id === u.id) fail('No podés comprar tu propia publicación.');
  // El UPDATE condicional evita que dos personas compren lo mismo a la vez.
  const r = await env.DB.prepare("UPDATE items SET status = 'sold' WHERE id = ? AND status = 'active'")
    .bind(itemId)
    .run();
  if (!r.meta.changes) fail('Ese artículo ya no está disponible.', 409);
  const orderId = newId();
  await env.DB.prepare(
    'INSERT INTO orders (id, item_id, buyer_id, seller_id, price, fee, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
  )
    .bind(orderId, itemId, u.id, item.seller_id, item.price, Math.round(item.price * FEE), 'pendiente', now())
    .run();
  const s = await env.DB.prepare('SELECT name, email, phone FROM users WHERE id = ?').bind(item.seller_id).first();
  return { id: orderId, seller: s };
}

export async function myOrders(req, env) {
  const u = await requireUser(req, env);
  const q = side =>
    env.DB.prepare(
      `SELECT o.id, o.price, o.fee, o.status, o.created_at, i.title, p.name, p.email, p.phone
     FROM orders o JOIN items i ON i.id = o.item_id JOIN users p ON p.id = o.${side === 'buyer' ? 'seller_id' : 'buyer_id'}
     WHERE o.${side}_id = ? ORDER BY o.created_at DESC LIMIT 200`,
    )
      .bind(u.id)
      .all();
  const [bought, sold, items] = await Promise.all([
    q('buyer'),
    q('seller'),
    env.DB.prepare(
      "SELECT id, title, price, status, created_at FROM items WHERE seller_id = ? AND status <> 'deleted' ORDER BY created_at DESC",
    )
      .bind(u.id)
      .all(),
  ]);
  return { bought: bought.results, sold: sold.results, items: items.results };
}

export async function setOrder(req, env, orderId, action) {
  const u = await requireUser(req, env);
  const o = await env.DB.prepare("SELECT * FROM orders WHERE id = ? AND status = 'pendiente'").bind(orderId).first();
  if (!o) fail('Esa compra ya no está pendiente.', 409);
  if (action === 'received') {
    if (o.buyer_id !== u.id) fail('Solo quien compró puede confirmar la entrega.', 403);
    await env.DB.prepare("UPDATE orders SET status = 'entregada' WHERE id = ?").bind(orderId).run();
  } else {
    if (o.buyer_id !== u.id && o.seller_id !== u.id) fail('No podés cancelar esta compra.', 403);
    await env.DB.batch([
      env.DB.prepare("UPDATE orders SET status = 'cancelada' WHERE id = ?").bind(orderId),
      env.DB.prepare("UPDATE items SET status = 'active' WHERE id = ? AND status = 'sold'").bind(o.item_id),
    ]);
  }
  return { ok: true };
}
