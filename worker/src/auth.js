// Cuentas: contraseñas (PBKDF2), sesiones, links por email, términos y baja de la cuenta.
import { SESSION_DAYS, TERMS_VERSION, RESET_MINUTES, VERIFY_DAYS, now, newId } from './config.js';
import { fail, readJson } from './http.js';
import { str } from './validate.js';
import { mailReady, sendMail, siteUrl } from './mail.js';

const enc = new TextEncoder();
const MINUTE = 6e4;
const DAY = 864e5;

const hex = buf => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');

const fromHex = h => new Uint8Array(h.match(/../g).map(x => parseInt(x, 16)));

const sha256 = async s => hex(await crypto.subtle.digest('SHA-256', enc.encode(s)));

const randomToken = () => hex(crypto.getRandomValues(new Uint8Array(32)));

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
    `SELECT u.id, u.name, u.email, u.phone, u.created_at, u.email_verified_at, u.terms_version, s.token_hash
     FROM sessions s JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = ? AND s.expires_at > ? AND u.deleted_at IS NULL`,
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

export async function limit(req, env, key) {
  if (!env.AUTH_LIMIT) return;
  const ip = req.headers.get('cf-connecting-ip') || 'x';
  const { success } = await env.AUTH_LIMIT.limit({ key: `${key}:${ip}` });
  if (!success) fail('Demasiados intentos. Esperá un minuto y probá de nuevo.', 429);
}

