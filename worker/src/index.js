// API de CasildaMarket: cuentas, publicaciones, compras y favoritos sobre Cloudflare D1.
const FEE = 0.05;
const CATS = ['tec', 'hog', 'mod', 'dep', 'veh', 'otr'];
const SESSION_DAYS = 30;
const MAX_BODY = 700_000;
const MAX_IMAGE = 500_000; // caracteres base64 (~370 KB)

class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
const fail = (message, status = 400) => { throw new HttpError(status, message); };

const enc = new TextEncoder();
const hex = buf => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
const fromHex = h => new Uint8Array(h.match(/../g).map(x => parseInt(x, 16)));
const sha256 = async s => hex(await crypto.subtle.digest('SHA-256', enc.encode(s)));
const now = () => Date.now();
const id = () => crypto.randomUUID();

async function hashPassword(password, saltHex) {
  const salt = saltHex ? fromHex(saltHex) : crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 100000 }, key, 256);
  return { hash: hex(bits), salt: hex(salt) };
}
function sameHex(a, b) {
  if (a.length !== b.length) return false;
  return crypto.subtle.timingSafeEqual(enc.encode(a), enc.encode(b));
}

// "Lucía Martínez" -> "Lucía M."
function publicName(name) {
  const p = String(name).trim().split(/\s+/);
  return p.length > 1 ? `${p[0]} ${p[p.length - 1][0].toUpperCase()}.` : p[0];
}

function str(v, field, min, max) {
  const s = typeof v === 'string' ? v.trim() : '';
  if (s.length < min) fail(`Completá ${field}.`);
  if (s.length > max) fail(`${field[0].toUpperCase() + field.slice(1)} es demasiado largo.`);
  return s;
}

async function readJson(req) {
  const len = Number(req.headers.get('content-length') || 0);
  if (len > MAX_BODY) fail('El envío es demasiado grande. Probá con una foto más chica.', 413);
  try { return await req.json(); } catch { fail('Datos inválidos.'); }
}

async function currentUser(req, env) {
  const h = req.headers.get('authorization') || '';
  const token = h.startsWith('Bearer ') ? h.slice(7) : '';
  if (!token) return null;
  return env.DB.prepare(
    `SELECT u.id, u.name, u.email, u.phone FROM sessions s JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = ? AND s.expires_at > ?`
  ).bind(await sha256(token), now()).first();
}
async function requireUser(req, env) {
  const u = await currentUser(req, env);
  if (!u) fail('Tenés que ingresar a tu cuenta.', 401);
  return u;
}
const isAdmin = (u, env) => !!(u && env.ADMIN_EMAIL && u.email === env.ADMIN_EMAIL.trim().toLowerCase());

async function limit(req, env, key) {
  if (!env.AUTH_LIMIT) return;
  const ip = req.headers.get('cf-connecting-ip') || 'x';
  const { success } = await env.AUTH_LIMIT.limit({ key: `${key}:${ip}` });
  if (!success) fail('Demasiados intentos. Esperá un minuto y probá de nuevo.', 429);
}

async function newSession(env, userId) {
  const token = hex(crypto.getRandomValues(new Uint8Array(32)));
  await env.DB.batch([
    env.DB.prepare('DELETE FROM sessions WHERE user_id = ? AND expires_at < ?').bind(userId, now()),
    env.DB.prepare('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)')
      .bind(await sha256(token), userId, now() + SESSION_DAYS * 864e5),
  ]);
  return token;
}
const me = (u, env) => ({ id: u.id, name: u.name, email: u.email, phone: u.phone, admin: isAdmin(u, env) });

/* ---------- rutas ---------- */

