// Panel del dueño (/admin): resumen, usuarios, publicaciones, operaciones e informes.
// Todas las rutas exigen que la sesión sea de la cuenta ADMIN_EMAIL.
import { fail } from './http.js';
import { requireUser, isAdmin } from './auth.js';
import { now, ADMIN_RESET_HOURS } from './config.js';
import { createToken, resetLink } from './auth.js';
import { REASONS } from './reports.js';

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
  const [orders, users, items, daily, byCat, mUsers, mItems, mOrders, recentOrders, recentUsers, reports] = await env.DB.batch([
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
    q(
      `SELECT COUNT(*) AS total, COUNT(*) FILTER (WHERE created_at >= ?) AS last7,
              COUNT(*) FILTER (WHERE email_verified_at IS NOT NULL) AS verified
       FROM users WHERE deleted_at IS NULL`,
      since7,
    ),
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
    q(`SELECT ${AR_MONTH} AS month, COUNT(*) AS n FROM users WHERE deleted_at IS NULL GROUP BY month`),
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
    q('SELECT id, name, email, created_at FROM users WHERE deleted_at IS NULL ORDER BY created_at DESC LIMIT 6'),
    q(
      `SELECT COUNT(*) FILTER (WHERE kind = 'denuncia') AS reports, COUNT(*) FILTER (WHERE kind = 'consulta') AS messages
       FROM reports WHERE status = 'abierta'`,
    ),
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
    inbox: reports.results[0],
  };
}

export async function adminUsers(req, env) {
  await requireAdmin(req, env);
  return all(
    env,
    `SELECT u.id, u.name, u.email, u.phone, u.created_at, u.email_verified_at, u.terms_version,
       (SELECT COUNT(*) FROM items i WHERE i.seller_id = u.id AND i.status <> 'deleted') AS items,
       (SELECT COUNT(*) FROM orders o WHERE o.seller_id = u.id AND o.status <> 'cancelada') AS sales,
       (SELECT COALESCE(SUM(price), 0) FROM orders o WHERE o.seller_id = u.id AND o.status <> 'cancelada') AS sold,
       (SELECT COUNT(*) FROM orders o WHERE o.buyer_id = u.id AND o.status <> 'cancelada') AS purchases,
       (SELECT COALESCE(SUM(price), 0) FROM orders o WHERE o.buyer_id = u.id AND o.status <> 'cancelada') AS spent
     FROM users u WHERE u.deleted_at IS NULL ORDER BY u.created_at DESC LIMIT ?`,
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

// Denuncias y consultas, las abiertas primero.
export async function adminReports(req, env) {
  await requireAdmin(req, env);
  const rows = await all(
    env,
    `SELECT r.id, r.kind, r.item_id, r.name, r.email, r.reason, r.details, r.status, r.created_at,
            i.title AS item_title, i.status AS item_status, s.name AS seller, s.email AS seller_email,
            (SELECT COUNT(*) FROM reports x WHERE x.item_id = r.item_id AND x.kind = 'denuncia') AS item_reports
     FROM reports r LEFT JOIN items i ON i.id = r.item_id LEFT JOIN users s ON s.id = i.seller_id
     ORDER BY r.status = 'abierta' DESC, r.created_at DESC LIMIT ?`,
    LIMIT,
  );
  return rows.map(r => ({ ...r, reason_text: r.kind === 'denuncia' ? REASONS[r.reason] || r.reason : r.reason }));
}

// Cerrar una denuncia o consulta. Con "resolve" y una denuncia, también da de baja la publicación.
export async function adminSetReport(req, env, reportId, action) {
  await requireAdmin(req, env);
  const r = await env.DB.prepare("SELECT * FROM reports WHERE id = ? AND status = 'abierta'").bind(reportId).first();
  if (!r) fail('Ya estaba cerrada.', 409);
  const status = action === 'resolve' ? 'resuelta' : 'descartada';
  const stmts = [env.DB.prepare('UPDATE reports SET status = ? WHERE id = ?').bind(status, reportId)];
  if (action === 'resolve' && r.kind === 'denuncia') {
    stmts.push(env.DB.prepare("UPDATE items SET status = 'deleted' WHERE id = ? AND status = 'active'").bind(r.item_id));
    // Las otras denuncias de la misma publicación quedan resueltas también.
    stmts.push(
      env.DB.prepare(
        "UPDATE reports SET status = 'resuelta' WHERE item_id = ? AND kind = 'denuncia' AND status = 'abierta'",
      ).bind(r.item_id),
    );
  }
  await env.DB.batch(stmts);
  return { ok: true };
}

// Link para que un usuario elija contraseña nueva, para mandárselo por WhatsApp
// mientras el sitio no pueda mandar emails (o si el email no le llega).
export async function adminResetLink(req, env, userId) {
  await requireAdmin(req, env);
  const u = await env.DB.prepare('SELECT id FROM users WHERE id = ? AND deleted_at IS NULL').bind(userId).first();
  if (!u) fail('No existe ese usuario.', 404);
  const token = await createToken(env, u.id, 'reset', ADMIN_RESET_HOURS * 36e5);
  return { link: resetLink(env, token), hours: ADMIN_RESET_HOURS };
}
