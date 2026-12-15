// Panel del dueño (/admin): resumen, usuarios, publicaciones, operaciones e informes.
// Todas las rutas exigen que la sesión sea de la cuenta ADMIN_EMAIL.
import { fail } from './http.js';
import { requireUser, isAdmin } from './auth.js';
import { now } from './config.js';

const LIMIT = 5000;
const DAY = 864e5;
// Fechas agrupadas en hora argentina (UTC-3, sin horario de verano).
const AR_DAY = "date(created_at / 1000, 'unixepoch', '-3 hours')";
const AR_MONTH = "strftime('%Y-%m', created_at / 1000, 'unixepoch', '-3 hours')";

async function requireAdmin(req, env) {
  const u = await requireUser(req, env);
  if (!isAdmin(u, env)) fail('Solo para el administrador.', 403);
  return u;
}

const all = async (env, sql, ...args) =>
  (
    await env.DB.prepare(sql)
      .bind(...args)
      .all()
  ).results;

export async function adminOverview(req, env) {
  await requireAdmin(req, env);
  const since30 = now() - 30 * DAY;
  const since7 = now() - 7 * DAY;
  const q = (sql, ...a) => env.DB.prepare(sql).bind(...a);
  const [orders, users, items, daily, byCat, mUsers, mItems, mOrders, recentOrders, recentUsers] = await env.DB.batch([
    q(
      `SELECT
         COUNT(*) FILTER (WHERE status <> 'cancelada') AS sales,
         COALESCE(SUM(price) FILTER (WHERE status <> 'cancelada'), 0) AS volume,
         COALESCE(SUM(fee) FILTER (WHERE status <> 'cancelada'), 0) AS fee,
         COUNT(*) FILTER (WHERE status = 'pendiente') AS pending,
         COUNT(*) FILTER (WHERE status = 'entregada') AS delivered,
         COUNT(*) FILTER (WHERE status = 'cancelada') AS cancelled,
         COUNT(*) FILTER (WHERE status <> 'cancelada' AND created_at >= ?) AS sales30,
         COALESCE(SUM(fee) FILTER (WHERE status <> 'cancelada' AND created_at >= ?), 0) AS fee30
       FROM orders`,
      since30,
      since30,
    ),
    q('SELECT COUNT(*) AS total, COUNT(*) FILTER (WHERE created_at >= ?) AS last7 FROM users', since7),
    q(
      `SELECT COUNT(*) FILTER (WHERE status = 'active') AS active,
              COUNT(*) FILTER (WHERE status = 'sold') AS sold,
              COUNT(*) FILTER (WHERE status = 'deleted') AS deleted,
              COUNT(*) FILTER (WHERE created_at >= ?) AS last7
       FROM items`,
      since7,
    ),
    q(
      `SELECT ${AR_DAY} AS day, COUNT(*) AS sales, SUM(price) AS volume, SUM(fee) AS fee
       FROM orders WHERE status <> 'cancelada' AND created_at >= ? GROUP BY day ORDER BY day`,
      since30,
    ),
    q(`SELECT i.cat, COUNT(*) AS sales, SUM(o.price) AS volume
       FROM orders o JOIN items i ON i.id = o.item_id WHERE o.status <> 'cancelada' GROUP BY i.cat ORDER BY volume DESC`),
    q(`SELECT ${AR_MONTH} AS month, COUNT(*) AS n FROM users GROUP BY month`),
    q(`SELECT ${AR_MONTH} AS month, COUNT(*) AS n FROM items GROUP BY month`),
    q(`SELECT ${AR_MONTH} AS month,
              COUNT(*) FILTER (WHERE status <> 'cancelada') AS sales,
              COALESCE(SUM(price) FILTER (WHERE status <> 'cancelada'), 0) AS volume,
              COALESCE(SUM(fee) FILTER (WHERE status <> 'cancelada'), 0) AS fee,
              COUNT(*) FILTER (WHERE status = 'cancelada') AS cancelled
       FROM orders GROUP BY month`),
    q(`SELECT o.id, o.price, o.fee, o.status, o.created_at, i.title, b.name AS buyer, s.name AS seller
       FROM orders o JOIN items i ON i.id = o.item_id JOIN users b ON b.id = o.buyer_id JOIN users s ON s.id = o.seller_id
       ORDER BY o.created_at DESC LIMIT 6`),
    q('SELECT id, name, email, created_at FROM users ORDER BY created_at DESC LIMIT 6'),
  ]);

  // Une las tres series mensuales en una fila por mes.
  const months = {};
  const row = m => (months[m] ??= { month: m, users: 0, items: 0, sales: 0, volume: 0, fee: 0, cancelled: 0 });
  mUsers.results.forEach(r => (row(r.month).users = r.n));
  mItems.results.forEach(r => (row(r.month).items = r.n));
  mOrders.results.forEach(r => Object.assign(row(r.month), r));

  return {
    orders: orders.results[0],
    users: users.results[0],
    items: items.results[0],
    daily: daily.results,
    byCategory: byCat.results,
    monthly: Object.values(months).sort((a, b) => b.month.localeCompare(a.month)),
    recentOrders: recentOrders.results,
    recentUsers: recentUsers.results,
  };
}

export async function adminUsers(req, env) {
  await requireAdmin(req, env);
  return all(
    env,
    `SELECT u.id, u.name, u.email, u.phone, u.created_at,
       (SELECT COUNT(*) FROM items i WHERE i.seller_id = u.id AND i.status <> 'deleted') AS items,
       (SELECT COUNT(*) FROM orders o WHERE o.seller_id = u.id AND o.status <> 'cancelada') AS sales,
       (SELECT COALESCE(SUM(price), 0) FROM orders o WHERE o.seller_id = u.id AND o.status <> 'cancelada') AS sold,
       (SELECT COUNT(*) FROM orders o WHERE o.buyer_id = u.id AND o.status <> 'cancelada') AS purchases,
       (SELECT COALESCE(SUM(price), 0) FROM orders o WHERE o.buyer_id = u.id AND o.status <> 'cancelada') AS spent
     FROM users u ORDER BY u.created_at DESC LIMIT ?`,
    LIMIT,
  );
}

export async function adminItems(req, env) {
  await requireAdmin(req, env);
  return all(
    env,
    `SELECT i.id, i.title, i.price, i.cat, i.loc, i.descr, i.image_id, i.status, i.created_at,
            u.name AS seller, u.email AS seller_email
     FROM items i JOIN users u ON u.id = i.seller_id ORDER BY i.created_at DESC LIMIT ?`,
    LIMIT,
  );
}

export async function adminOrders(req, env) {
  await requireAdmin(req, env);
  return all(
    env,
    `SELECT o.id, o.price, o.fee, o.status, o.created_at, i.title, i.cat,
            s.name AS seller, s.email AS seller_email, b.name AS buyer, b.email AS buyer_email
     FROM orders o JOIN items i ON i.id = o.item_id JOIN users s ON s.id = o.seller_id JOIN users b ON b.id = o.buyer_id
     ORDER BY o.created_at DESC LIMIT ?`,
    LIMIT,
  );
}

// Dar de baja una publicación (moderación). Solo si sigue publicada.
export async function adminRemoveItem(req, env, itemId) {
  await requireAdmin(req, env);
  const r = await env.DB.prepare("UPDATE items SET status = 'deleted' WHERE id = ? AND status = 'active'")
    .bind(itemId)
    .run();
  if (!r.meta.changes) fail('Esa publicación ya no está activa.', 409);
  return { ok: true };
}
