// API de CasildaMarket: cuentas, publicaciones, compras y favoritos sobre Cloudflare D1.
import { HttpError, fail, cors, jsonResponse } from './http.js';
import {
  signup,
  login,
  logout,
  me,
  requireUser,
  updateProfile,
  changePassword,
  forgotPassword,
  resetPassword,
  verifyEmail,
  resendVerification,
  acceptTerms,
  deleteAccount,
} from './auth.js';
import { reportItem, contact } from './reports.js';
import { listItems, createItem, deleteItem, image } from './items.js';
import { buy, myOrders, setOrder } from './orders.js';
import { favorites, toggleFavorite } from './favorites.js';
import { activity } from './stats.js';
import {
  adminOverview,
  adminUsers,
  adminItems,
  adminOrders,
  adminRemoveItem,
  adminReports,
  adminSetReport,
  adminResetLink,
} from './admin.js';

async function route(req, env) {
  const { pathname } = new URL(req.url);
  const p = pathname.split('/').filter(Boolean);
  const m = req.method;
  const is = (method, ...parts) =>
    m === method && p.length === parts.length && parts.every((x, i) => x === '*' || x === p[i]);

  if (is('GET')) return { ok: true, name: 'CasildaMarket API' };
  if (is('POST', 'auth', 'signup')) return signup(req, env);
  if (is('POST', 'auth', 'login')) return login(req, env);
  if (is('POST', 'auth', 'logout')) return logout(req, env);
  if (is('POST', 'auth', 'forgot')) return forgotPassword(req, env);
  if (is('POST', 'auth', 'reset')) return resetPassword(req, env);
  if (is('POST', 'auth', 'verify')) return verifyEmail(req, env);
  if (is('GET', 'me')) return me(await requireUser(req, env), env);
  if (is('GET', 'me', 'orders')) return myOrders(req, env);
  if (is('POST', 'me')) return updateProfile(req, env);
  if (is('POST', 'me', 'password')) return changePassword(req, env);
  if (is('POST', 'me', 'verify')) return resendVerification(req, env);
  if (is('POST', 'me', 'terms')) return acceptTerms(req, env);
  if (is('POST', 'me', 'delete')) return deleteAccount(req, env);
  if (is('POST', 'contact')) return contact(req, env);
  if (is('GET', 'items')) return listItems(env);
  if (is('POST', 'items')) return createItem(req, env);
  if (is('DELETE', 'items', '*')) return deleteItem(req, env, p[1]);
  if (is('POST', 'items', '*', 'buy')) return buy(req, env, p[1]);
  if (is('POST', 'items', '*', 'report')) return reportItem(req, env, p[1]);
  if (is('POST', 'orders', '*', 'received')) return setOrder(req, env, p[1], 'received');
  if (is('POST', 'orders', '*', 'cancel')) return setOrder(req, env, p[1], 'cancel');
  if (is('GET', 'favorites')) return favorites(req, env);
  if (is('POST', 'favorites', '*')) return toggleFavorite(req, env, p[1]);
  if (is('GET', 'activity')) return activity(env);
  if (is('GET', 'admin', 'overview')) return adminOverview(req, env);
  if (is('GET', 'admin', 'users')) return adminUsers(req, env);
  if (is('GET', 'admin', 'items')) return adminItems(req, env);
  if (is('GET', 'admin', 'orders')) return adminOrders(req, env);
  if (is('POST', 'admin', 'items', '*', 'remove')) return adminRemoveItem(req, env, p[2]);
  if (is('GET', 'admin', 'reports')) return adminReports(req, env);
  if (is('POST', 'admin', 'reports', '*', 'resolve')) return adminSetReport(req, env, p[2], 'resolve');
  if (is('POST', 'admin', 'reports', '*', 'dismiss')) return adminSetReport(req, env, p[2], 'dismiss');
  if (is('POST', 'admin', 'users', '*', 'reset-link')) return adminResetLink(req, env, p[2]);
  if (is('GET', 'img', '*')) return image(env, p[1]);
  fail('No encontrado.', 404);
}

export default {
  async fetch(req, env) {
    const h = cors(req, env);
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: h });
    try {
      const out = await route(req, env);
      if (out instanceof Response) {
        for (const [k, v] of Object.entries(h)) out.headers.set(k, v);
        return out;
      }
      return jsonResponse(out, 200, h);
    } catch (e) {
      const status = e instanceof HttpError ? e.status : 500;
      if (status === 500) console.error(e);
      const error = status === 500 ? 'Hubo un problema en el servidor. Probá de nuevo.' : e.message;
      return jsonResponse({ error }, status, h);
    }
  },
};