async function signup(req, env) {
  await limit(req, env, 'auth');
  const b = await readJson(req);
  const name = str(b.name, 'tu nombre', 2, 60);
  const email = str(b.email, 'el email', 3, 120).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail('Revisá el email.');
  const phone = str(b.phone, 'tu teléfono', 6, 30);
  if ((phone.match(/\d/g) || []).length < 6) fail('Revisá el teléfono.');
  const password = typeof b.password === 'string' ? b.password : '';
  if (password.length < 8) fail('La contraseña necesita al menos 8 caracteres.');
  if (password.length > 128) fail('La contraseña es demasiado larga.');
  if (await env.DB.prepare('SELECT 1 FROM users WHERE email = ?').bind(email).first()) fail('Ese email ya tiene cuenta. Ingresá.', 409);
  const { hash, salt } = await hashPassword(password);
  const u = { id: id(), name, email, phone };
  await env.DB.prepare('INSERT INTO users (id, name, email, phone, pass_hash, pass_salt, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .bind(u.id, name, email, phone, hash, salt, now()).run();
  return { token: await newSession(env, u.id), user: me(u, env) };
}

async function login(req, env) {
  await limit(req, env, 'auth');
  const b = await readJson(req);
  const email = String(b.email || '').trim().toLowerCase();
  const password = String(b.password || '');
  const u = await env.DB.prepare('SELECT * FROM users WHERE email = ?').bind(email).first();
  // Se calcula el hash aunque el usuario no exista, para no revelar qué emails tienen cuenta.
  const { hash } = await hashPassword(password, u ? u.pass_salt : '00'.repeat(16));
  if (!u || !sameHex(hash, u.pass_hash)) fail('Email o contraseña incorrectos.', 401);
  return { token: await newSession(env, u.id), user: me(u, env) };
}

async function logout(req, env) {
  const h = req.headers.get('authorization') || '';
  if (h.startsWith('Bearer ')) await env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(await sha256(h.slice(7))).run();
  return { ok: true };
}

async function listItems(env) {
  const { results } = await env.DB.prepare(
    `SELECT i.id, i.title, i.price, i.cat, i.loc, i.descr, i.image_id, i.status, i.created_at, i.seller_id, u.name AS seller
     FROM items i JOIN users u ON u.id = i.seller_id
     WHERE i.status IN ('active','sold') ORDER BY i.created_at DESC LIMIT 500`
  ).all();
  return results.map(r => ({
    id: r.id, title: r.title, price: r.price, cat: r.cat, loc: r.loc, desc: r.descr,
    img: r.image_id ? `/img/${r.image_id}` : '', sold: r.status === 'sold',
    seller: publicName(r.seller), sellerId: r.seller_id, ts: r.created_at,
  }));
}

async function createItem(req, env) {
  const u = await requireUser(req, env);
  const b = await readJson(req);
  const title = str(b.title, 'el título', 3, 60);
  const price = Math.round(Number(b.price));
  if (!Number.isFinite(price) || price < 1 || price > 10_000_000_000) fail('Poné un precio válido.');
  const cat = CATS.includes(b.cat) ? b.cat : 'otr';
  const loc = typeof b.loc === 'string' ? b.loc.trim().slice(0, 60) : '';
  const desc = typeof b.desc === 'string' ? b.desc.trim().slice(0, 300) : '';
  const stmts = [];
  let imageId = null;
  if (b.image) {
    const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(b.image);
    if (!m) fail('La foto no es válida.');
    if (m[2].length > MAX_IMAGE) fail('La foto es demasiado grande.');
    imageId = id();
    stmts.push(env.DB.prepare('INSERT INTO images (id, mime, data) VALUES (?, ?, ?)').bind(imageId, m[1], m[2]));
  }
  const itemId = id();
  stmts.push(env.DB.prepare('INSERT INTO items (id, seller_id, title, price, cat, loc, descr, image_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .bind(itemId, u.id, title, price, cat, loc, desc, imageId, now()));
  await env.DB.batch(stmts);
  return { id: itemId };
}

async function deleteItem(req, env, itemId) {
  const u = await requireUser(req, env);
  const r = await env.DB.prepare("UPDATE items SET status = 'deleted' WHERE id = ? AND seller_id = ? AND status = 'active'").bind(itemId, u.id).run();
  if (!r.meta.changes) fail('No se pudo quitar esa publicación.', 404);
  return { ok: true };
}

async function buy(req, env, itemId) {
  const u = await requireUser(req, env);
  const item = await env.DB.prepare("SELECT * FROM items WHERE id = ? AND status = 'active'").bind(itemId).first();
  if (!item) fail('Ese artículo ya no está disponible.', 409);
  if (item.seller_id === u.id) fail('No podés comprar tu propia publicación.');
  // El UPDATE condicional evita que dos personas compren lo mismo a la vez.
  const r = await env.DB.prepare("UPDATE items SET status = 'sold' WHERE id = ? AND status = 'active'").bind(itemId).run();
  if (!r.meta.changes) fail('Ese artículo ya no está disponible.', 409);
  const orderId = id();
  await env.DB.prepare('INSERT INTO orders (id, item_id, buyer_id, seller_id, price, fee, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
    .bind(orderId, itemId, u.id, item.seller_id, item.price, Math.round(item.price * FEE), 'pendiente', now()).run();
  const s = await env.DB.prepare('SELECT name, email, phone FROM users WHERE id = ?').bind(item.seller_id).first();
  return { id: orderId, seller: s };
}

async function myOrders(req, env) {
  const u = await requireUser(req, env);
  const q = side => env.DB.prepare(
    `SELECT o.id, o.price, o.fee, o.status, o.created_at, i.title, p.name, p.email, p.phone
     FROM orders o JOIN items i ON i.id = o.item_id JOIN users p ON p.id = o.${side === 'buyer' ? 'seller_id' : 'buyer_id'}
     WHERE o.${side}_id = ? ORDER BY o.created_at DESC LIMIT 200`
  ).bind(u.id).all();
  const [bought, sold, items] = await Promise.all([
    q('buyer'), q('seller'),
    env.DB.prepare("SELECT id, title, price, status FROM items WHERE seller_id = ? AND status <> 'deleted' ORDER BY created_at DESC").bind(u.id).all(),
  ]);
  return { bought: bought.results, sold: sold.results, items: items.results };
}

async function setOrder(req, env, orderId, action) {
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

async function favorites(req, env) {
  const u = await requireUser(req, env);
  const { results } = await env.DB.prepare('SELECT item_id FROM favorites WHERE user_id = ?').bind(u.id).all();
  return results.map(r => r.item_id);
}
async function toggleFavorite(req, env, itemId) {
  const u = await requireUser(req, env);
  const del = await env.DB.prepare('DELETE FROM favorites WHERE user_id = ? AND item_id = ?').bind(u.id, itemId).run();
  if (del.meta.changes) return { on: false };
  if (!await env.DB.prepare('SELECT 1 FROM items WHERE id = ?').bind(itemId).first()) fail('Ese artículo no existe.', 404);
  await env.DB.prepare('INSERT INTO favorites (user_id, item_id) VALUES (?, ?)').bind(u.id, itemId).run();
  return { on: true };
}

async function activity(env) {
  const { results } = await env.DB.prepare(
    `SELECT * FROM (
       SELECT 'pub' AS kind, title, loc, created_at AS ts FROM items WHERE status <> 'deleted'
       UNION ALL
       SELECT 'sold', i.title, i.loc, o.created_at FROM orders o JOIN items i ON i.id = o.item_id WHERE o.status <> 'cancelada'
     ) ORDER BY ts DESC LIMIT 10`
  ).all();
  return results;
}

async function stats(req, env) {
  const u = await requireUser(req, env);
  if (!isAdmin(u, env)) fail('Solo para el administrador.', 403);
  const [o, i, us] = await env.DB.batch([
    env.DB.prepare("SELECT COUNT(*) AS n, COALESCE(SUM(price),0) AS vol, COALESCE(SUM(fee),0) AS fee FROM orders WHERE status <> 'cancelada'"),
    env.DB.prepare("SELECT COUNT(*) AS n FROM items WHERE status = 'active'"),
    env.DB.prepare('SELECT COUNT(*) AS n FROM users'),
  ]);
  return { sales: o.results[0].n, volume: o.results[0].vol, fee: o.results[0].fee, items: i.results[0].n, users: us.results[0].n };
}

async function image(env, imageId) {
  const r = await env.DB.prepare('SELECT mime, data FROM images WHERE id = ?').bind(imageId).first();
  if (!r) return new Response('No encontrada', { status: 404 });
  const bin = Uint8Array.from(atob(r.data), c => c.charCodeAt(0));
  return new Response(bin, { headers: { 'content-type': r.mime, 'cache-control': 'public, max-age=31536000, immutable' } });
}

async function route(req, env) {
  const { pathname } = new URL(req.url);
  const p = pathname.split('/').filter(Boolean);
  const m = req.method;
  const is = (method, ...parts) => m === method && p.length === parts.length && parts.every((x, i) => x === '*' || x === p[i]);

  if (is('GET')) return { ok: true, name: 'CasildaMarket API' };
  if (is('POST', 'auth', 'signup')) return signup(req, env);
  if (is('POST', 'auth', 'login')) return login(req, env);
  if (is('POST', 'auth', 'logout')) return logout(req, env);
  if (is('GET', 'me')) { const u = await requireUser(req, env); return me(u, env); }
  if (is('GET', 'me', 'orders')) return myOrders(req, env);
  if (is('GET', 'items')) return listItems(env);
  if (is('POST', 'items')) return createItem(req, env);
  if (is('DELETE', 'items', '*')) return deleteItem(req, env, p[1]);
  if (is('POST', 'items', '*', 'buy')) return buy(req, env, p[1]);
  if (is('POST', 'orders', '*', 'received')) return setOrder(req, env, p[1], 'received');
  if (is('POST', 'orders', '*', 'cancel')) return setOrder(req, env, p[1], 'cancel');
  if (is('GET', 'favorites')) return favorites(req, env);
  if (is('POST', 'favorites', '*')) return toggleFavorite(req, env, p[1]);
  if (is('GET', 'activity')) return activity(env);
  if (is('GET', 'stats')) return stats(req, env);
  if (is('GET', 'img', '*')) return image(env, p[1]);
  fail('No encontrado.', 404);
}

function cors(req, env) {
  const origin = req.headers.get('origin') || '';
  const allowed = (env.ALLOWED_ORIGINS || '').split(',').map(s => s.trim());
  const h = { 'access-control-allow-methods': 'GET, POST, DELETE, OPTIONS', 'access-control-allow-headers': 'authorization, content-type', 'access-control-max-age': '86400', vary: 'origin' };
  if (allowed.includes(origin)) h['access-control-allow-origin'] = origin;
  return h;
}

export default {
  async fetch(req, env) {
    const h = cors(req, env);
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: h });
    try {
      const out = await route(req, env);
      if (out instanceof Response) { for (const [k, v] of Object.entries(h)) out.headers.set(k, v); return out; }
      return new Response(JSON.stringify(out), { headers: { ...h, 'content-type': 'application/json; charset=utf-8' } });
    } catch (e) {
      const status = e instanceof HttpError ? e.status : 500;
      if (status === 500) console.error(e);
      const error = status === 500 ? 'Hubo un problema en el servidor. Probá de nuevo.' : e.message;
      return new Response(JSON.stringify({ error }), { status, headers: { ...h, 'content-type': 'application/json; charset=utf-8' } });
    }
  },
};
