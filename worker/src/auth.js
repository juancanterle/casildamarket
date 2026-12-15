// Cuentas: contraseñas (PBKDF2), sesiones y límite de intentos.
import { SESSION_DAYS, now, newId } from './config.js';
import { fail, readJson } from './http.js';
import { str } from './validate.js';

const enc = new TextEncoder();

const hex = buf => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');

const fromHex = h => new Uint8Array(h.match(/../g).map(x => parseInt(x, 16)));

const sha256 = async s => hex(await crypto.subtle.digest('SHA-256', enc.encode(s)));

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

async function currentUser(req, env) {
  const h = req.headers.get('authorization') || '';
  const token = h.startsWith('Bearer ') ? h.slice(7) : '';
  if (!token) return null;
  return env.DB.prepare(
    `SELECT u.id, u.name, u.email, u.phone, u.created_at, s.token_hash FROM sessions s JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = ? AND s.expires_at > ?`,
  )
    .bind(await sha256(token), now())
    .first();
}

export async function requireUser(req, env) {
  const u = await currentUser(req, env);
  if (!u) fail('Tenés que ingresar a tu cuenta.', 401);
  return u;
}

export const isAdmin = (u, env) => !!(u && env.ADMIN_EMAIL && u.email === env.ADMIN_EMAIL.trim().toLowerCase());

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
    env.DB.prepare('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)').bind(
      await sha256(token),
      userId,
      now() + SESSION_DAYS * 864e5,
    ),
  ]);
  return token;
}

export const me = (u, env) => ({
  id: u.id,
  name: u.name,
  email: u.email,
  phone: u.phone,
  since: u.created_at,
  admin: isAdmin(u, env),
});

const checkPhone = v => {
  const phone = str(v, 'tu teléfono', 6, 30);
  if ((phone.match(/\d/g) || []).length < 6) fail('Revisá el teléfono.');
  return phone;
};

const checkPassword = v => {
  const password = typeof v === 'string' ? v : '';
  if (password.length < 8) fail('La contraseña necesita al menos 8 caracteres.');
  if (password.length > 128) fail('La contraseña es demasiado larga.');
  return password;
};

// Cambiar nombre y teléfono. El email no se cambia (identifica la cuenta).
export async function updateProfile(req, env) {
  const u = await requireUser(req, env);
  const b = await readJson(req);
  const name = str(b.name, 'tu nombre', 2, 60);
  const phone = checkPhone(b.phone);
  await env.DB.prepare('UPDATE users SET name = ?, phone = ? WHERE id = ?').bind(name, phone, u.id).run();
  return me({ ...u, name, phone }, env);
}

// Cambiar la contraseña: pide la actual y cierra las demás sesiones abiertas.
export async function changePassword(req, env) {
  await limit(req, env, 'auth');
  const u = await requireUser(req, env);
  const b = await readJson(req);
  const row = await env.DB.prepare('SELECT pass_hash, pass_salt FROM users WHERE id = ?').bind(u.id).first();
  const { hash: current } = await hashPassword(String(b.current || ''), row.pass_salt);
  if (!sameHex(current, row.pass_hash)) fail('La contraseña actual no es correcta.', 403);
  const { hash, salt } = await hashPassword(checkPassword(b.next));
  await env.DB.batch([
    env.DB.prepare('UPDATE users SET pass_hash = ?, pass_salt = ? WHERE id = ?').bind(hash, salt, u.id),
    env.DB.prepare('DELETE FROM sessions WHERE user_id = ? AND token_hash <> ?').bind(u.id, u.token_hash),
  ]);
  return { ok: true };
}

export async function signup(req, env) {
  await limit(req, env, 'auth');
  const b = await readJson(req);
  const name = str(b.name, 'tu nombre', 2, 60);
  const email = str(b.email, 'el email', 3, 120).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail('Revisá el email.');
  const phone = checkPhone(b.phone);
  const password = checkPassword(b.password);
  if (await env.DB.prepare('SELECT 1 FROM users WHERE email = ?').bind(email).first())
    fail('Ese email ya tiene cuenta. Ingresá.', 409);
  const { hash, salt } = await hashPassword(password);
  const u = { id: newId(), name, email, phone, created_at: now() };
  await env.DB.prepare(
    'INSERT INTO users (id, name, email, phone, pass_hash, pass_salt, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
  )
    .bind(u.id, name, email, phone, hash, salt, u.created_at)
    .run();
  return { token: await newSession(env, u.id), user: me(u, env) };
}

export async function login(req, env) {
  await limit(req, env, 'auth');
  const b = await readJson(req);
  const email = String(b.email || '')
    .trim()
    .toLowerCase();
  const password = String(b.password || '');
  const u = await env.DB.prepare('SELECT * FROM users WHERE email = ?').bind(email).first();
  // Se calcula el hash aunque el usuario no exista, para no revelar qué emails tienen cuenta.
  const { hash } = await hashPassword(password, u ? u.pass_salt : '00'.repeat(16));
  if (!u || !sameHex(hash, u.pass_hash)) fail('Email o contraseña incorrectos.', 401);
  return { token: await newSession(env, u.id), user: me(u, env) };
}

export async function logout(req, env) {
  const h = req.headers.get('authorization') || '';
  if (h.startsWith('Bearer '))
    await env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?')
      .bind(await sha256(h.slice(7)))
      .run();
  return { ok: true };
}