async function newSession(env, userId) {
  const token = randomToken();
  await env.DB.batch([
    env.DB.prepare('DELETE FROM sessions WHERE user_id = ? AND expires_at < ?').bind(userId, now()),
    env.DB.prepare('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)').bind(
      await sha256(token),
      userId,
      now() + SESSION_DAYS * DAY,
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
  verified: !!u.email_verified_at,
  terms: u.terms_version || null,
  mail: mailReady(env), // si el sitio ya puede mandar emails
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

const checkTerms = v => {
  if (v !== TERMS_VERSION)
    fail('Para seguir tenés que aceptar los Términos y condiciones y la Política de privacidad. Recargá la página.');
};

/* ---------- links de un solo uso (recuperar contraseña y verificar email) ---------- */

// Crea un link nuevo y borra los anteriores del mismo tipo que no se usaron.
export async function createToken(env, userId, kind, ms) {
  const token = randomToken();
  await env.DB.batch([
    env.DB.prepare('DELETE FROM tokens WHERE user_id = ? AND kind = ? AND used_at IS NULL').bind(userId, kind),
    env.DB.prepare('INSERT INTO tokens (token_hash, user_id, kind, expires_at) VALUES (?, ?, ?, ?)').bind(
      await sha256(token),
      userId,
      kind,
      now() + ms,
    ),
  ]);
  return token;
}

// Marca el link como usado y devuelve el id del usuario. El UPDATE condicional evita usarlo dos veces.
async function useToken(env, token, kind) {
  const bad =
    kind === 'reset'
      ? 'El link para cambiar la contraseña no es válido o ya venció. Pedí uno nuevo.'
      : 'El link para verificar el email no es válido o ya venció. Pedí uno nuevo desde Mi cuenta.';
  if (typeof token !== 'string' || !/^[0-9a-f]{64}$/.test(token)) fail(bad);
  const row = await env.DB.prepare(
    `UPDATE tokens SET used_at = ? WHERE token_hash = ? AND kind = ? AND used_at IS NULL AND expires_at > ?
     RETURNING user_id`,
  )
    .bind(now(), await sha256(token), kind, now())
    .first();
  if (!row) fail(bad);
  return row.user_id;
}

export const resetLink = (env, token) => `${siteUrl(env)}/#reset=${token}`;

async function sendVerification(env, u) {
  if (!mailReady(env)) return false;
  const token = await createToken(env, u.id, 'verify', VERIFY_DAYS * DAY);
  return sendMail(env, u.email, 'Confirmá tu email en CasildaMarket', {
    name: u.name,
    paragraphs: ['Gracias por crear tu cuenta. Tocá el botón para confirmar que este email es tuyo.'],
    button: 'Confirmar mi email',
    link: `${siteUrl(env)}/#verify=${token}`,
    footer: `El link vence en ${VERIFY_DAYS} días. Si no creaste una cuenta en CasildaMarket, ignorá este mensaje.`,
  });
}

/* ---------- cuenta ---------- */

export async function signup(req, env) {
  await limit(req, env, 'auth');
  const b = await readJson(req);
  const name = str(b.name, 'tu nombre', 2, 60);
  const email = str(b.email, 'el email', 3, 120).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail('Revisá el email.');
  const phone = checkPhone(b.phone);
  const password = checkPassword(b.password);
  checkTerms(b.terms);
  if (await env.DB.prepare('SELECT 1 FROM users WHERE email = ?').bind(email).first())
    fail('Ese email ya tiene cuenta. Ingresá.', 409);
  const { hash, salt } = await hashPassword(password);
  const u = { id: newId(), name, email, phone, created_at: now(), terms_version: TERMS_VERSION };
  await env.DB.prepare(
    `INSERT INTO users (id, name, email, phone, pass_hash, pass_salt, created_at, terms_version, terms_accepted_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  )
    .bind(u.id, name, email, phone, hash, salt, u.created_at, TERMS_VERSION, u.created_at)
    .run();
  await sendVerification(env, u);
  return { token: await newSession(env, u.id), user: me(u, env) };
}

export async function login(req, env) {
  await limit(req, env, 'auth');
  const b = await readJson(req);
  const email = String(b.email || '')
    .trim()
    .toLowerCase();
  const password = String(b.password || '');
  const u = await env.DB.prepare('SELECT * FROM users WHERE email = ? AND deleted_at IS NULL').bind(email).first();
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

// "Olvidé mi contraseña": manda un link por email. Responde lo mismo exista o no la cuenta.
export async function forgotPassword(req, env) {
  await limit(req, env, 'auth');
  if (!mailReady(env))
    fail(
      'Todavía no podemos mandar emails. Escribinos y te ayudamos a recuperar tu cuenta.',
      503,
    );
  const b = await readJson(req);
  const email = String(b.email || '')
    .trim()
    .toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail('Revisá el email.');
  const u = await env.DB.prepare('SELECT id, name, email FROM users WHERE email = ? AND deleted_at IS NULL')
    .bind(email)
    .first();
  if (u) {
    const token = await createToken(env, u.id, 'reset', RESET_MINUTES * MINUTE);
    await sendMail(env, u.email, 'Cambiá tu contraseña de CasildaMarket', {
      name: u.name,
      paragraphs: ['Pediste cambiar la contraseña de tu cuenta. Tocá el botón para elegir una nueva.'],
      button: 'Elegir contraseña nueva',
      link: resetLink(env, token),
      footer: `El link vence en ${RESET_MINUTES} minutos y sirve una sola vez. Si no lo pediste vos, ignorá este mensaje: tu contraseña no cambia.`,
    });
  }
  return { ok: true };
}

// Elegir contraseña nueva con el link. Cierra todas las sesiones y abre una nueva.
export async function resetPassword(req, env) {
  await limit(req, env, 'auth');
  const b = await readJson(req);
  const password = checkPassword(b.password);
  const userId = await useToken(env, b.token, 'reset');
  const { hash, salt } = await hashPassword(password);
  await env.DB.batch([
    env.DB.prepare('UPDATE users SET pass_hash = ?, pass_salt = ? WHERE id = ?').bind(hash, salt, userId),
    env.DB.prepare('DELETE FROM sessions WHERE user_id = ?').bind(userId),
  ]);
  const u = await env.DB.prepare('SELECT * FROM users WHERE id = ? AND deleted_at IS NULL').bind(userId).first();
  if (!u) fail('Esa cuenta ya no existe.', 404);
  return { token: await newSession(env, u.id), user: me(u, env) };
}

export async function verifyEmail(req, env) {
  const b = await readJson(req);
  const userId = await useToken(env, b.token, 'verify');
  await env.DB.prepare('UPDATE users SET email_verified_at = COALESCE(email_verified_at, ?) WHERE id = ?')
    .bind(now(), userId)
    .run();
  return { ok: true };
}

// Volver a mandar el email de verificación desde "Mi cuenta".
export async function resendVerification(req, env) {
  await limit(req, env, 'mail');
  const u = await requireUser(req, env);
  if (u.email_verified_at) return { ok: true, already: true };
  if (!mailReady(env)) fail('Todavía no podemos mandar emails. Probá más adelante.', 503);
  if (!(await sendVerification(env, u))) fail('No pudimos mandar el email. Probá en un rato.', 502);
  return { ok: true };
}

export async function acceptTerms(req, env) {
  const u = await requireUser(req, env);
  const b = await readJson(req);
  checkTerms(b.version);
  await env.DB.prepare('UPDATE users SET terms_version = ?, terms_accepted_at = ? WHERE id = ?')
    .bind(TERMS_VERSION, now(), u.id)
    .run();
  return me({ ...u, terms_version: TERMS_VERSION }, env);
}

// Cambiar nombre y teléfono. El email no se cambia (identifica la cuenta).
export async function updateProfile(req, env) {
  const u = await requireUser(req, env);
  const b = await readJson(req);
  const name = str(b.name, 'tu nombre', 2, 60);
  const phone = checkPhone(b.phone);
  await env.DB.prepare('UPDATE users SET name = ?, phone = ? WHERE id = ?').bind(name, phone, u.id).run();
  return me({ ...u, name, phone }, env);
}

async function checkCurrentPassword(env, userId, password) {
  const row = await env.DB.prepare('SELECT pass_hash, pass_salt FROM users WHERE id = ?').bind(userId).first();
  const { hash } = await hashPassword(String(password || ''), row.pass_salt);
  if (!sameHex(hash, row.pass_hash)) fail('La contraseña actual no es correcta.', 403);
}

// Cambiar la contraseña: pide la actual y cierra las demás sesiones abiertas.
export async function changePassword(req, env) {
  await limit(req, env, 'auth');
  const u = await requireUser(req, env);
  const b = await readJson(req);
  await checkCurrentPassword(env, u.id, b.current);
  const { hash, salt } = await hashPassword(checkPassword(b.next));
  await env.DB.batch([
    env.DB.prepare('UPDATE users SET pass_hash = ?, pass_salt = ? WHERE id = ?').bind(hash, salt, u.id),
    env.DB.prepare('DELETE FROM sessions WHERE user_id = ? AND token_hash <> ?').bind(u.id, u.token_hash),
  ]);
  return { ok: true };
}

// Eliminar la cuenta (derecho de supresión, Ley 25.326). Borra los datos personales y las
// publicaciones activas. Las operaciones ya hechas quedan registradas, sin nombre ni contacto.
export async function deleteAccount(req, env) {
  await limit(req, env, 'auth');
  const u = await requireUser(req, env);
  const b = await readJson(req);
  await checkCurrentPassword(env, u.id, b.password);
  const pending = await env.DB.prepare(
    "SELECT 1 FROM orders WHERE (buyer_id = ? OR seller_id = ?) AND status = 'pendiente' LIMIT 1",
  )
    .bind(u.id, u.id)
    .first();
  if (pending)
    fail('Tenés compras o ventas pendientes. Confirmalas o cancelalas antes de eliminar la cuenta.', 409);
  const { hash, salt } = await hashPassword(randomToken()); // nadie puede volver a entrar
  await env.DB.batch([
    env.DB.prepare(
      `UPDATE users SET name = 'Cuenta eliminada', email = ?, phone = '', pass_hash = ?, pass_salt = ?, deleted_at = ?
       WHERE id = ?`,
    ).bind(`eliminada-${u.id}@casildamarket.invalid`, hash, salt, now(), u.id),
    env.DB.prepare("UPDATE items SET status = 'deleted' WHERE seller_id = ? AND status = 'active'").bind(u.id),
    env.DB.prepare('DELETE FROM favorites WHERE user_id = ?').bind(u.id),
    env.DB.prepare('DELETE FROM tokens WHERE user_id = ?').bind(u.id),
    env.DB.prepare('DELETE FROM sessions WHERE user_id = ?').bind(u.id),
  ]);
  return { ok: true };
}
